import test from "node:test";
import assert from "node:assert/strict";
import {
  addDelivery,
  listPending,
  removeDelivery,
  validateDate,
  validateNewDelivery
} from "./server.js";

function createSampleData() {
  return {
    practices: [
      { id: 1, title: "Roman numerals", dueDate: "2026-10-15" },
      { id: 2, title: "Text strings", dueDate: "2026-11-20" },
      { id: 3, title: "Files and streams", dueDate: "2027-12-18" }
    ],
    students: [
      { id: 1, name: "Alice", group: "A" },
      { id: 2, name: "Bob", group: "A" },
      { id: 3, name: "Carol", group: "B" }
    ],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-10-14" },
      { studentId: 2, practiceId: 1, date: "2026-10-15" },
      { studentId: 2, practiceId: 2, date: "2026-11-19" }
    ]
  };
}

test("listPending lists undelivered practices for every student", () => {
  const data = createSampleData();

  assert.deepEqual(listPending(data), [
    {
      studentId: 1,
      name: "Alice",
      group: "A",
      pending: [
        { practiceId: 2, title: "Text strings", dueDate: "2026-11-20" },
        {
          practiceId: 3,
          title: "Files and streams",
          dueDate: "2027-12-18"
        }
      ]
    },
    {
      studentId: 2,
      name: "Bob",
      group: "A",
      pending: [
        {
          practiceId: 3,
          title: "Files and streams",
          dueDate: "2027-12-18"
        }
      ]
    },
    {
      studentId: 3,
      name: "Carol",
      group: "B",
      pending: [
        { practiceId: 1, title: "Roman numerals", dueDate: "2026-10-15" },
        { practiceId: 2, title: "Text strings", dueDate: "2026-11-20" },
        {
          practiceId: 3,
          title: "Files and streams",
          dueDate: "2027-12-18"
        }
      ]
    }
  ]);
});

test("listPending filters students by group", () => {
  const data = createSampleData();

  const pending = listPending(data, "A");

  assert.deepEqual(
    pending.map((entry) => entry.name),
    ["Alice", "Bob"]
  );
  assert.deepEqual(
    pending.map((entry) => entry.pending.map((practice) => practice.practiceId)),
    [[2, 3], [3]]
  );
  assert.deepEqual(listPending(data, "Missing"), []);
});

test("validateDate accepts real dates in YYYY-MM-DD format", () => {
  assert.equal(validateDate("2026-10-15"), "2026-10-15");
  assert.equal(validateDate("2024-02-29"), "2024-02-29");
  assert.equal(validateDate("2000-02-29"), "2000-02-29");
});

test("validateDate rejects wrong formats and impossible dates", () => {
  for (const invalid of [
    "",
    "15/10/2026",
    "2026-1-5",
    "10-15-2026",
    "2026-02-30",
    "2026-02-29",
    "1900-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "today"
  ]) {
    assert.throws(
      () => validateDate(invalid),
      /expected a real date in YYYY-MM-DD format/,
      `expected "${invalid}" to be rejected`
    );
  }
});

test("validateNewDelivery returns the normalized delivery without mutating data", () => {
  const data = createSampleData();
  const original = structuredClone(data);

  assert.deepEqual(
    validateNewDelivery(data, {
      studentId: 1,
      practiceId: 2,
      date: "2026-11-20",
      extra: "ignored"
    }),
    { studentId: 1, practiceId: 2, date: "2026-11-20" }
  );
  assert.deepEqual(data, original);
});

test("addDelivery appends a valid delivery to deliveries", () => {
  const data = createSampleData();

  const delivery = addDelivery(data, {
    studentId: 1,
    practiceId: 2,
    date: "2026-11-20"
  });

  assert.deepEqual(delivery, {
    studentId: 1,
    practiceId: 2,
    date: "2026-11-20"
  });
  assert.equal(data.deliveries.length, 4);
  assert.deepEqual(data.deliveries.at(-1), delivery);
});

test("addDelivery rejects unknown student, unknown practice, invalid date and duplicate", () => {
  const cases = [
    {
      input: { studentId: 99, practiceId: 1, date: "2026-10-15" },
      expected: /Student with id 99 does not exist/
    },
    {
      input: { studentId: 1, practiceId: 99, date: "2026-10-15" },
      expected: /Practice with id 99 does not exist/
    },
    {
      input: { studentId: 1, practiceId: 2, date: "2026-02-30" },
      expected: /Invalid date "2026-02-30"/
    },
    {
      input: { studentId: 1, practiceId: 2, date: "20-11-2026" },
      expected: /Invalid date "20-11-2026"/
    },
    {
      input: { studentId: 1, practiceId: 1, date: "2026-10-20" },
      expected: /has already delivered practice 1/
    }
  ];

  for (const { input, expected } of cases) {
    const data = createSampleData();
    const original = structuredClone(data);

    assert.throws(() => addDelivery(data, input), expected);
    assert.deepEqual(data, original);
  }
});

test("removeDelivery removes an existing delivery and returns it", () => {
  const data = createSampleData();

  const removed = removeDelivery(data, { studentId: 2, practiceId: 1 });

  assert.deepEqual(removed, {
    studentId: 2,
    practiceId: 1,
    date: "2026-10-15"
  });
  assert.equal(data.deliveries.length, 2);
  assert.equal(
    data.deliveries.some(
      (delivery) => delivery.studentId === 2 && delivery.practiceId === 1
    ),
    false
  );
});

test("removeDelivery rejects a delivery that does not exist without changing data", () => {
  const data = createSampleData();
  const original = structuredClone(data);

  assert.throws(
    () => removeDelivery(data, { studentId: 1, practiceId: 3 }),
    /Delivery does not exist: student 1 has not delivered practice 3/
  );
  assert.deepEqual(data, original);

  assert.throws(
    () => removeDelivery(data, { studentId: 99, practiceId: 1 }),
    /Student with id 99 does not exist/
  );
  assert.deepEqual(data, original);

  assert.throws(
    () => removeDelivery(data, { studentId: 1, practiceId: 99 }),
    /Practice with id 99 does not exist/
  );
  assert.deepEqual(data, original);
});
