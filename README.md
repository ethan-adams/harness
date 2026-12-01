# harness

This is the agent harness I use on my own repos. Claude Code agents pull tasks
from GitHub Issues across a few repos, follow a written playbook for that kind of
task, and their code has to get through an adversarial review before the task
counts as done.

It's personal tooling that I'm sharing as a reference. It's not a product, and
you'd need to write your own playbooks to run it (more on that below).

## Why I built this

A lot of my work this year has been harness engineering, and the way I think
about a harness is that it's basically CI for the worst possible engineer. The
models are great, but they're nondeterministic, and every so often one does
something no person would do on purpose. So you wrap it in checks that don't care
how confident it sounded.

I had agents shipping code in a couple of my own repos, and each repo had grown
its own copy of that process. This repo is me pulling the parts that actually
worked into one place, so I can hand it a backlog at night and get evidence back
in the morning.

The rule I tried to stick to is that the agent does the judgment work, like
reading the task, writing the change, and reviewing a diff. Plain code with tests
decides everything mechanical, like which task runs next, what counts as done,
and whether a review passes.

## What I was trying to learn

Mostly where to draw the line between what you trust a model with and what you
don't. The review gate is the best example. A few agents look for bugs, two more
agents try to knock down each thing they find, and then a fixed rule in code turns
all of that into pass or fail. If a reviewer crashes, the gate fails instead of
quietly passing.

Most of those rules came from things breaking. The first time I ran the gate on
its own code, it was defaulting to `origin/master` and passing on repos that use
`main`, because there was nothing to diff. Another time a reviewer hit an API
error, dropped out without saying anything, and the gate passed anyway. Both are
fixed and both have tests now.

The other lesson is that you're never really done. I went in thinking a harness
was a two week project. It's like, no. There's always one more nagging thing to
fix.

What I haven't done yet is measure how good the reviews actually are. The tests
prove the mechanics work, not that the reviewers catch real bugs. The next step
is a set of diffs with known bugs planted in them, so I can measure what the gate
catches and what it flags that isn't real.

## How a task flows

1. A GitHub issue gets labeled `agent-ready` in one of the repos listed in
   [`queue.toml`](queue.toml). It has to be opened by the repo owner or someone on
   that queue's `authors` list. A `type:` label (code, research, ops, content,
   pipeline) picks the playbook, and a `priority:` label sets the order.
2. [`bin/queue`](bin/queue) ranks open issues across all the repos by priority,
   then issue number, then repo order. It skips anything labeled `agent-running`,
   `blocked` or `decision-needed`. Claiming a task adds `agent-running` so a second
   run won't take it.
3. The [`/next`](.claude/skills/next/SKILL.md) skill loads the playbook for that
   `type:` and follows it. Playbooks are step by step procedures with their own
   bar for what "verified" means.
4. Code changes go through the review gate
   ([`review-gate.js`](.claude/workflows/review-gate.js)).
5. `bin/queue done <repo>#<n> -m "<evidence>"` posts the evidence, removes
   `agent-running`, and closes the issue. It won't close anything without `-m`.

If a task needs a call only I can make, the agent labels it `decision-needed`
and moves on. [`/batch`](.claude/skills/batch/SKILL.md) runs that loop for up to N
tasks and writes one report, and [`bin/nightly`](bin/nightly) runs `/batch`
overnight from launchd if you opt in (see [scheduling](scheduling/README.md)).

`bin/queue health` shows each repo's ready tasks, how long since something
finished, blocked issues nobody has touched in 3 days, and queues that are stuck.

## The review gate

Given a repo and a base ref, the gate does two passes. First, one skeptic agent
per area (correctness, scope and tests by default) reads the diff, and Codex can
give a second opinion from a different vendor
([`bin/codex-review`](bin/codex-review)). Second, every finding goes to two agents
whose job is to kill it. A finding only survives if neither one does.

The pass rule, which lives in code:

| What happened | Result |
| --- | --- |
| A `blocker` finding survives both refuters | gate fails |
| A `minor` finding survives | reported, doesn't block |
| A skeptic crashes or returns nothing | gate fails |
| Both refuters for a finding crash | finding is kept, marked unverified |
| Codex is missing, logged out, or crashes | reported, doesn't block |
| No `base` or `repoDir` given | error, it won't guess a default branch |

Codex is the one part that's allowed to fail open, so shipping never depends on a
second vendor being up. Its findings still have to get past the same refuters.

## Trust model

