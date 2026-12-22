import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { prepare } from '../lab.js'
import { inspectCopy, preflight, rehearse } from '../retirement.js'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const policy = (...key) => ({ key, prefix: 'ticket/' })
const A = policy('purchase')
const B = policy('job')
const R = policy('purchase','job')

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  prepare(db, { seed: 1, count: 2 })
  return db
}
const sold = "INSERT INTO tickets VALUES(1,'ticket/ORD-100','ORD-100','FAN-1');"

test('a missing alias can be drained only when the other key is known', t => {
  const db = fixture(t)
  assert.equal(preflight(db,B).counts.unissued,2)
  db.exec(sold)
  assert.equal(preflight(db,B).action,'STOP')
  db.exec("INSERT INTO aliases VALUES('ticket/ORD-100',1)")
  assert.equal(preflight(db,B).action,'DRAIN')
  assert.equal(preflight(db,A).counts.covered,1)
  db.exec("INSERT INTO aliases VALUES('ticket/QUEUE-100',1)")
  assert.equal(preflight(db,B).action,'CONTINUE')
  db.exec("INSERT INTO tickets VALUES(2,'dup','ORD-100','FAN-1')")
  assert.equal(preflight(db,B).action,'STOP')
})
test('foreign or dangling aliases override a possible drain', t => {
  const db = fixture(t)
  db.exec(sold + "INSERT INTO aliases VALUES('ticket/ORD-100',1),('ticket/QUEUE-101',1)")
  assert.equal(preflight(db,B).action,'STOP')
  assert.equal(preflight(db,A).action,'STOP')
  db.exec('UPDATE aliases SET serial=99')
  assert.equal(preflight(db,B).action,'STOP')
  assert.throws(() => preflight(db,R))
  assert.throws(() => preflight(db,policy('fan')))
})
test('inspection leaves the input snapshot byte-for-byte unchanged', t => {
  const dir = mkdtempSync(join(tmpdir(), 'inspect-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const path = join(dir,'snap.db')
  const db = new DatabaseSync(path)
  prepare(db,{seed:1,count:2})
  db.close()
  const before = readFileSync(path)
  assert.equal(inspectCopy(path,A).action,'CONTINUE')
  assert.deepEqual(readFileSync(path),before)
})
test('a second crash before linking creates a duplicate in either direction', () => {
  for (const [from,to] of ['AB','BA']) {
    const spec = {from,to,seed:102,boundary:'received',count:2}
    const bad = rehearse({A,B,R},spec,false)
    assert.deepEqual(bad.attempts.map(a => a.exit),['SIGKILL','SIGKILL',0])
    assert.equal(bad.issued.length,3)
    assert.equal(bad.ok,false)
    const safe = rehearse({A,B,R},spec,true)
    assert.deepEqual(safe.attempts.map(a => a.role),['original','bridge','drain','successor'])
    assert.equal(safe.ok,true)
    assert.equal(safe.check.pending,0)
    assert.equal(safe.issued[0].serial,safe.saved.serial)
    const linked = rehearse({A,B,R},{...spec,boundary:'issued'},true)
    assert.equal(linked.ok,true)
    assert.equal(linked.attempts.length,3)
    assert.equal(linked.before.counts.covered,1)
  }
})
