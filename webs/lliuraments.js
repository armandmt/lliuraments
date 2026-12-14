// Pure logic shared by the page and the server: no DOM, no fetch, no
// filesystem. Plain objects in, plain values out.

// Legacy snapshots gain additive high-water metadata only on successful writes.
// IDs deleted before that metadata existed cannot be recovered.
function withCounters(data) {
  const idCounters = {};
  for (const key of ["students", "practices"]) {
    idCounters[key] = Math.max(0, data.idCounters?.[key] || 0,
      ...data[key].map((item) => item.id));
  }
  return { ...data, idCounters };
}

function validText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function changeMember(data, payload, collection, operation) {
  const student = collection === "students";
  const field = student ? "name" : "title";
  const item = data[collection].find((entry) => entry.id === payload?.id);
  if (operation !== "add" && !item) return { ok: false, error: "Unknown id" };
  if (operation !== "delete" && (!validText(payload?.[field]) ||
      (student ? payload.group !== undefined && typeof payload.group !== "string"
        : isoDateToUtc(payload.dueDate) === null))) {
    return { ok: false, error: "Invalid member payload" };
  }
  const next = withCounters(data); // Capture the maximum BEFORE deleting it.
  if (operation === "delete") {
    next[collection] = data[collection].filter((entry) => entry.id !== payload.id);
    const foreignKey = student ? "studentId" : "practiceId";
    next.deliveries = data.deliveries.filter((entry) => entry[foreignKey] !== payload.id);
  } else {
    const id = operation === "add" ? ++next.idCounters[collection] : item.id;
    const updated = { ...item, id, [field]: payload[field].trim(),
      ...(student ? { group: (payload.group || "").trim() } : { dueDate: payload.dueDate }) };
    next[collection] = operation === "add" ? [...data[collection], updated]
      : data[collection].map((entry) => entry.id === id ? updated : entry);
  }
  return { ok: true, data: next };
}

export const addStudent = (data, payload) => changeMember(data, payload, "students", "add");
export const renameStudent = (data, payload) => changeMember(data, payload, "students", "edit");
export const deleteStudent = (data, payload) => changeMember(data, payload, "students", "delete");
export const addPractice = (data, payload) => changeMember(data, payload, "practices", "add");
export const editPractice = (data, payload) => changeMember(data, payload, "practices", "edit");
export const deletePractice = (data, payload) => changeMember(data, payload, "practices", "delete");

export function deletionCount(data, collection, id) {
  const key = collection === "students" ? "studentId" : "practiceId";
  return data.deliveries.filter((delivery) => delivery[key] === id).length;
}

export function undoDelivery(data, payload) {
  const { studentId, practiceId } = payload || {};
  if (!data.students.some((student) => student.id === studentId) ||
      !data.practices.some((practice) => practice.id === practiceId) ||
      !data.deliveries.some((delivery) =>
        delivery.studentId === studentId && delivery.practiceId === practiceId)) {
    return { ok: false, error: "No delivery marked at this pair" };
  }
  return {
    ok: true,
    data: { ...withCounters(data), deliveries: data.deliveries.filter((delivery) =>
      delivery.studentId !== studentId || delivery.practiceId !== practiceId) },
  };
}

export function markDelivery(data, payload) {
  if (
    !payload || typeof payload !== "object" || Array.isArray(payload) ||
    !Number.isInteger(payload.studentId) || !Number.isInteger(payload.practiceId) ||
    isoDateToUtc(payload.date) === null
  ) {
    return { ok: false, error: "Invalid delivery payload" };
  }
  const { studentId, practiceId, date } = payload;
  if (
    !data.students.some((student) => student.id === studentId) ||
    !data.practices.some((practice) => practice.id === practiceId)
  ) {
    return { ok: false, error: "Unknown student or practice" };
  }
  if (data.deliveries.some((delivery) =>
    delivery.studentId === studentId && delivery.practiceId === practiceId)) {
    return { ok: false, error: "Delivery already marked" };
  }
  return {
    ok: true,
    data: { ...withCounters(data), deliveries: [...data.deliveries, { studentId, practiceId, date }] },
  };
}

// Status of one delivery against its practice. A missing delivery is
// "pending"; a delivery on or before the due date (or when the practice has
// no due date) is "delivered"; a later one is "late". Dates are compared as
// plain "YYYY-MM-DD" strings, which sorts correctly.
export function statusOf(delivery, practice) {
  if (delivery === null || delivery === undefined) return "pending";
  const dueDate = practice && practice.dueDate;
  if (!dueDate) return "delivered";
  return delivery.date > dueDate ? "late" : "delivered";
}

