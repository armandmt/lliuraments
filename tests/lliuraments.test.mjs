import test from "node:test";
import assert from "node:assert/strict";

import {
  statusOf,
  formatDate,
  studentTotals,
  practiceProgress,
  daysLeft,
  formatPercentage,
  formatDaysLeft,
  markDelivery,
  undoDelivery,
  addStudent, renameStudent, deleteStudent, addPractice, editPractice, deletePractice,
  deletionCount,
  filterStudents,
} from "../webs/lliuraments.js";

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

test("practiceProgress reports 0 % when nobody handed a practice in", () => {
  const data = {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
    practices: [{ id: 1, title: "A" }],
    deliveries: [],
  };
  assert.deepEqual(practiceProgress(data, 1), {
    handedIn: 0,
    total: 2,
    percentage: 0,
  });
});

test("practiceProgress reports 100 % when everybody handed a practice in", () => {
  const data = {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
    practices: [{ id: 1, title: "A" }],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-10-14" },
      { studentId: 2, practiceId: 1, date: "2026-10-15" },
    ],
  };
  assert.deepEqual(practiceProgress(data, 1), {
    handedIn: 2,
    total: 2,
    percentage: 100,
  });
});

test("practiceProgress rounds the non-round 2/3 case to one decimal", () => {
  const data = {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }, { id: 3, name: "Clara" }],
    practices: [{ id: 1, title: "A" }, { id: 2, title: "B" }],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-10-14" },
      { studentId: 2, practiceId: 1, date: "2026-10-21" },
      { studentId: 3, practiceId: 2, date: "2026-10-15" },
    ],
  };
  assert.deepEqual(practiceProgress(data, 1), {
    handedIn: 2,
    total: 3,
    percentage: 66.7,
  });
});

test("practiceProgress is all zeros when there are no students", () => {
  const data = { students: [], practices: [{ id: 1, title: "A" }], deliveries: [] };
  assert.deepEqual(practiceProgress(data, 1), {
    handedIn: 0,
    total: 0,
    percentage: 0,
  });
});

test("daysLeft counts whole days to a future deadline, on it and past it", () => {
  assert.equal(daysLeft("2026-03-17", "2026-03-05"), 12);
  assert.equal(daysLeft("2026-03-05", "2026-03-05"), 0);
  assert.equal(daysLeft("2026-03-01", "2026-03-05"), -4);
});

test("daysLeft returns null for a malformed date without throwing", () => {
  assert.equal(daysLeft("", "2026-03-05"), null);
  assert.equal(daysLeft(undefined, "2026-03-05"), null);
  assert.equal(daysLeft("2026-3-5", "2026-03-05"), null);
  assert.equal(daysLeft("2026-02-31", "2026-03-05"), null);
  assert.equal(daysLeft("2026-03-05", "avui"), null);
});

test("formatPercentage writes whole numbers plainly and one decimal with a comma", () => {
  assert.equal(formatPercentage(0), "0 %");
  assert.equal(formatPercentage(100), "100 %");
  assert.equal(formatPercentage(66.7), "66,7 %");
});

test("formatDaysLeft uses the singular, plural, today and overdue wordings", () => {
  assert.equal(formatDaysLeft(1), "Queda 1 dia");
  assert.equal(formatDaysLeft(12), "Queden 12 dies");
  assert.equal(formatDaysLeft(0), "Venç avui");
  assert.equal(formatDaysLeft(-1), "Retardada 1 dia");
  assert.equal(formatDaysLeft(-5), "Retardada 5 dies");
});

// End-to-end check of the exact footer pattern the page renders, e.g.
// "Lliurades: 2/3 · 66,7 % · Queden 12 dies", built from the same three
// helpers main.js uses.
test("the footer pattern composes from practiceProgress, formatPercentage and formatDaysLeft", () => {
  const data = {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }, { id: 3, name: "Clara" }],
    practices: [{ id: 1, title: "A", dueDate: "2026-03-17" }],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-03-01" },
      { studentId: 2, practiceId: 1, date: "2026-03-04" },
    ],
  };
  const progress = practiceProgress(data, 1);
  const days = daysLeft(data.practices[0].dueDate, "2026-03-05");
  const footer = [
    `Lliurades: ${progress.handedIn}/${progress.total}`,
    formatPercentage(progress.percentage),
    formatDaysLeft(days),
  ].join(" · ");
  assert.equal(footer, "Lliurades: 2/3 · 66,7 % · Queden 12 dies");
});

