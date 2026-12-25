// Local summaries are saved explicitly. The simulation is never written to IndexedDB.
const hist = {
  mode: null,
  loading: false,
  ready: false,
  failed: false,
  rows: [],
  saved: new Map(),
  task: '',
  provider: '',
  model: '',
  days: 0,
  metric: 'tokens',
  category: 'review',
  day: new Date().toISOString().slice(0, 10),
  choice: null,
  runs: '10',
  rate: ['', '', '', ''],
  demoRate: ['2', '0.5', '2.5', '8'],
  page: 0,
}
const histLabels = () => ({
  review: t('Code review', '代码审查'),
  debug: t('Debugging', '调试'),
  tests: t('Tests', '测试'),
  docs: t('Documentation', '文档'),
  build: t('Build', '构建'),
  research: t('Research', '研究'),
  other: t('Other', '其他'),
})
function demoHistory() {
  const rows = []
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 3; j++) {
      const day = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10)
      const input = [17200, 24400, 11400][j] - i * 435 + ((i * 127 + j * 35) % 11) * 298
      const output = 1700 + j * 380 + ((i * 23) % 9) * 90
      const cached = Math.round(input * (0.16 + i * 0.028))
      const loops = (j === 1 && i % 4 === 0) || i + j === 2 ? 1 : 0
      rows.push({
        day,
        task: taskKinds[j],
        provider: j === 1 ? 'claude' : 'codex',
        model: j === 1 ? 'Model B' : 'Model A',
        input,
        cached,
        output,
        created: j === 1 ? 1200 : 0,
        tokens: input + output,
        tools: 6 + j + loops * 3,
        loops,
        errors: i === 1 && j === 1 ? 1 : 0,
        repeatBytes: loops * 16384 + 1024 * ((i * j) % 4),
        elapsed: Math.round(input * 0.74 + output * 1.8 + loops * 4150),
        reportedMs: null,
      })
    }
  return rows
}
function transactHistory(op = 'read', items = []) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('spanwake-local-summaries', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('runs', { keyPath: 'id' })
    req.onerror = req.onblocked = () => reject(Error('Storage unavailable'))
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('runs', op === 'read' ? 'readonly' : 'readwrite')
      const store = tx.objectStore('runs')
      let next
      tx.onabort = () => {
        db.close()
        reject(Error('History operation failed'))
      }
      tx.oncomplete = () => {
        db.close()
        resolve(next)
      }
      const read = store.getAll()
      read.onsuccess = () => {
        try {
          const map = new Map()
          if (op === 'clear') store.clear()
          else for (const row of read.result) map.set(row.id, checkRow(row))
          if (op === 'delete') {
            store.delete(items[0])
            map.delete(items[0])
          }
          if (op === 'merge')
            for (const item of items) {
              const x = checkRow(item)
              if (map.has(x.id)) continue
              if (map.size >= HISTORY_LIMIT) throw Error('Limit')
              store.add(x)
              map.set(x.id, x)
            }
          next = [...map.values()]
        } catch {
          tx.abort()
        }
      }
    }
  })
}
async function loadHistory() {
  hist.loading = true
  try {
    hist.rows = await transactHistory()
    hist.failed = false
  } catch {
    hist.failed = true
  } finally {
    hist.loading = false
    hist.ready = true
    hist.mode ??= sessionIndex >= 2 || hist.rows.length ? 'local' : 'demo'
    if (view === 'history') render()
  }
}
const histRates = () => (hist.mode === 'demo' ? hist.demoRate : hist.rate)
function histData() {
  let rates = null
  try {
    rates = parseRates(histRates())
  } catch {}
  const n = Number(hist.runs)
  const validRuns = Number.isSafeInteger(n) && n > 0 && n <= 1e6
  const data = historyTrends(hist.mode === 'demo' ? demoHistory() : hist.rows, {
    ...hist,
    runs: validRuns ? n : 1,
    rates,
  })
  return { ...data, rates, validRuns }
}
const histMoney = (x) =>
  x == null
    ? '—'
    : '$' + x.toLocaleString('en-US', { maximumFractionDigits: 6, minimumFractionDigits: 2 })
