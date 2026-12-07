// DOM and fetch glue only. All business rules live in lliuraments.js.

import {
  statusOf,
  formatDate,
  studentTotals,
  practiceProgress,
  daysLeft,
  formatPercentage,
  formatDaysLeft,
} from "./lliuraments.js";

// Catalan labels for the end user; the logic layer stays English.
const STATUS_LABELS = { delivered: "Lliurat", late: "Tard", pending: "Pendent" };

const content = document.getElementById("matrix-content");
const dialog = document.getElementById("delivery-dialog");
const dateInput = document.getElementById("delivery-date");
const saveButton = document.getElementById("delivery-save");
const saveError = document.getElementById("save-error");
let selectedPair;
let saving = false;
const undoDialog = document.getElementById("undo-dialog");
const deleteButton = document.getElementById("undo-delete");
let undoPair;

document.getElementById("undo-cancel").addEventListener("click", () => undoDialog.close());
document.getElementById("undo-close").addEventListener("click", () => undoDialog.close());
undoDialog.addEventListener("close", () => { undoPair = undefined; });
deleteButton.addEventListener("click", async () => {
  if (saving || !undoPair) return;
  const pair = undoPair;
  saving = true;
  deleteButton.disabled = true;
  undoDialog.close();
  saveError.hidden = true;
  try {
    const response = await fetch(`/api/deliveries/${pair.studentId}/${pair.practiceId}`, {
      method: "DELETE",
    });
    if (!response.ok) throw new Error("Undo failed");
    const data = await response.json();
    if (!data || !Array.isArray(data.students) ||
        !Array.isArray(data.practices) || !Array.isArray(data.deliveries)) {
      throw new Error("Invalid snapshot");
    }
    render(data);
    document.getElementById(`delivery-${pair.studentId}-${pair.practiceId}`)?.focus();
  } catch {
    saveError.textContent = "No s'ha pogut desfer el lliurament.";
    saveError.hidden = false;
  } finally {
    saving = false;
    deleteButton.disabled = false;
  }
});

document.getElementById("delivery-cancel").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { selectedPair = undefined; });
document.getElementById("delivery-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving || !selectedPair) return;
  const payload = { ...selectedPair, date: dateInput.value };
  saving = true;
  saveButton.disabled = true;
  dialog.close();
  saveError.hidden = true;
  try {
    const response = await fetch("/api/deliveries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error("Save failed");
    const data = await response.json();
    if (!data || !Array.isArray(data.students) ||
        !Array.isArray(data.practices) || !Array.isArray(data.deliveries)) {
      throw new Error("Invalid snapshot");
    }
    render(data);
    document.getElementById(`delivery-${payload.studentId}-${payload.practiceId}`)?.focus();
  } catch {
    saveError.textContent = "No s'ha pogut desar el lliurament.";
    saveError.hidden = false;
  } finally {
    saving = false;
    saveButton.disabled = false;
  }
});

function showMessage(text, kind) {
  const p = document.createElement("p");
  p.className = `message ${kind}`;
  p.textContent = text;
  content.replaceChildren(p);
}

function cell(delivery, practice, student) {
  const status = statusOf(delivery, practice);
  const td = document.createElement("td");

  const badge = document.createElement("span");
  badge.className = `badge ${status}`;
  badge.textContent = STATUS_LABELS[status];
  const button = document.createElement("button");
  button.type = "button";
  button.id = `delivery-${student.id}-${practice.id}`;
  button.append(badge);
  if (status === "pending") {
    button.className = "pending-action";
    button.setAttribute("aria-label", `${student.name} · ${practice.title} · Pendent`);
    button.addEventListener("click", () => {
      if (saving) return;
      selectedPair = { studentId: student.id, practiceId: practice.id };
      dateInput.value = todayIsoDate();
      dialog.showModal();
    });
  } else {
    button.className = "delivery-action";
    button.setAttribute("aria-label", `${student.name} · ${practice.title} · ${STATUS_LABELS[status]} · ${formatDate(delivery.date)}`);
    button.addEventListener("click", () => {
      if (saving) return;
      undoPair = { studentId: student.id, practiceId: practice.id };
      document.getElementById("undo-details").textContent =
        `${student.name} · ${practice.title} · ${formatDate(delivery.date)}`;
      undoDialog.showModal();
    });
  }

  if (delivery) {
    button.append(document.createTextNode(" "));
    const date = document.createElement("span");
    date.className = "date";
    date.textContent = formatDate(delivery.date);
    button.append(date);
  }
  td.append(button);
  return td;
}

