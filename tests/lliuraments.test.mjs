import test from "node:test";
import assert from "node:assert/strict";

import { statusOf, formatDate, studentTotals } from "../webs/lliuraments.js";

test("statusOf is pending without a delivery", () => {
  const practice = { id: 1, title: "Xifres romanes", dueDate: "2026-10-15" };
  assert.equal(statusOf(null, practice), "pending");
  assert.equal(statusOf(undefined, practice), "pending");
});

test("statusOf is delivered on or before the due date", () => {
  const practice = { id: 1, title: "Xifres romanes", dueDate: "2026-10-15" };
  assert.equal(statusOf({ studentId: 1, practiceId: 1, date: "2026-10-14" }, practice), "delivered");
  assert.equal(statusOf({ studentId: 1, practiceId: 1, date: "2026-10-15" }, practice), "delivered");
});

test("statusOf is late after the due date", () => {
  const practice = { id: 1, title: "Xifres romanes", dueDate: "2026-10-15" };
  assert.equal(statusOf({ studentId: 1, practiceId: 1, date: "2026-10-16" }, practice), "late");
  assert.equal(statusOf({ studentId: 1, practiceId: 1, date: "2026-10-21" }, practice), "late");
});

test("statusOf treats a practice without a due date as delivered", () => {
  const delivery = { studentId: 1, practiceId: 1, date: "2026-10-14" };
  assert.equal(statusOf(delivery, { id: 2, title: "Sense data" }), "delivered");
  assert.equal(statusOf(delivery, { id: 2, title: "Sense data", dueDate: "" }), "delivered");
});

test("studentTotals returns everything pending for a student with no deliveries", () => {
  const data = {
    practices: [
      { id: 1, title: "A", dueDate: "2026-10-15" },
      { id: 2, title: "B", dueDate: "2026-11-20" },
    ],
    students: [{ id: 1, name: "Aitana" }],
    deliveries: [],
  };
  assert.deepEqual(studentTotals(data, 1), {
    delivered: 0,
    late: 0,
    pending: 2,
    total: 2,
    handedIn: 0,
  });
});

test("studentTotals counts delivered, late and pending in a mixed fixture", () => {
  const data = {
    practices: [
      { id: 1, title: "A", dueDate: "2026-10-15" },
      { id: 2, title: "B", dueDate: "2026-11-20" },
      { id: 3, title: "C", dueDate: "2026-12-18" },
    ],
    students: [{ id: 1, name: "Aitana" }],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-10-14" },
      { studentId: 1, practiceId: 2, date: "2026-11-25" },
    ],
  };
  const totals = studentTotals(data, 1);
  assert.deepEqual(totals, {
    delivered: 1,
    late: 1,
    pending: 1,
    total: 3,
    handedIn: 2,
  });
  assert.equal(totals.delivered + totals.late + totals.pending, totals.total);
});

test("studentTotals counts only late deliveries as handed in", () => {
  const data = {
    practices: [
      { id: 1, title: "A", dueDate: "2026-10-15" },
      { id: 2, title: "B", dueDate: "2026-11-20" },
    ],
    students: [{ id: 2, name: "Biel" }],
    deliveries: [
      { studentId: 2, practiceId: 1, date: "2026-10-21" },
      { studentId: 2, practiceId: 2, date: "2026-11-25" },
    ],
  };
  const totals = studentTotals(data, 2);
  assert.equal(totals.delivered, 0);
  assert.equal(totals.late, 2);
  assert.equal(totals.pending, 0);
  assert.equal(totals.total, 2);
  assert.equal(totals.handedIn, totals.late);
});

test("formatDate renders DD/MM/YYYY", () => {
  assert.equal(formatDate("2026-03-05"), "05/03/2026");
});

test("formatDate returns an empty string for empty or malformed values", () => {
  assert.equal(formatDate(""), "");
  assert.equal(formatDate(undefined), "");
  assert.equal(formatDate(null), "");
  assert.equal(formatDate("05-03-2026"), "");
  assert.equal(formatDate("2026-3-5"), "");
});