// Counts of one student's practices by status, plus the total and how many
// were handed in at all. delivered + late + pending always equals total.
export function studentTotals(data, studentId) {
  const practices = Array.isArray(data && data.practices) ? data.practices : [];
  const deliveries = Array.isArray(data && data.deliveries) ? data.deliveries : [];

  const byPractice = new Map();
  for (const delivery of deliveries) {
    if (delivery && delivery.studentId === studentId) {
      byPractice.set(delivery.practiceId, delivery);
    }
  }

  let delivered = 0;
  let late = 0;
  let pending = 0;
  for (const practice of practices) {
    const status = statusOf(byPractice.get(practice.id), practice);
    if (status === "delivered") delivered += 1;
    else if (status === "late") late += 1;
    else pending += 1;
  }

  return {
    delivered,
    late,
    pending,
    total: practices.length,
    handedIn: delivered + late,
  };
}

// How many students handed in one practice, and what share of the class that
// is. handedIn counts the deliveries for that practice, total is the number of
// students, and percentage is 0 when there are no students, otherwise rounded
// to one decimal (2 of 3 becomes 66.7).
export function practiceProgress(data, practiceId) {
  const students = Array.isArray(data && data.students) ? data.students : [];
  const deliveries = Array.isArray(data && data.deliveries) ? data.deliveries : [];
  const handedIn = deliveries.filter(
    (delivery) => delivery && delivery.practiceId === practiceId,
  ).length;
  const total = students.length;
  const percentage = total === 0 ? 0 : Math.round((handedIn / total) * 1000) / 10;
  return { handedIn, total, percentage };
}

// Lowercase, accent-free form of a name or a query, so "Dídac" matches "didac"
// and "Solé" matches "sole". NFD splits a letter from its diacritic and the
// Diacritic category removes the mark, which leaves the base letter.
function searchKey(text) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

// Students whose name contains the query, ignoring case and accents, in the
// snapshot order. A blank or missing query keeps every student; a query that
// matches nobody gives an empty array. Only the name is matched, never the
// group or the id, and the snapshot is never modified.
export function filterStudents(data, query) {
  const students = Array.isArray(data && data.students) ? data.students : [];
  const key = typeof query === "string" ? searchKey(query.trim()) : "";
  if (!key) return [...students];
  return students.filter((student) =>
    typeof student?.name === "string" && searchKey(student.name).includes(key));
}

// Whole days from today to the due date; both are "YYYY-MM-DD". Positive when
// the deadline is in the future, 0 on the deadline and negative once it has
// passed. A malformed date gives null instead of throwing.
export function daysLeft(dueDate, today) {
  const due = isoDateToUtc(dueDate);
  const from = isoDateToUtc(today);
  if (due === null || from === null) return null;
  return Math.round((due - from) / 86400000);
}

// Milliseconds since the epoch at UTC midnight, or null for a date that is not
// a real "YYYY-MM-DD" day (wrong format, impossible day like 2026-02-31).
function isoDateToUtc(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const time = Date.UTC(year, month - 1, day);
  if (Number.isNaN(time)) return null;
  const date = new Date(time);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return time;
}

// "66.7" becomes "66,7 %"; whole values keep no decimals ("0 %", "100 %").
export function formatPercentage(percentage) {
  const value =
    typeof percentage === "number" && Number.isFinite(percentage) ? percentage : 0;
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace(".", ",");
  return `${text} %`;
}

// Catalan wording for daysLeft: "Queden 12 dies", "Queda 1 dia", "Venç avui",
// "Retardada 1 dia" or "Retardada 5 dies". Anything that is not a number (for
// example a missing due date) gives "".
export function formatDaysLeft(days) {
  if (typeof days !== "number" || !Number.isFinite(days)) return "";
  const whole = Math.trunc(days);
  if (whole > 0) return whole === 1 ? "Queda 1 dia" : `Queden ${whole} dies`;
  if (whole === 0) return "Venç avui";
  return whole === -1 ? "Retardada 1 dia" : `Retardada ${-whole} dies`;
}

// "2026-03-05" becomes "05/03/2026"; empty or malformed values become "".
export function formatDate(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return "";
  }
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}
