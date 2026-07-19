export const meta = {
  name: 'review-gate',
  description: 'Generalized adversarial review gate: parallel skeptics per dimension, every finding refuted twice before it can block',
  whenToUse: 'Called by playbooks before publishing. args: { base?: "origin/<default>", dimensions?: [{name, lens}], repoDir?: "/abs/path", model?: "opus", codex?: true }. Passes only when gatePassed is true. codex: false skips the cross-model Codex finder.',
  phases: [
    { title: 'Find', detail: 'one skeptic per review dimension' },
    { title: 'Verify', detail: 'two refuters per finding; unanimous survival required' },
  ],
}

// Generalized 2026-07-16 from ethanadams.dev ship-review.js. Behavior preserved:
// fail-closed on errored dimensions, unverified findings survive conservatively.

// Some callers deliver args as a JSON string — normalize before reading anything.
const input = typeof args === 'string' ? JSON.parse(args) : (args || {})
// No default base: the repos this gate serves disagree on master vs main, and a bad
// ref makes every skeptic diff nothing and the gate pass vacuously. Fail closed here.
if (!input.base) throw new Error('review-gate requires args.base (e.g. "origin/main") — no default')
if (!input.repoDir) throw new Error('review-gate requires args.repoDir (absolute path to the repo under review)')
const base = input.base
const repoDir = input.repoDir
// Skeptics/refuters are substantive review work — opus per the root CLAUDE.md model
// tiering, so the gate doesn't burn the session model on every finding.
const model = input.model || 'opus'
const where = `Work inside the repo at ${repoDir}. `

const DEFAULT_DIMENSIONS = [
  { name: 'correctness', lens: 'state, async, and boundary errors a real user of this change would hit' },
  { name: 'scope', lens: 'unrelated changes, stray files, complexity an existing utility already covers' },
  { name: 'tests', lens: 'changed behavior with no regression check, or tests asserting implementation not behavior' },
]
const dimensions = (input.dimensions && input.dimensions.length) ? input.dimensions : DEFAULT_DIMENSIONS

// Cross-model second opinion (harness#5): OpenAI Codex reviews the same diff as an
// extra finder; its findings face the same Claude refuters. Runs via a mechanical
// relay agent shelling out to bin/codex-review (Ethan's existing Codex subscription).
// Degrades instead of blocking: shipping must not hard-depend on OpenAI availability
// or plan limits, so a codex failure is reported (codexDegraded) but never fails the
// gate — unlike the Claude dimensions, which stay fail-closed.
const CODEX_FINDER = {
  name: 'codex-second-opinion',
  lens: 'independent cross-model review (OpenAI Codex) of the full diff',
  codex: true,
}
const finders = input.codex === false ? dimensions : [...dimensions, CODEX_FINDER]
let codexDegraded = null

const CODEX_RELAY =
  'You are a mechanical relay; do not review any code yourself and never edit files. ' +
  'Run exactly this command via Bash with the maximum timeout (600000): ' +
  `~/dev/harness/bin/codex-review --repo ${repoDir} --base ${base} 2>/dev/null — its stdout ` +
  'is a JSON object with a findings array; return those findings verbatim via structured ' +
  'output. Codex runs 10–30 minutes: if the command outlives the timeout and moves to a ' +
  'background task, wait and poll its output until it finishes — do not give up early. ' +
  'Only if it genuinely fails (nonzero exit, codex CLI missing or logged out, unparseable ' +
  'stdout) return findings: [] with codexError set to a one-line reason instead.'

const SKEPTIC =
  'You are a read-only adversarial reviewer. Never edit files; use read-only git commands and ' +
  'file reads. ' + where + 'Assume the author is a rival company that did a kind of bad job; ' +
  'demand evidence from the code in front of you. Style preferences and hypotheticals that ' +
  'depend on code not in this repo do not count. An empty result is a valid result — but ' +
  'ONLY after the diff command itself succeeded: if git cannot resolve the base ref or the ' +
  'diff/status commands fail, report THAT as a blocker finding (file "review-gate", line 0) ' +
  'instead of returning empty. '

const FINDINGS_SCHEMA = {
  type: 'object',
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['file', 'line', 'severity', 'summary', 'failure_scenario'],
        properties: {
          file: { type: 'string' },
          line: { type: 'integer' },
          severity: { type: 'string', enum: ['blocker', 'minor'] },
          summary: { type: 'string' },
          failure_scenario: { type: 'string' },
        },
      },
    },
  },
}

