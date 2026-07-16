# Harness — Vision

*Written with Ethan, 2026-07-15. This document is durable steering; agents follow it
without re-asking. Supersedes the `chore/agent-harness` branch of ethanadams.dev as the
direction for generalized agent work.*

## What this is

A **generalized agent harness**: one system Ethan uses to spawn agents that do many
different kinds of tasks — shipping code across his repos, research and knowledge work,
personal ops/automation, and content-generation pipelines. It pairs with a **central
LLM wiki** (`~/dev/wiki`, its own private repo) that follows Karpathy's LLM-wiki pattern
(gist: `karpathy/442a6bf555914893e9891c11519de94f`, April 2026): a persistent,
agent-maintained corpus of interlinked markdown that compounds instead of being
re-derived every session.

Division of responsibility:

- **Wiki** = the brain. What projects exist, their conventions, topic knowledge,
  decisions, and *playbooks* (per-task-type procedures). Agents read it first and write
  results back. Ethan reads it; agents maintain it.
- **Harness** = the hands. Skills and scripts that claim a task, load the matching
  playbook, spawn the right agents/workflow, verify, deliver, and log evidence.

## Decisions (2026-07-15, with Ethan)

1. **Scope: all four task types** — code shipping across repos, research/knowledge,
   personal ops & automation, content pipelines.
2. **New standalone repo; extract, don't grow in place.** The ethanadams.dev
   `bin/checks` + `/ship` machinery and the garden-nursery fast-ship variant keep
   working untouched. Their proven ideas (risk lanes, one-commit-per-task,
   `Harness-Managed: true` trailer + auto-revert, adversarial skeptic review, GitHub
   Issues as queue) get generalized here. Repos migrate onto this harness only after it
   proves itself; the stale `chore/agent-harness` worktree/branch is then retired.
3. **One central wiki repo** (`~/dev/wiki`), private, plain git + markdown,
   Obsidian-compatible. Not per-repo wikis; not inside the harness repo (knowledge must
   outlive harness code churn).
4. **Both execution modes from day one.** The same task definitions run interactively
   (Ethan opens a session, co-pilot or "drain the queue") and on a schedule
   (overnight autonomous batches that report evidence by morning).

## Constraints (durable)

- **Zero monthly cost.** Git + markdown + `gh` + local compute + Claude Code
  subscription. No paid services without explicit prior justification to Ethan.
- **Privacy.** The wiki repo is private and may reference private material. Nothing from it leaks into public repos or deployed
  surfaces. ethanadams.dev's private-tooling contract still governs that repo.
- **Two working modes** (unchanged from Ethan's global contract): co-pilot for fast
  small ships with micro-corrections; autonomous for planned batches run end-to-end
  with evidence reported at the end.
- **Skepticism about prior AI-generated docs.** Wiki pages record where a claim came
  from; the lint operation hunts contradictions and drift. Code is ground truth over
  docs.

## Non-goals

- Not a product, not deployed anywhere, no UI. It's local tooling.
- Not a replacement for per-repo CLAUDE.md contracts — those stay authoritative inside
  their repos; the wiki holds the cross-project layer and points at them.
- No embedding/RAG infrastructure until `index.md`-first lookup demonstrably stops
  scaling (Karpathy: fine to ~hundreds of pages). If that day comes, `qmd` (local,
  free) is the pre-approved escape hatch.
