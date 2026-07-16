export const meta = {
  name: 'review-gate',
  description: 'Generalized adversarial review gate: parallel skeptics per dimension, every finding refuted twice before it can block',
  whenToUse: 'Called by playbooks before publishing. args: { base?: "origin/<default>", dimensions?: [{name, lens}], repoDir?: "/abs/path" }. Passes only when gatePassed is true.',
  phases: [
    { title: 'Find', detail: 'one skeptic per review dimension' },
    { title: 'Verify', detail: 'two refuters per finding; unanimous survival required' },
  ],
}

// Generalized 2026-07-16 from ethanadams.dev ship-review.js. Behavior preserved:
// fail-closed on errored dimensions, unverified findings survive conservatively.

const base = (args && args.base) || 'origin/master'
const repoDir = (args && args.repoDir) || null
const where = repoDir ? `Work inside the repo at ${repoDir}. ` : ''

const DEFAULT_DIMENSIONS = [
  { name: 'correctness', lens: 'state, async, and boundary errors a real user of this change would hit' },
  { name: 'scope', lens: 'unrelated changes, stray files, complexity an existing utility already covers' },
  { name: 'tests', lens: 'changed behavior with no regression check, or tests asserting implementation not behavior' },
]
const dimensions = (args && args.dimensions && args.dimensions.length) ? args.dimensions : DEFAULT_DIMENSIONS

const SKEPTIC =
  'You are a read-only adversarial reviewer. Never edit files; use read-only git commands and ' +
  'file reads. ' + where + 'Assume the author is a rival company that did a kind of bad job; ' +
  'demand evidence from the code in front of you. Style preferences and hypotheticals that ' +
  'depend on code not in this repo do not count. An empty result is a valid result. '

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
  dimensions,
  dimension =>
    agent(
      SKEPTIC +
        `Your dimension: ${dimension.name} — ${dimension.lens}. Review the working diff against ` +
        `base ${base} (git diff ${base}...HEAD, plus staged and untracked files — git status ` +
        `--porcelain). Report each defect with its exact file and line and a concrete failure ` +
        `scenario. Severity "blocker" = would ship a real bug, data/privacy leak, or broken ` +
        `check; otherwise "minor".`,
      { label: `find:${dimension.name}`, phase: 'Find', schema: FINDINGS_SCHEMA },
    ),
  (review, dimension) => {
    if (!review) {
      failedDimensions.push(dimension.name)
      return []
    }
    return parallel(
      review.findings.map(finding => () =>
        parallel(
          [1, 2].map(i => () =>
            agent(
              SKEPTIC +
                `A ${dimension.name} reviewer of the diff vs ${base} reported this finding: ` +
                `${finding.file}:${finding.line} — ${finding.summary}. ` +
                `Claimed failure scenario: ${finding.failure_scenario}. ` +
                `Refuter #${i}: your job is to kill this finding. Re-read the actual code, check whether ` +
                `the claimed failure can really occur, and look for guards, callers, or tests that make it ` +
                `impossible. Default to refuted=true when the evidence is ambiguous.`,
              { label: `refute:${finding.file}:${finding.line}`, phase: 'Verify', schema: VERDICT_SCHEMA },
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

const confirmed = results.filter(Boolean).flat().filter(Boolean).filter(f => f.survives)
const blockers = confirmed.filter(f => f.severity === 'blocker')
const minors = confirmed.filter(f => f.severity === 'minor')
const gatePassed = blockers.length === 0 && failedDimensions.length === 0

log(
  `${blockers.length} blocker(s), ${minors.length} minor finding(s) survived adversarial verification` +
    (failedDimensions.length ? `; FAILED dimensions (gate does not pass): ${failedDimensions.join(', ')}` : ''),
)

return { gatePassed, blockers, minors, failedDimensions }