function histPlot(data) {
  const fields = {
    tokens: t('Tokens', '词元'),
    elapsed: t('Receipt time', '观测耗时'),
    reportedMs: t('Reported time', '报告耗时'),
    costs: t('Cost', '成本'),
    loopRate: t('Loop rate', '循环占比'),
    repeatBytes: t('Repeat bytes', '重复字节'),
  }
  const key = hist.metric
  const read = (x) => (key === 'loopRate' ? x.loopRate : x[key].median)
  const format = (v) =>
    v == null
      ? '—'
      : key === 'costs'
        ? histMoney(v)
        : key === 'loopRate'
          ? pct(v)
          : key === 'repeatBytes'
            ? diagBytes(v)
            : key === 'tokens'
              ? fmt(v)
              : dur(v)
  const options = diagPick('histMetric', t('Metric', '指标'), Object.entries(fields), key)
  const title = t('Daily medians', '每日中位数')
  const days = data.byDay
  const values = days.map(read)
  const available = values.filter(Number.isFinite)
  if (!available.length)
    return diagPanel(
      'chart',
      key === 'loopRate' ? fields[key] : title,
      `<div class="hBlank">${t('No measurements for this selection.', '当前筛选下没有可用数据。')}</div>`,
      options,
    )
  const width = 740,
    height = 200,
    pad = 14
  const top = Math.max(...available) || (key === 'loopRate' ? 1 : 0.01)
  const x0 = Date.parse(days[0].key),
    span = Date.parse(days.at(-1).key) - x0
  const px = (i) =>
    span ? pad + ((Date.parse(days[i].key) - x0) / span) * (width - pad * 2) : width / 2
  const py = (v) => height - 10 - (v / top) * (height - 30)
  const axis = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (k) =>
        `<line x1="0" x2="740" y1="${py(k * top)}" y2="${py(k * top)}" stroke="#293545" stroke-dasharray="4 5"/>`,
    )
    .join('')
  let line = '',
    points = ''
  // Bound the SVG for long archives. Keep the last measurement in each display block.
  const stride = Math.ceil(values.length / 365)
  for (let i = 0; i < values.length; i++) {
    if (i % stride !== 0 && i !== values.length - 1) continue
    if (values[i] == null) continue
    const x = px(i),
      y = py(values[i])
    line += (line ? ' L' : 'M') + x + ',' + y
    points += `<circle cx="${x}" cy="${y}" r="${values.length > 60 ? 2 : 4}" stroke="#65edd5" stroke-width="2" fill="#11202b"><title>${days[i].key} · ${format(values[i])} · n=${key === 'loopRate' ? days[i].loopSamples : days[i][key].n}</title></circle>`
  }
  const first = available[0],
    last = available.at(-1),
    delta = last - first
  const change =
    available.length < 2 ? '' : (delta > 0 ? '+' : delta < 0 ? '−' : '') + format(Math.abs(delta))
  return diagPanel(
    'chart',
    key === 'loopRate' ? t('Daily loop rate', '每日循环占比') : title,
    `<div class="hValue"><b>${format(last)}</b><span class="${delta > 0 ? 'dxAmber' : 'dxMint'}">${change}</span><small>${t('Latest measured day vs first', '最后与首个有效日对比')}</small></div>
 <div class="hChart"><span>${format(top)}</span><svg role="img" aria-label="${fields[key]}" viewBox="0 0 740 200" preserveAspectRatio="none">${axis}<path d="${line}" fill="none" stroke="#63ecd7" stroke-width="3" stroke-linejoin="round"/>${points}</svg><div class="split"><span>${days[0].key}</span><span>${days.at(-1).key}</span></div></div>
 <p>${available.length} / ${days.length} ${t('days with values. Lines connect observed samples.', '天有有效值，折线连接可用观测。')} ${stride > 1 ? t('Downsampled.', '已抽样展示。') : ''}</p>`,
    options,
  )
}
function histForecast(d) {
  const p = d.projection,
    c = d.summary.costs
  const runs = d.validRuns
  return `<div class="hValue"><b>${runs && p.usd ? histMoney(p.usd.median) : '—'}</b><small>${t('Projected total', '预测总费用')}</small></div>
 <div class="split dxItem"><span>${t('Typical run', '单次中位数')}</span><b>${histMoney(c.median)} · n=${c.n}</b></div>
 <div class="split dxItem"><span>P10 – P90 × N</span><b>${runs && p.usd ? histMoney(p.usd.low) + ' – ' + histMoney(p.usd.high) : '—'}</b></div>
 <div class="split dxItem"><span>${t('Projected tokens', '预测词元')}</span><b>${runs && p.tokens ? fmt(p.tokens.median) : '—'}</b></div>
 <p>${!runs ? t('Enter 1–1,000,000 runs.', '输入 1 至 1,000,000 的整数。') : !d.rates ? t('Enter four rates. Billing is unknown.', '请填写四项费率，费用未知。') : !p.usd ? t('Need 3 runs with complete usage and cache counts.', '至少需要 3 次用量和缓存计数完整的记录。') : t('Median × N. Percentiles show scenarios, not a billing guarantee.', '按中位数乘次数推算，分位区间只供估算。')}</p>`
}
function histPrice(data) {
  const names = [
    t('Input', '普通输入'),
    t('Cache read', '缓存读取'),
    t('Cache write', '缓存写入'),
    t('Output', '输出'),
  ]
  const entries = histRates()
    .map(
      (v, i) =>
        `<label>${names[i]}<input id="histRate${i}" inputmode="decimal" placeholder="—" maxlength="14" value="${esc(v)}"/></label>`,
    )
    .join('')
  return diagPanel(
    'model',
    t('Token cost forecast', 'Token 成本预测'),
    `<div id="hEstimate">${histForecast(data)}</div><div class="hRates">${entries}</div>
 <p>${t('USD per 1M tokens · one rate card for this selection.', '每百万词元美元单价，当前筛选共用一套费率。')} ${hist.mode === 'demo' ? t('Illustrative rates only.', '示例费率仅供演示。') : t('Rates stay in memory.', '费率仅在内存中保留。')}</p>`,
    `<label>${t('Runs', '次数')}<input id="histRuns" type="number" min="1" max="1000000" value="${esc(hist.runs)}"/></label>`,
  )
}
function histSpark(group) {
  const daily = group.daily.filter((d) => d[hist.metric] != null)
  if (daily.length < 2) return '—'
  const first = daily[0],
    last = daily.at(-1)
  const min = Math.min(...daily.map((d) => d[hist.metric])),
    max = Math.max(...daily.map((d) => d[hist.metric]))
  const span = Date.parse(last.day) - Date.parse(first.day)
  const points = daily
    .filter((x, i) => i % Math.ceil(daily.length / 80) === 0 || x === last)
    .map((d) => {
      const x = 2 + (78 * (Date.parse(d.day) - Date.parse(first.day))) / span
      const y = max === min ? 13 : 23 - ((d[hist.metric] - min) / (max - min)) * 20
      return x.toFixed(1) + ',' + y.toFixed(1)
    })
    .join(' ')
  const delta = last[hist.metric] - first[hist.metric]
  const label = first.day + ' → ' + last.day + ' · ' + (delta > 0 ? '+' : '') + fmt(delta)
  return `<svg class="hSpark" viewBox="0 0 82 26" role="img" aria-label="${label}"><title>${label}</title><polyline points="${points}" stroke="${delta > 0 ? '#ffba7a' : '#63ecd7'}" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>`
}
function histBreakdown(data) {
  const cols = [
    t('Task', '任务'),
    t('Runs', '次数'),
    t('Median tokens', '词元中位数'),
    t('Receipt P95', '观测 P95'),
    t('Loop rate', '循环占比'),
    t('Median USD', '费用中位数'),
    t('Trend', '走势'),
  ]
  return diagPanel(
    'layers',
    t('Across tasks', '跨任务对比'),
    data.byTask.length
      ? diagTable(
          cols,
          data.byTask.map((g) => [
            histLabels()[g.key],
            g.count,
            showCount(g.tokens.median),
            diagTime(g.elapsed.p95),
            diagPercent(g.loopRate),
            histMoney(g.costs.median),
            histSpark(g),
          ]),
        )
      : `<p>${t('No matching summaries.', '没有符合条件的汇总。')}</p>`,
  )
}

