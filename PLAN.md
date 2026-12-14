# Lliuraments — Build Plan

## 1. Objective

A single-user web app for one teacher to track project submissions across a class. The whole tool is one screen: a matrix with one row per student and one column per practice. Each cell answers one question — *has this student handed this project in, and if so, on time, late, or not at all?* The teacher marks a submission by picking a date; the moment it is marked it is locked, and the only way to clear it is an explicit undo button that asks for confirmation. The teacher can also add, rename and delete students and practices. Every number in the interface must be derivable from the data on disk — no hidden state, no cached aggregates that can drift.

Non-goals: authentication, multi-user editing, history/audit trail, export to CSV/Excel, printing.

## 2. Folder structure

```
lliuraments/
├── server.js                 # entry point: node:http, node:fs, node:path only
├── package.json              # "type": "module", scripts: start / test
├── data/
│   └── lliuraments.json      # the teacher's data
├── webs/                     # everything the browser loads
│   ├── index.html
│   ├── styles.css
│   ├── main.js               # DOM + fetch glue only, no business rules
│   └── lliuraments.js        # pure logic, shared by the page and the server
└── tests/
    ├── lliuraments.test.mjs  # pure logic: dates, status, totals, mutations
    └── api.test.mjs          # createServer on port 0 against a temp data copy
```

**Layout note (updated while building T01):** the whole web lives in `webs/` —
`index.html`, `styles.css`, `main.js` (DOM + fetch glue) and `lliuraments.js`
(pure logic, imported unchanged by the page, the server and the tests). Nothing
is served from the repository root: `/`, `/styles.css`, `/main.js` and
`/lliuraments.js` all resolve inside `webs/`, and any path that would escape
`webs/` is answered with `404`.

**Why this shape**

- **ES modules everywhere, `"type": "module"` in `package.json`.** `webs/lliuraments.js` must be importable *unchanged* by both `node --test` and the browser's `<script type="module">`. That is what makes "logic separated from page and server, testable with nothing installed" true rather than aspirational.
- **`webs/lliuraments.js` is pure**: no `node:fs`, no `node:http`, no `document`, no `fetch`. It takes plain objects and returns plain objects. `server.js` is transport only (parse URL, read body, write JSON, set status); `webs/main.js` is wiring only.
- **`tests/` sits at the root**, not inside `webs/`, so `webs/` stays exactly "what the browser downloads" and can be served by a static handler without a whitelist hack. Tests use `node:test` and `node:assert`.
- **`data/` is outside `webs/`** so nothing under the web root is writable through the server.
- **No `node_modules`, no lockfile, no bundler, no framework.** `package.json` exists only to provide `npm start` and `npm test`.

**Housekeeping to do alongside the first feature** (unrelated to the app, but it is broken today): rename `,gitignore` → `.gitignore` and fix the last pattern to `.DS_Store`. Decide there whether `data/lliuraments.json` is tracked (I'd track it — it is the teacher's working data and the repo is private) or ignored.

## 3. Data model

Single file, `data/lliuraments.json`, three top-level arrays, integer ids, `YYYY-MM-DD` dates throughout:

```json
{
  "practices": [
    { "id": 1, "title": "Xifres romanes", "dueDate": "2026-10-15" },
    { "id": 2, "title": "Cadenes de text", "dueDate": "2026-11-20" }
  ],
  "students": [
    { "id": 1, "name": "Aitana Ferrer", "group": "2H" },
    { "id": 2, "name": "Biel Rovira", "group": "2H" }
  ],
  "deliveries": [
    { "studentId": 1, "practiceId": 1, "date": "2026-10-14" },
    { "studentId": 2, "practiceId": 1, "date": "2026-10-21" }
  ]
}
```

**Rules**

- **`deliveries` is a sparse set.** A row exists *only* when something was handed in. No row = pending. This is what keeps the table compact and makes the undo operation meaningful.
- **`(studentId, practiceId)` is a unique key.** It is the only composite key in the file, so it is the only place where a race can corrupt data (see §5).
- **`group` is a free-text label**, not a filter, in v1 — the class list is one group. It is stored from the start so the add-student form has a natural second field and grouping can be added later without a migration.
- **Status is computed, never stored.** `late` is derived at render time as `date > dueDate` (string comparison is safe on `YYYY-MM-DD`). Storing a `status` flag would let a practice's deadline change and leave stale `late` marks behind.
- **Id allocation:** `nextId(collection) = max(id) + 1`, starting at 1. Ids are never reused, so deleting the last student and adding a new one cannot resurrect its old deliveries.
- **Mutations are pure:** every write function takes `(data, payload)` and returns `{ ok: true, data }` or `{ ok: false, error }`. `server.js` never edits an object in place; it replaces the whole snapshot on success. That is what makes the logic testable without a server or a browser.

## 4. API

All JSON, all under `/api`, all UTF-8. `GET /` and `/styles.css`, `/main.js`, `/lliuraments.js` are served as static files from `webs/`; anything else under `/api` that does not match returns `404 { "error": "Not found" }`, and anything that matches but with the wrong method returns `405`.

