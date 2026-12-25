let diagBaseline = 1,
  diagThreshold = 20,
  diagTab = 'findings',
  diffPage = 0
const diagLabels = new Map()
const diagRun = (i) =>
  diagLabels.has(i)
    ? { ...sessions[i], data: { ...sessions[i].data, model: diagLabels.get(i) } }
    : sessions[i]
const diagTime = (n) => (n == null ? '—' : dur(n))
const diagPercent = (n) => (n == null ? '—' : pct(n))
const diagBytes = (n) => (n >= 1024 ? +(n / 1024).toFixed(2) + ' KiB' : n + ' B')
function diagPick(id, label, items, current) {
  return `<label>${label}<select id="${id}">${items.map(([value, text]) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`
}
const diagPanel = (k, title, body, side = '') =>
  `<section class="panel dx"><div class="split"><h2>${icon(k)}${title}</h2>${side}</div>${body}</section>`
const diagJump = (e, i = sessionIndex) =>
  e ? button('jump-' + i + '-' + e, '#' + e + ' ↗', 'dxLink', t('Inspect event ', '查看事件 ') + e) : ''
const diagTable = (headers, rows) =>
  `<div class="dxTable"><table><thead><tr>${headers.map((s) => `<th>${s}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
function diagCycles(r) {
  const status = {
    failed: t('Recurring failure', '连续失败'),
    unchanged: t('Same output', '输出相同'),
    changing: t('Output changed', '输出变化'),
    unverified: t('Unconfirmed', '证据不足'),
  }
  const items = r.loops
    .slice(0, 10)
    .map(
      (x) => `<div class="dxCycle">
    <div class="split"><strong class="${x.flagged ? 'dxAmber' : ''}">${x.times} × ${status[x.outcome]}</strong><span class="mono">${diagJump(x.first)} → ${diagJump(x.last)}</span></div>
    <div class="dxRail">${Array.from({ length: Math.min(x.times, 3) }, (_, i) => `<div><small>0${i + 1}</small>${x.pattern.map((tool) => `<span>${icon(tool === 'MCP' ? 'graph' : 'tool')}${tool}</span>`).join(' → ')}</div>`).join('')}${x.times > 3 ? ' +' + (x.times - 3) : ''}</div>
    <p>${t('After the first cycle', '首轮之后')} · ${(x.times - 1) * x.period} ${t('calls', '次调用')} · ${diagTime(x.repeatMs)} ${t('observed', '观测耗时')}</p></div>`,
    )
    .join('')
  return diagPanel(
    'replay',
    t('Loop detector', '循环检测'),
    items +
      `<p>${r.loops.length > 10 ? t('First 10 shown. ', '仅显示前 10 组。 ') : !items ? t('No qualifying sequence found. ', '未检测到符合条件的序列。 ') : ''}${r.identified}/${r.tools} ${t('requests comparable. Checks 3+ consecutive cycles within a turn.', '次请求可比较。检查单轮内连续重复至少三次的调用序列。')}</p>`,
    `<span class="badge">${r.flagged} ${t('flagged', '组需检查')}</span>`,
  )
}
function diagContext(r) {
  const c = r.context,
    k = r.cache
  const meter = (ratio, cls) =>
    ratio == null
      ? ''
      : `<div class="dxTrack"><i class="${cls}" style="width:${place(ratio)}"></i></div>`
  const dup = diagPanel(
    'layers',
    t('Repeated output', '重复输出'),
    `<div class="split"><strong>${c.bytes ? diagBytes(c.repeated) : '—'}</strong><span class="dxAmber">${diagPercent(c.ratio)}</span></div>${meter(c.ratio, 'dxDup')}
 <p>${c.observed}/${r.tools} ${t('calls with text', '次有文本返回')} · ${diagBytes(c.bytes)} UTF-8</p>
 ${c.duplicates
   .slice(0, 3)
   .map(
     (g) =>
       `<div class="split dxItem"><span>${diagJump(g.first)} × ${g.events.length}</span><span class="mono">+${diagBytes(g.extra)}</span></div>`,
   )
   .join('')}
 ${c.overlaps
   .slice(0, 2)
   .map(
     (g) =>
       `<div class="split dxItem"><span>${diagJump(g.source)} → ${diagJump(g.event)}</span><span class="mono">+${diagBytes(g.extra)}</span></div>`,
   )
   .join('')}
 <p>${t('Exact copies', '完整副本')} ${diagBytes(c.exact)} · ${t('Matching lines', '重复行')} ${diagBytes(c.partial)}<br>${t('Token cost is unknown.', '无法据此推算费用。')}</p>`,
  )
  const cache = diagPanel(
    'peak',
    t('Cache reads', '缓存读取'),
    `<div class="split"><strong>${showCount(k.cached)}</strong><span class="dxMint">${diagPercent(k.ratio)}</span></div>${meter(k.ratio, '')}
 <p>${t('Share of reported input tokens', '占已报告输入词元比例')}</p>
 ${[
   [t('Input', '输入'), k.input],
   [t('Writes', '缓存写入'), k.created],
   [t('Non-read input', '未从缓存读取'), k.uncached],
 ]
   .map(
     ([label, n]) =>
       `<div class="split dxItem"><span>${label}</span><span class="mono">${showCount(n)}</span></div>`,
   )
   .join('')}`,
  )
  return '<div class="dxPair">' + dup + cache + '</div>'
}
function diagFindings(r) {
  const notes =
    r.recommendations
      .map((x) => {
        const [title, body] = advice(x, zh)
        return `<article class="dxAdvice ${x.level}"><div class="split"><b>${esc(title)}</b>${x.event ? diagJump(x.event) : x.code === 'regression' ? button('dx-diff', t('Compare', '对照') + ' →', 'dxLink') : ''}</div><p>${esc(body)}</p></article>`
      })
      .join('') || `<p>${t('No rule fired on available evidence.', '当前证据没有触发建议。')}</p>`
  const mcp = r.mcp.length
    ? diagTable(
        [
          t('Tool', '工具'),
          t('Timed / total', '计时 / 总数'),
          t('Failed', '失败'),
          'P50',
          'P95',
          t('Slowest', '最慢'),
        ],
        r.mcp.map((m) => [
          m.endpoint ? 'MCP ' + m.endpoint : '?',
          m.timed + ' / ' + m.count,
          m.failed,
          diagTime(m.p50),
          diagTime(m.p95),
          diagJump(m.worst) || '—',
        ]),
      )
    : ''
  return `<div class="dxGrid"><div class="dxStack">${diagCycles(r)}${diagContext(r)}${diagPanel('graph', t('MCP profiler', 'MCP 性能剖析'), mcp + '<p>' + (mcp ? t('Local tool IDs. Times measure event arrival intervals.', '编号只在当前记录内有效。耗时为事件到达间隔。') : t('No MCP tools observed.', '未观察到 MCP 调用。')) + '</p>')}</div>
 ${diagPanel('impact', t('Optimization suggestions', '自动优化建议'), notes, `<span class="badge">${r.recommendations.length}</span>`)}</div>`
}