const CODEX_RELAY_SCHEMA = {
  ...FINDINGS_SCHEMA,
  properties: { ...FINDINGS_SCHEMA.properties, codexError: { type: 'string' } },
}

const VERDICT_SCHEMA = {
  type: 'object',
  required: ['refuted', 'reason'],
  properties: {
    refuted: { type: 'boolean' },
    reason: { type: 'string' },
  },
}

const failedDimensions = []

const results = await pipeline(
  finders,
  dimension =>
    dimension.codex
      ? agent(CODEX_RELAY, { label: 'find:codex', phase: 'Find', schema: CODEX_RELAY_SCHEMA, model: 'sonnet' })
      : agent(
          SKEPTIC +
            `Your dimension: ${dimension.name} — ${dimension.lens}. Review the working diff against ` +
            `base ${base} (git diff ${base}...HEAD, plus staged and untracked files — git status ` +
            `--porcelain). Report each defect with its exact file and line and a concrete failure ` +
            `scenario. Severity "blocker" = would ship a real bug, data/privacy leak, or broken ` +
            `check; otherwise "minor".`,
          { label: `find:${dimension.name}`, phase: 'Find', schema: FINDINGS_SCHEMA, model },
        ),
  (review, dimension) => {
    if (!review) {
      if (dimension.codex) {
        codexDegraded = 'codex relay agent errored'
        return []
      }
      failedDimensions.push(dimension.name)
      return []
    }
    if (dimension.codex && review.codexError) {
      codexDegraded = review.codexError
      return []
    }
    return parallel(
      review.findings.map(finding => () =>
        parallel(
          [1, 2].map(i => () =>
            agent(
              SKEPTIC +
                `Review dimension: ${dimension.name} — ${dimension.lens}. ` +
                `A ${dimension.name} reviewer of the diff vs ${base} reported this finding: ` +
                `${finding.file}:${finding.line} — ${finding.summary}. ` +
                `Claimed failure scenario: ${finding.failure_scenario}. ` +
                `Refuter #${i}: your job is to kill this finding. Re-read the actual code, check whether ` +
                `the claimed failure can really occur, and look for guards, callers, or tests that make it ` +
                `impossible. Default to refuted=true when the evidence is ambiguous.`,
              { label: `refute:${finding.file}:${finding.line}`, phase: 'Verify', schema: VERDICT_SCHEMA, model },
            ),
          ),
        ).then(verdicts => {
          const votes = verdicts.filter(Boolean)
          // Fail closed like the Find phase: if every refuter errored, the finding is
          // unverified and must survive rather than be silently discarded.
          const survives = votes.length === 0 || votes.every(v => !v.refuted)
          const reasons = votes.length === 0 ? ['unverified: all refuters errored; kept conservatively'] : votes.map(v => v.reason)
          return { ...finding, dimension: dimension.name, survives, unverified: votes.length === 0, verdicts: reasons }
        }),
      ),
    )
  },
)

// A stage-1 agent that THROWS (e.g. terminal API error) drops its item to null and
// skips stage 2, bypassing the failedDimensions handler there. Derive failures from
// the result slots too: every dimension must have produced a real result array.
results.forEach((r, i) => {
  if (Array.isArray(r)) return
  if (finders[i].codex) {
    codexDegraded = codexDegraded || 'codex relay agent errored'
  } else if (!failedDimensions.includes(finders[i].name)) {
    failedDimensions.push(finders[i].name)
  }
})

const confirmed = results.filter(Boolean).flat().filter(Boolean).filter(f => f.survives)
const blockers = confirmed.filter(f => f.severity === 'blocker')
const minors = confirmed.filter(f => f.severity === 'minor')
const gatePassed = blockers.length === 0 && failedDimensions.length === 0

log(
  `${blockers.length} blocker(s), ${minors.length} minor finding(s) survived adversarial verification` +
    (failedDimensions.length ? `; FAILED dimensions (gate does not pass): ${failedDimensions.join(', ')}` : '') +
    (codexDegraded ? `; codex second opinion DEGRADED (non-blocking): ${codexDegraded}` : ''),
)

return { gatePassed, blockers, minors, failedDimensions, codexDegraded }
