# T02 · Show per-student delivery totals

Depends on: T01 (done)

## Goal

Give every student row a rightmost "Resum" column that shows, on one line, how many
practices that student has handed in out of the total, plus the delivered, late and
pending counts, so the teacher can read each student's scoreline without counting
cells.

## Context

T01 already serves `GET /api/data` and renders the read-only matrix from
`webs/index.html`, with one row per student and one column per practice. The pure
logic lives in `webs/lliuraments.js` and already exports `statusOf(delivery, practice)`.
This task adds one pure aggregate, `studentTotals(data, studentId)`, and one column
that renders it. The matrix, the loading/failure/empty messages and the data
contract stay as they are.

## Do not

- Do not add or change any server endpoint and do not accept a request body; the
  `GET /api/data` contract and its `404`/`405`/`500` behaviour are unchanged.
- Do not compute totals in `server.js` or in `webs/main.js`; the counting belongs in
  the pure `webs/lliuraments.js`.
- Do not add buttons, forms or any editing affordance, and do not change the
  loading, failure and empty messages.
- Do not implement T03's footer, percentages or days-left logic here.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

- Server: this task adds no endpoint and no request body. `GET /api/data` still answers `200` with the same `{ "practices", "students", "deliveries" }` snapshot, read from `dataFile` on every request. Because nothing new is accepted there is no new `400` or `404` case; the existing contract is unchanged: an unknown `/api/...` route answers `404` with `{ "error": "..." }`, a wrong method on `/api/data` answers `405`, and an unreadable or malformed data file answers `500`.
- Logic: `webs/lliuraments.js` exports `studentTotals(data, studentId)` returning `{ delivered, late, pending, total, handedIn }`; `delivered`, `late` and `pending` count that student's practices whose `statusOf` is `"delivered"`, `"late"` and `"pending"`, `total` equals `data.practices.length`, and `handedIn` equals `delivered + late`. `delivered + late + pending` always equals `total`, and a student with no deliveries returns `{ delivered: 0, late: 0, pending: total, total: total, handedIn: 0 }`.
- Page: the matrix in `webs/index.html` gains one rightmost column whose `th scope="col"` reads "Resum". Each student row shows there, on one line, the exact pattern `"2/3 · Lliurats: 1 · Tards: 1 · Pendents: 1"`: the first number is `handedIn`, the second is `total`, and the labels are exactly "Lliurats", "Tards" and "Pendents". No new button or form appears, and the loading, failure and empty messages of T01 still show in the same cases.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `studentTotals` for a student with no deliveries, for a mixed fixture where `delivered + late + pending` equals the practice count, and for a fixture with only late deliveries where `handedIn` equals the late count. `tests/api.test.mjs` keeps passing and still asserts `GET /api/data` returns the full snapshot and does not modify `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the `studentTotals` cases listed in the
  acceptance criteria: no deliveries (all-zero with `pending === total`), a mixed
  fixture where `delivered + late + pending === total`, and an all-late fixture where
  `handedIn === late`.
- `tests/api.test.mjs` stays untouched in intent: it must keep asserting that
  `GET /api/data` returns the full snapshot and that no test writes
  `data/lliuraments.json`.
