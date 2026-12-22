// Embed the artwork, font data and run so each report can travel as one file.
import { readFileSync } from 'node:fs'
const read = (file, encoding = 'utf8') =>
  readFileSync(new URL(file, import.meta.url), encoding)
const uri = (type, file) => 'data:' + type + ';base64,' + read(file, 'base64')
export function assemble(report, data, showcase = false) {
  const assets = {
    PIP_ASSET: uri('image/svg+xml', 'pip.svg'),
    MANROPE_ASSET: uri('font/woff2', 'fonts/manrope.woff2'),
    FRAUNCES_ASSET: uri('font/woff2', 'fonts/fraunces.woff2'),
  }
  if (showcase) assets.NIGHT_ASSET = uri('image/svg+xml', 'night.svg')
  const parts = {
    '/*STYLE*/': read('style.css') + (showcase ? read('third.css') : ''),
    '<!--WELCOME-->': showcase ? read('welcome.html') + read('third.html') : '',
    '<!--START-->': showcase ? read('start.html') : '',
    '/*STORY*/': showcase ? read('story.js') + '\n' + read('third.js') : '',
    PAGE_TITLE: showcase
      ? 'Encore · Sleep on it. Wake up to proof.'
      : 'Encore · Pip’s morning report',
    PAGE_HOME: showcase ? '#welcome' : '#morning',
  }
  for (const [key, value] of Object.entries(parts))
    report = report.replace(key, () => value)
  for (const [key, value] of Object.entries(assets))
    report = report.replaceAll(key, value)
  return report.replace('/*DATA*/', () =>
    JSON.stringify(data).replaceAll('<', '\\u003c'),
  )
}
