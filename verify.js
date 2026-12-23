import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { inputFile } from './paths.js'
import { plan } from './lab.js'
const source = process.argv[2] === '-' ? 0 : inputFile(process.argv[2], ['.json'])
const input = JSON.parse(readFileSync(source, 'utf8'))
const { rows, events, decision, config } = input
const required = plan(config.seed)
if (input.repair?.policy) required.push(...plan(config.seed, true))
if (input.revision?.policy) required.push(...plan(config.seed, 'R'))
const receipts = events.filter((e) => e.kind === 'case')
assert.equal(rows.length, required.length)
assert.equal(new Set(receipts.map((e) => e.id)).size, required.length)
assert.equal(receipts.length, required.length)
const verdict = new Map()
for (const spec of required) {
  const row = rows.find((item) => item.id === spec.id)
  assert(row, 'Missing ' + spec.id)
  assert.equal(row.first.exit, spec.stop === 'none' ? 0 : 'SIGKILL')
  assert.equal(row.second.exit, 0)
  assert.equal(row.orders.length, spec.count + (row.depth || 0))
  assert.equal(new Set(row.orders).size, row.orders.length)
  assert.equal(
    row.before.length,
    spec.stop === 'none'
      ? row.orders.length
      : (row.slot || 0) + Number(spec.stop !== 'received'),
  )
  const correct = row.orders.every(
    (id) => row.after.filter((t) => t.purchase === id).length === 1,
  )
  const retained = row.before.every((a) =>
    row.after.some((b) => b.serial === a.serial && b.purchase === a.purchase),
  )
  const ok =
    correct &&
    retained &&
    row.pending === 0 &&
    row.after.length === row.orders.length
  assert.equal(row.ok, ok)
  assert.equal(receipts.find((e) => e.id === spec.id)?.ok, ok)
  verdict.set(spec.id, ok)
}
for (const [group, marker] of [
  ['baseline', null],
  ['patch', 'P'],
  ['revised', 'R'],
]) {
  const list = required.filter((r) =>
    marker ? r.pair.includes(marker) : !/[PR]/.test(r.pair),
  )
  assert.equal(list.length, decision[group].tested)
  assert.equal(
    list.filter((r) => !verdict.get(r.id)).length,
    decision[group].failed,
  )
}
assert.equal(events.at(-1).phase, 'finished')
if (input.gate.status !== 'OK' || decision.baseline.failed || input.repair)
  assert.equal(decision.status, 'HOLD')
console.log(
  'Consistent receipts:',
  required.length,
  '• Decision:',
  decision.status,
)
