// Replay the archived showcase without installing model dependencies or a database.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { experiment } from './lab.js'
const data = JSON.parse(
  readFileSync(new URL('./evidence/audit.json', import.meta.url), 'utf8'),
)
const id = process.argv[2] || data.decision.baseline.witness
const record = data.rows.find((row) => row.id === id)
if (!record) throw Error('Choose a case ID from the morning report.')
const result = experiment(record, {
  ...data.config,
  P: data.repair?.policy,
  R: data.revision?.policy,
})
const summary = (row) =>
  JSON.stringify([
    row.before,
    row.after,
    row.pending,
    row.issues,
    row.first.exit,
    row.second.exit,
  ])
assert.equal(
  summary(result),
  summary(record),
  'Fresh evidence differs from the archived case.',
)
console.log('Encore  /  ' + id + '  /  ' + (result.ok ? 'PASS' : 'FAIL'))
console.table(result.after)
console.log(
  'Pip · I reproduced the recorded outcome. ' +
    result.orders.length +
    ' expected, ' +
    result.after.length +
    ' issued.',
)
