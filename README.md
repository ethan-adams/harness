# harness

Generalized agent harness for Ethan's work: code shipping across repos,
research/knowledge, personal ops, and content pipelines. Pairs with a private
knowledge repo (`~/dev/wiki`, following Karpathy's LLM-wiki pattern) — the wiki is
the brain, this repo is the hands.

**Note for visitors:** the wiki repo is private — it holds the playbooks the skills
load and the queue registry the docs reference, so this repo on its own is a
reference implementation, not a turnkey tool. To run it yourself, point the wiki
paths and `queue.toml` at your own repos. `bin/queue` is stdlib-only Python run via
[`uv`](https://github.com/astral-sh/uv).

- `VISION.md` — durable direction and decisions. `PLAN.md` — phased build plan.
- `CLAUDE.md` — the session contract agents follow.
- `queue.toml` + `bin/queue` — cross-repo GitHub-Issues task queue.
- `.claude/skills/` — `/next`, `/batch`, `/ingest`, `/wiki-lint`.
- `.claude/workflows/review-gate.js` — adversarial review gate for code tasks.
- `scheduling/` — opt-in launchd job for unattended nightly batch runs (still being
  hardened; `/batch` also runs interactively).

Task lifecycle: claim → load wiki playbook → execute → verify → deliver → log → evidence.
