# T06 · Manage the class: add, rename and delete students and practices

Depends on: T04 (ready), T05 (ready)

## Goal

Give the teacher the class list and the practice list: add, rename and delete students
and practices from the interface, with deletes warning how many marks will be lost
before they happen, so new rows and columns appear in the matrix the moment they are
added and deleted rows and columns take their marks with them.

## Context

T04 added the date picker, `POST /api/deliveries` and `markDelivery`; T05 added the
undo dialog, `DELETE /api/deliveries/:studentId/:practiceId` and `undoDelivery`. This
task completes the API table of the plan with the six remaining routes — add, edit and
delete for students, and add, edit and delete for practices — and their pure
mutations, which follow the same `{ ok, data | error }` shape as `markDelivery` and
`undoDelivery`. Deleting a student or a practice also removes its deliveries, so the
page must warn with the exact number of marks that will be lost before sending the
request. IDs use persistent high-water counters, not the current maximum alone:
`nextId(collection) = max(idCounters[collection], currentMaxId(collection), 0) + 1`.
The optional top-level `idCounters: { students, practices }` records the last issued
ID per collection. A successful mutation initializes both floors from existing IDs
before changing or deleting anything, increments the relevant counter on add, and
never decreases either counter. All later writes, including delivery writes, preserve
these floors atomically with the snapshot, including across delete-all and restarts.
Legacy snapshots remain readable unchanged: GET and errors do not migrate or write.
The three existing arrays remain intact; metadata is additive only on successful
mutations. Deleted IDs from before counters existed cannot be recovered; non-reuse
is guaranteed from the first successful counter-aware mutation onward.

## Do not

- Do not change how a delivery is marked or undone: the date picker, the undo dialog
  and the routes `/api/deliveries` and `/api/deliveries/:studentId/:practiceId` keep
  their behaviour from T04 and T05.
- Do not compute the rename, delete or cascade rules in `server.js` or in
  `webs/main.js`; they live in the pure `webs/lliuraments.js` and the page only
  renders.
- Do not change the `GET /api/data` contract or the loading, failure and empty
  messages of T01, including "Encara no hi ha cap alumne o cap pràctica.", which
  still shows when a delete empties the class or the practice list.
- Do not add grouping or filters by `group`, history, export, or any dependency.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

Snapshot notation below retains all three existing arrays; successful mutations
also return the additive `idCounters` metadata specified in Context. Legacy GET
snapshots remain unchanged, without metadata until a successful mutation.

