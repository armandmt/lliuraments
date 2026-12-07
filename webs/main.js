// DOM and fetch glue only. All business rules live in lliuraments.js.

import { statusOf, formatDate, studentTotals } from "./lliuraments.js";

// Catalan labels for the end user; the logic layer stays English.
const STATUS_LABELS = { delivered: "Lliurat", late: "Tard", pending: "Pendent" };

const content = document.getElementById("matrix-content");

function showMessage(text, kind) {
  const p = document.createElement("p");
  p.className = `message ${kind}`;
  p.textContent = text;
  content.replaceChildren(p);
}

function cell(delivery, practice) {
  const status = statusOf(delivery, practice);
  const td = document.createElement("td");

  const badge = document.createElement("span");
  badge.className = `badge ${status}`;
  badge.textContent = STATUS_LABELS[status];
  td.append(badge);

  if (delivery) {
    td.append(document.createTextNode(" "));
    const date = document.createElement("span");
    date.className = "date";
    date.textContent = formatDate(delivery.date);
    td.append(date);
  }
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
      tr.append(cell(delivery, practice));
    }
    const totals = studentTotals(data, student.id);
    const summary = document.createElement("td");
    summary.className = "summary";
    summary.textContent = `${totals.handedIn}/${totals.total} · Lliurats: ${totals.delivered} · Tards: ${totals.late} · Pendents: ${totals.pending}`;
    tr.append(summary);
    tbody.append(tr);
  }
  table.append(tbody);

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
