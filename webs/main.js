// DOM and fetch glue only. All business rules live in lliuraments.js.

import {
  statusOf,
  formatDate,
  studentTotals,
  practiceProgress,
  daysLeft,
  formatPercentage,
  formatDaysLeft,
  addStudent, renameStudent, addPractice, editPractice, deletionCount,
  filterStudents,
} from "./lliuraments.js";

// Catalan labels for the end user; the logic layer stays English.
const STATUS_LABELS = { delivered: "Lliurat", late: "Tard", pending: "Pendent" };

const content = document.getElementById("matrix-content");
const filterRow = document.getElementById("matrix-filter");
const filterInput = document.getElementById("student-filter");
const filterStatus = document.getElementById("filter-status");
let filterQuery = "";
const dialog = document.getElementById("delivery-dialog");
const dateInput = document.getElementById("delivery-date");
const saveButton = document.getElementById("delivery-save");
const saveError = document.getElementById("save-error");
let selectedPair;
let saving = false;
const undoDialog = document.getElementById("undo-dialog");
const deleteButton = document.getElementById("undo-delete");
let undoPair;
let snapshot;
let editSelection;
let deleteSelection;
const memberDeleteDialog = document.getElementById("member-delete-dialog");
const memberConfig = {
  students: { prefix: "student", fields: ["name", "group"], add: addStudent,
    edit: renameStudent, editLabel: "Reanomena l'alumne", deleteLabel: "Esborra l'alumne" },
  practices: { prefix: "practice", fields: ["title", "due-date"], add: addPractice,
    edit: editPractice, editLabel: "Edita la pràctica", deleteLabel: "Esborra la pràctica" },
};

function memberPayload(config, editing) {
  const prefix = `${config.prefix}${editing ? "-edit" : ""}`;
  const values = config.fields.map((field) => document.getElementById(`${prefix}-${field}`).value);
  return config.prefix === "student" ? { name: values[0], group: values[1] }
    : { title: values[0], dueDate: values[1] };
}

function changeError() {
  saveError.textContent = "No s'ha pogut fer el canvi.";
  saveError.hidden = false;
}

async function saveMember(collection, method, payload, id, button, focusId) {
  if (saving) return false;
  saving = true;
  button.disabled = true;
  saveError.hidden = true;
  try {
    const response = await fetch(`/api/${collection}${id === undefined ? "" : `/${id}`}`, {
      method,
      ...(method === "DELETE" ? {} : {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }),
    });
    if (!response.ok) throw new Error("Change failed");
    const data = await response.json();
    if (!data || !Array.isArray(data.students) || !Array.isArray(data.practices) ||
        !Array.isArray(data.deliveries)) throw new Error("Invalid snapshot");
    render(data);
    document.getElementById(focusId)?.focus();
    return true;
  } catch {
    changeError();
    return false;
  } finally {
    saving = false;
    button.disabled = false;
  }
}

for (const [collection, config] of Object.entries(memberConfig)) {
  const prefix = config.prefix;
  const editDialog = document.getElementById(`${prefix}-edit-dialog`);
  editDialog.addEventListener("close", () => { editSelection = undefined; });
  document.getElementById(`${prefix}-edit-cancel`).addEventListener("click", () => editDialog.close());
  for (const editing of [false, true]) {
    document.getElementById(`${prefix}-${editing ? "edit" : "add"}-form`).addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving || !snapshot || (editing && !editSelection)) return;
      const id = editing ? editSelection.id : undefined;
      const payload = memberPayload(config, editing);
      const result = (editing ? config.edit : config.add)(snapshot, { ...payload, id });
      if (!result.ok) {
        changeError();
        if (editing) {
          const error = document.getElementById(`${prefix}-edit-error`);
          error.textContent = saveError.textContent;
          error.hidden = false;
        }
        return;
      }
      const button = document.getElementById(`${prefix}-${editing ? "edit-save" : "add"}`);
      if (editing) editDialog.close();
      const success = await saveMember(collection, editing ? "PUT" : "POST", payload, id, button,
        editing ? `${prefix}-edit-${id}` : `${prefix}-${config.fields[0]}`);
      if (success && !editing) {
        for (const field of config.fields) document.getElementById(`${prefix}-${field}`).value = "";
      }
    });
  }
}