What an agent can do without asking, from the committed
[`.claude/settings.json`](.claude/settings.json): edit files in its working
directory, and run `bin/codex-review`. Everything else (`gh`, `git`, other shell
commands, edits anywhere else) goes through Claude Code's normal permission
prompt. Nobody's there to answer that prompt overnight, so those calls get
refused. That means the nightly run needs an allowlist you pick yourself. This
repo doesn't ship one.

Some things are always denied, even if someone would approve them: force pushes,
creating, deleting or editing repos, `gh secret`, printing the `gh` token or the
environment, reading `~/.ssh`, `~/.aws`, `~/.config/gh`, `~/.codex` or `.env`
files, and editing `.claude/settings*.json`, so an agent can't give itself more
permissions.

Issue text goes straight into the agent's prompt, so a hostile issue could try a
prompt injection. Two things keep strangers out. Only people with triage or write
access can add the `agent-ready` label, and `bin/queue` only takes issues opened by
the owner or a listed author. `bin/queue claim` checks both again on fresh data.
Anyone can comment on a public issue, so agents read a task with `bin/queue show`,
which prints only comments from trusted authors. `bin/queue health` hides labeled
issues from anyone else. Issue text never goes through a shell either.
`bin/queue` calls `gh` with argument lists.

The nightly run also loads
[`scheduling/unattended-settings.json`](scheduling/unattended-settings.json). It
denies edits to the harness itself: `bin/`, `queue.toml`, `CLAUDE.md`, `.claude/`,
`scheduling/`, and a few files in the home folder that run code at login. Without
it, an agent that may edit its working directory and run `bin/codex-review` could
rewrite that script and run anything.

What this doesn't cover: the deny rules match command prefixes, so a wrapped
command can get around them. There's no network restriction. The comment filter
only works if the agent reads tasks through `bin/queue show`, which the skills tell
it to do but nothing forces. Someone with write access can edit a trusted author's
issue or comment. And the Claude reviewers stay read
only because they're told to, not because something stops them. If you want real
isolation, run it in a container or a VM. More in [SECURITY.md](SECURITY.md).

## Running it

You need [Claude Code](https://docs.anthropic.com/en/docs/claude-code), the
[`gh`](https://cli.github.com/) CLI logged in, [`uv`](https://github.com/astral-sh/uv)
for `bin/queue`, and optionally the Codex CLI.

```sh
bin/queue list                       # ready tasks across all queues, in order
bin/queue next                       # the task /next would take, and its playbook
bin/queue health                     # stuck queues and stale labels
bin/queue show owner/repo#12         # the task text, trusted comments only
bin/queue claim owner/repo#12        # mark claimed
bin/queue done owner/repo#12 -m "evidence"
```

In a Claude Code session in this repo you also get `/next`, `/batch 3`, `/pulse`,
`/ingest <url>` and `/wiki-lint`.

The playbooks aren't in this repo. They live in a separate private notes repo at
`~/dev/wiki` (`playbooks/ship-code.md`, `ingest-source.md`, `ops-run.md`,
`content-batch.md`, `pipeline-run.md`, plus `index.md` and `log.md`). To run this
yourself, write your own playbooks at those paths and point `queue.toml` at your
repos.

## Tests

```sh
make check
```

That covers `bin/queue` (ranking, label filtering, the author check, claiming,
closing, the evidence rule, health) against a fake `gh`, the gate's pass rule and
argument checks with scripted stand-in agents, and shellcheck plus syntax checks on
the shell scripts. CI runs it on every push, along with gitleaks over the whole
history and CodeQL. These tests check the parts that are code. They don't measure
review quality, and the skills are instructions to the agent, not enforced code.

## Layout

| Path | What it is |
| --- | --- |
| `bin/queue` | The task queue CLI over GitHub Issues |
| `bin/codex-review` | Codex second opinion, prints findings for the gate |
| `bin/nightly` | Unattended `/batch` run with a prerequisite check |
| `.claude/workflows/review-gate.js` | The adversarial review gate |
| `.claude/skills/` | `/next`, `/batch`, `/pulse`, `/ingest`, `/wiki-lint` |
| `queue.toml` | Which repos are in the queue, and their default playbooks |
| `CLAUDE.md` | The rules agents follow in this repo |
| `VISION.md`, `PLAN.md` | The original direction and build plan |
| `scheduling/` | The opt in launchd job for nightly runs |
| `tests/` | Tests for the queue and the gate's pass rule |

## What it isn't

There's no UI or server, and nothing is deployed. It runs on one Mac. It doesn't
have its own sandbox beyond Claude Code's permission modes. There are no
embeddings or retrieval; agents find context by reading the notes repo's index.
And it doesn't replace each repo's own `CLAUDE.md`. When the two disagree on
specifics, the target repo wins.

## License

MIT
