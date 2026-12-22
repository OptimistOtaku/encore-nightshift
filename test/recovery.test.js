import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { experiment, loadPolicy } from '../lab.js'
test('a later death does not duplicate the completed prefix of a queue', () => {
  const A = loadPolicy('releases/box-office.json')
  const B = loadPolicy('releases/queue.json')
  const row = experiment(
    { seed: 9, depth: 5, count: 2, slot: 4, pair: 'AB', stop: 'issued' },
    { A, B },
  )
  assert.equal(row.before.length, 5)
  assert.equal(row.after.length, 8)
  assert.deepEqual(row.issues, ['duplicate'])
  assert.deepEqual(row.before, row.after.slice(0, 5))
})
test(
  'the real Omega checkpoint survives coordinator death',
  { timeout: 90000 },
  () => {
    const run = spawnSync(process.execPath, ['judge.js'], {
      encoding: 'utf8',
      timeout: 80000,
    })
    assert.equal(run.status, 0, run.stderr)
    const id = JSON.parse(run.stdout.split('\n')[0]).run
    const evidence = JSON.parse(
      readFileSync('runs/' + id + '/evidence.json', 'utf8'),
    )
    assert.equal(evidence.rows.length, 32)
    assert.equal(evidence.decision.status, 'HOLD')
    assert.equal(evidence.decision.baseline.failed, 4)
    assert.equal(evidence.events.filter((e) => e.kind === 'resume').length, 1)
    const replay = spawnSync(
      process.execPath,
      [
        'encore.js',
        '--run',
        id,
        '--replay',
        evidence.decision.baseline.witness,
      ],
      { encoding: 'utf8' },
    )
    assert.equal(replay.status, 0, replay.stderr)
    assert.deepEqual(JSON.parse(replay.stdout).issues, ['duplicate'])
  },
)
