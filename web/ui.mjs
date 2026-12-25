const $ = (s) => document.querySelector(s),
  app = $('#app'),
  dlg = $('#dialog')
const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const paths = {
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  agent: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM20 2v4m-2-2h4',
  retrieval: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  tool: 'M4 6l6 6-6 6m9-1h7',
  model: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  task: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  compare: 'M9 3H4v18h5M15 3h5v18h-5M12 2v20',
  guide: 'M12 6C9 3 4 4 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4 0-7 0-10 2v14',
  replay: 'M2 12h4l4-9 4 18 4-9h4',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  upload: 'M4 16v5h16v-5M12 16V3m-6 6 6-6 6 6',
  download: 'M4 16v5h16v-5M12 3v13m-6-6 6 6 6-6',
  down: 'M6 9l6 6 6-6',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  peak: 'M4 20V9m8 11V3m8 17v-7',
  graph: 'M3 10h4v4H3zM17 3h4v4h-4zM17 17h4v4h-4zM7 12c6 0 3-7 10-7M7 12c6 0 3 7 10 7',
  play: 'M6 4l13 8-13 8z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  chart: 'M3 4h7v3H3zM8 11h11v3H8zM14 18h7v3h-7z',
  impact: 'M13 2L4 14h7l-1 8 10-13h-8z',
  inspect: 'M4 3h16v18H4zM14 3v18M7 8h4M7 12h3',
  x: 'M5 5l14 14M19 5L5 19',
  plus: 'M12 4v16M4 12h16',
}
const icon = (k) =>
  '<svg aria-hidden="true" fill="' +
  (['play', 'pause'].includes(k) ? 'currentColor' : 'none') +
  '" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>'
const brand =
  '<span class="brand"><svg viewBox="0 0 36 36" fill="none"><path d="M2 23L12 6H19L9 23Z" fill="#baffed"/><path d="M9 30L23 6H30L16 30Z" fill="#61e9d4"/><path d="M20 30L30 13H36L26 30Z" fill="#37abaf"/></svg>Spanwake</span>'
let zh = navigator.language.startsWith('zh'),
  runIndex = 0,
  other = 1,
  view = 'replay',
  sel = 5,
  cut = 50,
  group = false,
  critical = false,
  speed = 1,
  playing = false,
  progress = 1,
  stamp = 0,
  mode = '',
  timeout,
  positions = [],
  pathsToDraw = [],
  canvas,
  graphWidth,
  graphHeight,
  anim = 0,
  dirty = true,
  allRuns = samples.map((s) => parse(s)[0])
const t = (a, b) => (zh ? b : a)
const colors = {
  agent: '#60e6d1',
  model: '#b49aff',
  tool: '#ffb672',
  retrieval: '#6caeff',
  task: '#60e6d1',
}
const kind = (k) =>
  ({
    agent: t('Agent', '智能体'),
    model: t('Model', '模型'),
    tool: t('Tool', '工具'),
    retrieval: t('Retrieval', '检索'),
    task: t('Task', '任务'),
  })[k]
const run = () => allRuns[runIndex]
const fmt = (x) => x.toLocaleString('en-US')
const dur = (x) =>
  x === 0
    ? '0 ms'
    : x >= 1000
      ? +(x / 1000).toFixed(2) + ' s'
      : x < 1
        ? +(x * 1000).toFixed(1) + ' µs'
        : +x.toFixed(2) + ' ms'
const pct = (x) => +(x * 100).toFixed(1) + '%'
const ratio = (x) => x / (run().total || 1)
const cutName = (i) =>
  i === 0
    ? t('Parallel code review', '并行代码审查')
    : i === 1
      ? t('Compact review', '精简代码审查')
      : i === 2
        ? t('Local corpus audit', '本地语料分析')
        : allRuns[i].name
const source = (i) =>
  allRuns[i].scenario
    ? t('Scenario', '模拟情景')
    : i < 2
      ? t('Simulation', '模拟数据')
      : i === 2
        ? t('Measured · OTLP', '实测 · OTLP')
        : t('Imported', '已导入')
const button = (a, label, cls = '', title = '') =>
  '<button type="button" data-a="' +
  a +
  '" class="' +
  cls +
  '" ' +
  (title ? 'title="' + esc(title) + '" aria-label="' + esc(title) + '"' : '') +
  '>' +
  label +
  '</button>'
const stat = (k, name, v) =>
  '<div class="stat"><small>' + icon(k) + name + '</small><b>' + v + '</b></div>'
