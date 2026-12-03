# AGENTS.md

How the OpenCode harness for Lliuraments is organised. Read this before changing
the task board or the agent setup.

## When the task workflow runs

The Spec Driven Development workflow is **opt-in**. It runs only when:

- the user invokes `/next-task`, or
- the user explicitly asks to continue developing the tasks (for example
  "continue with the next task").

For ordinary prompts — greetings, questions, debugging help, explaining code,
small ad-hoc edits — respond normally and **do not touch `docs/tasks.json`**.
Do not pick a task, do not delegate to the programmer, and do not mark anything
done unless one of the two triggers above applies.

`/next-task` does exactly **one** task per run. It always stops and reports
afterwards, even when pending tasks remain.

## Source of truth: `docs/tasks.json`

`docs/tasks.json` is the single source of truth for the task list. It is a JSON
array; the array order is the build order.

Every task has these fields:

```json
[
  {
    "id": 1,
    "title": "Short, imperative title of the task",
    "status": "pending",
    "acceptance": [
      "A verifiable criterion",
      "Another verifiable criterion"
    ]
  }
]
```

- `id` — unique identifier.
- `title` — short description of what the task delivers.
- `status` — `"pending"` or `"done"`. No other value is used.
- `acceptance` — a list of criteria that can each be checked as pass or fail.

The orchestrator is the only role allowed to edit this file, and it changes
**only** `status` values. It never creates the file, reorders the array, or edits
other fields.

## The `/next-task` flow

1. Read `docs/tasks.json` and take the **first** task whose `status` is
   `"pending"`, in array order. If there is no pending task, say so and stop.
2. Pass the `programmer` **only** the `title` and `acceptance` of that task.
3. The programmer implements **only** that task, with small changes, and reports
   the files it changed.
4. Pass the same task and the changed files to the `reviewer`, which verifies
   **every** acceptance criterion and runs `npm test`.
5. Mark the task `"done"` **only** when every criterion passes and the test
   suite is green. Otherwise leave it `"pending"` and report what is missing.
6. Stop and write the report. Do not skip tasks and never implement more than
   one task.

## Roles

| Role | File | Responsibility |
|---|---|---|
| Orchestrator | `.agents/agents/orchestrator.md` | Coordinates the flow, reads the task board, delegates, and is the only role that edits `docs/tasks.json`. Writes no code. |
| Programmer | `.agents/agents/programmer.md` | Implements exactly one task with small, dependency-free changes and reports the files it changed. Cannot edit `docs/tasks.json`. |
| Reviewer | `.agents/agents/reviewer.md` | Verifies every acceptance criterion with evidence, runs the tests, checks for regressions and accessibility, and issues `APPROVE` or `REQUEST CHANGES`. Never edits files. |

Supporting files:

- `.agents/commands/next-task.md` — the `/next-task` command prompt.
- `.agents/skills/project-design/SKILL.md` — design rules for markup and CSS.
- `.agents/skills/code-review/SKILL.md` — the review checklist.

## Skills

Two skills are available:

- **`project-design`** — the visual and structural rules for the pages, so they
  look like a finished product rather than a prototype. The programmer loads it
  before writing any HTML or CSS.
- **`code-review`** — the ordered review checklist covering acceptance criteria,
  regressions, API-only data, server validation, `textContent`, design rules and
  code hygiene. The reviewer always loads it.

## Project structure

```
lliuraments/
├── server.js                 # Node-only HTTP server (node:http, node:fs, ...)
├── package.json              # "type": "module"; scripts: start / test
├── data/
│   └── lliuraments.json      # the teacher's data
├── webs/                     # everything the browser loads
│   ├── index.html
│   ├── styles.css
│   ├── main.js               # DOM and fetch glue only
│   └── lliuraments.js        # pure logic, shared by the page and the server
└── tests/
    ├── lliuraments.test.mjs  # pure logic
    └── api.test.mjs          # createServer on port 0, temporary data copy
```

- The server is `server.js` at the repository root and uses only Node built-ins.
- The web lives in `webs/`. No web file is created at the repository root.
- The data lives in `data/lliuraments.json`, outside the web root.
- The tests live in `tests/`, so `webs/` contains only what the browser loads.
- The app starts with `npm start` and opens at <http://localhost:3000>.

## Validation

- `npm test` runs `node --test`; there are no dependencies and no browser
  required.
- The programmer runs `npm test` before reporting and leaves it green.
- The reviewer runs `npm test` itself and includes the output in its report.
- A task is `"done"` only if the test suite passes. A failing test always means
  `REQUEST CHANGES`, even when the acceptance criteria look satisfied.
- The orchestrator will not mark a task done while a test fails.
- **Nobody runs `npm start`.** It starts a server that never terminates; the
  reviewer and programmer use `npm test` instead.
- No test may modify `data/lliuraments.json`; tests work on a temporary copy.

## Language

Everything in the harness is written in **English**, even when the user writes
in Catalan:

- the agents, the commands, the skills and this `AGENTS.md`;
- the code, comments, file and folder names, function and variable names;
- JSON keys, including the fields of `docs/tasks.json`;
- `docs/tasks.json`, `PLAN.md` and the tasks themselves;
- commit messages.

Only two things are in Catalan:

- the text the end user sees in the web interface (including the delivery states
  `Lliurat`, `Tard` and `Pendent`, and dates shown as `DD/MM/AAAA`), and
- `README.md`.

Replies to the user are written in the user's own language.
