---
description: Run the /next-md-task workflow in a loop until no [ready] task is left, a task fails or the limit is reached.
agent: orchestrator
---
# /run-tasks — task loop

Read .agents/commands/next-md-task.md and follow its steps once per cycle. Do not change or duplicate its rules.
- Process only one task per cycle. Never work on more than one task at a time.
- Re-read PLAN.md before and after every cycle.
- Stop when there are no [ready] tasks, as soon as a cycle fails, or after $ARGUMENTS completed tasks (10 if no number is given).
- At the end, print a summary: tasks done in this run, the task that failed (if any) and what is left.