| Method | Path | Purpose | Success | Failure |
|---|---|---|---|---|
| `GET` | `/api/data` | one snapshot: `practices`, `students`, `deliveries` | `200` | `500` on unreadable/corrupt file |
| `POST` | `/api/students` | add `{ name, group }` | `200` + full snapshot | `400` blank name |
| `PUT` | `/api/students/:id` | rename `{ name, group }` | `200` + snapshot | `404` unknown id, `400` blank name |
| `DELETE` | `/api/students/:id` | remove student **and** its deliveries | `200` + snapshot | `404` unknown id |
| `POST` | `/api/practices` | add `{ title, dueDate }` | `200` + snapshot | `400` blank title / bad date |
| `PUT` | `/api/practices/:id` | edit `{ title, dueDate }` | `200` + snapshot | `404` unknown id, `400` invalid |
| `DELETE` | `/api/practices/:id` | remove practice **and** its deliveries | `200` + snapshot | `404` unknown id |
| `POST` | `/api/deliveries` | mark `{ studentId, practiceId, date }` | `200` + snapshot | `404` unknown ids, `409` already marked |
| `DELETE` | `/api/deliveries/:studentId/:practiceId` | undo a mark | `200` + snapshot | `404` nothing marked there |

**Decisions worth stating before coding**

- **Every write returns the full snapshot**, not a bare `204`. The client re-renders the whole matrix from the response, so the table can never disagree with the file, and there is no invalidation logic to get wrong.
- **`server.js` exports `createServer(dataFile)`**, which returns the server without listening; it listens only when run directly, on `PORT` or `3000`, so `tests/api.test.mjs` can start it on port `0` against a temporary copy.
- **The data file is read on every request and written atomically**: a temporary file first, then a rename, with no copy kept in memory. Bodies over 100 kB are rejected.
- **`POST /api/deliveries` rejects an existing pair with `409`.** "Once marked it is locked" is enforced on the server, not just by hiding the button in the UI.
- **Deletes are destructive and confirmed in the UI, not cascaded silently.** Deleting a practice removes its deliveries; the client shows the count that will be lost before sending.
- **Writes are serialised through one promise chain** (`pending = pending.then(write)`) and the file is written with `fs.promises.writeFile` + `await` before the response is sent. Single user, but a double-click or a stale tab is enough to interleave two read-modify-writes and lose one.
- **Port 3000**, overridable with `PORT`. `server.js` opens the browser after `listen` succeeds (`open` on macOS, `start` on Windows, `xdg-open` elsewhere), guarded so `npm start` twice does not spawn a second window.
- **The payload is already small** (a few hundred students × practices is tens of KB), which is exactly why the "return the whole snapshot" choice costs nothing.

## 5. Testing strategy

**Automated** — `npm test` runs `node --test`, no dependencies, no browser.

*`tests/lliuraments.test.mjs`* — the pure logic, with `node:test` and `node:assert`:
- `isLate(date, dueDate)` on the three cases: before, exactly on, and after the deadline (on-the-day is **not** late).
- `daysLeft(dueDate, today)` with `today` injected as an argument — never read from the clock inside the logic — covering future, today, and overdue.
- Malformed and empty date strings are rejected rather than throwing.
- `formatDate` renders a stored `AAAA-MM-DD` value as `DD/MM/AAAA`.

*The invariants, with a fixture built by hand:*
- `statusOf` returns `delivered` / `late` / `pending` correctly, including a delivery whose practice has no `dueDate`.
- `studentTotals` sums to the number of practices, and returns all-zero for a student with no deliveries.
- `practiceProgress` percentages: 0 %, 100 %, and a non-round case (`2/3 → 66.7 %`).
- `addStudent` / `addPractice` allocate `max + 1` and never reuse a deleted id.
- `deleteStudent` and `deletePractice` leave **zero** orphan deliveries behind — the main correctness risk in the whole app.
- `markDelivery` on an empty pair succeeds, on an occupied pair fails with `409`, and `undoDelivery` on an empty pair fails with `404`.
- `validate` rejects blank names/titles and non-`YYYY-MM-DD` dates.

*`tests/api.test.mjs`* — `createServer(dataFile)` on port `0` with a temporary copy of the data, `node:assert` and `fetch`:
- `GET /api/data` on a fresh temp file returns the three empty arrays instead of `500`.
- The full happy path against a temp `data/lliuraments.json`: add student → add practice → mark → undo, asserting the file on disk after each step.
- `404` for unknown ids, `405` on a wrong method, `400` on invalid bodies (`{}`, blank name, `"2026-13-45"`).
- **The race check:** fire two `POST /api/deliveries` for the same pair concurrently and assert exactly one is stored.
- `400` and `404` responses carry `{ "error": ... }` and leave the file unchanged, and a body over 100 kB is rejected with `400`.
- The suite never writes `data/lliuraments.json`: every test works on its temporary copy.
- Static serving: `/` and `/styles.css` return `200` with the right `Content-Type`; `/../server.js` and `/package.json` do **not** escape the web root.

