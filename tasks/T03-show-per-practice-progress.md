# T03 · Show per-practice progress in the table footer

Depends on: T01 (done)

## Goal

Add a `tfoot` row to the matrix so that, under each practice column, the teacher sees
how many students handed it in, the percentage of the class, and how many days
remain until the deadline (or how late it is), with overdue cells marked in red.

## Context

T01 already renders the matrix and serves `GET /api/data`; `webs/lliuraments.js`
already exports `statusOf` and `formatDate`. This task adds the pure helpers
`practiceProgress`, `daysLeft`, `formatPercentage` and `formatDaysLeft`, and a footer
row that renders them. Dates are `YYYY-MM-DD` strings; `today` is passed into
`daysLeft` rather than read from the clock inside the function.

## Do not

- Do not add or change any server endpoint and do not accept a request body; the
  `GET /api/data` contract and its `404`/`405`/`500` behaviour are unchanged.
- Do not compute progress, percentages or days left in `server.js` or in
  `webs/main.js`; they belong in the pure `webs/lliuraments.js`.
- Do not add buttons, forms or any editing affordance, and do not change the
  loading, failure and empty messages.
- Do not implement T02's per-student totals column here.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

- Server: this task adds no endpoint and no request body. `GET /api/data` still answers `200` with the same `{ "practices", "students", "deliveries" }` snapshot, read from `dataFile` on every request. Because nothing new is accepted there is no new `400` or `404` case; the existing contract is unchanged: an unknown `/api/...` route answers `404` with `{ "error": "..." }`, a wrong method on `/api/data` answers `405`, and an unreadable or malformed data file answers `500`.
- Logic: `webs/lliuraments.js` exports `practiceProgress(data, practiceId)` returning `{ handedIn, total, percentage }`, where `handedIn` is the number of deliveries for that practice, `total` is `data.students.length`, and `percentage` is `0` when `total` is `0`, otherwise `handedIn / total * 100` rounded to one decimal (for example `66.7`). It also exports `daysLeft(dueDate, today)` returning the whole number of days from `today` to `dueDate` with both dates as `YYYY-MM-DD` (positive when the deadline is in the future, `0` on the deadline, negative when it has passed, and `null` for a malformed date without throwing), `formatPercentage(percentage)` returning `"0 %"`, `"100 %"` or `"66,7 %"`, and `formatDaysLeft(days)` returning exactly `"Queden N dies"` for `days > 1`, `"Queda 1 dia"` for `1`, `"Venç avui"` for `0`, `"Retardada N dies"` for `days < -1` and `"Retardada 1 dia"` for `-1`.
- Page: the table in `webs/index.html` gains a `tfoot` row whose first cell is a `th scope="row"` reading "Progrés", followed by one cell under each practice. Each practice footer cell reads the exact pattern `"Lliurades: 2/3 · 66,7 % · Queden 12 dies"`, built from `practiceProgress`, `formatPercentage` and `formatDaysLeft`; an overdue practice reads `"Retardada N dies"` and its cell carries the CSS class `overdue` for red text, so the state is still readable as text. The footer cell under "Resum" is empty, no new button or form appears, and the loading, failure and empty messages of T01 still show in the same cases.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `practiceProgress` for 0 %, 100 %, the non-round `2/3` case (`66.7`) and zero students, covers `daysLeft` for a future date, the deadline itself and an overdue date, and covers `formatPercentage` and `formatDaysLeft` for singular, plural, today and overdue. `tests/api.test.mjs` keeps passing and still asserts `GET /api/data` returns the full snapshot and does not modify `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the cases listed in the acceptance criteria:
  `practiceProgress` at 0 %, 100 %, `2/3 → 66.7` and with zero students;
  `daysLeft` for a future date, the deadline itself and an overdue date; and
  `formatPercentage` / `formatDaysLeft` for the singular, plural, today and overdue
  wordings.
- `tests/api.test.mjs` stays untouched in intent: it must keep asserting that
  `GET /api/data` returns the full snapshot and that no test writes
  `data/lliuraments.json`.
