# AGENTS.md

How the OpenCode harness for Lliuraments is organised. Read this before changing
the task board or the agent setup.

## When the task workflow runs

The Spec Driven Development workflow is **opt-in**. It runs only when:

- the user invokes `/next-task`, `/next-md-task` or `/run-tasks`, or
- the user explicitly asks to continue developing the tasks (for example
  "continue with the next task").

For ordinary prompts — greetings, questions, debugging help, explaining code,
small ad-hoc edits — respond normally and **do not touch `docs/tasks.json` or
the task statuses in `PLAN.md`**.
Do not pick a task, do not delegate to the programmer, and do not mark anything
done unless one of the two triggers above applies.

`/next-task` does exactly **one** task per run. It always stops and reports
afterwards, even when pending tasks remain.

`/next-md-task` also does exactly **one** task, using `PLAN.md` and `tasks/`
instead of the JSON board. `/run-tasks` repeats that Markdown workflow, one task
per cycle, until its stop condition or limit is reached.

## Source of truth: `docs/tasks.json`

`docs/tasks.json` is the source of truth for the `/next-task` task list. It is a
JSON array; the array order is the build order. The Markdown workflow uses the
`## Tasks` section of `PLAN.md` instead.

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

## The Markdown task workflow

`/next-md-task` follows `.agents/commands/next-md-task.md`:

1. Read `## Tasks` in `PLAN.md`. Reset any interrupted `N:[in progress]` or
   `N:[in review]` task to `N:[ready]`, then pick the lowest-numbered ready task.
   If none exists, report it and stop.
2. Set it to `N:[in progress]` and read only its task file in `tasks/`.
   Each task specifies its `Goal`, `Context`, `Do not`, `Acceptance criteria`
   and `Tests`.
3. Delegate implementation to the programmer, respecting the task's `Do not`
   section. Set the status to `N:[in review]` and delegate validation of every
   acceptance criterion and the full `npm test` suite to the reviewer.
4. On approval, set it to `N:[done]`, promote any `N:[backlog]` task whose
   dependencies are all done to `N:[ready]`, and make one commit
   `TXX: <title>`.
5. On failure, reset it to `N:[ready]`, write the reason below its line, do not
   commit, and stop.

Only the orchestrator edits the `## Tasks` section of `PLAN.md` in this workflow
and makes the commit. Its only shell commands are `git status`, `git diff`,
`git log`, `git add` and `git commit`, run individually, never chained with
`&&` or `;`.

`/run-tasks` follows this same command once per cycle and re-reads `PLAN.md`
before and after each cycle. It stops when no ready task remains, a cycle fails,
or `$ARGUMENTS` tasks have completed (10 by default), then reports completed
tasks, any failure and the remaining work.

## Roles

| Role | File | Responsibility |
|---|---|---|
| Orchestrator | `.agents/agents/orchestrator.md` | Coordinates the flow, reads the task board, delegates, and is the only role that edits `docs/tasks.json` or the Markdown board's `## Tasks` section in `PLAN.md`. Makes the Markdown workflow's commits. Writes no code. |
| Programmer | `.agents/agents/programmer.md` | Implements exactly one task with small, dependency-free changes and reports the files it changed. Cannot edit `docs/tasks.json`. |
| Reviewer | `.agents/agents/reviewer.md` | Verifies every acceptance criterion with evidence, runs the tests, checks for regressions and accessibility, and issues `APPROVE` or `REQUEST CHANGES`. Never edits files. |

Supporting files:

- `.agents/commands/next-task.md` — the `/next-task` command prompt.
- `.agents/commands/next-md-task.md` — the single Markdown task workflow.
- `.agents/commands/run-tasks.md` — the bounded Markdown task loop.
- `.agents/skills/project-design/SKILL.md` — design rules for markup and CSS.
- `.agents/skills/code-review/SKILL.md` — the review checklist.

## OpenCode configuration

