// Metadata-only session viewer. No scheduling edges inferred from CLI order.
let liveWarning = null,
  dismissedWarning = 0
function showWarning() {
  const banner = $('#liveWarning')
  const x = liveWarning
  banner.hidden = !x || dismissedWarning >= x.count
  if (banner.hidden) return
  banner.innerHTML =
    '<div><b>' +
    icon('impact') +
    t('Loop warning', '循环预警') +
    ' · ' +
    x.times +
    ' × ' +
    esc(x.pattern.join(' → ')) +
    '</b> ' +
    t('Events', '事件') +
    ' #' +
    x.first +
    '–#' +
    x.last +
    ' · ' +
    (x.outcome === 'failed' ? t('Recurring failure', '持续失败') : t('Unchanged result', '结果未变化')) +
    '</div><div>' +
    button('goWarning', t('Inspect', '查看证据'), 'dxLink') +
    button('dismissWarning', icon('x'), 'sq', t('Dismiss', '关闭')) +
    '</div>'
}
const sessions = agentCases.map(agentSummary)
let sessionIndex = 0,
  eventIndex = 0,
  agentTimer = null,
  agentLive = false,
  liveSlot = -1,
  liveFail = false
const vendor = (p) => (p === 'codex' ? 'Codex' : 'Claude Code')
const currentAgent = () => sessions[sessionIndex]
const agentName = (i) =>
  vendor(sessions[i].data.provider) +
  ' · ' +
  (i < 2
    ? t('Simulation', '模拟')
    : i === liveSlot && agentLive
      ? t('Live', '实时')
      : t('Run ', '记录 ') + (i - 1))
const showCount = (n) => (n == null ? '—' : fmt(n))
function eventLabel(e) {
  if (e.category === 'authentication_failed') return t('Authentication failed', '客户端认证失败')
  if (e.tool)
    return (
      e.tool +
      ' #' +
      e.ref +
      ' · ' +
      (e.type === 'tool.start'
        ? t('Started', '开始')
        : e.failed
          ? t('Failed', '失败')
          : t('Finished', '结束'))
    )
  return {
    session: t('Session opened', '会话开始'),
    turn: t('Turn started', '轮次开始'),
    reply: t('Response observed', '收到响应'),
    finish: e.failed ? t('Run failed', '运行失败') : t('Result received', '收到结果'),
    retry: t('API retry', 'API 重试'),
    error: t('Provider error', '服务错误'),
    usage: t('Usage', '用量'),
    cancelled: t('Cancelled', '已取消'),
  }[e.type]
}
const place = (x) => Math.min(100, Math.max(0, x * 100)) + '%'
const counter = (k, v, c) =>
  '<div class="kv"><span><i class="dot" style="--c:' +
  c +
  '"></i> ' +
  k +
  '</span><b>' +
  showCount(v) +
  '</b></div>'