function diagDiff(c, peers) {
  if (!c)
    return diagPanel(
      'compare',
      t('Session diff', '会话对比'),
      `<p>${t('Import another agent run to set a baseline. Simulations stay separate.', '再导入一份智能体记录作为基线。模拟记录单独分组。')}</p>${button('import', icon('upload') + t('Import trace', '导入轨迹'), 'primary')}`,
    )
  const names = {
    time: t('Time (ms)', '耗时 (ms)'),
    tokens: t('Tokens', '词元'),
    tools: t('Calls', '调用数'),
    errors: t('Errors', '错误标记'),
    loops: t('Loops', '循环数'),
    repeatBytes: t('Repeat (B)', '重复字节'),
  }
  const delta = (m) =>
    m.delta == null
      ? '—'
      : `<span class="${m.regression ? 'dxAmber' : m.delta < 0 ? 'dxMint' : ''}">${m.delta > 0 ? '+' : ''}${fmt(m.delta)} ${m.fraction == null ? '' : '(' + pct(m.fraction) + ')'} ${m.regression ? '↑' : ''}</span>`
  const cols = [t('Baseline', '基线'), t('Current', '当前')]
  const left = diagPanel(
    'chart',
    t('Performance regression', '性能回归'),
    diagTable(
      [t('Metric', '指标'), ...cols, 'Δ'],
      c.rows.map((m) => [names[m.key], showCount(m.left), showCount(m.right), delta(m)]),
    ) +
      `<p>${c.valid ? (c.clock === 'reportedMs' ? t('Provider time', '客户端报告耗时') : c.clock ? t('Receipt clock', '接收时钟') : t('No common clock', '缺少同类时钟')) : t('Incomplete runs. No verdict.', '记录不完整，暂停判断。')} · ${t('An increase in errors or loops always flags. Other increases must reach the threshold and at least 100 ms, 100 tokens, 1 call or 1 KiB.', '新增错误或循环直接标记。其余增幅需达到阈值，且至少增加 100 毫秒、100 词元、1 次调用或 1 KiB。')}</p>`,
    `<span class="badge">${c.regressions.length} ↑</span>`,
  )
  const d = c.diff
  const cell = (x, i) => (x ? diagJump(x.event, i) + ' ' + diagTime(x.ms) + (x.failed ? ' ×' : '') : '—')
  const ops = { added: '+ ', removed: '− ', matched: '', status: '↕ ' }
  const pages = Math.ceil(d.rows.length / 24)
  const right = diagPanel(
    'compare',
    t('Tool sequence', '调用序列'),
    d.limited
      ? `<p>${t('Alignment exceeds the size limit. Summary still available.', '序列过长，已保留汇总对比。')}</p>`
      : diagTable(
          [t('Class', '类型'), ...cols],
          d.rows
            .slice(diffPage * 24, diffPage * 24 + 24)
            .map((x) => [ops[x.op] + x.tool, cell(x.left, diagBaseline), cell(x.right, sessionIndex)]),
        ) +
          `<div class="split"><p>+${d.added} / −${d.removed} · ${t('Aligned by tool class. ↕ status changed.', '按工具类型对齐。↕ 表示状态变化。')}</p>${pages > 1 ? `<div>${diffPage ? button('dxPrev', '←') : ''}${diffPage + 1}/${pages}${diffPage + 1 < pages ? button('dxNext', '→') : ''}</div>` : ''}</div>`,
  )
  return `<div class="dxBar">${diagPick('dxBase', cols[0], peers, diagBaseline)}${button('dxSwap', '⇄ ' + t('Swap', '交换'), 'outline')}${diagPick(
    'dxLimit',
    t('Threshold', '回归阈值'),
    [0, 5, 10, 20, 30, 50, 100].map((n) => [n, n + '%']),
    diagThreshold,
  )}</div><div class="dxPair">${left}${right}</div>`
}
function diagModels(ids) {
  const groups = modelTable(ids.map(diagRun))
  const metric = (v, f) => (v.n ? f(v.median) + ' · n=' + v.n : '—')
  return diagPanel(
    'model',
    t('Model comparison', '模型对比'),
    diagTable(
      [
        t('Group', '分组'),
        t('Eligible / total', '有效 / 总计'),
        t('Runs with errors', '有错误记录'),
        t('Tokens', '词元'),
        t('Receipt time', '接收耗时'),
        t('Reported time', '报告耗时'),
      ],
      groups.map((g) => [
        esc(g.name),
        g.completed + ' / ' + g.count,
        g.flagged,
        metric(g.tokens, fmt),
        metric(g.observed, dur),
        metric(g.reported, dur),
      ]),
    ) +
      `<p>${t('Medians of complete, paired sessions without a failed finish. Compare repeated runs of the same task and check quality separately. Assign a local label above if the model is unknown.', '中位数仅统计完整、配对且无终止错误的会话。请使用相同任务重复运行，另行评估输出质量。模型未知时可在上方手动分组。')}</p>`,
  )
}
function diagnosticView() {
  const all = sessions.map((_, i) => [i, agentName(i)])
  const simulated = sessionIndex < 2
  const ids = all.map((x) => x[0]).filter((i) => (simulated ? i < 2 : i >= 2))
  const peers = ids.filter((i) => i !== sessionIndex).map((i) => all[i])
  if (!peers.some(([i]) => i === diagBaseline)) diagBaseline = peers[0]?.[0] ?? -1
  const r = diagReport()
  if (diffPage * 24 >= (r.comparison?.diff.rows.length ?? 0)) diffPage = 0
  const tabs = [
    ['findings', t('Findings', '诊断结果')],
    ['diff', t('Session diff', '会话对比')],
    ['models', t('Models', '模型对比')],
  ]
  app.innerHTML = `<div class="diagnosis"><div class="heading"><div><div class="title"><h1>${t('Agent diagnostics', '智能体诊断')}</h1><span class="badge">${sessionIndex < 2 ? t('Simulation', '模拟数据') : t('Local', '本地记录')}</span></div>
 <div class="subtitle">${t('Inspect a finding to replay the evidence.', '点击事件编号，回放触发建议的调用。')} ${t('A dash means missing data.', '横线代表缺少数据。')}</div></div>
 <div class="stats">${stat('tool', t('Calls', '工具调用'), r.tools)}${stat('model', t('Tokens', '词元'), showCount(r.tokens))}${stat('time', t('Observed', '观测耗时'), diagTime(r.elapsed))}${stat('impact', t('Suggestions', '建议'), r.recommendations.length)}</div></div>
 <div class="dxBar">${diagPick('dxRun', t('Session', '会话'), all, sessionIndex)}${diagPick('dxModel', t('Group', '分组'), [['', t('Auto', '自动') + ' · ' + currentAgent().data.model], ...['Model A', 'Model B', 'Model C'].map((v) => [v, v])], diagLabels.get(sessionIndex) ?? '')}<div class="row">${button('history', icon('chart') + t('History', '历史'), 'outline')}${button('dxJson', icon('download') + 'JSON', 'outline')}${button('export', icon('download') + 'Markdown', 'primary')}</div></div>
 <div class="dxTabs">${tabs.map(([k, label]) => button('dx-' + k, label, diagTab === k ? 'selected' : '')).join('')}</div>
 ${diagTab === 'findings' ? diagFindings(r) : diagTab === 'diff' ? diagDiff(r.comparison, peers) : diagModels(ids)}
 </div>`
}
function diagReport() {
  const report = diagnose(
    diagRun(sessionIndex),
    diagBaseline >= 0 ? diagRun(diagBaseline) : null,
    diagThreshold,
  )
  if (sessionIndex < 2) report.simulation = true
  if (zh)
    for (const item of report.recommendations) {
      const [title, detail] = advice(item, true)
      Object.assign(item, { title, detail })
    }
  return report
}
function diagnosticInput(el) {
  const v = +el.value
  if (el.id === 'dxRun') {
    sessionIndex = v
    eventIndex = currentAgent().data.events.length - 1
  } else if (el.id === 'dxBase') diagBaseline = v
  else if (el.id === 'dxModel') {
    if (el.value) diagLabels.set(sessionIndex, el.value)
    else diagLabels.delete(sessionIndex)
  } else if (el.id === 'dxLimit') diagThreshold = v
  else return
  diffPage = 0
  render()
}
function diagnosticClick(key) {
  if (key === 'export' || key === 'dxJson') {
    const r = diagReport(),
      md = key === 'export',
      a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([md ? markdown(r, zh) : JSON.stringify(r, null, 2)], {
        type: md ? 'text/markdown' : 'application/json',
      }),
    )
    a.download = 'spanwake-diagnosis.' + (md ? 'md' : 'json')
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    return true
  }
  if (key.startsWith('jump-')) {
    const [, idx, event] = key.split('-')
    sessionIndex = +idx
    eventIndex = +event - 1
    view = 'agents'
    render()
    $('#events .marked').scrollIntoView({ block: 'nearest' })
    return true
  }
  if (key === 'dxNext') diffPage++
  else if (key === 'dxPrev') diffPage--
  else if (key === 'dxSwap') {
    const swap = sessionIndex
    sessionIndex = diagBaseline
    diagBaseline = swap
    eventIndex = currentAgent().data.events.length - 1
    diffPage = 0
  } else if (key.startsWith('dx-')) {
    diagTab = key.slice(3)
    diffPage = 0
  } else return false
  render()
  return true
}