function render() {
  stopAgent()
  cancelAnimationFrame(anim)
  playing = false
  dirty = true
  canvas = null
  const r = run()
  $('#top').innerHTML =
    '<div>' +
    brand +
    '<nav>' +
    ['replay', 'agents', 'diagnose', 'history', 'impact', 'compare', 'guide']
      .map((k, i) =>
        button(
          k,
          icon(k === 'history' ? 'chart' : k === 'diagnose' ? 'inspect' : k === 'agents' ? 'agent' : k) +
            [
              t('Replay', '回放'),
              t('Agents', '智能体'),
              t('Diagnose', '诊断'),
              t('History', '历史'),
              t('Optimize', '优化'),
              t('Compare', '对比'),
              t('Guide', '指南'),
            ][i],
          view === k ? 'active' : '',
        ),
      )
      .join('') +
    '</nav><div class="tools"><span class="local">' +
    icon('lock') +
    t('Local only', '仅在本地') +
    '</span>' +
    button('lang', zh ? 'EN' : '中', 'sq', '中 / EN') +
    button(
      'export',
      icon('download'),
      'sq',
      view === 'history'
        ? t('Export saved summaries', '导出历史汇总')
        : view === 'diagnose'
          ? t('Export report', '导出报告')
          : t('Export anonymized timing', '导出匿名时序'),
    ) +
    button('import', icon('upload') + t('Import trace', '导入轨迹'), 'primary') +
    '</div></div>'
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  if (liveWarning) showWarning()
  if (view === 'history') {
    historyView()
    return
  }
  if (view === 'diagnose') {
    diagnosticView()
    return
  }
  if (view === 'agents') {
    if (boot?.live && liveSlot < 0) {
      app.innerHTML =
        '<div class="heading"><h1>' +
        vendor(boot.live) +
        ' · ' +
        (liveFail ? t('Stream unavailable', '事件流未连接') : t('Waiting for events…', '等待事件…')) +
        '</h1></div>'
      return
    }
    agentView()
    return
  }
  if (view === 'guide') {
    guide()
    return
  }
  if (view === 'impact') {
    optimize()
    return
  }
  if (view === 'compare') {
    comparison()
    return
  }
  app.innerHTML =
    '<div class="heading"><div><div class="title">' +
    button(
      'pick',
      '<span class="ell">' + esc(cutName(runIndex)) + '</span>' + icon('down'),
      'choose',
      t('Choose run', '切换轨迹'),
    ) +
    '</div><div class="subtitle"><span class="badge">' +
    source(runIndex) +
    '</span>' +
    r.spans.length +
    t(' spans', ' 个片段') +
    ' <span>·</span> ' +
    r.nEdges +
    t(' dependencies', ' 条依赖') +
    ' <span>·</span> ' +
    r.errors +
    t(' errors', ' 个错误') +
    '</div></div><div class="stats">' +
    stat('time', t('Wall time', '总用时'), dur(r.total)) +
    stat('layers', t('Tokens', '已报词元'), r.measured ? fmt(r.tokens) : '—') +
    stat('peak', t('Peak parallel', '峰值并行'), r.peak + '×') +
    stat('replay', t('Coverage', '时间覆盖'), r.total ? pct(r.busy / r.total) : '—') +
    '</div></div>' +
    '<div class="board"><section class="panel hero"><div class="split panelhead"><h2>' +
    icon('graph') +
    t('Execution flow', '执行流') +
    '</h2><div class="dots">' +
    ['agent', 'model', 'tool', 'retrieval']
      .map((k) => '<span><i class="dot" style="--c:' + colors[k] + '"></i>' + kind(k) + '</span>')
      .join('') +
    '</div></div><div class="stage"><canvas id="field" aria-hidden="true"></canvas><div id="nodes"></div></div><div class="dock">' +
    button('play', icon('play'), 'play', t('Play or pause', '播放或暂停')) +
    '<span id="clock"></span><input id="seek" type="range" min="0" max="1000" aria-label="' +
    t('Playback position', '回放位置') +
    '"><select aria-label="' +
    t('Playback speed', '回放速度') +
    '" id="speed">' +
    [0.25, 0.5, 1, 2, 4]
      .map(
        (n) => '<option ' + (n === speed ? 'selected' : '') + ' value="' + n + '">' + n + '×</option>',
      )
      .join('') +
    '</select></div></section><section class="panel lab" id="lab"></section>' +
    '<section class="panel"><div class="split linehead"><h2>' +
    icon('chart') +
    t('Span timeline', '时间线') +
    '</h2><div class="row"><input id="search" type="search" placeholder="' +
    t('Find span…', '搜索片段…') +
    '" aria-label="Search">' +
    button('critical', t('Critical only', '仅关键路径'), 'chip' + (critical ? ' on' : '')) +
    '</div></div><div class="axis"><span>' +
    t('Operation', '操作') +
    '</span><div class="split mono">' +
    [0, 0.25, 0.5, 0.75, 1]
      .map((v) => '<span>' + dur(r.total * v).replace(' ', '') + '</span>')
      .join('') +
    '</div><span>' +
    t('Duration', '耗时') +
    '</span></div><div id="rows"></div></section><section class="panel detail" id="detail"></section></div><div class="info">' +
    t(
      'Thin mint bars show simulated times. The playhead shows observed time.',
      '绿色细条表示模拟时序，播放指针显示原始时序。',
    ) +
    ' ' +
    t('No prompts are needed.', '无需提示词。') +
    '</div>'
  if (r.incomplete || r.containers)
    $('.heading').insertAdjacentHTML(
      'afterend',
      '<p style="margin:0 0 12px;color:#ffc385">' +
        (r.incomplete
          ? t(
              r.incomplete +
                ' spans lack dependency lists. Starts are pinned. Impact estimates are conditional.',
              r.incomplete + ' 个片段缺少依赖声明，起点已固定。预测仅在此前提下成立。',
            )
          : '') +
        (r.containers
          ? t(
              ' Excluded ' + r.containers + ' parent envelopes.',
              ' 已排除 ' + r.containers + ' 个父级容器。',
            )
          : '') +
        '</p>',
    )
  layout()
  select(sel)
  sync()
  anim = requestAnimationFrame(frame)
}
function layout() {
  const r = run(),
    host = $('.stage')
  if (!host) return
  const w = host.clientWidth,
    h = host.clientHeight
  const nodes = $('#nodes')
  // Large graphs use a bounded neighborhood with full waterfall and arbitrary selection.
  let list = r.ready
  const focus = list.length > 24 || r.nEdges > 55
  if (focus) {
    let s = r.spans[sel]
    list = [...s.parents.slice(0, 5), sel, ...s.children.slice(0, 5)]
  }
  const levels = new Map(),
    cols = []
  for (let i of list) {
    const lev = focus
      ? i === sel
        ? 1
        : r.spans[sel].parents.includes(i)
          ? 0
          : 2
      : Math.max(0, ...r.spans[i].parents.map((j) => 1 + levels.get(j)))
    levels.set(i, lev)
    ;(cols[lev] ??= []).push(i)
  }
  // Spread the short fork branch through the middle of the free corridor.
  if (
    !focus &&
    list.length === 8 &&
    cols.length === 5 &&
    cols[1]?.length === 3 &&
    cols[2]?.length === 2
  ) {
    const c = cols[1].find((i) => r.spans[i].children.some((k) => levels.get(k) === 3))
    if (c != null) cols[1] = [...cols[1].filter((i) => i !== c), c]
  }
  let lanes = Math.max(...cols.filter(Boolean).map((c) => c.length))
  const small = w < 580
  host.classList.toggle('small', small)
  graphWidth = Math.max(w, cols.length * (small ? 60 : 123))
  graphHeight = Math.max(h, lanes * (small ? 96 : 104))

  const pad = Math.min(small ? 41 : 85, graphWidth * 0.107)
  positions = []
  pathsToDraw = []
  cols.forEach((col, k) =>
    col.forEach((id, j) => {
      const x =
        cols.length === 1 ? graphWidth / 2 : pad + ((graphWidth - pad * 2) * k) / (cols.length - 1)
      const bypass =
        cols.length === 5 &&
        k === 2 &&
        lanes === 3 &&
        col.length === 2 &&
        cols[1].some((i) => r.spans[i].children.some((v) => levels.get(v) === 3))
      const y = ((j + 0.5) * (graphHeight - 12)) / (bypass ? 3 : col.length) - (small ? 10 : 12)
      positions[id] = { x, y }
    }),
  )
  canvas = $('#field')
  let dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(6000000 / (graphWidth * graphHeight)))
  canvas.width = graphWidth * dpr
  canvas.height = graphHeight * dpr
  canvas.style.width = nodes.style.width = graphWidth + 'px'
  canvas.style.height = nodes.style.height = graphHeight + 'px'
  canvas.getContext('2d').scale(dpr, dpr)
  nodes.innerHTML = list
    .map((i) => {
      const s = r.spans[i],
        p = positions[i]
      for (const j of s.parents) if (positions[j]) pathsToDraw.push([j, i])
      return (
        '<button class="node' +
        (i === sel ? ' selected' : '') +
        (s.error ? ' fail' : '') +
        '" data-a="s' +
        i +
        '" title="' +
        esc(s.name) +
        '" style="left:' +
        p.x +
        'px;top:' +
        p.y +
        'px;--c:' +
        colors[s.kind] +
        '"><span class="orb">' +
        icon(s.kind) +
        '</span><strong class="ell">' +
        esc(s.name) +
        '</strong><small>' +
        dur(s.duration) +
        '</small></button>'
      )
    })
    .join('')
  if (focus)
    nodes.insertAdjacentHTML(
      'beforeend',
      '<small style="position:absolute;top:4px;left:14px">' +
        t('Focus · up to 5 links per side', '局部视图 · 每侧最多 5 条连接') +
        '</small>',
    )
  dirty = true
}
// Cubic bundles. The glow is static; only the signal packets are animated.
let back
function draw(now) {
  const ctx = canvas.getContext('2d'),
    r = run(),
    w = graphWidth,
    h = graphHeight
  const bundle = (a, b, k) => {
    let p = positions[a],
      q = positions[b],
      dx = q.x - p.x
    const long = q.y < p.y && dx > graphWidth * 0.32 && r.spans.length === 8
    return [
      p.x,
      p.y,
      p.x + dx * (long ? 0.73 : 0.49),
      p.y + k,
      q.x - dx * (long ? 0.23 : 0.49),
      long ? p.y - k * 0.68 : q.y - k * 0.68,
      q.x,
      q.y,
    ]
  }
  if (dirty) {
    back = document.createElement('canvas')
    back.width = canvas.width
    back.height = canvas.height
    const c = back.getContext('2d')
    c.setTransform(ctx.getTransform())
    c.fillStyle = '#829ad226'
    for (let x = 9; x < w; x += 19) for (let y = 10; y < h; y += 19) c.fillRect(x, y, 1.3, 1.3)
    c.globalCompositeOperation = 'lighter'
    for (const [a, b] of pathsToDraw) {
      const x = positions[a],
        y = positions[b],
        from = colors[r.spans[a].kind],
        to = colors[r.spans[b].kind]
      const g = c.createLinearGradient(x.x, 0, y.x, 0)
      g.addColorStop(0, from)
      g.addColorStop(1, to)
      c.strokeStyle = g
      const main =
        r.spans[a].critical &&
        r.spans[b].critical &&
        Math.abs(r.spans[b].start - r.spans[b].wait - r.spans[a].end) < 1e-5
      for (let j = -12; j <= 12; j++) {
        const pts = bundle(a, b, j * 3.15)
        c.lineWidth = j === 0 ? 1.6 : 0.75
        c.globalAlpha = (main ? 1 : 0.73) * (j === 0 ? 0.85 : 0.33 - 0.016 * Math.abs(j))
        c.beginPath()
        c.moveTo(pts[0], pts[1])
        c.bezierCurveTo(...pts.slice(2))
        c.stroke()
        if (!j) {
          c.lineWidth = 15
          c.globalAlpha = 0.045
          c.stroke()
        }
      }
    }
    dirty = false
  }
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(back, 0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  const coord = (a, b, c, d, u) =>
    a * (1 - u) ** 3 + 3 * b * u * (1 - u) ** 2 + 3 * c * u * u * (1 - u) + d * u ** 3
  for (const [a, b] of pathsToDraw) {
    for (let j = 0; j < 16; j++) {
      let u = (now * (0.00014 + 0.000023 * (j % 5)) + j * 0.618 + a * 0.246) % 1
      const [x, y, x1, y1, x2, y2, x3, y3] = bundle(a, b, Math.sin(j * 89.1) * 31)
      ctx.fillStyle = colors[r.spans[b].kind]
      ctx.globalAlpha = j % 3 ? 0.48 : 0.92
      ctx.beginPath()
      ctx.arc(coord(x, x1, x2, x3, u), coord(y, y1, y2, y3, u), j % 3 ? 0.89 : 1.65, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
let sim,
  prev = 0
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function frame(now) {
  if (!canvas) return
  if (playing) {
    const length = Math.max(2500, Math.min(90000, run().total))
    progress = Math.min(1, progress + (Math.max(0, now - stamp) * speed) / length)
    stamp = now
    if (progress >= 1) playing = false
    sync()
  }
  if (dirty || (!reduced.matches && now - prev >= 33)) {
    draw(now)
    prev = now
  }
  anim = requestAnimationFrame(frame)
}
function sync() {
  const r = run(),
    pos = progress * r.total
  $('#clock').innerHTML = dur(pos) + ' <span class="muted">/ ' + dur(r.total) + '</span>'
  $('#seek').value = progress * 1000
  $('#seek').style.setProperty('--pct', pct(progress))
  const play = $('[data-a="play"]')
  if (play.dataset.state !== String(playing)) {
    play.innerHTML = icon(playing ? 'pause' : 'play')
    play.dataset.state = playing
  }
  for (const node of document.querySelectorAll('.node')) {
    const s = r.spans[Number(node.dataset.a.slice(1))]
    node.classList.toggle('future', s.start > pos)
    node.classList.toggle('live', s.start <= pos && s.end > pos)
  }
  $('#rows').style.setProperty('--pos', pct(progress))
}
function select(i) {
  sel = i
  const r = run(),
    s = r.spans[i]
  if (r.spans.length > 24 || r.nEdges > 55) layout()
  document
    .querySelectorAll('.node')
    .forEach((n) => n.classList.toggle('selected', n.dataset.a === 's' + i))
  $('#lab').innerHTML =
    '<div class="split"><h2>' +
    icon('impact') +
    t('Impact lab', '提速实验室') +
    '</h2>' +
    button('best', t('Find best ↗', '找最佳目标 ↗'), 'link') +
    '</div>' +
    '<div class="summary"><span class="glyph" style="--c:' +
    colors[s.kind] +
    '">' +
    icon(s.kind) +
    '</span><b class="ell">' +
    esc(s.name) +
    '</b><span class="tag ' +
    (s.critical ? 'green' : '') +
    '">' +
    (s.critical ? t('Critical', '关键路径') : t('Slack ', '余量 ') + dur(s.slack)) +
    '</span></div>' +
    '<div><div class="split"><label for="cut">' +
    t('Reduce duration by', '缩短耗时') +
    '</label><b class="accent mono" id="cutlabel"></b></div><input type="range" min="0" max="100" step="1" id="cut" value="' +
    cut +
    '"><div class="split">' +
    button(
      'group',
      group ? t('All of this type', '同类全部') : t('Selected span', '仅当前片段'),
      'chip' + (group ? ' on' : ''),
    ) +
    '<small id="change"></small></div></div>' +
    '<div id="estimate"></div><div id="tracks"></div><p id="note"></p>'
  const kv = (a, b) => '<div class="kv"><span>' + a + '</span><b>' + b + '</b></div>'
  $('#detail').innerHTML =
    '<h2>' +
    icon('inspect') +
    t('Span details', '片段详情') +
    '</h2><div class="row"><span class="tag" style="color:' +
    colors[s.kind] +
    '">' +
    kind(s.kind) +
    '</span><strong class="ell">' +
    esc(s.name) +
    '</strong>' +
    (s.error ? '<span class="red">Error</span>' : '') +
    '</div>' +
    kv(t('Start → end', '开始 → 结束'), dur(s.start) + ' → ' + dur(s.end)) +
    kv(t('Fixed wait', '固定等待'), dur(s.wait)) +
    kv(t('Slack', '可延迟余量'), dur(s.slack)) +
    kv(
      t('Tokens in / out', '输入 / 输出词元'),
      (s.input === null ? '—' : fmt(s.input)) + ' / ' + (s.output === null ? '—' : fmt(s.output)),
    ) +
    '<div class="split" style="margin:15px 0 7px"><small>' +
    t('Waits for', '等待这些片段') +
    '</small>' +
    button('link', t('Edit dependencies', '编辑依赖'), 'link') +
    '</div><div class="row">' +
    (s.parents
      .map((j) => button('s' + j, '<span class="ell">' + esc(r.spans[j].name) + '</span>', 'chip'))
      .join('') ||
      (s.known ? t('Root span', '起始片段') : t('Unknown · fixed start', '依赖未知 · 起点固定'))) +
    '</div><p>' +
    t('Leads to', '后续片段') +
    '</p><div class="row">' +
    (s.children
      .slice(0, 25)
      .map((j) => button('s' + j, '<span class="ell">' + esc(r.spans[j].name) + '</span>', 'chip'))
      .join('') || '—') +
    (s.children.length > 25 ? ' +' + (s.children.length - 25) : '') +
    '</div>'
  forecast()
  sync()
}
function forecast() {
  const r = run(),
    s = r.spans[sel]
  const targets = new Set(group ? r.spans.filter((x) => x.kind === s.kind).map((x) => x.i) : [sel])
  sim = simulate(r, targets, cut / 100)
  $('#cutlabel').textContent = cut + '%'
  $('#cut').style.setProperty('--pct', cut + '%')
  $('#change').textContent = group
    ? targets.size + ' × ' + kind(s.kind)
    : dur(s.duration) + ' → ' + dur(sim.duration[sel])
  $('#estimate').innerHTML =
    '<small>' +
    t('Projected wall time', '预计总用时') +
    '</small><div class="lead"><b>' +
    dur(sim.total) +
    '</b><span class="saving">' +
    (sim.saved > 0.00001
      ? '−' + dur(sim.saved) + ' (' + pct(ratio(sim.saved)) + ')'
      : t('No gain', '无收益')) +
    '</span></div>'
  const bar = (n, v, c) =>
    '<div class="split sm muted"><span>' +
    n +
    '</span><span class="mono">' +
    dur(v) +
    '</span></div><div class="track ' +
    c +
    '"><div style="width:' +
    pct(ratio(v)) +
    '"></div></div>'
  $('#tracks').innerHTML =
    bar(t('Observed', '原始'), r.total, '') + bar(t('Simulated', '模拟'), sim.total, 'after')
  let why = t(
    'Dependencies and waits are held fixed. This is a model, not a new measurement.',
    '依赖和等待保持固定。这是模拟值，实际效果需重新测量。',
  )
  if (!group && cut > 0) {
    if (!s.critical)
      why = t(
        'Off the critical path. Another branch still sets the finish time.',
        '该片段不在关键路径，完成时间由其他分支决定。',
      )
    else if ((s.duration * cut) / 100 > sim.saved + 0.0001) {
      const chain = new Set()
      for (let i of [...r.ready].reverse())
        if (
          Math.abs(sim.finish[i] - (sim.total - r.tail)) < 1e-5 ||
          r.spans[i].children.some(
            (j) => chain.has(j) && Math.abs(sim.finish[i] + r.spans[j].wait - sim.start[j]) < 1e-5,
          )
        )
          chain.add(i)
      const bottleneck = [...chain].find((i) => !r.spans[i].critical)
      const name =
        bottleneck === undefined ? t('A parallel branch', '并行分支') : r.spans[bottleneck].name
      why = t(
        name +
          ' limits the gain. ' +
          dur((s.duration * cut) / 100 - sim.saved) +
          ' of local savings overlap other work.',
        name +
          ' 限制了收益。有 ' +
          dur((s.duration * cut) / 100 - sim.saved) +
          ' 的局部提速被并行工作抵消。',
      )
    }
  }
  $('#note').textContent = why
  rows()
}
let visibleN = 100
function rows() {
  const r = run(),
    q = $('#search').value.toLowerCase()
  const filtered = r.spans
    .filter((s) => (!critical || s.critical) && (s.name + ' ' + kind(s.kind)).toLowerCase().includes(q))
    .sort((a, b) => a.start - b.start)
  const rect = (cls, x, y) =>
    '<span class="' +
    cls +
    '" style="left:' +
    ratio(x) * 100 +
    '%;width:' +
    ratio(y) * 100 +
    '%"></span>'
  $('#rows').innerHTML =
    filtered
      .slice(0, visibleN)
      .map(
        (s) =>
          '<button class="spanrow ' +
          (s.i === sel ? 'selected' : '') +
          '" data-a="s' +
          s.i +
          '" style="--c:' +
          colors[s.kind] +
          '" title="' +
          esc(s.name) +
          '"><span class="row">' +
          icon(s.kind) +
          '<span class="ell">' +
          esc(s.name) +
          '</span>' +
          (s.error ? '<span class="red">!</span>' : '') +
          '</span><span class="bars">' +
          rect('bar', s.start, s.duration) +
          (sim.start[s.i] !== s.start || sim.duration[s.i] !== s.duration
            ? rect('shadow', sim.start[s.i], sim.duration[s.i])
            : '') +
          '<i class="cursor" style="left:var(--pos)"></i></span><span class="dur">' +
          dur(s.duration) +
          '</span></button>',
      )
      .join('') +
    (filtered.length > visibleN ? button('more', t('Show more', '加载更多')) : '') +
    (!filtered.length ? '<p class="linehead muted">' + t('No matches', '无匹配结果') + '</p>' : '')
}
const choice = (i, a, on) =>
  button(
    a,
    '<span class="ell">' +
      esc(cutName(i)) +
      ' · ' +
      dur(allRuns[i].total) +
      '</span><span class="badge">' +
      source(i) +
      '</span>',
    'choice' + (on ? ' on' : ''),
  )
function editLinks() {
  const r = run(),
    s = r.spans[sel]
  const options = r.spans.filter((z) => z !== s && z.end <= s.start + 1e-6).sort((a, b) => b.end - a.end)
  dlg.innerHTML =
    '<div class="split"><h2><span class="ell">' +
    esc(s.name) +
    '</span></h2>' +
    button('close', icon('x'), 'sq', 'Close') +
    '</div><p class="info">' +
    t(
      'Model a dependency. Pick only operations that had to finish first. The new scenario preserves observed times and recalculates waits. Your original stays available.',
      '建立依赖假设，只选必须先完成的片段。新情景会保留实测时序、重新计算等待，原始记录仍可切换查看。',
    ) +
    '</p><div style="max-height:44vh;overflow:auto;margin:15px 0">' +
    (options
      .map(
        (z) =>
          '<label class="split" style="padding:9px"><span class="ell"><input type="checkbox" value="' +
          z.i +
          '" ' +
          (s.parents.includes(z.i) ? 'checked' : '') +
          '> #' +
          (z.i + 1) +
          ' ' +
          esc(z.name) +
          '</span><small>' +
          dur(z.end) +
          '</small></label>',
      )
      .join('') ||
      t('No earlier completions. Save to mark this a root.', '无更早结束的片段，保存以标记为起点。')) +
    '</div>' +
    button('saveLinks', t('Save as scenario', '另存为模拟情景'), 'primary')
  dlg.showModal()
}
function saveLinks() {
  const r = run()
  const deps = [...dlg.querySelectorAll('input:checked')].map((x) => r.spans[+x.value].id)
  if (
    allRuns.length >= 300 ||
    allRuns.reduce((n, x) => n + x.spans.length, 0) + r.spans.length > 16000
  ) {
    dlg.close()
    toast('Session full')
    return
  }
  try {
    const scenario = analyze({
      name: '∆ ' + r.name,
      spans: r.spans.map((s) => ({ ...s, deps: s.i === sel ? deps : s.known ? s.deps : undefined })),
      tail: r.tail,
      containers: r.containers,
    })
    scenario.scenario = true
    allRuns.push(scenario)
    runIndex = allRuns.length - 1
    dlg.close()
    render()
  } catch {
    dlg.close()
    toast(t('Cannot save: cycle or too many edges', '无法保存：循环依赖或连线过多'))
  }
}
function picker(side = '') {
  mode = side
  dlg.innerHTML =
    '<div class="split"><h2>' +
    t('Select a run', '选择轨迹') +
    '</h2>' +
    button('close', icon('x'), 'sq', t('Close', '关闭')) +
    '</div>' +
    allRuns.map((x, i) => choice(i, 'r' + i, (side === 'b' ? other : runIndex) === i)).join('') +
    button('import', icon('upload') + t('Import JSON / JSONL', '导入 JSON / JSONL'), 'choice')
  dlg.showModal()
}
function optimize() {
  const r = run(),
    singles = rank(r),
    best = singles[0],
    list = r.spans.length <= 96 ? pairs(r).slice(0, 10) : []
  const focus = r.spans[best.i]
  const name = (i) =>
    '<span class="row" style="display:inline-flex"><span style="color:' +
    colors[r.spans[i].kind] +
    '">' +
    icon(r.spans[i].kind) +
    '</span> ' +
    esc(r.spans[i].name) +
    ' <small>#' +
    (i + 1) +
    '</small></span>'
  const singleList = singles
    .slice(0, 25)
    .map(
      ({ i, saved }) =>
        '<tr><td>' +
        button('inspect' + i, name(i)) +
        '</td><td>' +
        dur(r.spans[i].duration) +
        '</td><td>' +
        dur(r.spans[i].slack) +
        '</td><td><div class="track after"><div style="width:' +
        pct(saved / (best.saved || 1)) +
        '"></div></div></td><td class="accent">' +
        dur(saved) +
        '</td></tr>',
    )
    .join('')
  const pairList = list
    .map(
      ({ i, j, saved, interaction }) =>
        '<tr><td>' +
        name(j) +
        ' &nbsp; + &nbsp; ' +
        name(i) +
        '</td><td>' +
        dur(saved - interaction) +
        '</td><td class="accent">' +
        dur(saved) +
        '</td><td>' +
        (interaction > 1e-5 ? '+' : interaction < -1e-5 ? '−' : '') +
        dur(Math.abs(interaction)) +
        '</td></tr>',
    )
    .join('')
  const title = (a) => '<thead><tr>' + a.map((n) => '<th>' + n + '</th>').join('') + '</tr></thead>'
  const pair = list[0]
  app.innerHTML =
    '<div class="heading"><div><h1>' +
    t('Optimization frontier', '优化收益分析') +
    '</h1><div class="subtitle">' +
    button('pickA', '<span class="ell">' + esc(cutName(runIndex)) + '</span>' + icon('down'), 'chip') +
    source(runIndex) +
    '</div></div><div class="stats">' +
    stat('time', t('Wall time', '总时长'), dur(r.total)) +
    stat('impact', t('Best single gain', '最大单项收益'), dur(best.saved)) +
    stat('graph', t('Best pair gain', '最大组合收益'), pair ? dur(pair.saved) : '—') +
    '</div></div>' +
    '<p class="muted" style="margin:0 0 18px">' +
    t(
      'What if each target took half as long? All savings are conditional on the declared dependencies and fixed waits.',
      '若每个目标的耗时减半，整个任务能快多少？所有预测基于已声明的依赖和固定等待。',
    ) +
    (r.incomplete
      ? t(' Pinned starts with unknown dependencies: ', ' 缺少依赖且固定起点的片段数为 ') + r.incomplete
      : '') +
    '</p>' +
    '<div class="board"><section class="panel compare"><h2>' +
    icon('graph') +
    t('Best pairs', '组合收益排行') +
    '</h2><p class="info">' +
    t(
      'Extra gain = joint saving minus the sum of isolated savings. A positive value reveals a bottleneck switch or a tie. Up to ten pairs touching a critical path.',
      '额外收益是组合节省减去两个独立节省之和。正值揭示瓶颈转移或并列。最多列出十组涉及关键路径的组合。',
    ) +
    '</p>' +
    (list.length
      ? '<table>' +
        title([
          t('Two targets', '两个目标'),
          t('Isolated sum', '分别之和'),
          t('Together', '共同节省'),
          t('Extra', '额外收益'),
        ]) +
        '<tbody>' +
        pairList +
        '</tbody></table>'
      : '<p class="linehead">' +
        t('Pair search runs on 2–96 spans.', '组合分析适用于 2–96 个片段。') +
        '</p>') +
    '</section>' +
    '<section class="panel detail"><h2>' +
    icon('impact') +
    t('Diminishing returns', '收益上限') +
    '</h2><h3 class="ell">' +
    esc(focus.name) +
    '</h3><p>' +
    t('Local duration cut → wall time saved', '片段耗时缩减比例 → 总时长节省') +
    '</p>' +
    [0.1, 0.25, 0.5, 0.75, 1]
      .map((f) => {
        let v = simulate(r, new Set([best.i]), f).saved
        return (
          '<div class="kv"><span>' +
          pct(f) +
          '</span><b>' +
          dur(v) +
          '</b></div><div class="track after"><div style="width:' +
          pct(v / (focus.duration || 1)) +
          '"></div></div>'
        )
      })
      .join('') +
    button('inspect' + best.i, t('Try in replay ↗', '在回放中查看 ↗'), 'chip') +
    '</section></div>' +
    '<section class="panel compare" style="margin-top:16px"><h2>' +
    icon('chart') +
    t('Single targets · top 25', '单片段优化 · 前 25 项') +
    '</h2><table>' +
    title([
      t('Operation', '操作'),
      t('Duration', '耗时'),
      t('Slack', '余量'),
      t('Relative gain', '相对收益'),
      t('Saved', '总时长节省'),
    ]) +
    '<tbody>' +
    singleList +
    '</tbody></table></section>'
}
function comparison() {
  const a = run(),
    b = allRuns[other]
  const delta = (n, f) =>
    '<span class="' +
    (n > 0 ? 'red' : n < 0 ? 'accent' : 'muted') +
    '">' +
    (n > 0 ? '+' : n < 0 ? '−' : '') +
    f(Math.abs(n)) +
    '</span>'
  const dt = (x, y) => delta(y - x, dur)
  app.innerHTML =
    '<div class="heading"><h1>' +
    t('Run comparison', '运行对比') +
    '</h1><div class="stats">' +
    stat('time', t('Time change', '用时变化'), dt(a.total, b.total)) +
    stat(
      'layers',
      t('Token change', '词元变化'),
      a.measured && b.measured ? delta(b.tokens - a.tokens, fmt) : '—',
    ) +
    stat('peak', t('Peak parallel', '并行峰值'), a.peak + ' → ' + b.peak) +
    '</div></div><div class="panel compare"><h2>' +
    t('Baseline → Candidate', '基线 → 对照') +
    '</h2><div class="row">' +
    choice(runIndex, 'pickA', false) +
    choice(other, 'pickB', true) +
    '</div><p class="info">' +
    t(
      'Grouped by exact name and type. Span times can overlap. Token counts include reported usage only.',
      '按名称和类型分组，片段时间可能重叠，词元只统计已报告的值。',
    ) +
    '</p><table><thead><tr>' +
    [
      t('Operation', '操作'),
      t('Calls', '调用'),
      t('Baseline', '基线'),
      t('Candidate', '对照'),
      t('Δ Work', '工作量变化'),
      t('Δ Tokens', '词元变化'),
    ]
      .map((v) => '<th>' + v + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    compare(a, b)
      .map(
        (g) =>
          '<tr><td><span style="color:' +
          colors[g.kind] +
          '">' +
          icon(g.kind) +
          '</span> ' +
          esc(g.name) +
          '</td><td>' +
          g.count.join(' → ') +
          '</td><td>' +
          dur(g.time[0]) +
          '</td><td>' +
          dur(g.time[1]) +
          '</td><td>' +
          dt(...g.time) +
          '</td><td>' +
          (a.measured && b.measured ? delta(g.tokens[1] - g.tokens[0], fmt) : '—') +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
}
function guide() {
  app.innerHTML =
    '<div class="heading"><h1>' +
    t('Read a trace', '读懂执行轨迹') +
    '</h1>' +
    button('replay', icon('replay') + t('Replay', '回放'), 'primary') +
    '</div><article class="panel copy">' +
    '<h2>' +
    t('01  ·  Try a bottleneck', '01  ·  试试定位瓶颈') +
    '</h2><p>' +
    t(
      'Choose Parallel code review. Select Review, cut it by 50%, then try Tests. A faster Review eventually has to wait for Rank. Find best ranks individual cuts at the current percentage. Click Selected span to speed up all spans of the same kind.',
      '选择“并行代码审查”，将 Review 的耗时缩短 50%，再试试 Tests。Review 加速后仍要等 Rank。点击“找最佳目标”按当前比例评估单片段收益。点击“仅当前片段”可模拟同类整体提速。',
    ) +
    '</p>' +
    '<h2>' +
    t('02  ·  Bring your own run', '02  ·  导入自己的记录') +
    '</h2><p>' +
    t(
      'Drop one JSON file, up to 8 MiB and 4,000 spans. Use milliseconds from a common origin. Only specify a dependency if its operation must finish before this one starts. Graph positions show dependencies, not time. Replay compresses long traces and stretches short traces to 2.5–90 seconds at 1×.',
      '拖入 JSON 文件，最大 8 MiB、4000 个片段。使用同一起点的相对毫秒。仅在确实要等待前序操作完成时填写依赖。图上位置表示依赖，时间线表示时长。1 倍回放时长限定在 2.5 到 90 秒。',
    ) +
    '</p><pre>' +
    esc(
      JSON.stringify(
        {
          name: 'Example',
          spans: [
            { id: 'a', name: 'Search', kind: 'tool', start: 0, duration: 500, deps: [] },
            {
              id: 'b',
              name: 'Review',
              kind: 'model',
              start: 510,
              duration: 400,
              deps: ['a'],
              input: 120,
              output: 60,
            },
          ],
        },
        null,
        2,
      ),
    ) +
    '</pre>' +
    '<h2>' +
    t('03  ·  OpenTelemetry', '03  ·  OpenTelemetry') +
    '</h2><p>' +
    t(
      'OTLP JSON or JSONL resourceSpans exports work too. Only leaves count. Parent IDs are not scheduling edges. Set spanwake.depends_on to a string array of leaf span IDs. Without it starts stay pinned. Top-level gaps are preserved. Coverage is the fraction of elapsed time inside at least one retained span.',
      '支持 OTLP JSON 和 JSONL 的 resourceSpans。仅统计叶片段。父子层级不代表先后依赖。用 spanwake.depends_on 字符串数组声明叶片段 ID，缺失时固定起点。保留首尾空档。覆盖率是至少一个片段在执行的时间占比。',
    ) +
    '</p>' +
    '<h2>' +
    t('04  ·  Codex & Claude Code', '04  ·  Codex 与 Claude Code') +
    '</h2><p>' +
    t(
      'Drop the output of codex exec --json or claude -p --verbose --output-format stream-json into Agents. Raw files show sequence only. Use the recorder for live events and measured arrival intervals.',
      '将 codex exec --json 或 claude -p --verbose --output-format stream-json 输出的文件拖入页面。原始文件只显示顺序，采集器可以提供实时事件和接收时长。',
    ) +
    '</p><p>' +
    button('agents', icon('agent') + t('Open Agents', '打开智能体'), 'primary') +
    '</p><h2>' +
    t('05  ·  Diagnostics', '05  ·  会话诊断') +
    '</h2><p>' +
    t(
      'Use Diagnose to inspect repeated calls, text overlap and cache reads. Follow an event number to inspect it. Import two matched runs for a comparison. Suggestions are local rules. They never change your agent.',
      '进入诊断查看重复调用、文本重合和缓存读取，点击事件编号查看证据。导入两份同任务记录即可比较。建议由本地规则生成，不会修改智能体。',
    ) +
    '</p><p>' +
    button('diagnose', icon('inspect') + t('Open diagnostics', '打开诊断'), 'primary') +
    '</p><h2>' +
    t('06  ·  History and forecasting', '06  ·  历史与预测') +
    '</h2><p>' +
    t(
      'Save complete agent summaries in History. Filter by task and model. The small trend lines follow the selected chart metric. Enter your own USD rates per million tokens. Forecasts need three eligible runs. A live warning never stops the agent.',
      '在历史页保存完整会话的汇总。可按任务和模型筛选，表内小折线跟随图表所选指标。请填写每百万词元的美元单价。预测至少需要三条有效记录。实时预警不会中断智能体。',
    ) +
    '</p><p>' +
    button('history', icon('chart') + t('Open history', '打开历史'), 'primary') +
    '</p><h2>' +
    t('07  ·  Limits & privacy', '07  ·  限制与隐私') +
    '</h2><p>' +
    t(
      'No trace upload. Reload to clear imported runs. Explicitly saved summaries persist in this browser until deleted or storage is cleared. Export replaces names and IDs, keeping timing, shape, model family, counts, equality groups and error flags. Inspect before sharing. Predictions assume fixed waits, no resource contention changes and no retries added or removed. A zero-slack span is critical but may tie with another branch.',
      '轨迹在本机处理，刷新清空临时导入记录。手动保存的历史汇总会保留，直到删除或清理浏览器存储。导出替换名称和标识，保留时序、结构、模型家族、重复分组、词元数和错误标记，分享前请审阅。预测假设等待和资源竞争不变，重试次数固定。余量为零的关键片段也可能与其他分支并列。',
    ) +
    '</p><br><a href="https://github.com/timesoverr/spanwake" target="_blank" rel="noopener noreferrer">GitHub · timesoverr/spanwake ↗</a></article>'
}
function activate(i, side) {
  if (side === 'b') other = i
  else {
    runIndex = i
    sel = rank(run())[0].i
    progress = 1
    group = critical = false
    cut = 50
    visibleN = 100
  }
  if (!side) view = 'replay'
  render()
}
function toast(msg) {
  const n = $('#notice')
  n.textContent = msg
  n.hidden = false
  clearTimeout(timeout)
  timeout = setTimeout(() => (n.hidden = true), 4400)
}
async function ingest(file, side) {
  if (!file) return
  try {
    if (file.size > LIMIT) throw Error('8 MiB limit')
    const text = await file.text(),
      agent = parseAgent(text)
    if (agent) {
      if (view === 'history') {
        addAgent(agent)
        hist.mode = 'local'
        hist.choice = sessionIndex
        view = 'history'
        render()
        return
      }
      addAgent(agent)
      return
    }
    const next = parse(text)
    if (
      allRuns.length + next.length > 300 ||
      [...allRuns, ...next].reduce((n, x) => n + x.spans.length, 0) > 16000
    )
      throw Error('Session limit: 300 runs / 16000 spans. Reload to clear.')
    const idx = allRuns.length
    allRuns.push(...next)
    activate(idx, side)
    if (next.length > 1) picker(side)
  } catch (e) {
    toast(
      t('Import failed · ', '导入失败 · ') +
        (e instanceof TypeError ? t('Invalid structure', '结构无效') : e.message),
    )
  }
}
function download() {
  const blob = new Blob(
    [JSON.stringify(view === 'agents' ? currentAgent().data : safeExport(run()), null, 2)],
    { type: 'application/json' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = view === 'agents' ? 'spanwake-agent.json' : 'spanwake-timing.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
function toggle() {
  playing = !playing
  if (playing && progress >= 1) progress = 0
  stamp = performance.now()
  sync()
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]')
  if (!b) return
  const a = b.dataset.a
  if (a === 'goWarning' && liveSlot >= 0) {
    sessionIndex = liveSlot
    eventIndex = liveWarning.first - 1
    view = 'agents'
    render()
    $('#events .marked').scrollIntoView({ block: 'nearest' })
    return
  }
  if (a === 'dismissWarning') {
    dismissedWarning = liveWarning.count
    showWarning()
    return
  }
  if (view === 'history' && (a.startsWith('hist-') || a === 'export')) {
    historyAction(a)
    return
  }
  if (view === 'diagnose' && diagnosticClick(a)) return
  if (view === 'agents') agentClick(a)
  if (/^inspect\d+$/.test(a)) {
    sel = +a.slice(7)
    group = false
    cut = 50
    view = 'replay'
    render()
    return
  }
  if (/^s\d+$/.test(a)) {
    select(+a.slice(1))
    return
  }
  if (/^r\d+$/.test(a)) {
    dlg.close()
    activate(+a.slice(1), mode)
    return
  }
  if (['guide', 'agents', 'diagnose', 'history', 'impact', 'compare', 'replay'].includes(a)) {
    if (a === 'history' && sessionIndex >= 2) {
      hist.mode = 'local'
      hist.choice = sessionIndex
    }
    view = a
    render()
    return
  }
  if (a === 'lang') {
    zh = !zh
    render()
  }
  if (a === 'link') editLinks()
  if (a === 'saveLinks') saveLinks()
  if (a === 'close') dlg.close()
  if (a === 'pick') picker()
  if (a === 'pickA') picker('a')
  if (a === 'pickB') picker('b')
  if (a === 'play') toggle()
  if (a === 'more') {
    visibleN += 100
    rows()
  }
  if (a === 'group') {
    group = !group
    select(sel)
  }
  if (a === 'best') {
    group = false
    select(rank(run(), cut / 100)[0].i)
  }
  if (a === 'critical') {
    critical = !critical
    b.classList.toggle('on', critical)
    rows()
  }
  if (a === 'import') {
    if (!dlg.open) mode = view === 'compare' ? 'b' : ''
    dlg.close()
    $('#file').value = ''
    $('#file').click()
  }
  if (a === 'export') {
    if (view === 'agents') {
      if (!boot?.live || liveSlot >= 0) download()
      return
    }
    if (view === 'guide') return download()
    download()
    toast(
      t('Timing snapshot of selected run · review before sharing', '当前轨迹时序快照 · 请在分享前审阅'),
    )
  }
})
document.addEventListener('input', (e) => {
  const el = e.target
  if (view === 'history' && el.closest('.hist')) {
    historyInput(el)
    return
  }
  if (view === 'diagnose' && el.matches('select')) {
    diagnosticInput(el)
    return
  }
  if (el.id === 'eventSeek') {
    stopAgent()
    jumpAgent(+el.value)
  }
  if (el.id === 'seek') {
    progress = el.value / 1000
    playing = false
    sync()
  }
  if (el.id === 'speed') speed = +el.value
  if (el.id === 'cut') {
    cut = +el.value
    forecast()
  }
  if (el.id === 'search') rows()
})
$('#file').onchange = (e) => ingest(e.target.files[0], mode)
window.ondragover = (e) => {
  e.preventDefault()
  app.classList.add('drag')
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) app.classList.remove('drag')
}
window.ondrop = (e) => {
  e.preventDefault()
  dlg.close()
  app.classList.remove('drag')
  ingest(e.dataTransfer.files[0], view === 'compare' ? 'b' : '')
}
window.addEventListener('resize', () => {
  if (canvas) {
    layout()
    sync()
  }
})
document.addEventListener('keydown', (e) => {
  if (!dlg.open && canvas && e.code === 'Space' && e.target === document.body) {
    e.preventDefault()
    toggle()
  }
})
bootAgent()
render()
