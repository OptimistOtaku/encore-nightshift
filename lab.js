import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const worker = fileURLToPath(new URL('./worker.js', import.meta.url))

export function policy(value) {
  const { prefix, key } = value
  if (
    !Array.isArray(key) ||
    key.length < 1 ||
    key.length > 2 ||
    new Set(key).size !== key.length ||
    key.some((k) => !['job', 'fan', 'purchase'].includes(k)) ||
    typeof prefix !== 'string' ||
    !/^[-a-z0-9_/]{1,30}$/i.test(prefix) ||
    Object.keys(value).length !== 2
  )
    throw Error('Expected valid keys and a namespace')
  return { key, prefix }
}
export const loadPolicy = (file) =>
  policy(JSON.parse(readFileSync(file, 'utf8')))
export function plan(seed, patched = false) {
  const pairs = patched
    ? ['AP', 'PA', 'PP', 'BP', 'PB']
    : ['AA', 'BB', 'AB', 'BA']
  if (patched === 'R')
    for (let i = 0; i < pairs.length; i++)
      pairs[i] = pairs[i].replaceAll('P', 'R')
  const cases = []
  for (const pair of pairs)
    for (const stop of ['none', 'received', 'issued', 'acked'])
      for (const count of [1, 2])
        cases.push({
          id: [seed, pair, stop, count].join('-'),
          seed,
          pair,
          stop,
          count,
        })
  return cases
}
export function runWorker(file, release, stop, slot = 0) {
  const child = spawnSync(
    process.execPath,
    [worker, file, JSON.stringify(policy(release)), stop, String(slot)],
    {
      env: { NODE_NO_WARNINGS: '1' },
      encoding: 'utf8',
      timeout: 8000,
    },
  )
  if (child.error) throw child.error
  if (stop === 'none' ? child.status !== 0 : child.signal !== 'SIGKILL')
    throw Error(child.stderr || 'Unexpected worker exit')
  return { pid: child.pid, exit: child.signal ?? child.status }
}
export function prepare(db, { seed, count, depth = 0 }) {
  db.exec(`CREATE TABLE jobs(job TEXT PRIMARY KEY, purchase TEXT, fan TEXT, ack INTEGER DEFAULT 0);
    CREATE TABLE aliases(alias TEXT PRIMARY KEY, serial INTEGER);
    CREATE TABLE tickets(serial INTEGER PRIMARY KEY, key TEXT UNIQUE, purchase TEXT, fan TEXT)`)
  const orders = []
  for (let i = 0; i < count + depth; i++) {
    const id = seed * 100 + i
    orders.push('ORD-' + id)
    db.prepare('INSERT INTO jobs(job,purchase,fan) VALUES(?,?,?)').run(
      'QUEUE-' + id,
      orders[i],
      'FAN-' + seed,
    )
  }
  return orders
}
export function experiment(spec, releases) {
  const dir = mkdtempSync(join(tmpdir(), 'encore-'))
  const file = join(dir, 'issuer.db')
  const db = new DatabaseSync(file)
  try {
    const orders = prepare(db, spec)
    const ledger = () =>
      db.prepare('SELECT * FROM tickets ORDER BY serial').all()
    const first = runWorker(file, releases[spec.pair[0]], spec.stop, spec.slot)
    const before = ledger()
    const second = runWorker(file, releases[spec.pair[1]], 'none')
    const after = ledger()
    const pending = db
      .prepare('SELECT count(*) AS n FROM jobs WHERE ack=0')
      .get().n
    const issues = []
    for (const order of orders) {
      const tickets = after.filter((t) => t.purchase === order)
      if (tickets.length !== 1)
        issues.push(tickets.length ? 'duplicate' : 'lost')
    }
    if (pending) issues.push('pending')
    if (
      before.some(
        (b) =>
          !after.some(
            (a) => a.serial === b.serial && a.purchase === b.purchase,
          ),
      )
    )
      issues.push('changed serial')
    return {
      ...spec,
      orders,
      first,
      second,
      before,
      after,
      pending,
      issues,
      ok: issues.length === 0,
    }
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
