import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ToolRegistry,
  ProviderRegistry,
  tool,
  defineWorkflow,
  inputStep,
  agentStep,
  toolStep,
  outputStep,
} from '@future-agi/omega-core'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { Ledger, atomic } from './ledger.js'
import { loadPolicy, experiment, plan } from './lab.js'
import { sonar, propose } from './review.js'
import { openModel } from './inference.js'
import { render } from './report.js'

const { values: args } = parseArgs({
  options: {
    run: { type: 'string', default: 'shift' },
    seed: { type: 'string', default: '101' },
    base: { type: 'string', default: 'releases/box-office.json' },
    next: { type: 'string', default: 'releases/queue.json' },
    stress: { type: 'boolean' },
    repair: { type: 'boolean' },
    ai: { type: 'boolean' },
    replay: { type: 'string' },
    status: { type: 'boolean' },
  },
})
if (!/^[a-zA-Z0-9_-]{1,70}$/.test(args.run)) throw Error('Invalid run name')
const dir = join('runs', args.run)
const file = (name) => join(dir, name)
const git = (...argv) => {
  const binary = process.env.ENCORE_GIT || '/usr/bin/git'
  if (!binary.startsWith('/')) throw Error('Set an absolute ENCORE_GIT path')
  const cmd = spawnSync(binary, argv, { encoding: 'utf8' })
  return cmd.status === 0 ? cmd.stdout.trim() : null
}
function settings() {
  const clean =
    git('status', '--porcelain') === '' &&
    Boolean(git('ls-files', '--error-unmatch', '--', args.base, args.next))
  const revision = clean ? git('rev-parse', '--verify', 'HEAD') : null
  const seed = Number(args.seed)
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > 99999999)
    throw Error('Seed must be 1..99999999')
  return {
    A: loadPolicy(args.base),
    B: loadPolicy(args.next),
    seed,
    stress: Boolean(args.stress),
    ai: Boolean(args.ai),
    repair: Boolean(args.repair),
    project: process.env.SONAR_PROJECT || null,
    revision: revision || null,
  }
}
function inspect(store) {
  if (args.status) {
    console.log({
      config: store.get('config'),
      checkpoint: store.get('checkpoint')?.nextNodeIds,
      completed: store.rows().length,
      decision: store.get('decision'),
    })
    return
  }
  const original = store.rows().find((row) => row.id === args.replay)
  if (!original) throw Error('Unknown case')
  const result = experiment(original, {
    ...store.get('config'),
    P: store.get('repair')?.policy,
    R: store.get('revision')?.policy,
  })
  console.log(JSON.stringify(result, null, 2))
  if (JSON.stringify(result.after) !== JSON.stringify(original.after))
    process.exitCode = 1
}
function sweep(store, releases, patched, priority = '') {
  const cases = plan(releases.seed, patched)
  // Enumerate queue shapes diagonally. All release pairs see the same workload.
  if (releases.stress) {
    const n = releases.seed - 1000
    if (n < 0) throw Error('Stress seeds start at 1000')
    const depth = Math.floor((Math.sqrt(8 * n + 1) - 1) / 2)
    const slot = n - (depth * (depth + 1)) / 2
    for (const spec of cases) Object.assign(spec, { depth, slot })
  }
  const preferred = ['issued', 'acked', 'received'].find((name) =>
    priority.toLowerCase().includes(name),
  )
  cases.sort(
    (x, y) => Number(y.stop === preferred) - Number(x.stop === preferred),
  )
  let reused = 0
  for (const spec of cases) {
    if (store.has(spec.id)) {
      reused++
      continue
    }
    store.record(experiment(spec, releases))
  }
  store.log('sweep', { patched, reused, planned: cases.length })
  return store.rows().filter((row) => cases.some((c) => c.id === row.id))
}
function summarize(rows) {
  const failed = rows
    .filter((r) => !r.ok)
    .sort((x, y) => x.count - y.count || x.id.localeCompare(y.id))
  return {
    tested: rows.length,
    failed: failed.length,
    witness: failed[0]?.id ?? 'none',
    issues: failed[0]?.issues.join(',') ?? 'none',
    pairs: [...new Set(failed.map((r) => r.pair))].sort((a, b) => a.localeCompare(b)).join(','),
  }
}
function repair(store, config, note) {
  const old = store.get('repair')
  if (old) return old
  const witness = store
    .rows()
    .find((r) => r.id === summarize(store.rows()).witness)
  if (!witness || !config.repair) return { status: 'skipped' }
  if (store.get('requested'))
    return {
      status: 'uncertain',
      reason: 'Prior request incomplete. Reconcile manually.',
    }
  store.set('requested', true)
  store.log('tirion.request', { witness: witness.id })
  let answer
  try {
    answer = {
      status: 'proposed',
      ...propose(config, witness, note, store.get('sonar')?.issues),
    }
    if (answer.outcome?.status !== 'completed' || !answer.session)
      throw Error('Tirion did not confirm completion')
  } catch (error) {
    answer = { status: 'blocked', reason: error.message.slice(0, 120) }
  }
  store.set('repair', answer)
  store.log('tirion.result', answer)
  return answer
}
function retryRepair(store, config) {
  const rows = store.rows().filter((r) => r.pair.includes('P'))
  const witness = rows.find((r) => r.id === summarize(rows).witness)
  if (!witness) return { status: 'unnecessary' }
  if (store.get('revision')) return store.get('revision')
  if (store.get('retried')) return { status: 'uncertain' }
  store.set('retried', true)
  store.log('tirion.retry', { witness: witness.id })
  let result
  try {
    result = propose(
      config,
      witness,
      'Preserve both directions.',
      store.get('sonar')?.issues,
      store.get('repair').policy,
    )
    if (result.outcome?.status !== 'completed' || !result.session)
      throw Error('Incomplete review')
  } catch (error) {
    result = { status: 'blocked', reason: error.message.slice(0, 120) }
  }
  store.set('revision', result)
  store.log('tirion.revision', result)
  return result
}
function finish(store, config) {
  const rows = store.rows()
  const baseline = summarize(rows.filter((r) => !/[PR]/.test(r.pair)))
  const patch = summarize(rows.filter((r) => r.pair.includes('P')))
  const revised = summarize(rows.filter((r) => r.pair.includes('R')))
  const gate = store.get('sonar')
  const reasons = []
  if (baseline.failed)
    reasons.push('The proposed release violates the ticket contract.')
  if (baseline.tested !== 32) reasons.push('Required tests are missing.')
  if (gate?.status !== 'OK')
    reasons.push('Current main quality gate is unverified or failed.')
  if (patch.failed && (!revised.tested || revised.failed))
    reasons.push(
      'The suggested policy is unsafe for existing jobs. Reconcile issued tickets before migration.',
    )
  if (store.get('requested'))
    reasons.push(
      'The generated policy is unmerged and has no separate quality analysis.',
    )
  const decision = {
    status: reasons.length ? 'HOLD' : 'REVIEW',
    reasons,
    baseline,
    patch,
    revised,
  }
  let approvedLocal = null
  if (patch.tested === 40 && !patch.failed) approvedLocal = 'repair'
  if (revised.tested === 40 && !revised.failed) approvedLocal = 'revision'
  if (approvedLocal && args.next === 'releases/queue.json') {
    const before = readFileSync(args.next, 'utf8').trimEnd().split('\n')
    const after = JSON.stringify(store.get(approvedLocal).policy)
    const patchText = [
      '--- a/releases/queue.json',
      '+++ b/releases/queue.json',
      '@@ -1,' + before.length + ' +1,1 @@',
      ...before.map((s) => '-' + s),
      '+' + after,
      '',
    ].join('\n')
    atomic(file('review.patch'), patchText)
  }
  store.set('decision', decision)
  store.log('decision', decision)
  return decision
}
function build(store, config, llm) {
  const tools = new ToolRegistry()
  const steps = [inputStep()]
  const agents = []
  function addTool(name, execute, args = {}) {
    tools.register(
      tool({
        name,
        description: 'Encore ' + name,
        inputSchema: Object.fromEntries(
          Object.keys(args).map((k) => [k, 'string']),
        ),
        execute,
      }),
    )
    steps.push(toolStep(name, name, { arguments: args, failOnError: true }))
  }
  function addAgent(id, instructions, input) {
    if (!llm) return
    const spec = {
      id,
      name: id,
      model: llm.provider.id,
      tools: [],
      instructions,
    }
    agents.push(spec)
    steps.push(agentStep(id, spec, { input }))
  }
  addTool('quality', async () => {
    const gate =
      store.get('sonar') ?? (await sonar(config.project, config.revision))
    store.set('sonar', gate)
    store.log('sonar', gate)
    return gate
  })
  addAgent(
    'scout',
    'Choose which crash boundary to test first. Answer one word: received, issued, or acked.',
    'Worker writes a ticket before acknowledgement. Its retry key changes from ' +
      config.A.key +
      ' to ' +
      config.B.key +
      '. Which boundary risks duplicates?',
  )
  addTool(
    'examine',
    async ({ priority = '' }) => {
      store.log('handoff', {
        from: llm ? 'scout' : 'plan',
        to: 'examiner',
        priority,
      })
      return summarize(sweep(store, config, false, priority))
    },
    llm ? { priority: '{{nodes.scout.content}}' } : {},
  )
  addAgent(
    'analyst',
    'You are a job recovery specialist. Give one short recommendation for the repair worker. No commands.',
    'Witness {{nodes.examine.content.witness}}. Failure: {{nodes.examine.content.issues}}. Baseline key ' +
      config.A.key +
      ', candidate key ' +
      config.B.key +
      '. Preserve a unique ticket per purchase across retries.',
  )
  addTool(
    'resolve',
    async ({ advice = '' }) => {
      store.log('handoff', {
        from: llm ? 'analyst' : 'examiner',
        to: 'repair',
        advice,
      })
      return repair(store, config, advice)
    },
    llm ? { advice: '{{nodes.analyst.content}}' } : {},
  )
  addTool('verify', async () => {
    const P = store.get('repair')?.policy
    if (P) {
      atomic(file('suggestion.json'), JSON.stringify(P, null, 2) + '\n')
      sweep(store, { ...config, P }, true)
    }
    return summarize(store.rows().filter((r) => r.pair.includes('P')))
  })
  addTool('revise', async () => retryRepair(store, config))
  addTool('certify', async () => {
    const R = store.get('revision')?.policy
    if (R) {
      atomic(file('revision.json'), JSON.stringify(R, null, 2) + '\n')
      sweep(store, { ...config, R }, 'R')
    }
    return finish(store, config)
  })
  steps.push(outputStep('final', { inputFrom: 'nodes.certify.content' }))
  const workflow = defineWorkflow({
    id: 'encore',
    name: 'Encore',
    steps,
  }).workflow
  const providers = new ProviderRegistry()
  if (llm) providers.register(llm.provider)
  const runtime = new OmegaRuntime({ tools, providers })
  const runner = new AgentWorkflowRunner({
    runtime,
    agents,
    onEvent(event) {
      if (event.kind !== 'workflow.checkpointed') return
      const cp = event.checkpoint
      if (cp.phase !== 'failed') store.set('checkpoint', cp)
      store.log('omega.checkpoint', {
        step: cp.superstep,
        phase: cp.phase,
        next: cp.nextNodeIds,
        workflow: event.workflowRunId,
      })
    },
  })
  return { runner, workflow }
}
async function audit(store) {
  const config = settings()
  if (
    store.get('config') &&
    JSON.stringify(store.get('config')) !== JSON.stringify(config)
  )
    throw Error(
      'Run configuration or revision changed. Use original flags or a new --run.',
    )
  store.set('config', config)
  const checkpoint = store.get('checkpoint')
  if (checkpoint?.phase === 'finished') {
    console.log('Already complete')
    return
  }
  store.log(checkpoint ? 'resume' : 'start', {
    run: args.run,
    completed: store.rows().length,
    config,
  })
  const llm = config.ai ? await openModel(process.env.ENCORE_MODEL) : null
  try {
    const { runner, workflow } = build(store, config, llm)
    const result = checkpoint
      ? await runner.resume(
          workflow,
          { input: checkpoint.state.input },
          { checkpoint },
        )
      : await runner.run(workflow, { input: { run: args.run } })
    if (result.status !== 'succeeded')
      throw Error(
        JSON.stringify(result.error ?? result.steps?.at(-1) ?? result.status),
      )
  } finally {
    await llm?.close()
  }
}
mkdirSync(dir, { recursive: true })
// Each process owns an Omega attempt journal. SQLite holds durable case receipts
// and the external-action fences shared across process attempts.
process.env.OMEGA_TOOL_JOURNAL_DIR = file(
  'omega-journal-' + process.pid + '-' + Date.now(),
)
const store = new Ledger(dir)
const lock = new DatabaseSync(file('lock.db'))
try {
  if (args.status || args.replay) inspect(store)
  else {
    lock.exec('BEGIN EXCLUSIVE')
    await audit(store)
    render(store)
    console.log('Open ' + file('report.html'))
  }
} finally {
  store.close()
  lock.close()
}
