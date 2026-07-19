---
name: pulse
description: Evidence-based progress snapshot across the harness — what landed, what's running, what's blocked — gathered live from git/CI/queues, never from memory.
---

# /pulse — where things actually stand

Input: `$ARGUMENTS` — optional scope (a project or loop name); default: everything.

Gather live evidence (parallel, read-only, `model: sonnet` — collection is mechanical),
then report:

1. **Landed:** new commits on each registered repo's default branch since the last
   pulse/batch report (`git log`), with CI + smoke status per push (`gh run list`).
2. **Running:** background agents/builders (worktree states under the session
   scratchpad: local commits, dirty files), open workflows.
3. **Queued/blocked:** `bin/queue list` + `bin/queue health` (starvation, stale
   blocked, idle queues) + open `decision-needed` issues.
4. **Loop state:** for active loops (e.g. wiki `topics/mandarin/product-direction.md`),
   read the loop-state section and compare claimed state to the evidence above; flag
   drift.
5. **Effort mix:** classify each repo's commits since the last pulse as end-user-facing
   vs infra/docs/process (from subjects + files touched). Flag any repo where meta
   outweighs product across two consecutive pulses — that's the wheel-spinning signal,
   surface it, don't smooth it over.

Report format: Landed / In flight / Blocked on Ethan / Next — short, concrete, every
claim backed by something gathered this run. Update the loop-state section in the wiki
if it drifted, and append nothing to `log.md` (pulses are read-only).