function agentView() {
  const a = currentAgent(),
    { data, usage, tools, elapsed, reportedMs, failures, unpaired, tokens } = a
  const events = data.events,
    clock = data.clock === 'receipt',
    length = events.length
  const unit = clock && elapsed > 0 ? (i) => events[i].ms / elapsed : (i) => i / Math.max(1, length - 1)
  const timeAt = (i) => (clock ? dur(events[i].ms) : '#' + (i + 1))
  const codex = data.provider === 'codex',
    active = agentLive && sessionIndex === liveSlot
  const unseen = tools.filter((x) => x.duration != null).sort((a, b) => b.duration - a.duration)[0]
  const cached = usage.cached ?? 0,
    created = usage.created ?? 0,
    plain = Math.max(0, (usage.input ?? 0) - cached - created)
  const factor = 1 / Math.max(1, cached + created + plain + (usage.output ?? 0))
  const ring =
    'conic-gradient(#62e7d6 0 ' +
    place(cached * factor) +
    ', #f0ae75 0 ' +
    place((cached + created) * factor) +
    ', #699eff 0 ' +
    place((cached + created + plain) * factor) +
    ', #b797ff 0)'
  const badge = active
    ? t('Live', '实时')
    : !a.complete
      ? t('Incomplete', '未完成')
      : failures.length || unpaired
        ? t('Check events', '检查异常')
        : t('Complete', '已完成')
  const showing =
    tools.length > 14 ? Math.max(0, tools.findIndex((z) => (z.end ?? z.start) >= eventIndex) - 2) : 0
  const start =
    tools.length <= 14
      ? 0
      : Math.min(
          tools.length - 14,
          showing === 0 && eventIndex >= length - 1 ? tools.length - 14 : showing,
        )
  const lanes = tools.slice(start, start + 14)
  const lane = (tool) => {
    const i = tool.start ?? tool.end,
      j = tool.end ?? i
    const color = tool.failed
      ? '#ff8a87'
      : tool.tool === 'Shell'
        ? '#67efdb'
        : tool.tool === 'MCP' || tool.tool === 'Read'
          ? '#80aafe'
          : '#bd9eff'
    return (
      '<button class="lane" data-a="ev' +
      i +
      '" data-from="' +
      i +
      '" data-to="' +
      j +
      '" style="--c:' +
      color +
      '"><span class="ell">' +
      tool.tool +
      ' <small>#' +
      tool.ref +
      '</small></span><span class="rail"><i style="left:' +
      place(unit(i)) +
      ';width:' +
      place(unit(j) - unit(i)) +
      '"></i></span><span class="mono">' +
      (tool.failed
        ? t('Failed', '失败')
        : tool.start == null || tool.end == null
          ? '…'
          : tool.duration != null
            ? dur(tool.duration)
            : '#' + (i + 1) + '–' + (j + 1)) +
      '</span></button>'
    )
  }
  const status = events.some((e) => e.category === 'authentication_failed')
    ? t('Authentication failed · check CLI sign-in', '客户端认证失败，请检查登录状态')
    : failures.length
      ? t('Events with error flags', '事件带有错误标记') + ' × ' + failures.length
      : unpaired
        ? t('Missing start or result', '缺少开始或结果') + ' × ' + unpaired
        : unseen
          ? t('Longest observed tool interval', '最长工具观测区间') +
            ' · ' +
            unseen.tool +
            ' #' +
            unseen.ref +
            ' / ' +
            dur(unseen.duration)
          : t('No paired tool timings', '没有可计时的工具配对')
  app.innerHTML =
    '<div class="heading"><div><div class="title">' +
    button('sessions', esc(agentName(sessionIndex)) + icon('down'), 'choose') +
    '</div><div class="subtitle"><span class="tag green">' +
    badge +
    '</span>' +
    length +
    t(' events', ' 个事件') +
    button('diagnose', icon('impact') + t('Diagnose', '诊断'), 'chip on') +
    ' · ' +
    (clock ? t('Receipt clock', '接收时间') : t('Order only', '只有事件顺序')) +
    '</div></div><div class="stats">' +
    stat('time', t('Observed', '观测区间'), elapsed == null ? '—' : dur(elapsed)) +
    stat('tool', t('Tool calls', '工具调用'), tools.length) +
    stat('layers', t('Tokens', '词元'), showCount(tokens)) +
    stat('impact', t('Error flags', '错误标记'), failures.length) +
    '</div></div>' +
    '<div class="board agentboard"><section class="panel band"><div class="linehead split"><h2>' +
    icon('chart') +
    t('Tool intervals', '工具区间') +
    '</h2><div class="row">' +
    button('demo0', 'Codex', 'chip' + (sessionIndex === 0 ? ' on' : '')) +
    button('demo1', 'Claude Code', 'chip' + (sessionIndex === 1 ? ' on' : '')) +
    '</div></div>' +
    '<div class="arows"><div class="lane ruler"><span>' +
    t('Tool', '工具') +
    '</span><div class="split">' +
    [0, 0.25, 0.5, 0.75, 1]
      .map(
        (f) =>
          '<span>' +
          (!clock || !elapsed
            ? '#' + (1 + Math.round(f * (length - 1)))
            : dur(elapsed * f).replace(' ', '')) +
          '</span>',
      )
      .join('') +
    '</div><span>' +
    (clock ? t('Interval', '区间') : t('Events', '事件')) +
    '</span></div>' +
    (lanes.length
      ? lanes.map(lane).join('')
      : '<p class="none">' +
        t(
          'No tool calls in this stream. Inspect the event list below.',
          '此记录中没有工具调用，可查看下方事件列表。',
        ) +
        '</p>') +
    (tools.length > 14
      ? '<small>' +
        t('Showing tool calls ', '显示工具 ') +
        (start + 1) +
        '–' +
        (start + lanes.length) +
        ' / ' +
        tools.length +
        '</small>'
      : '') +
    '</div>' +
    '<div class="signal">' +
    icon('replay') +
    ' <span class="' +
    (failures.length ? 'red' : '') +
    '">' +
    status +
    '</span></div>' +
    '<div class="dock">' +
    button('eventPlay', icon('play'), 'play', t('Step through events', '逐个播放事件')) +
    '<span id="eventTime"></span><input type="range" id="eventSeek" min="0" max="' +
    (length - 1) +
    '" value="' +
    eventIndex +
    '" aria-label="Event"><span id="eventNum"></span></div></section>' +
    '<section class="panel detail tokenbox"><h2>' +
    icon('layers') +
    t('Token composition', '词元构成') +
    '</h2><div class="ring" style="background:' +
    (tokens ? ring : '#293141') +
    '"><div><b>' +
    showCount(tokens) +
    '</b><small>' +
    t('Tokens', '词元') +
    '</small></div></div>' +
    counter(t('Input excl. cache', '输入（不含缓存）'), usage.input == null ? null : plain, '#699eff') +
    counter(t('Cache read', '缓存读取'), usage.cached, '#62e7d6') +
    counter(t('Cache write', '缓存写入'), usage.created, '#f0ae75') +
    counter(t('Output', '输出'), usage.output, '#b797ff') +
    '<p>' +
    t('Final usage only. Cached tokens are counted once.', '仅按最终用量统计，缓存只计一次。') +
    (reportedMs != null ? t(' CLI duration: ', ' 客户端报告时长 ') + dur(reportedMs) : '') +
    '</p></section>' +
    '<section class="panel"><div class="linehead split"><h2>' +
    icon('graph') +
    t('Event stream', '事件流') +
    '</h2><small>' +
    t('Metadata only', '仅元数据') +
    '</small></div><div id="events"></div></section>' +
    '<section class="panel detail"><h2>' +
    icon('tool') +
    t('Connect a CLI', '连接客户端') +
    '</h2><small>' +
    t('Run from the Spanwake kit', '在 Spanwake 工具包目录运行') +
    '</small><pre id="recipe">' +
    esc('echo "Reply OK" | node capture.mjs ' + data.provider + ' --run --live --html run.html') +
    '</pre><p>' +
    t(
      'Uses your signed-in CLI. Normal provider usage applies. Use a new filename for each run.',
      '调用已登录的客户端，按原服务消耗用量。每次请换新文件名。',
    ) +
    '</p>' +
    '<a href="https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip" target="_blank" rel="noreferrer">' +
    t('Download recorder kit ↗', '下载采集工具包 ↗') +
    '</a><p>' +
    t(
      'Drop a JSONL stream here or use Import trace. No prompts, commands, responses or paths in the export.',
      '可直接拖入 JSONL 或点击导入。导出不含提示词、命令、回答和路径。',
    ) +
    '</p></section></div>' +
    '<div class="info">' +
    (clock
      ? t(
          'Timing measures event arrival at the recorder, including possible buffering.',
          '计时基于事件到达采集器的时间，可能包含缓冲延迟。',
        )
      : t(
          'The raw stream has no receipt clock. Positions show sequence, never estimated durations.',
          '原始事件流没有采集时钟，位置仅表示顺序，不估算毫秒。',
        )) +
    ' ' +
    t(
      'Playback advances one event per step. For causal analysis use an explicit DAG in Replay.',
      '回放每步前进一个事件。因果优化分析需在回放中提供明确的依赖图。',
    ) +
    '</div>'
  if (liveFail)
    app.insertAdjacentHTML(
      'afterbegin',
      '<p class="red">' +
        t('Live stream ended without a final snapshot.', '实时流中断，未收到最终快照。') +
        '</p>',
    )
  paintEvents()
}
function paintEvents() {
  const a = currentAgent(),
    events = a.data.events,
    n = events.length,
    idx = eventIndex
  const ratio = a.elapsed ? events[idx].ms / a.elapsed : idx / Math.max(n - 1, 1)
  $('#eventTime').textContent = a.elapsed == null ? '#' + (idx + 1) : dur(events[idx].ms)
  $('#eventNum').textContent = idx + 1 + ' / ' + n
  $('.arows').style.setProperty('--head', place(ratio))
  $('#eventSeek').value = idx
  $('#eventSeek').style.setProperty('--pct', place(idx / Math.max(n - 1, 1)))
  $('[data-a="eventPlay"]').innerHTML = icon(agentTimer ? 'pause' : 'play')
  const start = Math.max(0, Math.min(idx - 4, n - 80))
  const list = $('#events')
  list.innerHTML = events
    .slice(start, start + 80)
    .map((e, k) => {
      const i = k + start
      return (
        '<button class="evt ' +
        (idx === i ? 'marked' : '') +
        '" data-a="ev' +
        i +
        '"><small class="mono">#' +
        (i + 1) +
        '</small><i class="dot" style="--c:' +
        (e.failed ? '#ff8a87' : e.tool ? '#78afff' : '#63ecd7') +
        '"></i><span class="ell ' +
        (e.failed ? 'red' : '') +
        '">' +
        eventLabel(e) +
        '</span><span class="mono muted">' +
        (e.ms == null ? '—' : dur(e.ms)) +
        '</span></button>'
      )
    })
    .join('')
  const selected = list.querySelector('.marked')
  list.scrollTop = Math.max(0, selected.offsetTop - 3 * selected.offsetHeight)
  for (const lane of document.querySelectorAll('.lane[data-from]'))
    lane.classList.toggle('marked', +lane.dataset.from <= idx && idx <= +lane.dataset.to)
}
function stopAgent() {
  clearInterval(agentTimer)
  agentTimer = null
}
function jumpAgent(i) {
  eventIndex = i
  if (currentAgent().tools.length > 14) agentView()
  else paintEvents()
}
function addAgent(report, live = false) {
  if (live && liveSlot >= 0) sessions[liveSlot] = report
  else {
    if (sessions.length >= 32) throw Error('Session limit: reload to clear')
    sessions.push(report)
    if (live) liveSlot = sessions.length - 1
  }
  if (live && view !== 'agents') {
    if (view === 'diagnose' && sessionIndex === liveSlot) render()
    return
  }
  if (!live) {
    diffPage = 0
    diagTab = 'findings'
  }
  const stay = view === 'diagnose'
  const past = sessionIndex
  sessionIndex = live ? liveSlot : sessions.length - 1
  if (!live && past >= 2) diagBaseline = past
  eventIndex = report.data.events.length - 1
  view = stay ? 'diagnose' : 'agents'
  render()
}
function agentClick(key) {
  if (key === 'sessions') {
    dlg.innerHTML =
      '<div class="split"><h2>' +
      t('Agent runs', '智能体记录') +
      '</h2>' +
      button('close', icon('x'), 'sq', 'Close') +
      '</div>' +
      sessions
        .map((a, i) =>
          button(
            'demo' + i,
            esc(agentName(i)) +
              '<span class="tag">' +
              a.data.events.length +
              t(' events', ' 个事件') +
              '</span>',
            'choice',
          ),
        )
        .join('')
    dlg.showModal()
  } else if (/^demo\d+$/.test(key)) {
    dlg.close()
    diffPage = 0
    sessionIndex = +key.slice(4)
    eventIndex = currentAgent().data.events.length - 1
    render()
  } else if (/^ev\d+$/.test(key)) {
    stopAgent()
    jumpAgent(+key.slice(2))
  } else if (key === 'eventPlay') {
    if (agentTimer) {
      stopAgent()
      paintEvents()
      return
    }
    const n = currentAgent().data.events.length
    if (eventIndex >= n - 1) eventIndex = 0
    agentTimer = setInterval(() => {
      if (eventIndex + 1 >= n - 1) stopAgent()
      jumpAgent(Math.min(n - 1, eventIndex + 1))
    }, 570)
    paintEvents()
  }
}
function bootAgent() {
  eventIndex = currentAgent().data.events.length - 1
  if (boot?.live) {
    agentLive = true
    view = 'agents'
    const feed = new EventSource('events')
    feed.onmessage = (e) => {
      const { data, done, warning } = JSON.parse(e.data)
      if (warning && warning.count !== (liveWarning?.count ?? 0)) {
        liveWarning = warning
        showWarning()
      }
      if (done) {
        agentLive = false
        feed.close()
      }
      if (data?.events?.length) addAgent(agentSummary(data), true)
      else if (done) {
        liveFail = true
        render()
      }
    }
    feed.onerror = () => {
      agentLive = false
      liveFail = true
      feed.close()
      render()
    }
  } else if (boot) addAgent(agentSummary(boot))
  else if (location.hash === '#agents') view = 'agents'
  else if (location.hash === '#diagnose') view = 'diagnose'
  else if (location.hash === '#history') view = 'history'
}
