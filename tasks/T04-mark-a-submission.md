# T04 · Mark a submission from an empty cell

Depends on: T01 (done), T02 (done), T03 (ready)

## Goal

Let the teacher mark a submission from the matrix: clicking an empty cell opens a date
picker defaulted to today, and confirming stores the date, locks the cell, and updates
every total and percentage in the table.

## Context

T01 renders the read-only matrix from `GET /api/data`; T02 added the per-student
"Resum" column and `studentTotals`; T03 added the `tfoot` progress row and the pure
helpers `practiceProgress`, `daysLeft`, `formatPercentage` and `formatDaysLeft`.
`webs/lliuraments.js` already exports `statusOf`, `formatDate`, `studentTotals`,
`practiceProgress`, `daysLeft`, `formatPercentage` and `formatDaysLeft`. This task adds
the first write path: the `POST /api/deliveries` route in `server.js` and the pure
mutation `markDelivery` in `webs/lliuraments.js`, plus the date picker that calls
them. `server.js` stays transport only: it parses the body and delegates the decision
to `markDelivery`.

## Do not

- Do not implement undoing a mark (clicking a filled cell, the undo button, its
  confirmation or `DELETE /api/deliveries/:studentId/:practiceId`): that is T05.
- Do not add, rename or delete students or practices, and do not add any route for
  them: that is T06.
- Do not compute the status, the lock or the totals in `server.js` or in
  `webs/main.js`; the rules live in `webs/lliuraments.js` and the page only renders.
- Do not change the `GET /api/data` contract, the loading, failure and empty
  messages of T01, or the "Resum" and "Progrés" content of T02 and T03.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

- Server: `server.js` answers `POST /api/deliveries`, with body `{ "studentId": n, "practiceId": n, "date": "YYYY-MM-DD" }`, with `200` and the full snapshot `{ "practices", "students", "deliveries" }` including the new delivery. An unknown `studentId` or `practiceId` answers `404` with `{ "error": "..." }`; an already marked pair answers `409` with `{ "error": "..." }`; a missing or malformed `date` (anything not `YYYY-MM-DD`, e.g. `"2026-13-45"`), a missing `studentId` or `practiceId`, an unparseable body and a body over 100 kB answer `400` with `{ "error": "..." }`. Every `400`, `404` and `409` answer leaves the data file byte-for-byte unchanged. `GET /api/data` and the static files are unchanged, and an unknown `/api/...` route still answers `404` and a wrong method `405`.
- Logic: `webs/lliuraments.js` exports `markDelivery(data, payload)` — `payload` being `{ studentId, practiceId, date }` — returning `{ ok: true, data }` with a new `deliveries` array containing `{ studentId, practiceId, date }` and a `deliveries` entry that was already there for the same pair left untouched, or `{ ok: false, error }` when `date` is not a valid `YYYY-MM-DD` date, when `studentId` or `practiceId` is not an existing id, or when that pair already has a delivery. It never mutates `data` or any object inside it, and it never returns a `status`: the page keeps deriving `delivered` / `late` / `pending` from `statusOf`.
- Page: in `webs/index.html` an empty cell is a button whose accessible name is the student name, the practice title and the text "Pendent". Activating it opens a modal `dialog` titled "Data de lliurament" containing a date input defaulted to today's date, a button "Desa" and a button "Cancel·la". "Cancel·la" and the Escape key close the dialog without any request; "Desa" sends `POST /api/deliveries` and, on success, re-renders the whole matrix from the returned snapshot, so the cell shows the badge "Lliurat" or "Tard" with the date as `DD/MM/AAAA` and the "Resum" and "Progrés" figures update in the same render. A filled cell is not a button and offers no way to edit or clear the date (that is T05). On `400`, `404`, `409` or a network failure the page shows the message "No s'ha pogut desar el lliurament." and keeps the previous matrix.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `markDelivery` on an empty pair (a new delivery is stored and the input `data` object is not mutated), on an occupied pair (`{ ok: false, error }`), with an unknown `studentId` or `practiceId` (`{ ok: false, error }`), and with a malformed date such as `"2026-13-45"` (`{ ok: false, error }`). `tests/api.test.mjs` covers the happy path `POST /api/deliveries` (`200`, full snapshot, and the delivery present in the temporary data file on disk), `404` for an unknown `studentId` and for an unknown `practiceId`, `409` for an already marked pair, `400` for an empty body and for `"2026-13-45"`, and the race check: two concurrent `POST /api/deliveries` for the same pair where exactly one is stored and the other answers `409`. No test modifies `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the `markDelivery` cases listed in the
  acceptance criteria: an empty pair (new delivery stored, input not mutated), an
  occupied pair, an unknown `studentId` or `practiceId`, and a malformed date.
- In `tests/api.test.mjs`, add against a temporary copy of the data: the happy path
  `POST /api/deliveries` asserting `200`, the full snapshot and the new delivery in
  the file on disk; `404` for an unknown `studentId` and for an unknown `practiceId`;
  `409` for an already marked pair; `400` for an empty body and for `"2026-13-45"`;
  and the race check firing two concurrent `POST /api/deliveries` for the same pair
  and asserting exactly one is stored.
