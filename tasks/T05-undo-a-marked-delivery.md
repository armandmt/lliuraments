# T05 · Undo a marked delivery

Depends on: T04 (ready)

## Goal

Free a locked cell again: clicking a filled cell offers an undo that asks for
confirmation first; confirming clears the cell back to pending, cancelling changes
nothing, and either way the table and the data file stay in agreement.

## Context

T04 made an empty cell a button that opens the date picker, added `POST /api/deliveries`
and the pure `markDelivery`, and locked a filled cell against editing. This task adds
the only way to clear a mark: the `DELETE /api/deliveries/:studentId/:practiceId`
route in `server.js` and the pure mutation `undoDelivery` in `webs/lliuraments.js`,
plus the confirmation dialog that calls them. The undo is destructive, so it is
confirmed in the UI before the request is sent, exactly as the plan requires.

## Do not

- Do not change how a mark is created: the date picker of T04, `POST /api/deliveries`
  and `markDelivery` keep their behaviour, and a filled cell never reopens the date
  picker.
- Do not add, rename or delete students or practices, and do not add any route for
  them: that is T06.
- Do not compute the undo or the resulting totals in `server.js` or in `webs/main.js`;
  the rule lives in `undoDelivery` in `webs/lliuraments.js` and the page only renders.
- Do not change the `GET /api/data` contract, the `POST /api/deliveries` contract, or
  the loading, failure and empty messages of T01 and T04.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

- Server: this task adds exactly one route, `DELETE /api/deliveries/:studentId/:practiceId`, which carries no request body. It answers `200` with the full snapshot `{ "practices", "students", "deliveries" }` with that delivery removed, and `404` with `{ "error": "..." }` when nothing is marked at that pair — including when `studentId` or `practiceId` does not exist — because there is nothing to undo there. A `GET` (or any method other than `DELETE`) on that path answers `405`. A `404` leaves the data file byte-for-byte unchanged; `GET /api/data`, `POST /api/deliveries` and the static files are unchanged.
- Logic: `webs/lliuraments.js` exports `undoDelivery(data, payload)` — `payload` being `{ studentId, practiceId }` — returning `{ ok: true, data }` with a new `deliveries` array that no longer contains the entry for that pair, or `{ ok: false, error }` when no delivery is marked at that pair, which also covers an unknown `studentId` or `practiceId`. It never mutates `data` or any object inside it, and it never touches the other deliveries.
- Page: a cell with a delivery is a button whose accessible name is the student name, the practice title and the text "Lliurat" or "Tard" with the date. Activating it opens a modal `dialog` titled "Lliurament" that states the student name, the practice title and the delivery date as `DD/MM/AAAA`, and contains a button "Esborra el lliurament", a button "Cancel·la" and a button "Tanca". "Cancel·la", "Tanca" and the Escape key close the dialog without any request and change nothing. "Esborra el lliurament" sends `DELETE /api/deliveries/:studentId/:practiceId` and, on success, re-renders the whole matrix from the returned snapshot, so the cell shows the badge "Pendent" and the "Resum" and "Progrés" figures update in the same render. On `404` or a network failure the page shows the message "No s'ha pogut desfer el lliurament." and keeps the previous matrix.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `undoDelivery` on a marked pair (the delivery is removed, the input `data` object is not mutated and the other deliveries stay) and on an empty pair, including an unknown `studentId` or `practiceId` (`{ ok: false, error }`). `tests/api.test.mjs` covers the happy path `DELETE /api/deliveries/:studentId/:practiceId` (`200`, full snapshot, and the delivery gone from the temporary data file on disk), `404` with `{ "error": "..." }` for a pair with nothing marked and for an unknown id, and `405` for a `GET` on that path. No test modifies `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the `undoDelivery` cases listed in the
  acceptance criteria: a marked pair (delivery removed, input not mutated, other
  deliveries untouched) and an empty pair, including unknown ids, answering
  `{ ok: false, error }`.
- In `tests/api.test.mjs`, add against a temporary copy of the data: the happy path
  `DELETE /api/deliveries/:studentId/:practiceId` asserting `200`, the full snapshot
  and the delivery gone from the file on disk; `404` with an `error` object for a
  pair with nothing marked and for an unknown id; and `405` for a `GET` on that path.