const markFixture = () => ({
  students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
  practices: [{ id: 1, title: "A", dueDate: "2026-03-05" }],
  deliveries: [{ studentId: 2, practiceId: 1, date: "2026-03-04" }],
});

test("undoDelivery removes only the marked pair without mutating frozen input", () => {
  const data = markFixture();
  data.practices.push({ id: 2, title: "B" });
  data.deliveries.push(
    { studentId: 1, practiceId: 1, date: "2026-03-05" },
    { studentId: 2, practiceId: 2, date: "2026-03-06" },
  );
  const original = structuredClone(data);
  for (const array of Object.values(data)) {
    array.forEach(Object.freeze);
    Object.freeze(array);
  }
  Object.freeze(data);
  const result = undoDelivery(data, Object.freeze({ studentId: 2, practiceId: 1 }));
  assert.equal(result.ok, true);
  assert.notEqual(result.data, data);
  assert.notEqual(result.data.deliveries, data.deliveries);
  assert.deepEqual(result.data.deliveries, original.deliveries.slice(1));
  assert.equal(result.data.deliveries[0], data.deliveries[1]);
  assert.equal(result.data.deliveries[1], data.deliveries[2]);
  assert.deepEqual(data, original);
  assert.deepEqual(studentTotals(result.data, 2), {
    delivered: 1, late: 0, pending: 1, total: 2, handedIn: 1,
  });
  assert.deepEqual(practiceProgress(result.data, 1), { handedIn: 1, total: 2, percentage: 50 });
});

test("undoDelivery rejects empty pairs and unknown IDs without changing input", () => {
  const data = markFixture();
  const original = structuredClone(data);
  for (const payload of [
    { studentId: 1, practiceId: 1 }, { studentId: 999, practiceId: 1 },
    { studentId: 2, practiceId: 999 }, {}, null,
  ]) {
    const result = undoDelivery(data, payload);
    assert.equal(result.ok, false);
    assert.equal(typeof result.error, "string");
    assert.deepEqual(data, original);
  }
});

test("markDelivery adds an immutable delivery without storing status and updates totals", () => {
  const data = markFixture();
  const original = structuredClone(data);
  for (const array of Object.values(data)) {
    array.forEach(Object.freeze);
    Object.freeze(array);
  }
  Object.freeze(data);
  const payload = Object.freeze({ studentId: 1, practiceId: 1, date: "2026-03-06" });
  const result = markDelivery(data, payload);
  assert.equal(result.ok, true);
  assert.notEqual(result.data, data);
  assert.notEqual(result.data.deliveries, data.deliveries);
  assert.deepEqual(result.data.deliveries, [...original.deliveries, payload]);
  assert.deepEqual(data, original);
  assert.equal(result.data.deliveries[0], data.deliveries[0]);
  assert.notEqual(result.data.deliveries[1], payload);
  assert.equal(statusOf(result.data.deliveries[1], data.practices[0]), "late");
  assert.deepEqual(studentTotals(result.data, 1), {
    delivered: 0, late: 1, pending: 0, total: 1, handedIn: 1,
  });
  assert.deepEqual(practiceProgress(result.data, 1), { handedIn: 2, total: 2, percentage: 100 });
});

test("markDelivery rejects occupied pairs, unknown or missing IDs and invalid dates unchanged", () => {
  const data = markFixture();
  const original = structuredClone(data);
  const valid = { studentId: 1, practiceId: 1, date: "2026-03-05" };
  const invalid = [
    { ...valid, studentId: 2 }, { ...valid, studentId: 999 },
    { ...valid, practiceId: 999 }, { practiceId: 1, date: valid.date },
    { studentId: 1, date: valid.date }, { studentId: 1, practiceId: 1 },
    null, [], {}, { ...valid, studentId: "1" },
    ...["2026-13-45", "2026-02-29", "2026-04-31", "2026-3-05", "05/03/2026", "", null, 20260305]
      .map((date) => ({ ...valid, date })),
  ];
  for (const payload of invalid) {
    const result = markDelivery(data, payload);
    assert.equal(result.ok, false, JSON.stringify(payload));
    assert.equal(typeof result.error, "string");
    assert.deepEqual(data, original);
  }
  assert.equal(markDelivery(data, { ...valid, date: "2028-02-29" }).ok, true);
});

