# harness

A small harness that lets Claude Code agents pull tasks from GitHub Issues across
several repos, do each one by a written procedure, and pass an adversarial code review
before the work counts as done.

It is personal tooling for my own repos, published as a reference. It is not a
product and not a turnkey install (see [Running it](#running-it)).

## Why it exists

Agents are nondeterministic. The steps around them do not have to be. So the harness
splits the work:

- **Plain code decides the mechanics.** Which task runs next, how it is claimed,
  what "done" requires, and whether a review passes are all decided by code that has
  tests.
- **The agent does the judgment.** Reading the task, writing the change, and
  reviewing a diff are model work, and the model's output has to survive a check
  before anyone acts on it.

The review gate is the clearest case. Several agents look for bugs, other agents try
to knock each finding down, and a fixed rule in code turns their answers into pass or
fail. That rule fails closed: a reviewer that crashes fails the gate instead of
quietly passing it.

## How a task flows

1. **Queue.** A GitHub issue labeled `agent-ready` in any repo listed in
   [`queue.toml`](queue.toml), opened by a trusted author (see
   [Trust model](#trust-model)). Optional labels: `type:code|research|ops|content|pipeline`
   picks the procedure, `priority:critical|high|medium|low` sets the order.
2. **Pick and claim.** [`bin/queue`](bin/queue) ranks open issues across all repos by
   priority, then lowest issue number, then repo order in `queue.toml`. It skips
   issues labeled `agent-running`, `blocked`, or `decision-needed`. `claim` adds
   `agent-running` so a second run will not take the same task.
3. **Do the work.** The [`/next`](.claude/skills/next/SKILL.md) skill maps the
   `type:` label to a playbook (for example `type:code` uses `ship-code`) and follows
   it. Playbooks are step by step procedures with their own verification bar.
4. **Review gate.** Code changes go through
   [`review-gate.js`](.claude/workflows/review-gate.js) (details below).
5. **Close with evidence.** `bin/queue done <repo>#<n> -m "<evidence>"` comments the
   evidence, removes `agent-running`, and closes the issue. It refuses to close
   without `-m`.

If a task needs a call only a human can make, the agent labels it `decision-needed`,
releases it, and moves on. [`/batch`](.claude/skills/batch/SKILL.md) runs this loop
for up to N tasks and writes one report. [`bin/nightly`](bin/nightly) runs `/batch`
unattended from launchd (opt in, see [`scheduling/`](scheduling/README.md)).

`bin/queue health` reports per repo: ready tasks, days since the last completed task,
`blocked` issues untouched for 3 days (to escalate), and queues that are starved (work
ready, nothing finished in 4 days) or idle (nothing ready, nothing finished in 7 days).

## The review gate

[`review-gate.js`](.claude/workflows/review-gate.js) is a Claude Code workflow script.
Given a repo path and a base ref, it runs two phases:

1. **Find.** One skeptic agent per review dimension reads the diff against the base
   (default dimensions: correctness, scope, tests; callers can pass their own). An
   optional second opinion from OpenAI Codex ([`bin/codex-review`](bin/codex-review))
   reviews the same diff.
2. **Verify.** Every finding goes to two refuter agents told to kill it. A finding
   survives only if neither refutes it.

Pass rule, in code:

| Situation | Result |
| --- | --- |
| A `blocker` finding survives both refuters | gate fails |
| A `minor` finding survives | reported, does not block |
| A skeptic crashes or returns nothing | gate fails (fail closed) |
| Both refuters for a finding crash | finding is kept as unverified |
| Codex is missing, logged out, or crashes | reported as degraded, does not block |
| `base` or `repoDir` not given | throws; there is no default branch to guess |

Codex is deliberately the one fail open part, so shipping never depends on a second
vendor being up. Its findings still face the same refuters.

Several of these rules came from real failures recorded in the commit history. The
gate used to default to `origin/master` and pass vacuously on repos whose
branch is `main`; a skeptic that threw an API error used to drop out silently and let
the gate pass; and refuters used to judge findings without the dimension's lens.

## Trust model

**What an agent may do without asking**, from the committed
[`.claude/settings.json`](.claude/settings.json):

- Edit files in the session's working directory. Unattended runs use
  `--permission-mode acceptEdits`.
- Run `bin/codex-review`, the only command on the allowlist.

Everything else (`gh`, `git`, other shell commands, edits outside the working
directory) goes through Claude Code's normal permission prompt. An unattended run has
no one to answer that prompt, so those calls are refused. The nightly run therefore
needs an allowlist you choose yourself; this repo does not ship one.

**Always denied**, even when a prompt would be answered: force pushes, creating,
deleting, or editing repos (which covers visibility), `gh secret`, printing the `gh`
token or the environment, reading `~/.ssh`, `~/.aws`, `~/.config/gh`, `~/.codex`, and
`.env` files, and editing `.claude/settings*.json`, so an agent cannot widen its own
permissions.

**Where a human decides.** [`CLAUDE.md`](CLAUDE.md) tells the agent to stop for paid
services or credentials, anything that changes what is public or private, destructive
or irreversible operations, new personal facts, and product direction. The agent labels
those tasks `decision-needed` and moves on. This part is an instruction the agent
follows, not code.

**Untrusted input.**

- *Issue text* reaches the agent's prompt, so a hostile issue is a prompt injection
  risk. Two checks keep strangers out: an issue needs the `agent-ready` label, which
  only people with triage or write access can add, and `bin/queue` only lists or
  claims issues whose author is the repo owner or in that queue's `authors` list.
  Issue text never passes through a shell: `bin/queue` calls `gh` with argument lists,
  not a shell string.
- *Review gate arguments* (`base`, `repoDir`) end up in agents' git commands and in
  the Codex shell command, so both the gate and `bin/codex-review` reject anything
  outside plain ref and path characters.
- *The diff under review* is also untrusted: code can contain text aimed at the
  reviewers. Codex reviews in its read-only sandbox. The Claude reviewers are told to
  stay read-only, which is an instruction, not a sandbox.

**Logs.** `bin/nightly` appends the run's final output to `logs/<date>.log`. `logs/`
and `ops/` (local fallback reports) are gitignored. CI scans the full git history with
gitleaks.

**Not covered.** Deny rules match command prefixes, so a wrapped or rewritten command
can get past them. There is no network restriction. Comments on a trusted issue can
come from anyone, and an agent that reads them sees that text. For real isolation, run
the agent in a container or VM.

## Running it

Requirements: [Claude Code](https://docs.anthropic.com/en/docs/claude-code), the
[`gh`](https://cli.github.com/) CLI (logged in), [`uv`](https://github.com/astral-sh/uv)
for `bin/queue` (stdlib only Python), and optionally the Codex CLI.

```sh
bin/queue list                       # ready tasks across all queues, in order
bin/queue next                       # the task /next would take, and its playbook
bin/queue health                     # starvation and stale label report
bin/queue claim owner/repo#12        # mark claimed
bin/queue done owner/repo#12 -m "evidence"
```

Inside a Claude Code session in this repo: `/next`, `/batch 3`, `/pulse` (status from
live git and GitHub data), `/ingest <url>`, `/wiki-lint`.

**The playbooks are not in this repo.** They live in a separate private notes repo at
`~/dev/wiki` (`playbooks/ship-code.md`, `ingest-source.md`, `ops-run.md`,
`content-batch.md`, `pipeline-run.md`, plus `index.md` and `log.md`). To run the
harness yourself, write your own playbooks at those paths and point `queue.toml` at
your repos.

## Tests

```sh
make check
```

CI runs the same target on every push and pull request, plus gitleaks over the full
history and CodeQL. Dependabot keeps the pinned actions current. `make check` covers:

- `bin/queue`: ranking, label filtering, the trusted author check, claim and close
  calls, the evidence requirement, and health flags, run against a fake `gh` (no
  network).
- `review-gate.js`: the pass rule above and the argument checks, run with scripted
  stub agents (no model calls).
- Shell and plist syntax: `shellcheck` on `bin/codex-review`, `zsh -n` on
  `bin/nightly`.

The tests check the deterministic parts. They do not measure how good the agents'
reviews are, and the skills are instructions to the agent, not enforced code.

## Layout

| Path | What it is |
| --- | --- |
| `bin/queue` | Cross repo task queue CLI over GitHub Issues |
| `bin/codex-review` | Codex second opinion, prints findings JSON for the gate |
| `bin/nightly` | Unattended `/batch` run with a prerequisite check |
| `.claude/workflows/review-gate.js` | Adversarial review gate |
| `.claude/skills/` | `/next`, `/batch`, `/pulse`, `/ingest`, `/wiki-lint` |
| `queue.toml` | Registered repos and their default playbooks |
| `CLAUDE.md` | The contract agents follow in this repo |
| `VISION.md`, `PLAN.md` | Original direction and build plan |
| `scheduling/` | Opt in launchd job for the nightly run |
| `tests/` | Tests for the queue and the gate's pass rule |
| `SECURITY.md` | How to report a problem, and a summary of the trust model |

## Out of scope

- No UI, no server, nothing deployed. It runs on one Mac.
- No sandbox of its own beyond Claude Code's permission modes. Unattended runs use
  `acceptEdits` and the allowlist in `.claude/settings.json`.
- No embeddings or retrieval. Agents find context by reading the notes repo's index.
- It does not replace each repo's own `CLAUDE.md`. A target repo's rules win on
  specifics.

## License

MIT
