// Deterministic diagnostics. Only accepts a validated agentSummary.
const quantile = (sorted, q) => (sorted.length ? sorted[Math.ceil(sorted.length * q) - 1] : null)
const sumBy = (xs, key) => xs.reduce((n, x) => n + (x[key] ?? 0), 0)
function callsOf(a) {
  const ev = a.data.events
  let turn = 0
  const turns = ev.map((x) => {
    if (x.type === 'turn' || x.type === 'finish') turn++
    return turn
  })
  return a.tools.map((x) => {
    const s = ev[x.start],
      e = ev[x.end]
    return {
      ...x,
      turn: turns[x.start ?? x.end],
      event: (x.end ?? x.start) + 1,
      call: e?.callGroup ?? s?.callGroup,
      endpoint: e?.endpoint ?? s?.endpoint,
      result: e?.textGroup,
      bytes: e?.bytes,
      overlap: e?.overlap,
      source: e?.source,
      failed: !!(x.failed || s?.failed),
    }
  })
}
// Greedy leftmost primitive repeat, bounded period 1..6. A cycle must be serial,
// fully paired and in a single turn. Never use tool category alone as identity.
function cycles(calls) {
  const out = []
  function same(a, b) {
    return a.call != null && a.call === b.call && a.tool === b.tool && a.endpoint === b.endpoint
  }
  const ok = (x) => x.start != null && x.end != null && x.call != null
  for (let i = 0; i < calls.length;) {
    let used = 0
    for (let p = 1; p <= 6 && i + 3 * p <= calls.length; p++) {
      let j = i
      while (
        j < calls.length &&
        ok(calls[j]) &&
        calls[j].turn === calls[i].turn &&
        (j === i || calls[j - 1].end < calls[j].start) &&
        (j < i + p || same(calls[j], calls[j - p]))
      )
        j++
      const times = Math.floor((j - i) / p)
      if (times < 3) continue
      used = p * times
      const xs = calls.slice(i, i + used)
      const failures = xs.filter((x) => x.failed).length
      const stable = xs.every(
        (x, k) => x.result != null && x.result === xs[k % p].result && x.bytes === xs[k % p].bytes,
      )
      const changing = xs.some(
        (x, k) => x.result != null && xs[k % p].result != null && x.result !== xs[k % p].result,
      )
      const repeatingFailure =
        failures > 0 &&
        xs.every(
          (x, k) =>
            x.failed === xs[k % p].failed &&
            (x.failed ||
              (x.result != null && x.result === xs[k % p].result && x.bytes === xs[k % p].bytes)),
        )
      const outcome = repeatingFailure
        ? 'failed'
        : stable && !failures
          ? 'unchanged'
          : changing
            ? 'changing'
            : 'unverified'
      out.push({
        first: xs[0].start + 1,
        last: xs.at(-1).end + 1,
        period: p,
        times,
        pattern: xs.slice(0, p).map((x) => x.tool),
        outcome,
        failures,
        flagged: ['failed', 'unchanged'].includes(outcome),
        repeatMs: xs.every((x) => x.duration != null) ? sumBy(xs.slice(p), 'duration') : null,
      })
      break
    }
    i += used || 1
  }
  return out
}
function contextStats(calls) {
  const groups = new Map()
  let bytes = 0,
    observed = 0
  const overlaps = []
  for (const c of calls.slice().sort((a, b) => a.event - b.event)) {
    if (c.end == null || !c.result) continue
    bytes += c.bytes
    observed++
    const key = c.result + '-' + c.bytes
    if (!groups.has(key)) {
      groups.set(key, { bytes: c.bytes, events: [], first: c.event })
      if (c.overlap) overlaps.push({ source: c.source, event: c.event, extra: c.overlap })
    }
    groups.get(key).events.push(c.event)
  }
  const duplicates = [...groups.values()]
    .filter((g) => g.events.length > 1)
    .map((g) => ({ ...g, extra: g.bytes * (g.events.length - 1) }))
    .sort((a, b) => b.extra - a.extra)
  overlaps.sort((a, b) => b.extra - a.extra)
  const exact = sumBy(duplicates, 'extra'),
    partial = sumBy(overlaps, 'extra')
  const repeated = exact + partial
  return {
    observed,
    bytes,
    distinct: groups.size,
    exact,
    partial,
    repeated,
    ratio: bytes ? repeated / bytes : null,
    duplicates,
    overlaps,
  }
}
function profileMcp(calls) {
  const endpoints = new Map()
  for (const x of calls.filter((z) => z.tool === 'MCP')) {
    const key = x.endpoint ?? null
    if (!endpoints.has(key)) endpoints.set(key, [])
    endpoints.get(key).push(x)
  }
  return [...endpoints]
    .map(([endpoint, xs]) => {
      const sorted = xs.filter((x) => x.duration != null).sort((a, b) => a.duration - b.duration)
      const ms = sorted.map((x) => x.duration)
      return {
        endpoint,
        count: xs.length,
        timed: ms.length,
        failed: xs.filter((x) => x.failed).length,
        unpaired: xs.filter((x) => x.start == null || x.end == null).length,
        p50: quantile(ms, 0.5),
        p95: quantile(ms, 0.95),
        totalMs: ms.length ? sumBy(sorted, 'duration') : null,
        worst: sorted.at(-1)?.event ?? null,
        firstFailure: xs.find((x) => x.failed)?.event ?? null,
      }
    })
    .sort((a, b) => (b.totalMs ?? 0) - (a.totalMs ?? 0))
}
function usageStats(a) {
  const ends = a.data.events.filter((e) => e.type === 'finish')
  const valid =
    a.complete &&
    ends.length > 0 &&
    ends.every((e) => e.input != null && e.cached != null && e.cached + (e.created ?? 0) <= e.input)
  const { input, cached, created, output } = a.usage
  return {
    input: input ?? null,
    output: output ?? null,
    cached: cached ?? null,
    created: created ?? null,
    ratio: valid && input ? cached / input : null,
    uncached: valid ? input - cached : null,
  }
}
function stats(a) {
  const calls = callsOf(a),
    cache = usageStats(a),
    context = contextStats(calls),
    mcp = profileMcp(calls),
    loops = cycles(calls)
  return {
    provider: a.data.provider,
    model: a.data.model,
    complete: a.complete,
    turns: a.turns,
    unpaired: a.unpaired,
    elapsed: a.elapsed,
    reportedMs: a.reportedMs,
    tokens: a.tokens,
    errors: a.failures.length,
    tools: calls.length,
    identified: calls.filter((x) => x.call != null).length,
    failures: calls.filter((x) => x.failed).length,
    cache,
    context,
    mcp,
    loops,
    flagged: loops.filter((x) => x.flagged).length,
  }
}
// Separate traces have unrelated local integer identifiers. Align only tool
// classes, preserving failures and individual receipt intervals on matched rows.
export function alignCalls(left, right) {
  const n = left.length,
    m = right.length
  const match = (i, j) => left[i].tool === right[j].tool
  if ((n + 1) * (m + 1) > 2500000) return { limited: true, rows: [] }
  const d = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      d[i][j] = match(i, j) ? 1 + d[i + 1][j + 1] : Math.max(d[i + 1][j], d[i][j + 1])
  let i = 0,
    j = 0
  const rows = []
  function compact(x) {
    return x ? { event: (x.end ?? x.start) + 1, failed: !!x.failed, ms: x.duration ?? null } : null
  }
  while (i < n || j < m) {
    let a, b
    if (i < n && j < m && match(i, j)) {
      a = left[i++]
      b = right[j++]
    } else if (i < n && (j === m || d[i + 1][j] >= d[i][j + 1])) a = left[i++]
    else b = right[j++]
    rows.push({
      tool: (a ?? b).tool,
      left: compact(a),
      right: compact(b),
      op: !a ? 'added' : !b ? 'removed' : !!a.failed !== !!b.failed ? 'status' : 'matched',
    })
  }
  return { limited: false, rows, added: m - d[0][0], removed: n - d[0][0], matched: d[0][0] }
}
export function compareAgents(base, run, percent = 20) {
  if (!Number.isFinite(percent) || percent < 0 || percent > 1000)
    throw Error('Expected a percent between 0 and 1000')
  const a = stats(base),
    b = stats(run)
  const clock =
    a.reportedMs != null && b.reportedMs != null
      ? 'reportedMs'
      : a.elapsed != null && b.elapsed != null
        ? 'elapsed'
        : null
  const valid = a.complete && b.complete && !a.unpaired && !b.unpaired
  const rows = []
  function metric(key, left, right, floor = 0) {
    const ready = valid && left != null && right != null
    const delta = ready ? right - left : null
    const fraction = ready && left ? delta / left : null
    const regression =
      ready &&
      delta > 0 &&
      delta >= floor &&
      (key === 'errors' || key === 'loops' || delta * 100 >= left * percent)
    rows.push({ key, left: left ?? null, right: right ?? null, delta, fraction, regression })
  }
  metric('time', clock ? a[clock] : null, clock ? b[clock] : null, 100)
  metric('tokens', a.tokens, b.tokens, 100)
  metric('tools', a.tools, b.tools, 1)
  metric('errors', a.errors, b.errors)
  metric(
    'loops',
    a.identified === a.tools ? a.flagged : null,
    b.identified === b.tools ? b.flagged : null,
  )
  metric(
    'repeatBytes',
    a.context.observed ? a.context.repeated : null,
    b.context.observed ? b.context.repeated : null,
    1024,
  )
  return {
    baseline: a,
    candidate: b,
    valid,
    clock,
    percent,
    rows,
    regressions: rows.filter((x) => x.regression).map((x) => x.key),
    diff: alignCalls(base.tools, run.tools),
  }
}
export function modelTable(runs) {
  const groups = new Map()
  for (const a of runs) {
    const key = a.data.provider + ' / ' + a.data.model
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(a)
  }
  return [...groups].map(([name, xs]) => {
    const valid = xs.filter(
      (x) => x.complete && !x.unpaired && !x.data.events.some((e) => e.type === 'finish' && e.failed),
    )
    const metric = (key) => {
      const ns = valid
        .map((x) => x[key])
        .filter((x) => x != null)
        .sort((a, b) => a - b)
      const mid = Math.floor(ns.length / 2)
      return { n: ns.length, median: ns.length ? (ns[mid] + ns[ns.length - 1 - mid]) / 2 : null }
    }
    return {
      name,
      count: xs.length,
      completed: valid.length,
      flagged: xs.filter((x) => x.failures.length).length,
      tokens: metric('tokens'),
      observed: metric('elapsed'),
      reported: metric('reportedMs'),
    }
  })
}
export function diagnose(a, base = null, percent = 20) {
  const r = stats(a)
  const recommendations = []
  const advise = (code, event, level, metrics) => {
    const item = { code, event, level, metrics }
    const [title, detail] = advice(item)
    recommendations.push({ ...item, title, detail })
  }
  const ev = a.data.events
  if (!a.complete || a.unpaired) advise('incomplete', ev.length, 'check', [a.unpaired])
  const auth = ev.findIndex((x) => x.category === 'authentication_failed')
  if (auth >= 0) advise('auth', auth + 1, 'high', [])
  for (const x of r.loops.filter((x) => x.flagged).slice(0, 8))
    advise(x.outcome === 'failed' ? 'retry' : 'loop', x.first, 'high', [x.times, x.period, x.last])
  if (r.context.exact >= 1024) {
    const g = r.context.duplicates[0]
    advise('context', g.events[1], 'medium', [r.context.exact, g.events.length, g.extra])
  }
  if (r.context.partial >= 1024) {
    const x = r.context.overlaps[0]
    advise('overlap', x.event, 'medium', [r.context.partial, x.extra, x.source])
  }
  for (const m of r.mcp.slice(0, 12)) {
    if (m.failed) advise('mcpFail', m.firstFailure, 'high', [m.failed, m.count])
    if (m.p95 >= 1000 && m.timed >= 3) advise('mcpSlow', m.worst, 'medium', [Math.round(m.p95), m.timed])
  }
  if (r.cache.ratio != null && r.cache.ratio < 0.25 && r.cache.input >= 4096)
    advise('cache', ev.findLastIndex((x) => x.type === 'finish') + 1, 'check', [
      r.cache.input,
      r.cache.cached,
    ])
  if (r.errors && !recommendations.some((x) => x.level === 'high'))
    advise('errors', a.failures[0] + 1, 'high', [r.errors])
  if (r.tools && (r.identified < r.tools || !r.context.observed))
    advise('coverage', null, 'check', [r.identified, r.context.observed, r.tools])
  const comparison = base ? compareAgents(base, a, percent) : null
  if (comparison?.regressions.length)
    advise('regression', null, 'medium', [comparison.regressions.join(', ')])
  const level = { high: 0, medium: 1, check: 2 }
  recommendations.sort((x, y) => level[x.level] - level[y.level])
  return { format: 'spanwake.diagnosis/1', ...r, recommendations, comparison }
}
export function advice(x, zh = false) {
  const [a, b, c] = x.metrics
  const labels = {
    time: '耗时',
    tokens: '词元',
    tools: '工具调用',
    errors: '错误标记',
    loops: '循环',
    repeatBytes: '重复字节',
  }
  const copy = {
    incomplete: [
      'Incomplete capture',
      'Re-capture through the terminal event. ' + a + ' tools are missing a boundary.',
      '采集不完整',
      '重新采集到终止事件。缺失调用边界的工具数为 ' + a + '。',
    ],
    auth: [
      'Check sign-in first',
      'Verify CLI credentials before retrying this task.',
      '先检查认证',
      '客户端返回认证错误。先确认登录有效，再重试任务。',
    ],
    retry: [
      'Bound repeated failures',
      a +
        ' cycles with recurring failures across ' +
        b +
        ' call(s), per cycle, ending at #' +
        c +
        '. Stop after two identical failures and inspect the error locally.',
      '限制失败重试',
      '每轮 ' +
        b +
        ' 次调用，连续失败 ' +
        a +
        ' 轮，结束于 #' +
        c +
        '。建议连续两轮相同失败后暂停，检查本地错误。',
    ],
    loop: [
      'Check for a stalled loop',
      a +
        ' cycles × ' +
        b +
        ' call(s) through #' +
        c +
        ' returned the same text. Check for polling. For pure reads, reuse results until inputs change.',
      '检查停滞循环',
      '每轮 ' +
        b +
        ' 次调用，连续 ' +
        a +
        ' 轮返回相同文本，结束于 #' +
        c +
        '。先排除正常轮询。纯读取可复用结果，输入变化时失效。',
    ],
    overlap: [
      'Narrow the read range',
      a +
        ' matching line bytes across distinct outputs. This result repeats ' +
        b +
        ' bytes, including lines from #' +
        c +
        '. Try a diff or a smaller page.',
      '缩小读取范围',
      '不同结果中存在 ' +
        a +
        ' 字节重复行。本次返回重复 ' +
        b +
        ' 字节，其中有来自 #' +
        c +
        ' 的内容。可尝试增量读取或缩小分页。',
    ],
    context: [
      'Return only changed data',
      a +
        ' repeated bytes. The largest group occurs ' +
        b +
        ' times and repeats ' +
        c +
        ' bytes. Try a smaller range or a reference, then check output quality.',
      '只返回变化的内容',
      '重复文本共 ' +
        a +
        ' 字节。最大组出现 ' +
        b +
        ' 次，多返回 ' +
        c +
        ' 字节。尝试只读变化范围或传引用，复测输出质量。',
    ],
    cache: [
      'Test a stable prefix',
      b +
        ' of ' +
        a +
        ' input tokens were cache reads. If supported, move stable instructions before volatile data and compare a warm run.',
      '验证稳定前缀',
      '输入 ' +
        a +
        ' 个词元，其中仅 ' +
        b +
        ' 个从缓存读取。若服务支持，把固定指令放在动态数据前，用预热后的同任务复测。',
    ],
    mcpFail: [
      'Inspect the MCP failure',
      a + ' of ' + b + ' calls failed. Verify availability and arguments before retrying.',
      '排查 MCP 错误',
      b + ' 次调用中有 ' + a + ' 次失败。先核对服务状态和传参，再决定是否重试。',
    ],
    mcpSlow: [
      'Profile the slow MCP endpoint',
      'Observed p95 ' +
        a +
        ' ms across ' +
        b +
        ' timed calls. Check server timing, then try batching independent reads.',
      '分析较慢的 MCP 工具',
      b + ' 次配对观测的 P95 为 ' + a + ' ms。对照服务端时长，尝试批量处理独立读取。',
    ],
    errors: [
      'Inspect flagged events',
      a + ' error markers. Check the first one in the source CLI before optimizing.',
      '检查错误事件',
      '存在 ' + a + ' 个错误标记。先在原客户端排查第一处，再进行优化。',
    ],
    coverage: [
      'Collect richer evidence',
      a +
        ' comparable requests and ' +
        b +
        ' text results in ' +
        c +
        ' calls. Re-import a supported raw stream locally.',
      '补充诊断数据',
      c + ' 次调用中有 ' + a + ' 次可比请求、' + b + ' 份文本结果。可在本机重新导入原始事件流。',
    ],
    regression: [
      'Recheck the same workload',
      'Threshold crossed for ' +
        a +
        '. Repeat matched runs and check response quality before changing models.',
      '复测同一任务',
      '超出阈值的指标为 ' +
        (x.code === 'regression'
          ? a
              .split(', ')
              .map((k) => labels[k])
              .join('、')
          : '') +
        '。使用相同任务多次复测，并检查回答质量后再决定是否切换模型。',
    ],
  }[x.code]
  return copy.slice(zh ? 2 : 0, zh ? 4 : 2)
}
export function markdown(r, zh = false) {
  const out = [
    '# Spanwake · ' + (zh ? '智能体诊断' : 'Agent diagnostics'),
    '',
    ...(r.simulation ? [zh ? '模拟数据' : 'Simulated data', ''] : []),
    r.provider +
      ' / ' +
      r.model +
      ' · ' +
      r.tools +
      (zh ? ' 次调用 · ' : ' tools · ') +
      (r.tokens ?? '—') +
      ' tokens · ' +
      r.errors +
      (zh ? ' 个错误标记' : ' error flags'),
    '',
    (zh ? '可比较调用' : 'Comparable calls') +
      ' ' +
      r.identified +
      '/' +
      r.tools +
      ' · ' +
      r.flagged +
      (zh ? ' 组可疑循环' : ' loop candidates'),
    (zh ? '重复工具文本' : 'Repeated tool text') +
      ' ' +
      r.context.repeated +
      ' / ' +
      r.context.bytes +
      ' B · cache ' +
      (r.cache.ratio == null ? '—' : (100 * r.cache.ratio).toFixed(1) + '%'),
    '',
    (zh ? '完整副本 ' : 'Full duplicates ') +
      r.context.exact +
      ' B · ' +
      (zh ? '局部重复行 ' : 'Matching lines ') +
      r.context.partial +
      ' B',
    '',
    zh ? '## 建议与证据' : '## Suggested experiments',
    '',
  ]
  for (const x of r.recommendations) {
    const [title, body] = advice(x, zh)
    out.push('- **' + title + '** ' + (x.event ? '[#' + x.event + '] ' : '') + body)
  }
  if (!r.recommendations.length)
    out.push(zh ? '当前证据没有触发规则。' : 'No rule fired on available evidence.')
  if (r.loops.length) {
    out.push(
      '',
      zh ? '## 调用循环' : '## Repeated sequences',
      '',
      zh
        ? '| 事件 | 序列 | 次数 | 状态 | 首轮后耗时 (ms) |'
        : '| Events | Pattern | Cycles | Outcome | After first (ms) |',
      '|---|---|---|---|---|',
    )
    for (const l of r.loops)
      out.push(
        '| ' +
          [
            '#' + l.first + '–#' + l.last,
            l.pattern.join(' → '),
            l.times,
            l.outcome,
            l.repeatMs ?? '—',
          ].join(' | ') +
          ' |',
      )
  }
  if (r.mcp.length)
    out.push(
      '',
      '## MCP',
      '',
      zh
        ? '| ID | 调用 | 失败 | 已计时 | P50 ms | P95 ms |'
        : '| ID | calls | failed | timed | p50 ms | p95 ms |',
      '|---|---|---|---|---|---|',
    )
  for (const m of r.mcp)
    out.push(
      '| ' +
        [m.endpoint ?? '?', m.count, m.failed, m.timed, m.p50 ?? '—', m.p95 ?? '—'].join(' | ') +
        ' |',
    )
  if (r.comparison) {
    const c = r.comparison
    out.push(
      '',
      '## ' + (zh ? '对比' : 'Comparison') + ' · ' + c.percent + '%',
      '',
      c.baseline.provider +
        ' / ' +
        c.baseline.model +
        ' → ' +
        r.provider +
        ' / ' +
        r.model +
        ' · ' +
        (c.clock ?? 'no common clock') +
        ' · ' +
        (c.valid ? 'complete' : 'incomplete'),
      '',
      zh ? '| 指标 | 基线 | 当前 | Δ | 标记 |' : '| Metric | baseline | current | Δ | flag |',
      '|---|---|---|---|---|',
    )
    for (const m of c.rows)
      out.push(
        '| ' +
          [m.key, m.left ?? '—', m.right ?? '—', m.delta ?? '—', m.regression ? '↑' : ''].join(' | ') +
          ' |',
      )
    out.push(
      '',
      c.diff.limited
        ? 'Sequence diff exceeds limit'
        : c.diff.added + ' added · ' + c.diff.removed + ' removed · ' + c.diff.matched + ' matched',
    )
  }
  out.push(
    '',
    zh
      ? '重复字节衡量工具输出重合，无法直接换算成浪费的词元或费用。时间为事件到达间隔。'
      : 'Repeated bytes measure overlapping tool results. Actual token waste and cost are unknown. Tool timing measures receipt intervals.',
  )
  return out.join('\n') + '\n'
}
// Process projected events once. Inspect only the latest three repetitions
// of each period, so a long stream does not require rescanning its history.
export function loopWatcher(onAlert) {
  let pending = null,
    blocked = new Set(),
    tail = [],
    active = null
  function reset() {
    tail = []
    active = null
  }
  return (e, index) => {
    if (e.type === 'turn' || e.type === 'finish' || e.type === 'cancelled') {
      reset()
      pending = null
      blocked.clear()
      return
    }
    if (e.type === 'tool.start') {
      if (pending || blocked.size) {
        if (pending) blocked.add(pending.ref)
        blocked.add(e.ref)
        pending = null
        reset()
      } else pending = { ...e, index }
      return
    }
    if (e.type !== 'tool.end') return
    if (blocked.delete(e.ref) || !pending || pending.ref !== e.ref || pending.tool !== e.tool) {
      reset()
      if (pending) {
        blocked.add(pending.ref)
        pending = null
      }
      return
    }
    const s = pending
    pending = null
    const x = {
      start: s.index,
      end: index,
      call: e.callGroup ?? s.callGroup,
      endpoint: e.endpoint ?? s.endpoint,
      tool: e.tool,
      failed: !!(e.failed || s.failed),
      result: e.textGroup,
      bytes: e.bytes,
      turn: 0,
    }
    tail.push(x)
    if (tail.length > 18) tail.shift()
    if (active) {
      const prev = tail.at(-1 - active.period)
      if (
        prev &&
        x.call === prev.call &&
        x.endpoint === prev.endpoint &&
        x.tool === prev.tool &&
        x.failed === prev.failed &&
        (x.failed || (x.result === prev.result && x.bytes === prev.bytes))
      )
        return
      active = null
    }
    for (let p = 1; p <= 6 && p * 3 <= tail.length; p++) {
      const xs = tail.slice(-3 * p)
      const hit = cycles(xs)[0]
      if (!hit?.flagged || hit.period !== p || hit.last !== index + 1 || hit.first !== xs[0].start + 1)
        continue
      active = { period: p }
      onAlert({
        first: hit.first,
        last: hit.last,
        period: p,
        times: hit.times,
        pattern: hit.pattern,
        outcome: hit.outcome,
      })
      break
    }
  }
}
