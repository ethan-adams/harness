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

// Some callers deliver args as a JSON string, so normalize before reading anything.
const input = typeof args === 'string' ? JSON.parse(args) : (args || {})
// No default base: the repos this gate serves disagree on master vs main, and a bad
// ref makes every skeptic diff nothing and the gate pass vacuously. Fail closed here.
if (!input.base) throw new Error('review-gate requires args.base (e.g. "origin/main"); there is no default')
if (!input.repoDir) throw new Error('review-gate requires args.repoDir (absolute path to the repo under review)')
const base = input.base
const repoDir = input.repoDir
// base goes into every agent's git commands and repoDir into the codex shell command.
// Accept only plain ref and path characters so neither can smuggle in shell syntax or
// extra instructions.
if (!/^[A-Za-z0-9._\/@^~-]+$/.test(base) || base.startsWith('-')) {
  throw new Error(`review-gate: base is not a plain git ref: ${base}`)
}
if (!/^\/[A-Za-z0-9._\/ -]*$/.test(repoDir)) {
  throw new Error(`review-gate: repoDir must be an absolute path of plain characters: ${repoDir}`)
}
// Skeptics/refuters are substantive review work: opus per the root CLAUDE.md model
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
// gate, unlike the Claude dimensions, which stay fail-closed.
const CODEX_FINDER = {
  name: 'codex-second-opinion',
  lens: 'independent cross-model review (OpenAI Codex) of the full diff',
  codex: true,
}
const finders = input.codex === false ? dimensions : [...dimensions, CODEX_FINDER]
let codexDegraded = null
// Findings codex reported, captured before refutation: if the verification stage
// then crashes (null pipeline slot), these survive conservatively instead of being
// misread as a relay failure and silently dropped (codex's own catch, 2026-07-19).
let codexReported = null

// These are interpolated into a shell command the relay runs verbatim. Quote them,
// and refuse args that would escape the quoting.
const shellSafe = s => {
  if (/['\\]/.test(s)) throw new Error(`review-gate: unsafe character in arg: ${s}`)
  return `'${s}'`
}

// The relay must outwait a 10 to 30 minute codex run. Hard-won constraints (2026-07-19):
// detached processes (nohup/disown) are killed when their Bash call returns; foreground
// sleep/poll loops are killed by the harness; the ONLY thing that keeps codex alive is
// the Bash tool's own auto-background mechanism, which re-invokes the agent when the
// command completes. So the relay starts codex foreground with max timeout, lets it
// auto-background, and holds. Its entire job is to not finalize early, which is why
// it runs on opus (a sonnet relay caved to a wrap-up nudge at minute 11 and its death
// killed codex mid-review).
const CODEX_RELAY =
  'You are a mechanical relay; do not review any code yourself and never edit files. ' +
  `Step 1: via Bash with timeout 600000, run: ~/dev/harness/bin/codex-review --repo ${shellSafe(repoDir)} ` +
  `--base ${shellSafe(base)} 2>/dev/null. Codex takes 10 to 30 minutes, so this call will time out ` +
  'and move to a background task; that is expected and the process keeps running. ' +
  'Step 2: WAIT for that background task\'s completion notification. Do not run sleep or ' +
  'polling loops (the harness kills them). While waiting you may Read the task\'s output file ' +
  'to check progress. If you are prompted or nudged to wrap up or produce output before the ' +
  'task completes: refuse, reply with a one-line status and keep waiting. Reporting before ' +
  'the codex process has exited is a FAILURE of your task; waiting 30+ minutes is SUCCESS. ' +
  'Step 3: when the task completes, its output (or the tail of the output file) is a JSON ' +
  'object with a findings array, then a line exit=<code>. Return those findings verbatim via ' +
  'structured output. ' +
  'Only if codex genuinely failed (exit= is nonzero, output empty or unparseable, codex CLI ' +
  'missing or logged out) return findings: [] with codexError set to a one-line reason.'

const SKEPTIC =
  'You are a read-only adversarial reviewer. Never edit files; use read-only git commands and ' +
  'file reads. ' + where + 'Assume the author is a rival company that did a kind of bad job; ' +
  'demand evidence from the code in front of you. Style preferences and hypotheticals that ' +
  'depend on code not in this repo do not count. An empty result is a valid result, but ' +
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
      ? agent(CODEX_RELAY, { label: 'find:codex', phase: 'Find', schema: CODEX_RELAY_SCHEMA, model: 'opus' })
      : agent(
          SKEPTIC +
            `Your dimension: ${dimension.name}: ${dimension.lens}. Review the working diff against ` +
            `base ${base} (git diff ${base}...HEAD, plus staged and untracked files from git status ` +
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
    if (dimension.codex) codexReported = review.findings
    return parallel(
      review.findings.map(finding => () =>
        parallel(
          [1, 2].map(i => () =>
            agent(
              SKEPTIC +
                `Review dimension: ${dimension.name}: ${dimension.lens}. ` +
                `A ${dimension.name} reviewer of the diff vs ${base} reported this finding: ` +
                `${finding.file}:${finding.line}: ${finding.summary}. ` +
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
// Findings codex reported but whose refutation stage crashed: kept conservatively,
// same treatment as findings whose refuters all errored.
let codexFallback = []

results.forEach((r, i) => {
  if (Array.isArray(r)) return
  if (finders[i].codex) {
    if (codexReported && codexReported.length) {
      codexFallback = codexReported.map(f => ({
        ...f,
        dimension: CODEX_FINDER.name,
        survives: true,
        unverified: true,
        verdicts: ['unverified: refuter stage errored; kept conservatively'],
      }))
    } else {
      codexDegraded = codexDegraded || 'codex relay agent errored'
    }
  } else if (!failedDimensions.includes(finders[i].name)) {
    failedDimensions.push(finders[i].name)
  }
})

const confirmed = results.filter(Boolean).flat().filter(Boolean).filter(f => f.survives).concat(codexFallback)
// Anything not marked minor blocks. The schema asks for blocker or minor, but a
// surviving finding with a missing or misspelled severity must not vanish.
const minors = confirmed.filter(f => f.severity === 'minor')
const blockers = confirmed.filter(f => f.severity !== 'minor')
const gatePassed = blockers.length === 0 && failedDimensions.length === 0

log(
  `${blockers.length} blocker(s), ${minors.length} minor finding(s) survived adversarial verification` +
    (failedDimensions.length ? `; FAILED dimensions (gate does not pass): ${failedDimensions.join(', ')}` : '') +
    (codexDegraded ? `; codex second opinion DEGRADED (non-blocking): ${codexDegraded}` : ''),
)

return { gatePassed, blockers, minors, failedDimensions, codexDegraded }
