import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

// A run ID is both a directory name and a single child-process argument.
export function runId(value) {
  const id = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,69}$/.exec(value)?.[0]
  if (!id || id !== value || id === 'kaggle-v1')
    throw Error('Invalid or reserved run name')
  return id
}

export function runDirectory(value) {
  const dir = join('runs', runId(value))
  for (const path of ['runs', dir]) {
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (stat && !stat.isDirectory()) throw Error('Expected a local run directory')
  }
  if (lstatSync(dir, { throwIfNoEntry: false })) {
    const entries = readdirSync(dir, { withFileTypes: true })
    if (entries.some(entry => entry.isSymbolicLink()))
      throw Error('Unexpected link in run directory')
  }
  return dir
}

// Select an existing regular file from the checkout, never a device or SQLite URI.
export function inputFile(value, extensions) {
  const root = realpathSync('.')
  const parts = relative(root, resolve(value)).split(sep)
  if (parts.includes('..') || !extensions.some(ext => parts.at(-1).endsWith(ext)))
    throw Error('Expected a local file of the requested type')
  let dir = root
  for (const part of parts) {
    const entry = readdirSync(dir, { withFileTypes: true }).find(item => item.name === part)
    if (!entry || !(entry.isFile() || entry.isDirectory())) throw Error('Expected a local input')
    dir = join(dir, entry.name)
  }
  if (!lstatSync(dir).isFile()) throw Error('Expected a regular input file')
  return dir
}