document.getElementById("member-delete-cancel").addEventListener("click", () => memberDeleteDialog.close());
memberDeleteDialog.addEventListener("close", () => { deleteSelection = undefined; });
document.getElementById("member-delete-confirm").addEventListener("click", async () => {
  if (saving || !deleteSelection) return;
  const { collection, id } = deleteSelection;
  const config = memberConfig[collection];
  memberDeleteDialog.close();
  await saveMember(collection, "DELETE", undefined, id,
    document.getElementById("member-delete-confirm"), `${config.prefix}-${config.fields[0]}`);
});

function memberActions(collection, item) {
  const config = memberConfig[collection];
  const actions = document.createElement("span");
  actions.className = "member-actions";
  for (const deleting of [false, true]) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = `${config.prefix}-${deleting ? "delete" : "edit"}-${item.id}`;
    button.className = deleting ? "text-action destructive" : "text-action";
    button.textContent = deleting ? "Esborra" : "Edita";
    button.setAttribute("aria-label", deleting ? config.deleteLabel : config.editLabel);
    button.title = `${deleting ? config.deleteLabel : config.editLabel} · ${item.name ?? item.title}`;
    button.addEventListener("click", () => {
      if (saving) return;
      if (deleting) {
        deleteSelection = { collection, id: item.id };
        document.getElementById("member-delete-heading").textContent = config.deleteLabel;
        const count = deletionCount(snapshot, collection, item.id);
        document.getElementById("member-delete-details").textContent =
          `${item.name ?? item.title} · ${count > 0 ? `Perdràs ${count} lliuraments.` : "Perdràs 0 lliuraments."}`;
        memberDeleteDialog.showModal();
      } else {
        editSelection = { collection, id: item.id };
        document.getElementById(`${config.prefix}-edit-error`).hidden = true;
        for (const field of config.fields) {
          document.getElementById(`${config.prefix}-edit-${field}`).value =
            item[field === "due-date" ? "dueDate" : field] || "";
        }
        document.getElementById(`${config.prefix}-edit-dialog`).showModal();
      }
    });
    actions.append(button);
  }
  return actions;
}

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

// The filter narrows the snapshot already loaded from /api/data: it sends no
// request and leaves the data file untouched. Redrawing the rows is enough.
filterInput.addEventListener("input", () => {
  filterQuery = filterInput.value;
  if (snapshot) renderMatrix(snapshot);
});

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
    const title = document.createElement("span");
    title.className = "practice-title";
    title.textContent = practice.title;
    const details = document.createElement("span");
    details.className = "practice-details";
    const date = document.createElement("span");
    date.className = "date";
    date.textContent = [formatDate(practice.dueDate),
      formatDaysLeft(daysLeft(practice.dueDate, todayIsoDate()))].filter(Boolean).join(" · ");
    date.title = date.textContent;
    details.append(date, memberActions("practices", practice));
    th.append(title, details);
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
  // Only the students matching the filter get a row; the header and the
  // Progrés footer stay in place.
  const visible = filterStudents(data, filterQuery);
  for (const student of visible) {
    const tr = document.createElement("tr");
    const name = document.createElement("th");
    name.scope = "row";
    const identity = document.createElement("span");
    identity.className = "student-details";
    const label = document.createElement("span");
    label.className = "student-name";
    label.textContent = student.name;
    label.title = student.name;
    identity.append(label, memberActions("students", student));
    name.append(identity);
    tr.append(name);
    for (const practice of data.practices) {
      const delivery = deliveries.get(`${student.id}|${practice.id}`);
      tr.append(cell(delivery, practice, student));
    }
    const totals = studentTotals(data, student.id);
    const summary = document.createElement("td");
    summary.className = "summary";
    summary.textContent = `${totals.handedIn}/${totals.total} · Lliurats: ${totals.delivered} · Tards: ${totals.late} · Pendents: ${totals.pending}`;
    summary.title = summary.textContent;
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

  filterStatus.textContent = `Es mostren ${visible.length} de ${data.students.length} alumnes`;
  if (visible.length === 0 && data.students.length > 0) {
    const message = document.createElement("p");
    message.className = "message empty";
    message.textContent = "Cap alumne coincideix amb el filtre.";
    content.append(message);
  }
}

function render(data) {
  snapshot = data;
  filterRow.hidden = false;
  document.getElementById("management").hidden = false;
  renderMatrix(data);
  if (data.students.length === 0 || data.practices.length === 0) {
    const message = document.createElement("p");
    message.className = "message empty";
    message.textContent = "Encara no hi ha cap alumne o cap pràctica.";
    content.append(message);
  }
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
