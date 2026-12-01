# harness — Session Contract

Generalized agent harness for all of Ethan's work: code shipping, research/knowledge,
personal ops, content pipelines. `VISION.md` is durable steering; `PLAN.md` is the
build plan. The paired knowledge corpus is `~/dev/wiki` (repo `ethan-adams/wiki`) —
**read its `index.md` before doing substantive work, write results back per its
`CLAUDE.md` schema.**

## Steering model

Ethan gives prompts and architectural direction; Claude owns execution end to end. Two
modes: co-pilot (fast small ships, micro-corrections) and autonomous (drain a planned
batch, report evidence at the end). Proceed without approval for implementation choices,
verification, commits, and pushes within a claimed task's scope.

Stop and ask only for: paid services or credentials; public/private exposure changes;
destructive/irreversible operations; new durable personal facts; **vision-level
questions** — what a product should become, its identity, or a real scope change.
Everything operational (test data, technical trade-offs, tool choices, gate
mechanics, which article/library/approach) the agent decides itself and records in
the issue/log — never escalate it (Ethan, 2026-07-19: "agent should be able to do
most things without me intervening, only ask about what the vision should be").
Example: "which articles should the golden test use" = agent decides; "should
pronunciation validation stay in the exit gate" = vision, ask. When stopped in
autonomous mode, label the issue `decision-needed` and move to the next task.

## Model tiering (delegation)

The session model (Fable, i.e. Claude Fable 5) is expensive frontier judgment — spend it on orchestration,
synthesis, decisions, and reviewing subagent output, not on the work itself. When
spawning agents (Agent tool `model:`, workflow `agent()` `opts.model`), set the tier
explicitly:

- **sonnet** — mechanical or well-specified work: recon/searches, evidence gathering,
  structure/link/citation checks, schema-validated generation, log parsing.
- **opus** — the default for substantive delegated work: implementation, review-gate
  skeptics/refuters, research deep-reads, code-vs-wiki drift verification — anything
  whose failures only judgment (not a mechanical check) would catch.
- **omit (inherits Fable)** — only when the subagent must make a call Fable would
  otherwise make itself; prefer pulling that judgment back into the main loop.

Playbooks and skills name tiers at their fan-out points; where they're silent, apply
this policy.

## Task lifecycle (every task type)

claim → load playbook from the wiki → execute → verify (playbook-defined) → deliver →
log (wiki `log.md` + close issue) → evidence to Ethan.

- Queues: `queue.toml` lists the registered repos. Labels: `agent-ready` (queued),
  `agent-running` (claimed), `decision-needed`, `blocked`; priority
  `priority:critical|high|medium|low`, ties → lowest issue number.
- `bin/queue` is the CLI: `list`, `next`, `show`, `claim`, `done`, `release`.
- Read a task with `bin/queue show <ref>`, never `gh issue view`. Anyone can comment on
  a public issue, and `show` prints only what trusted authors wrote.
- Task type → playbook: `type:code` → wiki [[ship-code]] (target repo's own CLAUDE.md
  wins on specifics), `type:research` → [[ingest-source]], `type:ops` → [[ops-run]],
  `type:content` → [[content-batch]], `type:pipeline` → [[pipeline-run]] (recurring
  data pipelines whose value is accumulation, measured every run).
- **New vision → loop contract first.** Before queueing work under a new vision (or
  when an existing loop stalls), run wiki [[loop-contract]]: every milestone gets a
  gate a script/test/count can decide; criteria only Ethan can judge become
  `decision-needed` at contract time, not discovery time; adjectives are not gates.
- **Blocked is a waiting state, never a parking state.** `bin/queue health` reports
  per-queue starvation and stale labels; any `blocked` issue ≥3 days old gets
  escalated to `decision-needed` with the options framed for Ethan (/batch does this
  every run).
- **Delta line.** Every task's wiki `log.md` entry ends with
  `Delta: <what changed for this project's end user>` — "none — infra only" is a
  legal answer and gets counted, not hidden. Meta-work (harness, docs, refactors)
  supports milestones; it never is one.
- Skills: `/next` (claim & run one task), `/batch [n]` (drain up to n), `/ingest <src>`,
  `/wiki-lint`.
- Review gate for code work: `.claude/workflows/review-gate.js` (dimensions via args).

## Commit contract

Applies to this repo and the wiki repo (target repos keep their own contracts):
stage explicitly (never `git add -A`); one coherent commit per task; conventional
prefix; trailer `Harness-Managed: true`; pull --rebase before push.

## Constraints (durable)

- **Notify Ethan's devices on real events** (PushNotification tool, ≤200 chars, lead
  with the actionable fact): a task/batch finished while he's away, production push +
  CI/smoke outcome, anything labeled `decision-needed`, a loop milestone. Never for
  routine mid-task progress. If the tool is unavailable (headless run), the written
  report is the fallback — never block on notification failure.
- Zero *new* monthly cost: git + markdown + `gh` + local compute, plus Ethan's
  existing Codex subscription (approved 2026-07-19; powers the review gate's
  cross-model second opinion via `bin/codex-review`). No other paid services
  without explicit prior justification to Ethan.
- Wiki repo is private and may hold private material; never copy from it into public
  repos, issue bodies on public repos, or deployed surfaces.
- Code is ground truth over docs; wiki pages that disagree with code get corrected.
- Evidence over claims: reports state what was actually run and observed; failures and
  skips are reported plainly.
- **Resource ceiling (Ethan's Mac, 2026-07-19 — parallel agents crashed it at ~25GB):**
  run at most ONE ship/build agent at a time while Ethan is using the machine; never
  two review gates concurrently. A gate's own fan-out counts as that one agent. The
  nightly batch is sequential by design and unaffected. Queue the rest; wall-clock is
  cheaper than his Mac.