function histStore() {
  const candidates = sessions.map((_, i) => [i, agentName(i)]).slice(2)
  if (!candidates.some(([i]) => i === hist.choice)) hist.choice = candidates.at(-1)?.[0] ?? null
  const blocked =
    hist.choice == null ||
    !sessions[hist.choice]?.complete ||
    sessions[hist.choice]?.unpaired ||
    (hist.choice === liveSlot && agentLive)
  const saved = hist.saved.get(hist.choice)
  const already = saved && hist.rows.some((x) => x.id === saved)
  const controls = candidates.length
    ? `${diagPick('histSession', t('Session', '会话'), candidates, hist.choice)}
 ${diagPick('histCategory', t('Save as', '归类'), Object.entries(histLabels()), hist.category)}
 <label>${t('Day', '日期')}<input id="histDay" type="date" value="${esc(hist.day)}"/></label>
 ${blocked ? `<small>${t('Finish a paired run first.', '需要完整且配对的记录。')}</small>` : already ? `<span class="dxMint">${t('Saved', '已保存')}</span>` : button('hist-save', icon('plus') + t('Save summary', '保存汇总'), 'primary')}`
    : button('import', icon('upload') + t('Import a session', '导入会话'), 'outline')
  return `<section class="panel dx hStore"><div class="dxBar">${controls}</div><p>${t('Save only summaries in this browser. Dates default to UTC. No prompts, paths, tool text or credentials.', '仅在此浏览器保存汇总，日期默认使用 UTC。排除提示词、路径、工具正文和凭据。')} ${boot?.live ? t('This live address is temporary. Export before closing.', '实时地址为临时地址，关闭前请导出。') : ''}</p></section>`
}
function histRows(d) {
  const rows = d.selected.slice().reverse()
  const n = Math.ceil(rows.length / 10)
  if (hist.page >= n) hist.page = 0
  const cols = [
    t('Date', '日期'),
    t('Task', '任务'),
    t('Provider / model', '客户端 / 模型'),
    t('Tokens', '词元'),
    t('Loops', '循环'),
    t('Errors', '错误'),
    t('Estimated USD', '估算费用'),
    '',
  ]
  return diagPanel(
    'time',
    t('Saved runs', '已保存的记录'),
    (rows.length
      ? diagTable(
          cols,
          rows
            .slice(hist.page * 10, hist.page * 10 + 10)
            .map((x) => [
              x.day,
              histLabels()[x.task],
              vendor(x.provider) + ' / ' + x.model,
              showCount(x.tokens),
              showCount(x.loops),
              x.errors,
              histMoney(costScenario(x, d.rates)?.usd),
              button('hist-delete-' + x.id, t('Delete', '删除'), 'dxLink'),
            ]),
        )
      : '') +
      `<div class="dxBar hTools">${button('hist-restore', t('Restore backup', '导入备份'), 'outline')}<input type="file" id="histFile" accept=".json" hidden/>
 ${hist.rows.length ? button('export', t('Export all', '导出全部'), 'outline') + button('hist-clear', t('Clear history', '清空历史'), 'red') : ''}</div>`,
    n > 1
      ? `<div>${hist.page ? button('hist-prev', '←') : ''}${hist.page + 1}/${n}${hist.page + 1 < n ? button('hist-next', '→') : ''}</div>`
      : '',
  )
}
function histStats(d) {
  const g = d.summary
  return (
    stat('layers', t('Runs', '运行次数'), g.count) +
    stat('model', t('Total tokens', '累计词元'), showCount(g.tokens.total)) +
    stat('replay', t('Loop rate', '循环占比'), diagPercent(g.loopRate)) +
    stat('peak', t('Est. total', '已估算费用'), histMoney(g.costs.total))
  )
}
function historyView() {
  if (!hist.ready) {
    app.innerHTML = '<p class="heading">' + t('Opening local history…', '正在打开本地历史库…') + '</p>'
    if (!hist.loading) loadHistory()
    return
  }
  const demo = hist.mode === 'demo',
    d = histData()
  const models = [...new Set((demo ? demoHistory() : hist.rows).map((x) => x.model))]
  const all = t('All', '全部')
  app.innerHTML = `<div class="hist"><div class="heading"><div><div class="title"><h1>${t('Run history', '运行历史')}</h1><span class="badge">${demo ? t('Simulation', '模拟数据') : t('This browser', '此浏览器')}</span></div><div class="subtitle">${demo ? t('14 days of synthetic tasks · illustrative prices', '14 天模拟任务 · 仅使用示例单价') : t('Opt-in summaries · export a backup before clearing browser data', '手动保存汇总 · 清除浏览器数据前请先导出备份')}</div></div>
 <div class="stats" id="hStats">${histStats(d)}</div></div>
 <div class="dxBar hFilters"><div class="hModes">${button('hist-demo', t('Demo', '演示'), demo ? 'selected' : '')}${button('hist-local', t('Local history', '本地历史') + ' · ' + hist.rows.length, demo ? '' : 'selected')}</div>
 ${diagPick('histTask', t('Task', '任务'), [['', all], ...Object.entries(histLabels())], hist.task)}
 ${diagPick(
   'histProvider',
   t('Agent', '智能体'),
   [
     ['', all],
     ['codex', 'Codex'],
     ['claude', 'Claude Code'],
   ],
   hist.provider,
 )}
 ${diagPick('histModel', t('Model', '模型'), [['', all], ...models.map((m) => [m, m])], hist.model)}
 ${diagPick('histDays', t('Period', '时间'), [[0, all], ...[7, 30, 90].map((n) => [n, n + t(' days', ' 天')])], hist.days)}</div>
 ${!demo ? (hist.failed ? `<section class="panel dx hStore">${t('Browser storage is unavailable. Use a supported origin or the SQLite CLI.', '浏览器数据库不可用，请使用受支持的页面或 SQLite 命令行工具。')}</section>` : histStore()) : ''}
 <div class="hGrid"><div class="dxStack"><div id="hPlot">${histPlot(d)}</div><div id="hBreak">${histBreakdown(d)}</div></div>${histPrice(d)}</div>
 <p id="hCoverage">${histCoverage(d)}</p>
 <div id="hRows">${demo || hist.failed ? '' : histRows(d)}</div></div>`
  if ($('#histFile'))
    $('#histFile').onchange = async (e) => {
      const file = e.target.files[0]
      if (!file) return
      try {
        if (file.size > 8 * 1024 * 1024) throw Error()
        const items = restoreRows(JSON.parse(await file.text()))
        if (
          !confirm(
            t('Merge validated summaries into this browser? ', '合并以下数量的有效记录到本机？ ') +
              items.length,
          )
        )
          return
        hist.rows = await transactHistory('merge', items)
        resetFilters()
        if (view === 'history') render()
      } catch {
        toast(t('Cannot restore this backup.', '无法导入此备份。'))
      }
    }
}
function histCoverage(d) {
  const g = d.summary
  return (
    t('Measured runs', '可用样本') +
    ' / ' +
    g.count +
    ' · ' +
    t('Tokens', '词元') +
    ' ' +
    g.tokens.n +
    ' · ' +
    t('Costs', '费用') +
    ' ' +
    g.costs.n +
    ' · ' +
    t('Loop checks', '循环检测') +
    ' ' +
    g.loopSamples +
    ' · ' +
    t('Missing values are excluded.', '已排除缺失值。')
  )
}
function resetFilters() {
  Object.assign(hist, { provider: '', model: '', task: '', days: 0, page: 0 })
}
function historyInput(el) {
  const k = el.id
  if (k === 'histFile') return
  if (k.startsWith('histRate') || k === 'histRuns') {
    if (k === 'histRuns') hist.runs = el.value
    else histRates()[+k.slice(-1)] = el.value
    const d = histData()
    $('#hStats').innerHTML = histStats(d)
    $('#hEstimate').innerHTML = histForecast(d)
    $('#hBreak').innerHTML = histBreakdown(d)
    $('#hCoverage').textContent = histCoverage(d)
    if (hist.metric === 'costs') $('#hPlot').innerHTML = histPlot(d)
    // Keep the backup picker attached while editing rates.
    if (hist.mode === 'local' && $('#hRows .dxTable')) {
      const tmp = document.createElement('div')
      tmp.innerHTML = histRows(d)
      $('#hRows .dxTable').replaceWith(tmp.querySelector('.dxTable'))
    }
    return
  }
  if (k === 'histDay') {
    hist.day = el.value
    return
  }
  const field = {
    histMetric: 'metric',
    histTask: 'task',
    histDays: 'days',
    histProvider: 'provider',
    histModel: 'model',
    histCategory: 'category',
    histSession: 'choice',
  }[k]
  if (!field) return
  hist[field] = ['days', 'choice'].includes(field) ? +el.value : el.value
  hist.page = 0
  render()
}
async function historyAction(action) {
  try {
    if (action === 'hist-local' || action === 'hist-demo') {
      resetFilters()
      hist.mode = action.slice(5)
      if (hist.mode === 'local') {
        if (sessionIndex >= 2) hist.choice = sessionIndex
        await loadHistory()
        return
      }
    } else if (action === 'hist-next') hist.page++
    else if (action === 'hist-prev') hist.page--
    else if (action === 'hist-restore') {
      $('#histFile').value = ''
      $('#histFile').click()
      return
    } else if (action === 'hist-save' && !hist.loading) {
      const a = diagRun(hist.choice)
      if (!validDay(hist.day)) {
        toast(t('Choose a valid date.', '请选择有效日期。'))
        return
      }
      if (hist.choice < 2 || !a.complete || a.unpaired || (hist.choice === liveSlot && agentLive)) return
      const id = hist.saved.get(hist.choice) ?? crypto.randomUUID()
      hist.saved.set(hist.choice, id)
      hist.rows = await transactHistory('merge', [
        historyRecord(a, diagnose(a), hist.category, hist.day, id),
      ])
      resetFilters()
    } else if (action === 'hist-clear') {
      if (!confirm(t('Delete all locally saved summaries?', '确定清空此浏览器中的全部历史汇总？')))
        return
      hist.rows = await transactHistory('clear')
      resetFilters()
    } else if (action.startsWith('hist-delete-')) {
      if (!confirm(t('Delete this saved summary?', '确定删除这份汇总？'))) return
      hist.rows = await transactHistory('delete', [action.slice(12)])
      resetFilters()
    } else if (action === 'export') {
      if (!hist.rows.length || hist.mode !== 'local') {
        toast(t('Select local history with saved runs to export.', '请切换到有记录的本地历史后导出。'))
        return
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(backupRows(hist.rows))], { type: 'application/json' }),
      )
      a.download = 'spanwake-history.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
      return
    }
    if (view === 'history') render()
  } catch {
    toast(
      t(
        'History update failed. Check storage or the 10,000 run limit.',
        '保存失败，请检查浏览器存储或 10,000 条记录上限。',
      ),
    )
  }
}