- Server: six JSON routes, each answering `200` with the full snapshot `{ "practices", "students", "deliveries" }` on success and `{ "error": "..." }` on failure. `POST /api/students` with body `{ "name", "group" }` answers `400` on a blank or missing `name`. `PUT /api/students/:id` with body `{ "name", "group" }` answers `404` on an unknown `id` and `400` on a blank `name`. `DELETE /api/students/:id` with no body answers `404` on an unknown `id`, and on success removes the student and its deliveries from the snapshot. `POST /api/practices` with body `{ "title", "dueDate" }` answers `400` on a blank `title` or a `dueDate` that is not a valid `YYYY-MM-DD` date. `PUT /api/practices/:id` with body `{ "title", "dueDate" }` answers `404` on an unknown `id` and `400` on a blank `title` or an invalid `dueDate`. `DELETE /api/practices/:id` with no body answers `404` on an unknown `id`, and on success removes the practice and its deliveries. Every `400` and `404` leaves the data file byte-for-byte unchanged, and an unknown `/api/...` route still answers `404` and a wrong method `405`.
- Logic: `webs/lliuraments.js` exports six pure mutations, each `(data, payload)` returning `{ ok: true, data }` or `{ ok: false, error }` without mutating `data` or any object inside it: `addStudent(data, { name, group })` and `renameStudent(data, { id, name, group })`, which reject a blank `name`; additions allocate IDs with `nextId(collection) = max(idCounters[collection], currentMaxId(collection), 0) + 1`, preserving and initializing both high-water counters before every successful mutation as specified in Context, never reusing an ID deleted after initialization; `deleteStudent(data, { id })`, which returns `{ ok: false, error }` for an unknown `id` and otherwise removes the student **and every delivery with that `studentId`**, leaving zero orphans; `addPractice(data, { title, dueDate })` and `editPractice(data, { id, title, dueDate })`, which reject a blank `title` and a `dueDate` that is not a valid `YYYY-MM-DD` date; and `deletePractice(data, { id })`, which returns `{ ok: false, error }` for an unknown `id` and otherwise removes the practice **and every delivery with that `practiceId`**, leaving zero orphans.
- Page: a new `section` titled "Gestió de la classe" holds two forms: "Nou alumne" with the labels "Nom" and "Grup" and the submit button "Afegeix l'alumne", and "Nova pràctica" with the labels "Títol" and "Data límit" and the submit button "Afegeix la pràctica". Submitting sends the matching `POST`, and on `200` the matrix re-renders from the returned snapshot, so the new row or column appears without a reload; on `400` nothing is sent or added and the form stays usable. Each student row header and each practice column header carries a rename button ("Reanomena l'alumne" and "Edita la pràctica") that opens a dialog with the current values, a button "Desa" and a button "Cancel·la", and a delete button ("Esborra l'alumne" and "Esborra la pràctica") that opens a confirmation dialog naming exactly how many marks will be lost, with the text "Perdràs N lliuraments." when that number is above zero, the text "Aquesta acció no es pot desfer.", a button "Esborra" and a button "Cancel·la". Cancelling sends nothing; confirming sends the `DELETE` and, on `200`, re-renders the matrix from the returned snapshot, so the row or column disappears and its marks are gone from every "Resum" and "Progrés" figure. On `400` or `404` or a network failure the page shows the message "No s'ha pogut fer el canvi." and keeps the previous matrix.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `addStudent` and `addPractice` allocating `max(persisted counter, current max, 0) + 1` and never reusing an ID deleted after counter initialization (including highest-ID deletion, delete-all, legacy migration and serialized restarts), `deleteStudent` and `deletePractice` leaving zero orphan deliveries, and the blank-name and invalid-date rejections of `addStudent`, `renameStudent`, `addPractice` and `editPractice` answering `{ ok: false, error }` without mutating the input. `tests/api.test.mjs` covers, against a temporary copy of the data, the happy path of each of the six routes (`200`, full snapshot with additive counters, and the change present in the file on disk), `404` with `{ "error": "..." }` for `PUT /api/students/:id`, `PUT /api/practices/:id` and `DELETE /api/practices/:id` with an unknown id, and `400` with `{ "error": "..." }` for a blank name, a blank title and the date `"2026-13-45"`, each leaving the temporary file unchanged. API tests also cover counter persistence across highest-ID/delete-all/restart, legacy GET/error byte integrity and subsequent delivery writes. No test modifies `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the cases listed in the acceptance criteria:
  `addStudent` / `addPractice` allocating `max(persisted counter, current max, 0) + 1`
  and never reusing a deleted id after counter initialization (including deleting
  the highest ID, deleting all, legacy initialization and serialized restarts);
  `deleteStudent` and `deletePractice` leaving zero orphan deliveries; and the
  blank-name and invalid-date rejections answering `{ ok: false, error }`.
- In `tests/api.test.mjs`, add against a temporary copy of the data: the happy path
  of each of the six routes asserting `200`, the full snapshot and the change in the
  file on disk; `404` with an `error` object for `PUT /api/students/:id`,
  `PUT /api/practices/:id` and `DELETE /api/practices/:id` with an unknown id; and
  `400` with an `error` object for a blank name, a blank title and `"2026-13-45"`,
  each asserting the temporary file is unchanged.