// Today as a "YYYY-MM-DD" string in the teacher's own timezone. Supplying the
// date is glue; the day arithmetic lives in daysLeft().
function todayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// Footer cell under one practice: how many handed it in, the percentage and
// the days left. An overdue practice is marked in red, but the wording still
// says "Retardada …", so colour is never the only cue.
function progressCell(data, practice, today) {
  const progress = practiceProgress(data, practice.id);
  const parts = [
    `Lliurades: ${progress.handedIn}/${progress.total}`,
    formatPercentage(progress.percentage),
  ];
  const days = daysLeft(practice.dueDate, today);
  const daysText = formatDaysLeft(days);
  if (daysText) parts.push(daysText);

  const td = document.createElement("td");
  td.className = "progress";
  td.textContent = parts.join(" · ");
  if (days !== null && days < 0) td.classList.add("overdue");
  return td;
}

function renderMatrix(data) {
  const table = document.createElement("table");
  table.className = "matrix";

  const headRow = document.createElement("tr");
  const corner = document.createElement("th");
  corner.scope = "col";
  corner.className = "student-col";
  corner.textContent = "Alumne";
  headRow.append(corner);
  for (const practice of data.practices) {
    const th = document.createElement("th");
    th.scope = "col";
    th.append(document.createTextNode(practice.title));
    if (practice.dueDate) {
      const date = document.createElement("span");
      date.className = "date";
      date.textContent = formatDate(practice.dueDate);
      th.append(document.createElement("br"), date);
    }
    headRow.append(th);
  }
  const summaryHead = document.createElement("th");
  summaryHead.scope = "col";
  summaryHead.className = "summary-col";
  summaryHead.textContent = "Resum";
  headRow.append(summaryHead);
  const thead = document.createElement("thead");
  thead.append(headRow);
  table.append(thead);

  // One lookup per (student, practice) pair, built once.
  const deliveries = new Map();
  for (const delivery of data.deliveries) {
    deliveries.set(`${delivery.studentId}|${delivery.practiceId}`, delivery);
  }

  const tbody = document.createElement("tbody");
  for (const student of data.students) {
    const tr = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    name.textContent = student.name;
    tr.append(name);
    for (const practice of data.practices) {
      const delivery = deliveries.get(`${student.id}|${practice.id}`);
      tr.append(cell(delivery, practice, student));
    }
    const totals = studentTotals(data, student.id);
    const summary = document.createElement("td");
    summary.className = "summary";
    summary.textContent = `${totals.handedIn}/${totals.total} · Lliurats: ${totals.delivered} · Tards: ${totals.late} · Pendents: ${totals.pending}`;
    tr.append(summary);
    tbody.append(tr);
  }
  table.append(tbody);

  const today = todayIsoDate();
  const footRow = document.createElement("tr");
  const progressHead = document.createElement("th");
  progressHead.scope = "row";
  progressHead.textContent = "Progrés";
  footRow.append(progressHead);
  for (const practice of data.practices) {
    footRow.append(progressCell(data, practice, today));
  }
  const emptySummary = document.createElement("td");
  emptySummary.className = "summary";
  footRow.append(emptySummary);
  const tfoot = document.createElement("tfoot");
  tfoot.append(footRow);
  table.append(tfoot);

  const scroller = document.createElement("div");
  scroller.className = "table-scroll";
  scroller.append(table);
  content.replaceChildren(scroller);
}

function render(data) {
  if (data.students.length === 0 || data.practices.length === 0) {
    showMessage("Encara no hi ha cap alumne o cap pràctica.", "empty");
    return;
  }
  renderMatrix(data);
}

async function load() {
  showMessage("Carregant les dades…", "loading");
  let response;
  try {
    response = await fetch("/api/data", { cache: "no-store" });
  } catch {
    showMessage("No s'han pogut carregar les dades.", "error");
    return;
  }
  if (!response.ok) {
    showMessage("No s'han pogut carregar les dades.", "error");
    return;
  }
  let data;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }
  const valid =
    data &&
    Array.isArray(data.practices) &&
    Array.isArray(data.students) &&
    Array.isArray(data.deliveries);
  if (!valid) {
    showMessage("No s'han pogut carregar les dades.", "error");
    return;
  }
  render(data);
}

load();
