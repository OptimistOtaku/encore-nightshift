import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
export function atomic(file, text) {
  writeFileSync(file + '.tmp', text)
  renameSync(file + '.tmp', file)
}
export class Ledger {
  constructor(dir) {
    mkdirSync(dir, { recursive: true })
    this.dir = dir
    this.db = new DatabaseSync(join(dir, 'run.db'))
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, data TEXT);
      CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, data TEXT);
      CREATE TABLE IF NOT EXISTS meta (id TEXT PRIMARY KEY,data TEXT)`)
  }
  get(id) {
    return JSON.parse(
      this.db.prepare('select data from meta where id=?').get(id)?.data ??
        'null',
    )
  }
  set(id, value) {
    this.db
      .prepare('insert or replace into meta values(?,?)')
      .run(id, JSON.stringify(value))
  }
  log(kind, detail = {}) {
    const entry = {
      at: new Date().toISOString(),
      pid: process.pid,
      kind,
      ...detail,
    }
    this.db
      .prepare('INSERT INTO events(data) VALUES(?)')
      .run(JSON.stringify(entry))
    console.log(JSON.stringify(entry))
  }
  record(row) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare('INSERT INTO receipts VALUES (?,?)')
        .run(row.id, JSON.stringify(row))
      this.log('case', {
        id: row.id,
        ok: row.ok,
        issues: row.issues,
        exit: row.first.exit,
      })
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  has(id) {
    return Boolean(this.db.prepare('select 1 from receipts where id=?').get(id))
  }
  rows() {
    return this.db
      .prepare('select data from receipts order by rowid')
      .all()
      .map((r) => JSON.parse(r.data))
  }
  events() {
    return this.db
      .prepare('select data from events order by seq')
      .all()
      .map((r) => JSON.parse(r.data))
  }
  close() {
    this.db.close()
  }
}
