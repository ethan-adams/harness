---
name: ingest
description: Ingest a source (URL, file path, or pasted text) into the wiki as cited, interlinked topic pages, per the ingest-source playbook.
---

# /ingest — source → wiki

Input: `$ARGUMENTS` — the source (URL or path) and optionally the topic area.

Run the `~/dev/wiki/playbooks/ingest-source.md` playbook directly (no issue/claim step
needed for interactive ingests). If the topic area is ambiguous, infer it from
`~/dev/wiki/index.md` — create a new `topics/<area>/` only when nothing fits.

Deliver: capture source → write/extend pages → update `index.md` → append `log.md` →
one wiki commit `ingest: <title>`. Report pages created/updated and notable claims.
