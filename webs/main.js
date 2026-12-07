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
const cancelButton = document.getElementById("delivery-cancel");
const dialogError = document.getElementById("delivery-error");

const SAVE_ERROR = "No s'ha pogut desar el lliurament.";

// The (student, practice) pair waiting for a date, or null when idle.
let pending = null;

function showMessage(text, kind) {
  const p = document.createElement("p");
  p.className = `message ${kind}`;
  p.textContent = text;
  content.replaceChildren(p);
}

function cell(student, practice, delivery) {
  const status = statusOf(delivery, practice);
  const td = document.createElement("td");

  if (!delivery) {
    // An empty cell is the only editable thing here: a button that opens the
    // date picker. Its accessible name repeats the row and column headers.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cell-button";
    button.setAttribute(
      "aria-label",
      `${student.name}, ${practice.title}, ${STATUS_LABELS.pending}`,
    );
    const badge = document.createElement("span");
    badge.className = "badge pending";
    badge.textContent = STATUS_LABELS.pending;
    button.append(badge);
    button.addEventListener("click", () => openDialog(student, practice));
    td.append(button);
    return td;
  }

  const badge = document.createElement("span");
  badge.className = `badge ${status}`;
  badge.textContent = STATUS_LABELS[status];
  td.append(badge);
  td.append(document.createTextNode(" "));
  const date = document.createElement("span");
  date.className = "date";
  date.textContent = formatDate(delivery.date);
  td.append(date);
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

function openDialog(student, practice) {
  pending = { studentId: student.id, practiceId: practice.id };
  dateInput.value = todayIsoDate();
  dialogError.textContent = "";
  dialogError.hidden = true;
  dialog.showModal();
  dateInput.focus();
}

function showSaveError() {
  dialogError.textContent = SAVE_ERROR;
  dialogError.hidden = false;
}

async function saveDelivery() {
  if (!pending) return;
  let response;
  try {
    response = await fetch("/api/deliveries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...pending, date: dateInput.value }),
    });
  } catch {
    showSaveError();
    return;
  }
  if (!response.ok) {
    showSaveError();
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
    showSaveError();
    return;
  }
  dialog.close();
  render(data);
}

cancelButton.addEventListener("click", () => dialog.close());
saveButton.addEventListener("click", () => {
  saveDelivery();
});
dialog.addEventListener("close", () => {
  pending = null;
});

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
      tr.append(cell(student, practice, delivery));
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