`opencode.json` selects `build` as the default agent and requires approval for
shell commands matching `git push *`. The three task commands select the
`orchestrator` agent explicitly. Agent definitions in `.agents/agents/` contain
their own permissions; the programmer and reviewer run as subagents.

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
├── .agents/                  # agents, commands and project skills
├── .gitignore                # ignores *.env and other local files
├── AGENTS.md                 # harness and project instructions
├── README.md                 # Catalan user guide for the web app
├── opencode.json             # default agent and project permissions
├── PLAN.md                   # product plan and Markdown task board
├── cli/                      # separate command-line program, no web server
│   ├── README.md
│   ├── package.json          # "type": "module"; start script
│   ├── settings.env          # local settings, ignored by git
│   ├── settings.env.example  # committed template for settings.env
│   └── src/
│       ├── app.js            # question parsing and function-calling loop
│       ├── llm.js            # OpenAI-compatible chat completions call
│       └── tools.js          # read-only tools and tool definitions
├── docs/
│   ├── tasks.json            # /next-task JSON board
│   └── cli-exemple.md        # sample CLI transcript (Catalan)
├── tasks/
│   └── TXX-*.md              # Markdown task specifications (T02–T06)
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
    ├── api.test.mjs          # createServer on port 0, temporary data copy
    └── main.test.mjs         # page handlers/rendering with a minimal DOM double
```

- The server is `server.js` at the repository root and uses only Node built-ins.
- The web lives in `webs/`. No web file is created at the repository root.
- The data lives in `data/lliuraments.json`, outside the web root.
- The tests live in `tests/`, so `webs/` contains only what the browser loads.
- The web app starts with `npm start` at the repository root and opens at
  <http://localhost:3000>.
- The CLI lives in `cli/` and is independent of the web app: it has its own
  `package.json`, starts no server, and reads the same data file without writing
  it. See [The CLI](#the-cli).

## The CLI

`cli/` is a separate command-line program for the Lliuraments data. It requires
Node.js 20 or higher, uses ES modules and has no dependencies.

- `cli/src/app.js` reads the question from `process.argv`, loads
  `cli/settings.env`, and runs the function-calling loop (at most five model
  calls).
- `cli/src/llm.js` posts to the OpenAI-compatible `OPENAI_BASE_URL` with the
  tool definitions from `cli/src/tools.js`.
- `cli/src/tools.js` reads `data/lliuraments.json` on every call and never
  writes it.
- `cli/settings.env` holds the local configuration and is ignored by git through
  the `*.env` rule. `cli/settings.env.example` is the committed template.

Ask a question from inside `cli/`:

```sh
cd cli
npm start -- "Quantes pràctiques té pendents Aitana?"
```

The CLI has no tests; `npm test` at the repository root covers only the web app
and server.

## Validation

- `npm test` runs `node --test`; there are no dependencies and no browser
  required.
- `tests/main.test.mjs` runs page code with `node:vm` and a minimal DOM double,
  and checks interface behaviour and delivered-badge contrast. Native browser
  and VoiceOver checks are separate; these tests do not replace them.
- The programmer runs `npm test` before reporting and leaves it green.
- The reviewer runs `npm test` itself and includes the output in its report.
- A task is `"done"` only if the test suite passes. A failing test always means
  `REQUEST CHANGES`, even when the acceptance criteria look satisfied.
- The orchestrator will not mark a task done while a test fails.
- **Nobody runs `npm start` at the repository root.** It starts a server that
  never terminates; the reviewer and programmer use `npm test` instead.
- The CLI's `npm start` inside `cli/` is different: it sends one request and
  exits, but it needs valid model settings. Automated checks must not call it.
- The CLI has no test suite; `npm test` at the root does not cover `cli/`.
- No test may modify `data/lliuraments.json`; tests work on a temporary copy.

## Language

Everything in the harness is written in **English**, even when the user writes
in Catalan:

- the agents, the commands, the skills and this `AGENTS.md`;
- the code, comments, file and folder names, function and variable names;
- JSON keys, including the fields of `docs/tasks.json`;
- `docs/tasks.json`, `PLAN.md` and the task specifications in `tasks/`;
- commit messages.

Only these are in Catalan:

- the text the end user sees in the web interface (including the delivery states
  `Lliurat`, `Tard` and `Pendent`, and dates shown as `DD/MM/AAAA`),
- the root `README.md`, and
- the sample CLI transcript in `docs/cli-exemple.md`.

The CLI code, logs and `cli/README.md` are in English.

Replies to the user are written in the user's own language.
