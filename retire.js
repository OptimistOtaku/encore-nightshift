import { AgentWorkflowRunner, OmegaRuntime, ToolRegistry, defineWorkflow, inputStep, toolStep, outputStep, tool } from '@future-agi/omega-core'
import { readFileSync, mkdirSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { inputFile } from './paths.js'
import { atomic } from './ledger.js'
import { inspectCopy, rehearse } from './retirement.js'
import { policy } from './lab.js'

const { values } = parseArgs({ options: {
  audit: { type: 'string', default: 'evidence/audit.json' },
  database: { type: 'string' },
  target: { type: 'string', default: 'B' }
} })
const source = JSON.parse(readFileSync(inputFile(values.audit, ['.json']), 'utf8'))
const policies = { A: policy(source.config.A), B: policy(source.config.B) }

function scenarios() {
  const specs = []
  for (const [from, to] of ['AB', 'BA']) {
    for (const boundary of ['received', 'issued', 'acked']) {
      for (const count of [1, 2]) {
        const id = [source.config.seed, from + 'R' + to, boundary, count].join('-')
        specs.push({ id, from, to, boundary, count, seed: source.config.seed })
      }
    }
  }
  return specs
}

function getBridge() {
  const candidate = source.revision
  const summary = source.decision.revised
  if (summary.tested !== 40 || summary.failed || !candidate?.session ||
      candidate.outcome?.status !== 'completed') throw Error('No verified Tirion revision')
  const bridge = policy(candidate.policy)
  const keys = new Set([policies.A, policies.B].flatMap(r => r.key))
  if (keys.size !== 2 || !keys.has('purchase') || !keys.has('job') ||
      bridge.key.length !== 2 || !bridge.key.every(k => keys.has(k)) ||
      [policies.A, policies.B].some(r => r.prefix !== bridge.prefix || r.key.length !== 1))
    throw Error('This drill requires matching purchase and job releases and a two-key bridge')
  return bridge
}

async function drill() {
  policies.R = getBridge()
  const dir = join('runs', 'retirement-' + Date.now())
  mkdirSync(dir, { recursive: true })
  process.env.OMEGA_TOOL_JOURNAL_DIR = join(dir, 'journal')
  const receipt = {
    source: source.events[0].run, session: source.revision.session,
    policies, started: new Date().toISOString(), checkpoints: []
  }
  const tools = new ToolRegistry()
  function phase(name, guarded) {
    tools.register(tool({
      name, description: 'Retire the old key under ' + name,
      inputSchema: guarded ? { failing: 'string' } : {},
      execute: async ({ failing }) => {
        const specs = scenarios()
        if (guarded) specs.sort((a, b) => Number(b.id === failing) - Number(a.id === failing))
        const rows = specs.map(spec => rehearse(policies, spec, guarded))
        receipt[name] = rows
        const failures = rows.filter(row => !row.ok)
        const result = { tested: rows.length, failed: failures.length, witness: failures[0]?.id || 'none' }
        console.log(name, result)
        return result
      }
    }))
    const args = guarded ? { failing: '{{nodes.force.content.witness}}' } : {}
    return toolStep(name, name, { arguments: args, failOnError: true })
  }
  const workflow = defineWorkflow({
    id: 'retirement', name: 'Retire the old key',
    steps: [inputStep(), phase('force', false), phase('guard', true),
      outputStep('final', { inputFrom: 'nodes.guard.content' })]
  }).workflow
  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools }), agents: [],
    onEvent(event) {
      if (event.kind !== 'workflow.checkpointed') return
      const cp = event.checkpoint
      receipt.checkpoints.push({ at: new Date().toISOString(), workflow: event.workflowRunId,
        step: cp.superstep, phase: cp.phase, next: cp.nextNodeIds })
    }
  })
  const result = await runner.run(workflow, { input: { source: receipt.source } })
  if (result.status !== 'succeeded') throw Error(JSON.stringify(result.error || result.status))
  receipt.finished = new Date().toISOString()
  const file = join(dir, 'retirement.json')
  atomic(file, JSON.stringify(receipt, null, 2))
  console.log(file)
  if (receipt.guard.some(row => !row.ok)) process.exitCode = 1
}

if (values.database) {
  if (!['A', 'B'].includes(values.target)) throw Error('Target must be A or B')
  const state = inspectCopy(inputFile(values.database, ['.db', '.sqlite', '.sqlite3']), policies[values.target])
  console.log(JSON.stringify(state))
  if (state.action !== 'CONTINUE') process.exitCode = 2
} else await drill()
