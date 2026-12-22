import { readFileSync, writeFileSync } from 'node:fs'
import { assemble } from './assemble.js'
const file = (path) => new URL('../' + path, import.meta.url)
const data = JSON.parse(readFileSync(file('evidence/audit.json'), 'utf8'))
const report = readFileSync(file('report.html'), 'utf8')
writeFileSync(file('index.html'), assemble(report, data, true))
