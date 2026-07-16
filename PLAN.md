# Harness — Build Plan

*Companion to VISION.md. Phases are batches an agent session can drain; each phase ends
with evidence reported to Ethan. Written 2026-07-15.*

## Architecture at a glance

```
~/dev/wiki  (private repo — the brain)          ~/dev/harness  (this repo — the hands)
├── CLAUDE.md      ← schema: conventions,       ├── VISION.md / PLAN.md
│                    ingest/query/lint rules    ├── CLAUDE.md        ← session contract
├── index.md       ← read-first catalog         ├── .claude/skills/
├── log.md         ← append-only op log         │   ├── next/        ← claim & run next task
├── projects/      ← one page per repo          │   ├── ingest/      ← source → wiki pages
├── topics/        ← knowledge (agent-systems, │   ├── wiki-lint/   ← contradiction/stale hunt
│   game-dev, mandarin, …)                      │   └── batch/       ← drain queue N tasks
├── playbooks/     ← per-task-type procedure    ├── .claude/workflows/
│   (ship-code, ingest-source, ops-run,         │   └── review-gate.js  ← generalized skeptic
│   content-batch)                              │      panel from ethanadams.dev ship-review
└── sources/       ← immutable raw material     └── bin/             ← thin CLI shims (queue
                                                     claim, evidence report), stdlib-only
```

**Task lifecycle (every task type):**
claim → load playbook from wiki → execute (spawn agents per playbook) → verify
(playbook-defined: repo checks for code, citation/lint pass for research, output
validation for content) → deliver (push / wiki pages / report) → log (`log.md` entry,
close issue) → evidence to Ethan.

**Queue:** GitHub Issues, reusing the proven `agent-ready` / `agent-running` /
`decision-needed` label machinery.
- Code tasks stay in their own repos' issues (ethanadams.dev and garden-nursery
  already work this way).
- Research / ops / content tasks live in **this repo's** issues, with a `type:` label
  selecting the playbook.
- `/next` polls all registered queues (list lives in `wiki/index.md`).

## Phase 0 — Seed the wiki (one session)

1. Create `~/dev/wiki` repo: `CLAUDE.md` schema (conventions, the three operations,
   page format, linking rules, log format `## [YYYY-MM-DD] <op> | <title>`),
   `index.md`, `log.md`.
2. Generate `projects/` pages for every repo in `~/dev` from the actual code (not old
   docs): what it is, status, conventions, queue location, link to its VISION/CLAUDE.
   The 2026-07-15 survey in this repo's planning session is the starting material.
3. Write the first four playbooks: `ship-code.md` (generalized from ethanadams.dev
   `/ship`), `ingest-source.md`, `ops-run.md`, `content-batch.md`.
4. Evidence: Ethan skims the wiki in Obsidian; index and pages render and interlink.

## Phase 1 — Interactive + scheduled harness (both modes, per decision #4)

1. Harness `CLAUDE.md` session contract + `/next`, `/ingest`, `/wiki-lint`, `/batch`
   skills.
2. Generalize the adversarial review gate (`ship-review.js` pattern: one skeptic per
   dimension, refuters per finding) into `review-gate.js` with dimensions supplied by
   the playbook.
3. Set up this repo's issue queue + labels; register queues in `wiki/index.md`.
4. Scheduling: a nightly scheduled run (Claude Code scheduled agent, or launchd
   invoking `claude -p "/batch"`) that drains `agent-ready` tasks and writes a morning
   evidence report. Same task definitions as interactive — no separate format.
5. Prove it end-to-end with one real task of each type, e.g.: ship a small
   bhop-engine or garden-nursery change; ingest one research source; one ops run
   (e.g. repo-health report across ~/dev); one content batch (e.g. Mandarin practice
   items). Each leaves wiki pages + log entries.

## Phase 2 — Compounding & lint

1. `/wiki-lint` runs on schedule: contradictions, stale claims, orphan pages, missing
   links, drift between wiki and actual code (skeptical-of-old-docs rule made
   mechanical).
2. Query-answers-become-pages: good synthesis from `/query`-style questions gets filed
   back into `topics/`.
3. Tune from real use: which playbooks needed human correction, where evidence reports
   were too thin/noisy.

## Phase 3 — Migration & retirement

1. Point ethanadams.dev and garden-nursery at the generalized harness (their repo
   CLAUDE.md contracts shrink to repo-specifics; playbooks carry the shared process).
2. Retire the `chore/agent-harness` worktree + branch (Ethan confirms before deletion).
3. Fold `codex-projects/` index content into `wiki/projects/` and mark it superseded.

## Open questions (decide when reached, don't block)

- Whether `sources/` holds binaries (PDFs) in-repo or pointers to a local folder —
  decide when the first big source lands (repo bloat vs. portability).
- Scheduled-run mechanism: Claude Code scheduled agents vs. launchd + `claude -p` —
  pick whichever proves reliable on the Mac in Phase 1, keep the other as fallback.
- Per-task-type notification (push notification vs. morning report only).