function freezeDeep(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}

for (const [collection, add, edit, remove, payload, foreignKey] of [
  ["students", addStudent, renameStudent, deleteStudent, { name: " New ", group: " A " }, "studentId"],
  ["practices", addPractice, editPractice, deletePractice, { title: " New ", dueDate: "2028-02-29" }, "practiceId"],
]) {
  test(`${collection}: immutable CRUD, cascades and high-water nonreuse through deletion and serialization`, () => {
    const data = freezeDeep(markFixture());
    const before = structuredClone(data);
    const added = add(data, freezeDeep(payload));
    assert.equal(added.ok, true);
    const high = Math.max(...data[collection].map((item) => item.id));
    assert.equal(added.data[collection].at(-1).id, high + 1);
    assert.deepEqual(added.data.idCounters, { students: collection === "students" ? 3 : 2,
      practices: collection === "practices" ? 2 : 1 });
    const edited = edit(freezeDeep(added.data), { ...payload, id: high + 1 });
    assert.equal(edited.ok, true);
    assert.deepEqual(edited.data.idCounters, added.data.idCounters);
    let remaining = remove(freezeDeep(edited.data), { id: high + 1 }).data;
    assert.equal(add(remaining, payload).data[collection].at(-1).id, high + 2);
    for (const item of [...remaining[collection]]) {
      const count = deletionCount(remaining, collection, item.id);
      const previousCount = remaining.deliveries.length;
      remaining = remove(freezeDeep(remaining), { id: item.id }).data;
      assert.equal(remaining.deliveries.length, previousCount - count);
      assert.equal(remaining.deliveries.some((delivery) => delivery[foreignKey] === item.id), false);
    }
    remaining = JSON.parse(JSON.stringify(remaining));
    assert.equal(add(remaining, payload).data[collection][0].id, high + 2);
    assert.deepEqual(data, before);
    // A legacy maximum must be captured even when the FIRST write deletes it.
    const legacy = remove(data, { id: high }).data;
    assert.equal(add(legacy, payload).data[collection].at(-1).id, high + 1);
    const elevated = { ...data, idCounters: { students: 40, practices: 50 } };
    assert.equal(add(freezeDeep(elevated), payload).data[collection].at(-1).id,
      elevated.idCounters[collection] + 1);
    const lowCounters = freezeDeep({ ...data, idCounters: { students: 0, practices: 0 } });
    assert.equal(add(lowCounters, payload).data[collection].at(-1).id, high + 1);
  });

  test(`${collection}: rejects unknown IDs and invalid values without changing nested inputs`, () => {
    const data = freezeDeep(markFixture());
    const original = structuredClone(data);
    const field = collection === "students" ? "name" : "title";
    const invalid = [null, {}, { ...payload, [field]: " \t " }, { ...payload, [field]: 42 }];
    if (collection === "practices") {
      for (const dueDate of ["2026-13-45", "2026-02-29", "2026-04-31", "", undefined]) {
        invalid.push({ ...payload, dueDate });
      }
    } else invalid.push({ ...payload, group: 42 });
    for (const values of invalid) {
      for (const result of [add(data, values), edit(data, { ...values, id: 1 })]) {
        assert.equal(result.ok, false);
        assert.equal(typeof result.error, "string");
        assert.deepEqual(data, original);
      }
    }
    for (const mutate of [edit, remove]) {
      const result = mutate(data, { ...payload, id: 999 });
      assert.equal(result.ok, false);
      assert.equal(typeof result.error, "string");
      assert.deepEqual(data, original);
    }
  });
}

