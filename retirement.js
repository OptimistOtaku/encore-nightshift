import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepare, runWorker, policy } from './lab.js'

// Inspect one consistent snapshot. A new job without a ticket is usually safe.
// A target alias bound to another purchase must never authorize a rollout.
function classify(row) {
  if (row.matches > 1 || row.wrongOwner || row.orphan || row.ambiguous) return 'conflict'
  if (row.matches && !row.mapped && !row.otherKey) return 'conflict'
  if (!row.matches) return 'unissued'
  return row.mapped ? 'covered' : 'missing'
}
export function preflight(db, target) {
  const { prefix, key } = policy(target)
  if (key.length !== 1 || !['job', 'purchase'].includes(key[0]))
    throw Error('Expected a single job or purchase key')
  const rows = db.prepare(`
    WITH pending AS (
      SELECT job, purchase, ? || CASE WHEN ? = 'job' THEN job ELSE purchase END AS lookup
        , ? || CASE WHEN ? = 'job' THEN purchase ELSE job END AS fallback,
          COUNT(*) OVER (PARTITION BY purchase) > 1 OR purchase IS NULL OR job IS NULL AS ambiguous
      FROM jobs WHERE ack = 0
    )
    SELECT p.job, p.purchase, COUNT(t.serial) AS matches,
      a.serial IS NOT NULL AS mapped,
      p.ambiguous, b.serial IS NOT NULL AS otherKey,
      (a.alias IS NOT NULL AND owner.serial IS NULL)
        OR (b.alias IS NOT NULL AND prior.serial IS NULL) AS orphan,
      (owner.serial IS NOT NULL AND owner.purchase IS NOT p.purchase)
        OR (prior.serial IS NOT NULL AND prior.purchase IS NOT p.purchase) AS wrongOwner
    FROM pending p LEFT JOIN tickets t ON t.purchase=p.purchase
    LEFT JOIN aliases a ON a.alias=p.lookup
    LEFT JOIN tickets owner ON owner.serial=a.serial
    LEFT JOIN aliases b ON b.alias=p.fallback
    LEFT JOIN tickets prior ON prior.serial=b.serial
    GROUP BY p.job, p.purchase, p.ambiguous, a.alias, a.serial, b.alias, b.serial,
             owner.serial, owner.purchase, prior.serial, prior.purchase
    ORDER BY p.job
  `).all(prefix, key[0], prefix, key[0])
  const counts = { conflict: 0, missing: 0, covered: 0, unissued: 0 }
  for (const row of rows) counts[classify(row)]++
  let action = 'CONTINUE'
  if (counts.missing) action = 'DRAIN'
  if (counts.conflict) action = 'STOP'
  return { pending: rows.length, counts, action }
}

export function inspectCopy(file, target) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return preflight(db, target)
  } finally {
    db.close()
  }
}

function reconcile(db, orders, saved) {
  const issued = db.prepare('SELECT * FROM tickets ORDER BY serial').all()
  const pending = db.prepare('SELECT COUNT(*) AS n FROM jobs WHERE ack=0').get().n
  const retained = issued.some(t => t.serial === saved.serial && t.purchase === saved.purchase)
  const exact = orders.every(id => issued.filter(t => t.purchase === id).length === 1)
  return { issued, pending, ok: !pending && retained && exact && issued.length === orders.length }
}

function perform(db, file, policies, spec, guarded) {
  const orders = prepare(db, spec)
  const attempts = []
  function run(role, name, boundary) {
    const worker = runWorker(file, policies[name], boundary)
    const ticketCount = db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n
    attempts.push({ role, name, boundary, ...worker, ticketCount, at: new Date().toISOString() })
  }
  run('original', spec.from, 'issued')
  const saved = db.prepare('SELECT * FROM tickets').get()
  run('bridge', 'R', spec.boundary)
  const target = policies[spec.to]
  const before = preflight(db, target)
  if (guarded && before.action === 'DRAIN') run('drain', 'R', 'none')
  const check = preflight(db, target)
  if (guarded && check.action !== 'CONTINUE') throw Error('Retirement blocked')
  run('successor', spec.to, 'none')
  return { ...spec, guarded, orders, attempts, before, check, saved, ...reconcile(db, orders, saved) }
}

export function rehearse(policies, spec, guarded) {
  const dir = mkdtempSync(join(tmpdir(), 'encore-drill-'))
  try {
    const file = join(dir, 'rehearsal.db')
    const db = new DatabaseSync(file)
    try {
      return perform(db, file, policies, spec, guarded)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
}
