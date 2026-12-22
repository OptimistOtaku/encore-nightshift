import test from 'node:test'
import assert from 'node:assert/strict'
import { experiment, plan, loadPolicy, policy } from '../lab.js'
import { sonar } from '../review.js'
const A = loadPolicy('releases/box-office.json')
const B = loadPolicy('releases/queue.json')
const R = { key: ['purchase', 'job'], prefix: 'ticket/' }
const run = (pair, stop, count = 1, extra = {}) =>
  experiment({ pair, stop, count, seed: 72 }, { A, B, R, ...extra })
test('control groups recover with the original serial', () => {
  for (const p of ['AA', 'BB']) {
    const r = run(p, 'issued')
    assert.equal(r.first.exit, 'SIGKILL')
    assert.equal(r.second.exit, 0)
    assert.deepEqual(r.before, r.after)
    assert(r.ok)
  }
})
test('transition is unsafe only between issue and acknowledgement', () => {
  for (const stop of ['received', 'none', 'acked']) assert(run('AB', stop).ok)
  for (const p of ['AB', 'BA'])
    assert.deepEqual(run(p, 'issued').issues, ['duplicate'])
})
test('customer-level dedup loses a legitimate order', () => {
  const F = { key: ['fan'], prefix: 'ticket/' }
  assert.deepEqual(run('FF', 'issued', 2, { F }).issues, ['lost'])
})
test('alias registry preserves both identities and legitimate orders', () => {
  for (const pair of ['AR', 'RA', 'BR', 'RB', 'RR'])
    assert(run(pair, 'issued', 2).ok)
})
test('reject unknown or repeated fields', () => {
  for (const key of [[], ['path'], ['job', 'job'], ['purchase', 'job', 'fan']])
    assert.throws(() => policy({ key, prefix: 'x' }))
  assert.throws(() => policy({ ...A, program: 'invalid' }))
})
test('plans give unique receipt identities', () => {
  const rows = [...plan(42), ...plan(42, true), ...plan(42, 'R')]
  assert.equal(new Set(rows.map((x) => x.id)).size, 112)
})
const fake = (payload) => async () => ({
  ok: true,
  json: async () => payload.shift(),
})
const latest = { analyses: [{ revision: 'head', key: 'abc' }] }
const pass = { projectStatus: { status: 'OK' } }
test('gate rejects missing, stale or racing analyses', async () => {
  assert.equal((await sonar('', '')).status, 'UNVERIFIED')
  assert.equal((await sonar('demo', 'other', fake([latest]))).status, 'STALE')
  assert.equal(
    (
      await sonar(
        'demo',
        'head',
        fake([latest, pass, { issues: [] }, { analyses: [] }]),
      )
    ).status,
    'STALE',
  )
  assert.equal(
    (await sonar('demo', 'head', fake([latest, pass, { issues: [] }, latest])))
      .status,
    'OK',
  )
  assert.equal(
    (
      await sonar('demo', 'head', async () => {
        throw Error('offline')
      })
    ).status,
    'UNVERIFIED',
  )
})
