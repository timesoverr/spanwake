#!/usr/bin/env node
import { parseAgent } from './agents.mjs'
import { open } from 'node:fs/promises'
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
      'node cli.mjs <trace.json> [--json] [--max-ms N] [--max-tokens N] [--fail-errors] [--baseline file] [--anonymous]',
    )
    process.exit(file ? 0 : 2)
  }
  let ms = Infinity,
    tokens = Infinity,
    json = false,
    errors = false,
    anonymous = false,
    base
  while (args.length) {
    const flag = args.shift()
    if (flag === '--max-ms') ms = Number(args.shift())
    else if (flag === '--max-tokens') tokens = Number(args.shift())
    else if (flag === '--json') json = true
    else if (flag === '--fail-errors') errors = true
    else if (flag === '--anonymous') anonymous = true
    else if (flag === '--baseline') base = await load(args.shift())
    else throw Error('Invalid argument')
  }
  if (!(ms >= 0 && tokens >= 0)) throw Error('Invalid budget')
  const runs = await load(file)
  if ((base && (base.length !== 1 || runs.length !== 1)) || (anonymous && runs.length !== 1))
    throw Error('This option requires one trace per file')
  const out = runs.map((run, i) => {
    if (run.data) {
      if (base) throw Error('Use --baseline only with dependency traces')
      const time = run.reportedMs ?? run.elapsed
      const breach = []
      if (!run.complete) breach.push('incomplete')
      if (run.unpaired) breach.push('unpaired')
      if (ms !== Infinity && (time === null || time > ms))
        breach.push(time === null ? 'missing-clock' : 'duration')
      if (tokens !== Infinity && (run.tokens === null || run.tokens > tokens))
        breach.push(run.tokens === null ? 'missing-model-usage' : 'tokens')
      if (errors && run.failures.length) breach.push('errors')
      if (breach.length) process.exitCode = 1
      return {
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
  if (anonymous) console.log(JSON.stringify(runs[0].data ?? safeExport(runs[0]), null, 2))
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
  console.error(
    e.code
      ? 'Could not read trace file'
      : 'Invalid trace or options: ' + (e instanceof TypeError ? 'unexpected structure' : e.message),
  )
  process.exitCode = 2
}
