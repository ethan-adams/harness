# Security

## Reporting a problem

Please do not put vulnerability details in a public issue. Use GitHub's private
vulnerability reporting ("Report a vulnerability" under the Security tab) if it is
available on this repo. If it is not, open an issue that only asks for a private
contact, with no details.

## What this repo trusts

The full trust model is in the README under [Trust model](README.md#trust-model). In
short:

- Issue text is untrusted input. `bin/queue` only queues or claims issues opened by a
  trusted author (the repo owner by default, or the `authors` list in `queue.toml`).
  `bin/queue show` drops comments from anyone else, and `bin/queue health` hides
  their labeled issues.
- The nightly run loads `scheduling/unattended-settings.json`, which denies edits to
  the harness's own scripts, queue config, skills, and schedule.
- Arguments that end up in shell commands or agent git commands are checked against a
  plain character set before use (`bin/codex-review`, `review-gate.js`), and
  `bin/queue` never passes issue text through a shell.
- `.claude/settings.json` denies force pushes, repo visibility and deletion changes,
  printing tokens or the environment, reading credential folders, and editing the
  agent's own permission files.
- CI runs gitleaks over the full git history and CodeQL over the JavaScript, Python,
  and workflow files.

These are guardrails, not a sandbox. See the README for what they do not cover.
