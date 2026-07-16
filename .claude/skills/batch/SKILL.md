---
name: batch
description: Drain the task queues autonomously — run /next repeatedly up to a task limit, then produce a single evidence report. This is the overnight/scheduled entry point.
---

# /batch — drain the queues

Input: `$ARGUMENTS` — optional max task count (default 5).

Autonomous mode: no user in the loop, run to completion.

1. Loop: run the `/next` procedure. Stop when the queue is empty, the limit is hit, or
   two consecutive tasks fail for infrastructure reasons (not task-specific ones —
   those get `decision-needed`/`blocked` labels and the loop continues).
2. Isolation: any task that mutates a repo checkout Ethan might have open runs in a
   worktree, never his working copy.
3. After the loop, write the batch report to
   `~/dev/wiki/ops/batch-reports/<yyyy-mm-dd>.md` (per-task: ref, outcome, evidence
   link/SHA; plus anything labeled `decision-needed`), link it from `index.md` under
   Ops, append `log.md`, commit the wiki.
4. Notify Ethan's devices (PushNotification, one message): tasks completed/failed count
   + the single most important outcome or decision needed. Skip silently if unavailable.
5. Final message = the batch report content. Failures and skips stated plainly.
