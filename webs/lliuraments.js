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

// "2026-03-05" becomes "05/03/2026"; empty or malformed values become "".
export function formatDate(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return "";
  }
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}
