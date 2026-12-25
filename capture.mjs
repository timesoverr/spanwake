#!/usr/bin/env node
// Receive a stream or explicitly launch a client in read-only mode.
import { open, readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { agentReader, agentSummary } from './agents.mjs'
import { loopWatcher } from './diagnostics.mjs'
import { launch } from './launch.mjs'
import { serve } from './live.mjs'
const help =
  'Usage: <agent JSONL> | node capture.mjs codex|claude [--run] [--out run.json] [--html run.html] [--live] [--order-only] [--quiet-loops]'
const args = process.argv.slice(2)
const provider = args.shift()
let live, file, page, agent
const reserved = []
async function reserve(name, ext) {
  if (!name?.toLowerCase().endsWith(ext)) throw Error('options')
  const handle = await open(name, 'wx', 0o600)
  reserved.push(handle)
  return handle
}
try {
  if (!['codex', 'claude'].includes(provider)) throw Error('options')
  let out,
    html,
    follow = false,
    quietLoops = false,
    order = false,
    run = false
  while (args.length) {
    const k = args.shift()
    if (k === '--quiet-loops') quietLoops = true
    else if (k === '--run') run = true
    else if (k === '--out') out = args.shift() || '-'
    else if (k === '--html') html = args.shift() || '-'
    else if (k === '--live') follow = true
    else if (k === '--order-only') order = true
    else throw Error('options')
  }
  const template =
    html || follow ? await readFile(new URL('./dist/index.html', import.meta.url), 'utf8') : null
  if (template && !template.includes('/*session*/null')) throw Error('build')
  if (out) file = await reserve(out, '.json')
  if (html) page = await reserve(html, '.html')
  if (follow) live = await serve(template, provider)
  let latestAlert = null,
    alertCount = 0
  const watch = loopWatcher((x) => {
    latestAlert = { ...x, count: ++alertCount }
    if (!quietLoops)
      console.error(
        '[Spanwake] loop warning · ' +
          x.outcome +
          ' · ' +
          x.times +
          ' × ' +
          x.pattern.join(' → ') +
          ' · #' +
          x.first +
          '–#' +
          x.last +
          ' · inspect before retrying',
      )
  })
  const reader = agentReader(provider, order ? 'order' : 'receipt', watch)
  if (run) {
    if (process.stdin.isTTY) throw Error('stdin')
    agent = launch(provider)
  }
  const lines = createInterface({ input: agent?.child.stdout ?? process.stdin, crlfDelay: Infinity })
  let start,
    received = 0,
    prev = 0
  for await (const row of lines) {
    if (!row.trim()) continue
    const now = performance.now()
    start ??= now
    received += Buffer.byteLength(row) + 1
    if (received > 64 * 1024 * 1024 || row.length > 8 * 1024 * 1024) throw Error('size')
    const record = JSON.parse(row.replace(/^\uFEFF/, ''))
    const before = alertCount
    reader.add(record, Math.round((now - start) * 1000) / 1000)
    if (live && (before !== alertCount || !prev || now - prev >= 100)) {
      live.update(reader.snapshot(), false, latestAlert)
      prev = now
    }
  }
  const code = agent ? await agent.status : 0
  const summary = agentSummary(reader.snapshot())
  const { data, tools, complete, failures, unpaired } = summary
  const text = JSON.stringify(data)
  if (page)
    await page.writeFile(template.replace('/*session*/null', () => text.replaceAll('<', '\\u003c')))
  if (file) await file.writeFile(text + '\n')
  else if (!page) process.stdout.write(text + '\n')
  console.error(
    provider +
      ' | ' +
      data.events.length +
      ' events | ' +
      tools.length +
      ' tools | ' +
      failures.length +
      ' errors | ' +
      unpaired +
      ' unpaired | ' +
      (complete ? 'terminal event' : 'incomplete'),
  )
  if (code || !complete || failures.length || unpaired) process.exitCode = 1
  if (live) live.update(data, true, latestAlert)
} catch (e) {
  agent?.child.kill()
  console.error(
    e.message === 'missing'
      ? 'CLI not found on PATH. Use native pipe mode instead.'
      : e.message === 'stdin'
        ? 'Pipe a prompt on stdin for --run.'
        : e.message === 'options'
          ? help
          : e.code === 'EEXIST'
            ? 'Output exists. Choose a new filename.'
            : e.code === 'ENOENT' || e.message === 'build'
              ? 'Check output directory and build the app with node build.mjs.'
              : 'Capture failed. Check JSONL syntax, event limits and provider. Raw payload omitted.',
  )
  process.exitCode = provider === '--help' ? 0 : 2
  if (live) live.update(null, true)
  process.stdin.destroy()
} finally {
  for (const handle of reserved) await handle.close()
}
