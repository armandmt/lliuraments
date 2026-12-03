import test from "node:test";
import assert from "node:assert/strict";

import { statusOf, formatDate } from "../webs/lliuraments.js";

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
