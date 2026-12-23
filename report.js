import { assemble } from './brand/assemble.js'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { runDirectory } from './paths.js'
import { Ledger, atomic } from './ledger.js'
export function render(store) {
  const data = {
    config: store.get('config'),
    gate: store.get('sonar'),
    repair: store.get('repair'),
    revision: store.get('revision'),
    decision: store.get('decision'),
    rows: store.rows(),
    events: store.events(),
  }
  atomic(join(store.dir, 'evidence.json'), JSON.stringify(data, null, 2))
  atomic(
    join(store.dir, 'events.jsonl'),
    data.events.map((e) => JSON.stringify(e)).join('\n') + '\n',
  )
  const template = readFileSync(
    new URL('./report.html', import.meta.url),
    'utf8',
  )
  atomic(join(store.dir, 'report.html'), assemble(template, data))
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = new Ledger(runDirectory(process.argv[2] ?? 'shift'))
  try {
    render(store)
  } finally {
    store.close()
  }
}
