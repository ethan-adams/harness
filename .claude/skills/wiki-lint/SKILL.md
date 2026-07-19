---
name: wiki-lint
description: Health-check the wiki — contradictions, stale claims, orphan pages, missing links, and drift between wiki claims and actual code. Fix or flag; log the run.
---

# /wiki-lint — corpus health check

Input: `$ARGUMENTS` — optional scope (a directory or topic); default: whole wiki.

1. **Structure pass** (mechanical, do it yourself): every page reachable from
   `index.md`; every `[[link]]` resolves; `log.md` entries parse; no page duplicates
   another's subject.
2. **Truth pass** (fan out read-only agents — opus for code-vs-wiki drift
   verification, sonnet for citation spot-checks): for each `projects/` page in scope,
   verify its claims against the actual repo (code > docs — this is the drift rule made
   mechanical). For `topics/` pages, spot-check citations exist and support the claim.
3. **Direction pass** (sonnet, mechanical): each active project has exactly **one**
   live direction doc (its wiki loop-state/contract page or repo VISION.md — the
   project page names which). Extra or contradicting roadmaps get marked superseded
   with a pointer to the canonical one; genuinely conflicting direction gets flagged.
4. **Gate audit** (opus): for each active loop contract, check every exit/milestone
   gate against the [[loop-contract]] rule — a script, test, or count could decide
   it. Flag subjective gates (adjectives, panel scores) and any gate whose blocking
   task has sat `blocked` ≥3 days.
5. **Fix** what's unambiguous (broken links, stale status, superseded claims — note the
   supersession). **Flag** judgment calls as a `decision-needed` issue in
   `ethan-adams/harness` instead of guessing.
6. Append `log.md` (`## [date] lint | <scope>` + findings summary), commit
   `lint: <scope>`, report findings fixed vs. flagged.
