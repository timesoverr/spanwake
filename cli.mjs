#!/usr/bin/env node
import { diagnose, markdown } from './diagnostics.mjs'
import { parseAgent } from './agents.mjs'
import { historyRecord, costScenario, parseRates, jobSummary } from './ledger.mjs'
import { randomUUID } from 'node:crypto'
import { open, appendFile } from 'node:fs/promises'
import { parse, rank, LIMIT, safeExport, compare } from './engine.mjs'
async function load(file) {
  const fd = await open(file)
  try {
    const stat = await fd.stat()
    if (!stat.isFile() || stat.size > LIMIT) throw Error('Expected a file up to 8 MiB')
    const raw = await fd.readFile('utf8')
    const agent = parseAgent(raw)
    return agent ? [agent] : parse(raw)
  } finally {
    await fd.close()
  }
}
try {
  const args = process.argv.slice(2)
  const file = args.shift()
  if (!file || file === '--help') {
    console.log(
      'node cli.mjs <trace.json> [--json] [--max-ms N] [--max-tokens N] [--fail-errors] [--baseline file] [--anonymous] [--diagnose | --markdown] [--fail-loops] [--fail-regression] [--threshold N] [--max-repeat-bytes N] [--github-summary] [--rates input,read,write,output] [--runs N] [--max-usd N]',
    )
    process.exit(file ? 0 : 2)
  }
  let github = false,
    rates = null,
    count = 1,
    budget = null,
    scenario = null
  let diagnostics = false,
    md = false,
    loops = false,
    regress = false,
    threshold = 20,
    dup = null
  let ms = Infinity,
    tokens = Infinity,
    json = false,
    errors = false,
    anonymous = false,
    base
  while (args.length) {
    const flag = args.shift()
    if (flag === '--github-summary') github = true
    else if (flag === '--rates') rates = parseRates(args.shift())
    else if (flag === '--runs') count = Number(args.shift())
    else if (flag === '--max-usd') budget = Number(args.shift())
    else if (flag === '--diagnose') diagnostics = true
    else if (flag === '--markdown') md = true
    else if (flag === '--fail-loops') loops = true
    else if (flag === '--fail-regression') regress = true
    else if (flag === '--threshold') threshold = Number(args.shift())
    else if (flag === '--max-repeat-bytes') dup = Number(args.shift())
    else if (flag === '--max-ms') ms = Number(args.shift())
    else if (flag === '--max-tokens') tokens = Number(args.shift())
    else if (flag === '--json') json = true
    else if (flag === '--fail-errors') errors = true
    else if (flag === '--anonymous') anonymous = true
    else if (flag === '--baseline') base = await load(args.shift())
    else throw Error('Invalid argument')
  }
  if (!(ms >= 0 && tokens >= 0)) throw Error('Invalid budget')
  if (
    !Number.isFinite(threshold) ||
    threshold < 0 ||
    threshold > 1000 ||
    (dup != null && (!Number.isSafeInteger(dup) || dup < 0)) ||
    (regress && !base) ||
    (md && anonymous)
  )
    throw Error('Invalid diagnostic options')
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 1e6 ||
    (count !== 1 && !rates) ||
    (budget !== null && (!rates || !Number.isFinite(budget) || budget < 0)) ||
    (anonymous && (github || rates))
  )
    throw Error('Invalid cost or report options')
  if (github && !process.env.GITHUB_STEP_SUMMARY) throw Error('Missing GITHUB_STEP_SUMMARY')
  const runs = await load(file)
  if (!runs[0].data && (github || rates || loops || regress || diagnostics || md || dup != null))
    throw Error('Agent stream required')
  let report
  if ((base && (base.length !== 1 || runs.length !== 1)) || (anonymous && runs.length !== 1))
    throw Error('This option requires one trace per file')
  const out = runs.map((run, i) => {
    if (run.data) {
      if (base && !base[0].data) throw Error('Mixed formats are not comparable')
      report = diagnose(run, base?.[0], threshold)
      const time = run.reportedMs ?? run.elapsed
      const breach = []
      if (rates && run.complete && !run.unpaired) {
        const price = costScenario(
          historyRecord(run, report, 'other', new Date().toISOString().slice(0, 10), randomUUID()),
          rates,
        )
        if (price) scenario = { ...price, rates, runs: count, totalUsd: count * price.usd }
      }
      if (
        budget !== null &&
        (!scenario ||
          scenario.totalUsd > budget + 8 * Number.EPSILON * Math.max(budget, scenario.totalUsd))
      )
        breach.push(scenario ? 'usd' : 'missing-cost-data')
      if (loops && report.flagged) breach.push('loops')
      if (loops && report.identified < report.tools) breach.push('missing-tool-identity')
      if (dup != null && (report.context.repeated > dup || (!report.context.observed && report.tools)))
        breach.push(!report.context.observed ? 'missing-tool-text' : 'repeat-bytes')
      if (regress && (!report.comparison.valid || report.comparison.regressions.length))
        breach.push(report.comparison.valid ? 'regression' : 'incomplete-baseline')
      if (
        regress &&
        (!report.comparison.clock || report.tokens == null || report.comparison.baseline.tokens == null)
      )
        breach.push('incomparable')
      if (!run.complete) breach.push('incomplete')
      if (run.unpaired) breach.push('unpaired')
      if (ms !== Infinity && (time === null || time > ms))
        breach.push(time === null ? 'missing-clock' : 'duration')
      if (tokens !== Infinity && (run.tokens === null || run.tokens > tokens))
        breach.push(run.tokens === null ? 'missing-model-usage' : 'tokens')
      if (errors && run.failures.length) breach.push('errors')
      if (breach.length) process.exitCode = 1
      return {
        ...(rates ? { scenario } : {}),
        ...(github || diagnostics || base || loops || dup != null ? { diagnostics: report } : {}),
        provider: run.data.provider,
        ms: time,
        clock: run.reportedMs != null ? 'reported' : run.data.clock,
        events: run.data.events.length,
        toolCalls: run.tools.length,
        reportedTokens: run.tokens,
        errors: run.failures.length,
        breach,
      }
    }
    if (base?.[0].data) throw Error('Mixed formats are not comparable')
    const best = rank(run)[0]
    const breach = []
    if (run.total > ms) breach.push('duration')
    if (
      tokens !== Infinity &&
      (!run.measured ||
        run.spans.some((s) => s.kind === 'model' && (s.input === null || s.output === null)))
    )
      breach.push('missing-model-usage')
    if (run.tokens > tokens) breach.push('tokens')
    if (errors && run.errors) breach.push('errors')
    if (breach.length) process.exitCode = 1
    const item = {
      trace: i + 1,
      ms: run.total,
      reportedTokens: run.tokens,
      errors: run.errors,
      peak: run.peak,
      unlinked: run.incomplete,
      bestHalf: { index: best.i, savedMs: best.saved },
      breach,
    }
    if (base) {
      item.deltaMs = run.total - base[0].total
      item.changedGroups = compare(base[0], run).filter((g) => g.time[0] !== g.time[1]).length
    }
    return item
  })
  if (github)
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      jobSummary(report, out[0].breach, markdown(report), scenario),
      'utf8',
    )
  if (md)
    console.log(
      markdown(report) +
        (rates
          ? scenario
            ? '\nEstimated USD ' +
              scenario.usd.toFixed(6) +
              ' × ' +
              count +
              ' runs ≈ USD ' +
              scenario.totalUsd.toFixed(6) +
              '\n'
            : '\nCost unavailable.\n'
          : ''),
    )
  else if (anonymous) console.log(JSON.stringify(runs[0].data ?? safeExport(runs[0]), null, 2))
  else if (json || runs[0].data) console.log(JSON.stringify(out, null, 2))
  else
    for (const o of out)
      console.log(
        '#' + o.trace,
        o.ms.toFixed(3) +
          ' ms | peak ' +
          o.peak +
          ' | ' +
          o.reportedTokens +
          ' reported tokens | ' +
          o.errors +
          ' errors | ' +
          o.unlinked +
          ' unspecified dependency lists | halve span[' +
          o.bestHalf.index +
          '] to save ' +
          o.bestHalf.savedMs.toFixed(3) +
          ' ms',
        o.deltaMs === undefined ? '' : '| delta ' + o.deltaMs.toFixed(3) + ' ms',
        o.breach.join(','),
      )
} catch (e) {
  if (process.argv.slice(3).includes('--github-summary') && process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      '## Spanwake · Agent check\n\n**INPUT ERROR** · Check trace type, size, permissions and options. Raw input omitted.\n',
      'utf8',
    ).catch(() => {})
  }
  console.error(
    e.code
      ? 'Could not read trace file'
      : 'Invalid trace or options: ' + (e instanceof TypeError ? 'unexpected structure' : e.message),
  )
  process.exitCode = 2
}
