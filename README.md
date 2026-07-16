# harness

Generalized agent harness for Ethan's work: code shipping across repos,
research/knowledge, personal ops, and content pipelines. Pairs with the
[`ethan-adams/wiki`](https://github.com/ethan-adams/wiki) corpus (Karpathy LLM-wiki
pattern) — the wiki is the brain, this repo is the hands.

- `VISION.md` — durable direction and decisions. `PLAN.md` — phased build plan.
- `CLAUDE.md` — the session contract agents follow.
- `queue.toml` + `bin/queue` — cross-repo GitHub-Issues task queue.
- `.claude/skills/` — `/next`, `/batch`, `/ingest`, `/wiki-lint`.
- `.claude/workflows/review-gate.js` — adversarial review gate for code tasks.
- `scheduling/` — nightly autonomous batch (opt-in launchd job).

Task lifecycle: claim → load wiki playbook → execute → verify → deliver → log → evidence.