test("editing a deadline reclassifies existing deliveries without rewriting marks", () => {
  const data = freezeDeep(markFixture());
  const changed = editPractice(data, { id: 1, title: "A", dueDate: "2026-03-03" }).data;
  assert.equal(changed.deliveries, data.deliveries);
  assert.equal(studentTotals(data, 2).delivered, 1);
  assert.equal(studentTotals(changed, 2).late, 1);
  const marked = markDelivery(changed, { studentId: 1, practiceId: 1, date: "2026-03-03" }).data;
  assert.deepEqual(marked.idCounters, changed.idCounters);
  assert.deepEqual(undoDelivery(marked, { studentId: 1, practiceId: 1 }).data.idCounters, changed.idCounters);
});

const nameFixture = () => ({
  students: [
    { id: 1, name: "Aitana Ferrer", group: "A" },
    { id: 2, name: "Clara Mas", group: "B" },
    { id: 3, name: "Dídac Puig", group: "A" },
    { id: 4, name: "Ester Solé", group: "B" },
    { id: 5, name: "Muñoz", group: "C" },
  ],
  practices: [{ id: 1, title: "A", dueDate: "2026-03-05" }],
  deliveries: [],
});

test("filterStudents matches substrings anywhere in the name", () => {
  const data = nameFixture();
  assert.deepEqual(filterStudents(data, "ferrer").map((student) => student.name),
    ["Aitana Ferrer"]);
  assert.deepEqual(filterStudents(data, "lara").map((student) => student.name),
    ["Clara Mas"]);
  assert.deepEqual(filterStudents(data, "puig").map((student) => student.name),
    ["Dídac Puig"]);
});

test("filterStudents ignores case in both directions", () => {
  const data = nameFixture();
  for (const query of ["aitana", "AITANA", "AiTaNa"]) {
    assert.deepEqual(filterStudents(data, query).map((student) => student.name),
      ["Aitana Ferrer"], query);
  }
});

test("filterStudents ignores accents in both directions", () => {
  const data = nameFixture();
  for (const query of ["didac", "didac ", "DÍDAC"]) {
    assert.deepEqual(filterStudents(data, query).map((student) => student.name),
      ["Dídac Puig"], query);
  }
  for (const query of ["sole", "SOLÉ", "Solé"]) {
    assert.deepEqual(filterStudents(data, query).map((student) => student.name),
      ["Ester Solé"], query);
  }
  assert.deepEqual(filterStudents(data, "munoz").map((student) => student.name), ["Muñoz"]);
  // An accented query also matches a name written without the accent.
  const plain = {
    students: [{ id: 9, name: "Didac Puig" }, { id: 10, name: "Ester Sole" }],
    practices: [],
    deliveries: [],
  };
  assert.deepEqual(filterStudents(plain, "Dídac").map((student) => student.name),
    ["Didac Puig"]);
  assert.deepEqual(filterStudents(plain, "Solé").map((student) => student.name),
    ["Ester Sole"]);
});

test("filterStudents keeps every student for a blank or missing query, in order", () => {
  const data = nameFixture();
  const original = structuredClone(data);
  for (const query of ["", "   ", "\t", undefined, null, 42]) {
    const visible = filterStudents(data, query);
    assert.deepEqual(visible.map((student) => student.name),
      data.students.map((student) => student.name));
    assert.notEqual(visible, data.students);
  }
  assert.deepEqual(data, original);
});

test("filterStudents matches only the name, never the group or the id", () => {
  const data = nameFixture();
  assert.deepEqual(filterStudents(data, "B"), []);
  assert.deepEqual(filterStudents(data, "3"), []);
  assert.deepEqual(filterStudents(data, "zzz"), []);
});

test("filterStudents never modifies the snapshot", () => {
  const data = freezeDeep(nameFixture());
  const original = structuredClone(data);
  assert.notEqual(filterStudents(data, ""), data.students);
  const some = filterStudents(data, "cla");
  assert.deepEqual(some.map((student) => student.name), ["Clara Mas"]);
  assert.equal(some[0], data.students[1]);
  assert.deepEqual(data, original);
  assert.deepEqual(filterStudents(null, "cla"), []);
  assert.deepEqual(filterStudents(undefined, ""), []);
  assert.deepEqual(filterStudents({}, "cla"), []);
});
