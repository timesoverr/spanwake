// The history boundary accepts only an aggregate record. Never persist events or filenames.
import { modelFamilies } from './agents.mjs'
export const HISTORY_FORMAT = 'spanwake.history/1'
export const HISTORY_LIMIT = 10000
export const taskKinds = ['review', 'debug', 'tests', 'docs', 'build', 'research', 'other']
const amountKeys = [
  'tokens',
  'input',
  'cached',
  'created',
  'output',
  'tools',
  'errors',
  'loops',
  'repeatBytes',
]
const rateKeys = ['input', 'read', 'write', 'output']
function ledgerCheck(ok) {
  if (!ok) throw Error('Invalid history data or pricing options')
}
export function validDay(day) {
  if (typeof day !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(day)) return false
  const stamp = Date.parse(day)
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day
}
export function checkRow(x) {
  ledgerCheck(
    x &&
      typeof x.id === 'string' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x.id),
  )
  ledgerCheck(
    validDay(x.day) &&
      taskKinds.includes(x.task) &&
      ['codex', 'claude'].includes(x.provider) &&
      modelFamilies.includes(x.model),
  )
  const row = { id: x.id, day: x.day, task: x.task, provider: x.provider, model: x.model }
  for (const k of amountKeys) {
    ledgerCheck(x[k] === null || (Number.isSafeInteger(x[k]) && x[k] >= 0))
    row[k] = x[k]
  }
  ledgerCheck(
    row.tools != null &&
      row.errors != null &&
      row.tools <= 12000 &&
      row.errors <= 12000 &&
      (row.loops == null || row.loops <= row.tools),
  )
  ledgerCheck(
    row.tokens === null
      ? row.input === null && row.output === null
      : row.input !== null && row.output !== null && row.tokens === row.input + row.output,
  )
  ledgerCheck(
    (row.cached === null && row.created === null) ||
      (row.cached !== null &&
        row.created !== null &&
        row.input !== null &&
        row.cached + row.created <= row.input),
  )
  for (const k of ['elapsed', 'reportedMs']) {
    ledgerCheck(x[k] === null || (Number.isFinite(x[k]) && x[k] >= 0 && x[k] <= 2592000000))
    row[k] = x[k]
  }
  return row
}
export function historyRecord(a, r, task, day, id) {
  ledgerCheck(a.complete && !a.unpaired)
  const usage = r.cache
  const measured = r.tokens !== null
  // A partial set of cache counters cannot price a multi-turn run reliably.
  const breakdown =
    measured &&
    usage.uncached !== null &&
    a.data.events.every((e) => e.type !== 'finish' || e.created != null || r.provider === 'codex')
  return checkRow({
    id,
    task,
    day,
    provider: r.provider,
    model: r.model,
    tokens: r.tokens,
    input: measured ? usage.input : null,
    output: measured ? usage.output : null,
    cached: breakdown ? usage.cached : null,
    created: breakdown ? (usage.created ?? 0) : null,
    tools: r.tools,
    errors: r.errors,
    loops: r.identified === r.tools ? r.flagged : null,
    repeatBytes: r.context.observed || !r.tools ? r.context.repeated : null,
    elapsed: r.elapsed,
    reportedMs: r.reportedMs,
  })
}
export function backupRows(rows) {
  return { format: HISTORY_FORMAT, rows: rows.map(checkRow) }
}
export function restoreRows(data) {
  ledgerCheck(
    data?.format === HISTORY_FORMAT && Array.isArray(data.rows) && data.rows.length <= HISTORY_LIMIT,
  )
  const rows = data.rows.map(checkRow)
  ledgerCheck(new Set(rows.map((x) => x.id)).size === rows.length)
  return rows
}
export function parseRates(input) {
  const fields = typeof input === 'string' ? input.split(',') : input
  ledgerCheck(Array.isArray(fields) && fields.length === 4)
  const rates = {}
  for (const [i, key] of rateKeys.entries()) {
    const n = fields[i]
    ledgerCheck(
      (typeof n === 'number' ||
        (typeof n === 'string' && /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(n))) &&
        Number.isFinite(+n) &&
        +n >= 0 &&
        +n <= 1000000,
    )
    rates[key] = +n
  }
  return rates
}
export function costScenario(row, rates) {
  if (!rates || row.tokens === null || row.cached === null || row.created === null) return null
  const parts = {
    input: ((row.input - row.cached - row.created) * rates.input) / 1e6,
    read: (row.cached * rates.read) / 1e6,
    write: (row.created * rates.write) / 1e6,
    output: (row.output * rates.output) / 1e6,
  }
  return { ...parts, usd: Object.values(parts).reduce((a, b) => a + b, 0) }
}
export function ledgerStats(values) {
  const clean = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = clean.length
  if (!n) return { n: 0, total: null, median: null, p10: null, p90: null, p95: null }
  const pick = (p) => clean[Math.ceil(n * p) - 1]
  return {
    n,
    total: clean.reduce((a, b) => a + b, 0),
    median: (clean[(n - 1) >> 1] + clean[n >> 1]) / 2,
    p10: pick(0.1),
    p90: pick(0.9),
    p95: pick(0.95),
  }
}
function ledgerGroup(rows, rates) {
  const metric = (k) => ledgerStats(rows.map((x) => x[k]))
  const loops = rows.filter((x) => x.loops !== null)
  const loopRate = loops.length ? loops.filter((x) => x.loops > 0).length / loops.length : null
  const costs = ledgerStats(rows.map((x) => costScenario(x, rates)?.usd))
  return {
    count: rows.length,
    loopRate,
    loopSamples: loops.length,
    errors: rows.filter((x) => x.errors > 0).length,
    tokens: metric('tokens'),
    elapsed: metric('elapsed'),
    reportedMs: metric('reportedMs'),
    repeatBytes: metric('repeatBytes'),
    costs,
  }
}
export function projectRuns(stats, runs) {
  ledgerCheck(Number.isSafeInteger(runs) && runs > 0 && runs <= 1000000)
  const scale = (x) =>
    x.n < 3 ? null : { n: x.n, median: x.median * runs, low: x.p10 * runs, high: x.p90 * runs }
  return { runs, tokens: scale(stats.tokens), usd: scale(stats.costs) }
}
export function historyTrends(
  rows,
  {
    task = '',
    provider = '',
    model = '',
    days = 0,
    until = new Date().toISOString().slice(0, 10),
    rates = null,
    runs = 10,
  } = {},
) {
  ledgerCheck(
    (!task || taskKinds.includes(task)) &&
      (!provider || ['codex', 'claude'].includes(provider)) &&
      (!model || modelFamilies.includes(model)) &&
      validDay(until) &&
      Number.isInteger(days) &&
      days >= 0 &&
      days <= 36525,
  )
  const after = Date.parse(until) - (days - 1) * 86400000
  const selected = rows
    .filter(
      (x) =>
        (!task || x.task === task) &&
        (!provider || provider === x.provider) &&
        (!model || model === x.model) &&
        (!days || (Date.parse(x.day) >= after && x.day <= until)),
    )
    .sort((a, b) => a.day.localeCompare(b.day))
  const group = (k, list = selected) => {
    const buckets = new Map()
    for (const x of list) {
      if (!buckets.has(x[k])) buckets.set(x[k], [])
      buckets.get(x[k]).push(x)
    }
    return [...buckets].map(([key, xs]) => {
      const g = { key, ...ledgerGroup(xs, rates) }
      if (k === 'task')
        g.daily = group('day', xs).map((d) => ({
          day: d.key,
          tokens: d.tokens.median,
          elapsed: d.elapsed.median,
          reportedMs: d.reportedMs.median,
          costs: d.costs.median,
          loopRate: d.loopRate,
          repeatBytes: d.repeatBytes.median,
        }))
      return g
    })
  }
  const summary = ledgerGroup(selected, rates)
  return {
    summary,
    byTask: group('task'),
    byDay: group('day'),
    projection: projectRuns(summary, runs),
    selected,
  }
}
export function jobSummary(report, breach, body, scenario = null) {
  const result = breach.length ? '**CHECK FAILED** · ' + breach.join(', ') : '**CHECK PASSED**'
  const money = scenario
    ? 'Estimated USD ' +
      scenario.usd.toFixed(6) +
      ' per run · ' +
      scenario.runs +
      ' identical runs ≈ USD ' +
      (scenario.usd * scenario.runs).toFixed(6)
    : 'Cost unavailable without complete usage and explicit rates.'
  const lines = [
    '## Spanwake · Agent check',
    '',
    result,
    '',
    money,
    '',
    report.tools +
      ' tool calls · ' +
      report.flagged +
      ' loop candidates · ' +
      report.context.repeated +
      ' repeated bytes',
    '',
    '<details><summary>Evidence and recommendations</summary>',
    '',
  ]
  // Bound the summary even when every projected call is a separate MCP endpoint.
  if (body.length > 120000)
    body =
      body.slice(0, 120000).split('\n').slice(0, -1).join('\n') +
      '\n\nReport shortened. Re-run locally for full details.'
  return [...lines, body, '', '</details>', ''].join('\n')
}
