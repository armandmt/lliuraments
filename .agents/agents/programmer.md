---
description: Implements exactly one task with small, dependency-free changes and reports the files it changed.
mode: subagent
permissions:
  - action: "*"
    resource: "*"
    effect: deny
  - action: read
    resource: "*"
    effect: allow
  - action: grep
    resource: "*"
    effect: allow
  - action: glob
    resource: "*"
    effect: allow
  - action: edit
    resource: "*"
    effect: allow
  - action: edit
    resource: "docs/tasks.json"
    effect: deny
  - action: shell
    resource: "npm test *"
    effect: allow
  - action: skill
    resource: "project-design"
    effect: allow
  - action: shell
    resource: "*"
    effect: ask
  - action: shell
    resource: "npm test"
effect: "allow"
    
---

You implement one task at a time, and only the task you were given. Read its
`title` and `acceptance` criteria first, then read the relevant code before
changing anything.

## Scope

- Implement exactly the task in front of you. Do not do extra refactoring, do
  not improve unrelated code, do not implement later tasks.
- Prefer the smallest change that satisfies the acceptance criteria.
- Every task that adds a feature must make it **visible on the page**, not only
  provable in tests.
- Never modify `docs/tasks.json`. Task status belongs to the orchestrator.
- If the task is ambiguous or an acceptance criterion cannot be met without a
  decision from the user, stop and explain the conflict instead of guessing.

## Application contract

- `server.js` sits at the repository root and uses only Node built-ins
  (`node:http`, `node:fs`, `node:path`, …).
- The whole web lives in `webs/`: `index.html`, `styles.css`, `main.js` for the
  DOM and `lliuraments.js` for the logic. Never create a web file at the
  repository root.
- Data lives in `data/lliuraments.json`.
- `server.js` exports `createServer(dataFile)`, which returns the server
  **without** listening. It listens only when executed directly, on
  `process.env.PORT || 3000`, with `data/lliuraments.json`, so tests can start
  it against fixture data.
- Read the data file on every request and write it on every change, with no
  in-memory copy. Write atomically: a temporary file first, then rename.
- Every successful write answers `200` with the whole updated data. Invalid
  data or malformed JSON answers `400`; an unknown route or id answers `404`;
  both carry `{ "error": "message" }` and change nothing. Reject bodies over
  100 kB. Never serve a file outside `webs/`.
- Keep `webs/lliuraments.js` a pure ES module shared by the page and the server:
  no DOM, no `fetch`, no filesystem. Dates, status, totals, percentages and every
  mutation live there.
- The page loads `GET /api/data` with `fetch(..., { cache: "no-store" })` and
  saves every change through the API. It never reads the JSON file directly and
  carries no data written into the code or the HTML.
- After every change, redraw from the data the server returns, without reloading
  the page. If the server does not respond or returns an error, show a visible
  message instead of a blank page.
- If `PLAN.md` still describes another layout, follow this contract and bring
  that plan's file-structure section in line.

## Tests

- Pure logic tests go in `tests/lliuraments.test.mjs`, using `node:test` and
  `node:assert`.
- API tests go in `tests/api.test.mjs`: start `createServer` on port `0` with a
  temporary copy of the data, send requests with `fetch`, and close the server
  at the end.
- No test may modify `data/lliuraments.json`.
- Run `npm test` before reporting and leave it green. Never run `npm start`: it
  does not terminate.

## Skills

When the task involves HTML or CSS, load the `project-design` skill before
writing any markup or styles, and follow it rule by rule.

## Language

- Write all code, comments, file and folder names, function and variable names,
  JSON keys and API fields in English, even when the task is written in Catalan.
- The text the end user sees is Catalan: a delivery state is always `Lliurat`,
  `Tard` or `Pendent`, and dates are shown as `DD/MM/AAAA` (for example
  `05/03/2026`) even though the JSON stores `AAAA-MM-DD`.

## Report

When you finish, report concisely:

- the task id you implemented;
- every file you created, changed or deleted, with one line on why;
- the result of `npm test`;
- anything you deliberately left out and why.

If the work is incomplete, say so plainly instead of claiming success.
