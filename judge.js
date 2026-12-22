import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import { Ledger, atomic } from './ledger.js'
import { existsSync } from 'node:fs'
const name = 'judge-' + Date.now()
const dir = 'runs/' + name
const args = ['encore.js', '--run', name, ...process.argv.slice(2)]
const cut = Number(process.env.ENCORE_CUT || 7)
assert(Number.isInteger(cut) && cut >= 1 && cut < 32)
assert(!existsSync(dir))
async function run(kill) {
  const child = spawn(process.execPath, args, {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const ended = once(child, 'exit')
  let seen = 0
  for await (const line of createInterface({ input: child.stdout })) {
    console.log(line)
    if (kill && line.includes('"kind":"case"') && ++seen === cut)
      child.kill('SIGKILL')
  }
  const [code, signal] = await ended
  if (kill) assert.equal(signal, 'SIGKILL')
  else assert.equal(code, 0)
  return child.pid
}
function snapshot() {
  const s = new Ledger(dir)
  try {
    return {
      rows: s.rows(),
      events: s.events(),
      step: s.get('checkpoint').superstep,
    }
  } finally {
    s.close()
  }
}
const killed = await run(true)
const prior = snapshot()
assert(prior.rows.length >= cut)
const restarted = await run(false)
const after = snapshot()
assert.notEqual(killed, restarted)
assert(after.events.some((e) => e.kind === 'resume' && e.pid === restarted))
assert.deepEqual(after.rows.slice(0, prior.rows.length), prior.rows)
assert.equal(
  after.events.filter((e) => e.kind === 'case').length,
  after.rows.length,
)
assert.equal(after.events.filter((e) => e.kind === 'sonar').length, 1)
assert.equal(after.rows.filter((r) => !/[PR]/.test(r.pair)).length, 32)
const proof = {
  run: name,
  killed,
  restarted,
  signal: 'SIGKILL',
  savedStep: prior.step,
  preserved: prior.rows.length,
  completed: after.rows.length,
  repeated: 0,
  verifiedAt: new Date().toISOString(),
}
atomic(dir + '/restart-proof.json', JSON.stringify(proof, null, 2))
console.log(proof)
