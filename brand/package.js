import { readFileSync, writeFileSync } from 'node:fs'
import { assemble } from './assemble.js'
const file = (path) => new URL('../' + path, import.meta.url)
const data = JSON.parse(readFileSync(file('evidence/audit.json'), 'utf8'))
data.retirement = JSON.parse(readFileSync(file('evidence/retirement.json'), 'utf8'))
if (data.retirement.source !== data.events[0].run ||
    data.retirement.session !== data.revision.session)
  throw Error('Crash lab and archived Tirion run do not match')
const report = readFileSync(file('report.html'), 'utf8')
writeFileSync(file('index.html'), assemble(report, data, true))
