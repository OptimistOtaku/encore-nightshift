#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
name="shift-$(date -u +%Y%m%d-%H%M%S)"
export ENCORE_TIRION="${ENCORE_TIRION:-$(command -v tirion || true)}"
[[ -x "$ENCORE_TIRION" ]] || { echo 'Install Tirion CLI first.'; exit 1; }
[[ -f "${ENCORE_MODEL:-}" ]] || { echo 'Set ENCORE_MODEL to the absolute path to Qwen3 0.6B Q8 GGUF.'; exit 1; }
node -e 'if(+process.versions.node.split(".")[0]<24) throw Error("Node 24+ required")'
command -v zip >/dev/null
if [[ ! -d node_modules ]]; then npm ci --ignore-scripts; fi
mkdir -p runs
echo "Monitoring file: runs/$name/summary.json"
bash local.sh night --name "$name" --minutes 366 >"runs/$name.log" 2>&1
node --input-type=module - "$name" <<'JS'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir='runs/'+process.argv[2]+'/'
const summary=JSON.parse(readFileSync(dir+'summary.json'))
const events=readFileSync(dir+'shift.jsonl','utf8').trim().split('\n').map(x=>JSON.parse(x))
const batches=events.filter(e=>e.kind==='batch')
assert.equal(summary.status,'finished')
assert.equal(summary.intervals,1)
assert.equal(batches.length,summary.batches)
assert.equal(new Set(events.map(e=>e.pid)).size,1)
assert(Date.parse(batches.at(-1).last)-Date.parse(batches[0].first)>=21600000)
console.log(summary)
JS
for f in runs/"$name"-*/evidence.json;do node verify.js "$f";done > "runs/$name/checks.txt"
zip -q "runs/$name.zip" "runs/$name/"{summary.json,shift.jsonl,checks.txt} runs/"$name"-*/{events.jsonl,evidence.json}
echo "Validated archive: runs/$name.zip"
