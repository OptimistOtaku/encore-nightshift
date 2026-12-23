import {
  existsSync,
  readFileSync,
  mkdirSync,
  appendFileSync,
  statfsSync,
} from 'node:fs'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { runId, runDirectory } from './paths.js'
import { atomic } from './ledger.js'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
const { values } = parseArgs({
  options: {
    name: { type: 'string', default: 'overnight' },
    minutes: { type: 'string', default: '375' },
  },
})
if (!/^[a-z0-9-]{1,36}$/.test(values.name)) throw Error('Invalid campaign name')
const duration = Number(values.minutes) * 60000
if (!(duration >= 1000 && duration <= 8 * 3600000))
  throw Error('Choose a duration of up to 480 minutes')
if (!process.env.ENCORE_MODEL)
  throw Error('Set ENCORE_MODEL to a local GGUF file')
const campaign = runId(values.name)
const dir = runDirectory(campaign)
mkdirSync(dir, { recursive: true })
const lock = new DatabaseSync(join(dir, 'campaign.db'))
lock.exec('BEGIN EXCLUSIVE')
const log = join(dir, 'shift.jsonl')
const summary = join(dir, 'summary.json')
const state = existsSync(summary)
  ? JSON.parse(readFileSync(summary, 'utf8'))
  : {
      started: new Date().toISOString(),
      duration,
      batches: 0,
      cases: 0,
      failed: 0,
      signals: 0,
      successfulRevisions: 0,
      intervals: 0,
    }
// Console progress is per process. Never echo values from a saved ledger.
let completedThisInterval = 0
function publish(kind, fields = {}) {
  const at = new Date().toISOString()
  const row = { at, kind, pid: process.pid, ...fields }
  appendFileSync(log, JSON.stringify(row) + '\n')
  if (kind === 'batch') completedThisInterval++
  console.log(JSON.stringify({ at, kind, completedThisInterval }))
  state.updated = at
  state.status = kind
  atomic(summary, JSON.stringify(state, null, 2))
}
if (state.status !== 'finished') {
  state.intervals++
  const start = Date.now()
  state.continuousMs = 0
  publish('begin', { interval: state.intervals, goalMs: duration })
  do {
    const space = statfsSync(dir)
    if (space.bavail * space.bsize < 512000000)
      throw Error('Storage reserve reached')
    const seed = 1000 + state.batches
    if (!Number.isSafeInteger(seed) || seed < 1000) throw Error('Invalid batch counter')
    const run = runId(campaign + '-' + seed)
    const args = [
      'encore.js',
      '--ai',
      '--repair',
      '--stress',
      '--run',
      run,
      '--seed',
      String(seed),
    ]
    const result = spawnSync(process.execPath, args, {
      timeout: 360000,
      encoding: 'utf8',
      maxBuffer: 4000000,
    })
    if (result.status !== 0) {
      publish('interrupted', {
        run,
        status: result.status,
        signal: result.signal,
      })
      throw Error(
        'Inspect ' +
          run +
          ' before restarting. ' +
          (result.error?.message || ''),
      )
    }
    const evidence = JSON.parse(
      readFileSync(join(runDirectory(run), 'evidence.json'), 'utf8'),
    )
    const { decision, rows, events } = evidence
    state.batches++
    state.cases += rows.length
    state.failed += rows.filter((r) => !r.ok).length
    state.signals += rows.filter((r) => r.first.exit === 'SIGKILL').length
    if (decision.revised.tested === 40 && !decision.revised.failed)
      state.successfulRevisions++
    state.continuousMs = Date.now() - start
    state.latest = run
    publish('batch', {
      run,
      seed,
      first: events[0].at,
      last: events.at(-1).at,
      handoffs: events.filter((e) => e.kind === 'handoff'),
      decision,
      elapsed: state.continuousMs,
      sessions: [evidence.repair?.session, evidence.revision?.session].filter(
        Boolean,
      ),
    })
  } while (state.continuousMs < duration)
  publish('finished', {
    cases: state.cases,
    continuousMs: state.continuousMs,
    interval: state.intervals,
  })
}
lock.close()
