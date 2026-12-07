// Pure logic shared by the page and the server: no DOM, no fetch, no
// filesystem. Plain objects in, plain values out.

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

// Marks one delivery for an empty (student, practice) pair. Returns
// { ok: true, data } with a new data object whose deliveries array also holds
// { studentId, practiceId, date }, or { ok: false, error } when the date is not
// a real "YYYY-MM-DD" day, an id does not exist or the pair is already marked.
// The input data and every object inside it stay untouched.
export function markDelivery(data, payload) {
  const practices = Array.isArray(data && data.practices) ? data.practices : [];
  const students = Array.isArray(data && data.students) ? data.students : [];
  const deliveries = Array.isArray(data && data.deliveries) ? data.deliveries : [];
  const studentId = payload && payload.studentId;
  const practiceId = payload && payload.practiceId;
  const date = payload && payload.date;

  if (isoDateToUtc(date) === null) {
    return { ok: false, error: "Invalid date" };
  }
  if (!students.some((student) => student && student.id === studentId)) {
    return { ok: false, error: "Unknown student" };
  }
  if (!practices.some((practice) => practice && practice.id === practiceId)) {
    return { ok: false, error: "Unknown practice" };
  }
  if (
    deliveries.some(
      (delivery) =>
        delivery && delivery.studentId === studentId && delivery.practiceId === practiceId,
    )
  ) {
    return { ok: false, error: "Delivery already marked" };
  }

  return {
    ok: true,
    data: {
      ...data,
      practices,
      students,
      deliveries: [...deliveries, { studentId, practiceId, date }],
    },
  };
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
