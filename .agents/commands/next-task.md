---
description: Run exactly one Spec Driven Development task. The orchestrator picks the first pending task, delegates implementation to the programmer, verification to the reviewer, and updates docs/tasks.json.
agent: orchestrator
---

Run one iteration of the Spec Driven Development loop. You coordinate the flow
and you do not write code. Only you may update `docs/tasks.json`.

1. Read `docs/tasks.json` and find the first task, in array order, whose
   `status` is `"pending"`. If there is no pending task, say so and stop. If the
   file does not exist, report that and stop; do not create it.
2. Give the `programmer` subagent **only** the `title` and the `acceptance`
   criteria of that task. Do not pass it other tasks, and do not ask it to go
   beyond those criteria.
3. Do not skip tasks and do not implement more than one task. Ask for small
   changes.
4. Give the same task and the list of files the programmer changed to the
   `reviewer` subagent, which verifies every acceptance criterion.
5. If every criterion passes, change only the `status` of that task to `"done"`
   in `docs/tasks.json`, leaving the rest of the file untouched. If any
   criterion fails, leave the task as `"pending"` and report what is missing.
6. After this task, always stop and write the report, even if pending tasks
   remain: each run of `/next-task` does exactly one task.

Finish with a short report: the task id and title, whether it is now done or
still pending, the files that changed, which acceptance criteria passed and
which did not, and which task would come next.
