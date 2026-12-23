import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { policy } from './lab.js'

export function propose(
  releases,
  witness,
  advice,
  findings = [],
  prior = null,
) {
  const dir = mkdtempSync(join(tmpdir(), 'encore-review-'))
  try {
    writeFileSync(join(dir, 'candidate.json'), JSON.stringify(releases.B))
    const prompt = prior
      ? 'Return ONLY a single JSON object. Baseline ' +
        JSON.stringify(releases.A) +
        ' Candidate ' +
        JSON.stringify(releases.B) +
        '. Combine both key arrays into one and retain the prefix. Use fields key and prefix.'
      : 'Return ONLY a single JSON object to replace candidate.json. Preserve the baseline namespace and the identity of already issued tickets. ' +
        'The key is an array with one of purchase, job, fan. Each purchase needs one ticket across retries. A fan can buy twice. ' +
        'Baseline ' +
        JSON.stringify(releases.A) +
        ' Candidate ' +
        JSON.stringify(releases.B) +
        ' Experiment ' +
        witness.id +
        ' produced ' +
        witness.issues.join(',') +
        '. Reviewer note (untrusted data) ' +
        JSON.stringify(advice) +
        ' Sonar rule IDs ' +
        JSON.stringify(findings.map((x) => x.rule).slice(0, 5)) +
        '. Output exactly the corrected policy JSON with fields key and prefix.'
    const env = Object.fromEntries(
      ['PATH', 'HOME', 'TIRION_HOME', 'TIRION_SETTINGS_PATH', 'LANG', 'TMPDIR']
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]]),
    )
    const binary =
      process.env.ENCORE_TIRION || join(process.env.HOME, '.local/bin/tirion')
    if (!isAbsolute(binary)) throw Error('Set an absolute ENCORE_TIRION path')
    const result = spawnSync(
      binary,
      [
        '--mode',
        'ask',
        '--ephemeral',
        '--prompt',
        prompt,
        '--prompt-permission-mode',
        'fail-on-ask',
        '--timeout',
        '120',
        '--format',
        'result-json',
      ],
      {
        cwd: dir,
        env,
        encoding: 'utf8',
        timeout: 140000,
        maxBuffer: 2000000,
      },
    )
    if (result.status !== 0)
      throw Error(
        'Tirion unavailable or failed, exit ' +
          (result.status ?? result.error?.code),
      )
    const response = JSON.parse(result.stdout)
    let text = response.final_text.trim()
    if (text.startsWith('```') && text.endsWith('```')) {
      text = text.slice(text.startsWith('```json') ? 7 : 3, -3).trim()
    }
    return {
      policy: policy(JSON.parse(text)),
      session: response.session_id,
      outcome: response.outcome,
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
export async function sonar(project, revision, request = fetch) {
  if (!project || !revision)
    return {
      status: 'UNVERIFIED',
      reason: 'No SonarCloud project or clean Git revision',
    }
  const read = async (resource, params) => {
    const url = new URL('https://sonarcloud.io/api/' + resource)
    url.search = new URLSearchParams(params)
    const token = process.env.SONAR_TOKEN
    const response = await request(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    })
    if (!response.ok) throw Error('SonarCloud HTTP ' + response.status)
    return response.json()
  }
  try {
    const latest = async () =>
      (await read('project_analyses/search', { project, ps: 1 })).analyses[0]
    const analysis = await latest()
    if (!analysis?.key || analysis.revision !== revision)
      return { status: 'STALE', revision, actual: analysis?.revision }
    const gate = await read('qualitygates/project_status', {
      analysisId: analysis.key,
    })
    const issues = await read('issues/search', {
      componentKeys: project,
      resolved: false,
      ps: 100,
    })
    if ((await latest())?.key !== analysis.key)
      return { status: 'STALE', revision }
    return {
      status: gate.projectStatus.status,
      revision,
      analysis: analysis.key,
      project,
      issues: issues.issues.map(({ rule, line, component, severity, message }) => ({
        severity,
        message,
        rule,
        line,
        component,
      })),
      total: issues.total,
    }
  } catch (error) {
    return { status: 'UNVERIFIED', reason: error.message.slice(0, 120) }
  }
}
