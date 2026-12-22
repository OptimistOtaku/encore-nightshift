import { DatabaseSync } from 'node:sqlite'
const [file, config, stop, slot] = process.argv.slice(2)
const db = new DatabaseSync(file)
const policy = JSON.parse(config)
const next = db.prepare(
  'SELECT * FROM jobs WHERE ack = 0 ORDER BY rowid LIMIT 1',
)
const issue = db.prepare(
  'INSERT INTO tickets(key,purchase,fan) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING',
)
const find = db.prepare('SELECT serial FROM aliases WHERE alias=?')
const register = db.prepare('INSERT OR IGNORE INTO aliases VALUES(?,?)')
function issueOnce(row) {
  const keys = policy.key.map((name) => policy.prefix + row[name])
  db.exec('BEGIN IMMEDIATE')
  const known = new Set(
    keys.map((key) => find.get(key)?.serial).filter(Boolean),
  )
  if (known.size > 1)
    throw Error('Conflicting aliases require manual reconciliation')
  const serial = known.size
    ? [...known][0]
    : issue.run(keys[0], row.purchase, row.fan).lastInsertRowid
  for (const key of keys) register.run(key, serial)
  db.exec('COMMIT')
}
const acknowledge = db.prepare('UPDATE jobs SET ack=1 WHERE job=?')
let position = 0
function boundary(label) {
  if (label === stop && position === Number(slot))
    process.kill(process.pid, 'SIGKILL')
}
for (let row = next.get(); row; row = next.get()) {
  boundary('received')
  issueOnce(row)
  boundary('issued')
  acknowledge.run(row.job)
  boundary('acked')
  position++
}
db.close()