**Checked by hand** (cannot be asserted, and should not be mocked)
- Visual QA at three widths — phone portrait (~390 px), tablet, desktop — plus horizontal scroll on a 20-practice group, with the student column and the totals column pinned.
- Keyboard-only operation: reach every cell, open the date picker with the keyboard, and escape out of it and out of the delete dialog without committing.
- Screen reader (VoiceOver): the status of every cell is announced as text, not colour; row and column totals are read as `th`/`scope` headers.
- Zoom to 200 % and 400 % text: no clipped content, no lost action.
- Real click-through of the undo confirmation — accepting clears the cell, cancelling leaves it untouched.
- Editing a practice's `dueDate` so that existing deliveries flip from on-time to late, and confirming the row totals and column percentages follow immediately.
- Reloading the page after every mutation, and restarting `npm start`, to confirm persistence and that no in-memory copy shadows the file.
- Colour-blind check (macOS Accessibility → Display → Filters → Deuteranopia/Protanopia) that the three states stay distinguishable.

## 6. The six features, in build order

1. **The teacher starts the app and sees the matrix, read-only** — `server.js` serves `webs/` and `GET /api/data`, reads `data/lliuraments.json`, and the browser renders one row per student and one column per practice, each cell showing delivered, late or pending; nothing is editable yet.
2. **The teacher sees each student's scoreline** — a totals block per row (and a compact `12/20` per cell) showing how many projects that student has delivered, how many late, and how many still pending.
3. **The teacher sees each practice's progress** — a footer per column with the percentage handed in and the days remaining until the deadline, turning red and reading "overdue by N days" once it has passed.
4. **The teacher marks a submission** — clicking an empty cell opens a date picker defaulted to today, and confirming stores the date, locks the cell, and updates every total and percentage in the table.
5. **The teacher undoes a mark** — clicking a locked cell offers an undo that asks for confirmation first; confirming frees the cell back to pending, cancelling changes nothing, and either way the table and the file stay in agreement.
6. **The teacher manages the class** — add, rename and delete students and practices from the interface, with the date picker refusing invalid dates, deleting a student or a practice warning how many marks will be lost and then removing them, and new rows and columns appearing in the matrix the moment they are added.

## Tasks

1:[done] T02 — Show per-student delivery totals (`tasks/T02-show-per-student-delivery-totals.md`)
2:[done] T03 — Show per-practice progress in the table footer (`tasks/T03-show-per-practice-progress.md`)
   Validated (2026-12-07): reviewer APPROVE; every T03 acceptance criterion passed. Programmer and reviewer independently ran npm test successfully (24/24). T04-only functionality was separated with explicit user authorization and preserved on safety/t04-before-t03-separation (7e605c4); all T02 totals and T03 footer/helpers/tests, including the footer composition test, remain. T04 has not been started.
3:[done] T04 — Mark a submission from an empty cell (`tasks/T04-mark-a-submission.md`) — depends on T03 [done]
   Validated (2026-12-07): reviewer APPROVE; all original T04 acceptance criteria and review checklist passed by source inspection and automated tests. Programmer and reviewer independently ran npm test successfully (36/36). Static serving now confines real paths and rejects external-target symlinks; delivered badge contrast meets AA; successful-save focus restoration remains covered. T02/T03 preserved. Native browser/VoiceOver checks were not performed.
4:[done] T05 — Undo a marked delivery (`tasks/T05-undo-a-marked-delivery.md`) — depends on T04 [done]
   Validated (2026-12-07): reviewer APPROVE; all original T05 acceptance criteria and review checklist passed by source inspection and automated tests. Programmer and reviewer independently ran npm test successfully (48/48). Obsolete table-cell focus styling removed; button/input focus-visible styling preserved. T04 marking and T02/T03 totals/progress preserved. Native browser/VoiceOver checks were not performed.
5:[done] T06 — Manage the class: add, rename and delete students and practices (`tasks/T06-manage-the-class.md`) — depends on T04 and T05 [done, done]
   Authorized clarification (2026-12-07): user approved persistent student/practice ID counters and an adapted allocation contract to guarantee non-reuse. This supersedes the current-collection-only max + 1 rule in section 3 and the T06 task where they conflict: allocate above both the persisted high-water mark and all current IDs; preserve the high-water mark across deletions and restarts. Existing data without counters must remain readable and bootstrap counters from current IDs before successful mutations, especially deletions; historic deleted IDs absent before migration cannot be recovered. The three arrays and existing delivery/GET behavior remain compatible. T06's specification documents additive idCounters metadata; production data was not directly modified.
   Validated (2026-12-07): reviewer APPROVE; all T06 acceptance criteria with the user-authorized allocation clarification and review checklist passed by source inspection and automated tests. Programmer and reviewer independently ran npm test successfully (87/87), including CRUD, cascades, validation/file integrity, counter persistence across delete-all/restarts, UI errors/cancellation/focus and T04/T05 regressions. Native browser/VoiceOver checks were not performed. No further ready or backlog tasks remain in this section.
6:[ready] T07 — Filter students by name (pure logic) (`tasks/T07-filter-students-by-name.md`) — depends on T06 [done]
Com fagi ai
