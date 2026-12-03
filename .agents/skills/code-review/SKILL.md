---
name: code-review
description: Reviews changes to this dependency-free HTML, CSS and JavaScript web app and its small Node server. Use when checking a finished task against its acceptance criteria before it is marked done, and whenever a diff to this project needs a safety and quality review.
---

# Code review

Review the change, not the whole repository. Read `PLAN.md` for the behaviour
the project promises, then the task's `acceptance` list, then the diff.

Work through this checklist **in this order**. For each item give `PASS` or
`FAIL` with concrete evidence: a file and line, a test name, or the output of
`npm test`.

## 1. Acceptance criteria of the current task

Check every criterion one by one. A single failing criterion fails the review,
even when the rest of the change looks good. Do not accept a criterion because
the implementation "looks right"; point to what proves it. A task that adds a
feature must make it **visible on the page**, not only provable in tests.

## 2. No regressions in existing features

Whatever worked before must still work: reading the table, marking a delivery,
undoing it with confirmation, totals per student, progress per practice, and
adding, editing and deleting students and practices. Look for the paths the diff
touches indirectly, and run `npm test`.

## 3. File structure and the page/server split

- `server.js` sits at the repository root and uses only Node built-ins
  (`node:http`, `node:fs`, `node:path`, …).
- The whole web lives in `webs/`: `index.html`, `styles.css`, `main.js` for the
  DOM and `lliuraments.js` for the pure logic. No web file may be created at the
  repository root.
- Data lives in `data/lliuraments.json`, outside the web root.
- `webs/lliuraments.js` is an ES module imported by both the page and the
  server, and is pure: no DOM, no `fetch`, no filesystem, no server code.
  Business rules duplicated in `main.js` or `server.js` are a failure.

## 4. Data only through the server API

The page must obtain and save data **only** through the `/api` endpoints.

- `GET /api/data` must be fetched with `cache: "no-store"`.
- Fail if the page reads `data/lliuraments.json` directly, or if it carries any
  student, practice or delivery data written into the JavaScript or the HTML.
  Fixtures belong in `tests/` and in `data/`.
- Fail if the page fakes a mutation locally instead of sending the request, or
  ignores the snapshot the API returns.
- After a successful change the page must redraw from the server response
  **without reloading**. If the server fails or returns an error, the page shows
  a visible message instead of going blank or failing silently.

## 5. Server contract

- `server.js` exports `createServer(dataFile)`, which returns the server
  **without** listening. It listens only when executed directly, on
  `PORT` or `3000`, with `data/lliuraments.json`.
- The data file is read on **every** request and written on every change; no
  in-memory copy of the data is kept.
- Writes are atomic: write a temporary file, then rename it.
- Every successful write answers `200` with the **whole** updated data.
- Invalid data or malformed JSON answers `400`; an unknown route or id answers
  `404`. Both use `{ "error": "message" }` as the body and change nothing.
- Bodies larger than 100 kB are rejected.
- No file outside `webs/` is ever served: check `..`, absolute paths, encoded
  traversal and symlinks, and that `data/`, `server.js`, `package.json` and
  `tests/` are unreachable over HTTP.

## 6. Text goes in with textContent

Any text that comes from the data is inserted with `textContent` (or
`createTextNode`). It must never reach `innerHTML`, `outerHTML`,
`insertAdjacentHTML` or `document.write`.

- `innerHTML` is acceptable only for a static, developer-written fragment that
  contains no data value. When in doubt, rebuild with DOM nodes.
- The same rule applies to attribute values and to `href`/`src` built from data.

## 7. Catalan interface and date format

- All text the user sees is in Catalan.
- A delivery state is always shown with exactly one of `Lliurat`, `Tard` or
  `Pendent`.
- Dates are shown as `DD/MM/AAAA` (for example `05/03/2026`), even though the
  JSON stores `AAAA-MM-DD`. Formatting belongs in `webs/lliuraments.js`.

## 8. The page follows the project-design skill

Load and apply the `project-design` skill to the markup and CSS in the diff:
semantics, the single stylesheet with `:root` variables, table structure and
sticky first column, badge states, row density, and the Catalan messages.

## 9. Tests

- Pure logic tests live in `tests/lliuraments.test.mjs`, using `node:test` and
  `node:assert`, and cover dates, status, totals, percentages and mutations.
- API tests live in `tests/api.test.mjs`: they start `createServer` on port `0`
  with a **temporary copy** of the data, send requests with `fetch`, and close
  the server at the end.
- No test may modify `data/lliuraments.json`.
- Run `npm test` yourself, quote the result in the report, and never run
  `npm start`. A failing test means the task is not done.

## 10. Simple, readable code

- No dead code: no unused functions, variables, imports, rules, files or
  commented-out blocks.
- No `console.log`, `console.debug`, `debugger` or leftover diagnostic output.
- Names in English; logic separated from the page and the server; no new
  dependency and no build step.
- Prefer the boring solution. If a change needs a comment to explain what it
  does, the code is probably doing too much.

## Reporting

Summarise in the order above, then paste the relevant `npm test` output. End
with `APPROVE` only if every item passes and the tests are green, otherwise
`REQUEST CHANGES` with the smallest concrete fix for each failure.

## Scope discipline

Avoid large refactorings during a review. Prefer small, targeted corrections:
one failing check, one minimal fix. If you notice an unrelated improvement,
mention it at the end as a suggestion instead of folding it into the verdict.
Never edit files while reviewing.
