import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { agentReader, agentSummary, parseAgent } from '../agents.mjs'
const jsonl = (list) => list.map((x) => JSON.stringify(x)).join('\r\n')
const secret = 'UNIQUE_PRIVATE_MARKER'
const codex = [
  { type: 'thread.started', thread_id: secret },
  { type: 'turn.started' },
  { type: 'item.started', item: { type: 'command_execution', id: secret, command: secret } },
  {
    type: 'item.completed',
    item: { type: 'command_execution', id: secret, aggregated_output: secret, exit_code: 0 },
  },
  { type: 'item.completed', item: { type: 'agent_message', id: 'a', text: secret } },
  {
    type: 'turn.completed',
    usage: {
      input_tokens: 900,
      output_tokens: 40,
      cached_input_tokens: 410,
      reasoning_output_tokens: 8,
    },
  },
]
const claude = [
  { type: 'system', subtype: 'init', cwd: secret, session_id: secret },
  { type: 'stream_event', event: { delta: secret } },
  {
    type: 'assistant',
    message: {
      usage: { input_tokens: 8000 },
      content: [
        { type: 'tool_use', id: 'a', name: 'Read', input: { path: secret } },
        { type: 'tool_use', id: 'b', name: 'mcp__' + secret },
      ],
    },
  },
  {
    type: 'user',
    message: {
      content: [
        { type: 'tool_result', tool_use_id: 'b', content: secret, is_error: true },
        { type: 'tool_result', tool_use_id: 'a', content: secret },
      ],
    },
  },
  { type: 'assistant', message: { content: [{ type: 'text', text: secret }] } },
  {
    type: 'result',
    subtype: 'success',
    result: secret,
    duration_ms: 341,
    usage: {
      input_tokens: 20,
      output_tokens: 3,
      cache_creation_input_tokens: 5,
      cache_read_input_tokens: 10,
    },
  },
]
const temp = mkdtempSync(join(tmpdir(), 'spanwake-test-'))
const capture = (raw, ...args) =>
  spawnSync(process.execPath, ['capture.mjs', ...args], { input: raw, encoding: 'utf8', timeout: 10000 })
test('Codex uses terminal usage once and never stores prompt data', () => {
  const r = parseAgent(jsonl(codex))
  assert.equal(r.tokens, 940)
  assert.equal(r.usage.cached, 410)
  assert.equal(r.elapsed, null)
  assert.equal(r.tools[0].duration, undefined)
  assert.ok(!JSON.stringify(r).includes(secret))
})
test('repeated Codex item IDs in separate turns and terminal failures', () => {
  const r = parseAgent(jsonl([...codex, ...codex.slice(1)]))
  assert.equal(r.tools.length, 2)
  assert.equal(r.tokens, 1880)
  assert.equal(
    parseAgent(jsonl([codex[1], { type: 'turn.failed', error: { message: secret } }])).failures.length,
    1,
  )
})
test('Claude ignores partial messages and accounts for cache read & creation once', () => {
  const r = parseAgent(jsonl(claude))
  assert.equal(r.tokens, 38)
  assert.equal(r.usage.input, 35)
  assert.equal(r.tools[0].end, 4)
  assert.equal(r.tools[1].failed, true)
  assert.equal(r.reportedMs, 341)
  assert.ok(!JSON.stringify(r).includes(secret))
})
test('out-of-order tool results and receipt clock', () => {
  const reader = agentReader('claude', 'receipt')
  claude.forEach((e, i) => reader.add(e, i * 10))
  const r = agentSummary(reader.snapshot())
  assert.equal(r.tools[0].duration, 10)
  assert.equal(r.elapsed, 50)
  assert.equal(r.unpaired, 0)
  assert.deepEqual(r, parseAgent(JSON.stringify(r.data)))
})
test('duplicate terminal usage, mixed streams, invalid timestamps and bad usage reject', () => {
  assert.throws(() => parseAgent(jsonl([...claude, claude.at(-1)])))
  assert.throws(() => parseAgent(jsonl([...codex, ...claude])))
  assert.throws(() => parseAgent(jsonl([{ type: 'turn.completed', usage: { input_tokens: -7 } }])))
  const a = agentReader('claude', 'receipt')
  a.add(claude[0], 4)
  assert.throws(() => a.add(claude[2], 2))
})
test('errors, orphan and truncated tools remain visible', () => {
  const r = parseAgent(jsonl([codex[0], codex[3]]))
  assert.equal(r.unpaired, 1)
  assert.equal(r.complete, false)
  const bad = parseAgent(
    jsonl([
      claude[0],
      { type: 'assistant', error: 'authentication_failed', message: { content: [] } },
      { type: 'result', is_error: true },
    ]),
  )
  assert.equal(bad.data.events[1].category, 'authentication_failed')
  assert.equal(bad.tokens, null)
})
test('import projects an allowlist even for a forged envelope', () => {
  const a = parseAgent(jsonl(claude)).data
  a.events[0].prompt = secret
  a.session = secret
  a.events[1].category = secret
  assert.ok(!JSON.stringify(parseAgent(JSON.stringify(a))).includes(secret))
  a.events[1].tool = secret
  assert.throws(() => agentSummary(a))
})
test('streaming capture supports data split by CRLF and order-only export', () => {
  const p = capture(jsonl(codex), 'codex', '--order-only')
  assert.equal(p.status, 0)
  assert.equal(parseAgent(p.stdout).tokens, 940)
  assert.ok(!p.stdout.includes(secret))
  assert.ok(!p.stderr.includes(secret))
  const b = capture(jsonl(claude), 'claude')
  assert.equal(b.status, 1)
  assert.equal(parseAgent(b.stdout).tokens, 38)
})
test('bad lines fail quietly without leaking payloads', () => {
  const p = capture(jsonl(codex) + '\n' + secret, 'codex')
  assert.equal(p.status, 2)
  assert.ok(!p.stderr.includes(secret))
  assert.equal(p.stdout, '')
})
test('output collision leaves prior file untouched', () => {
  const f = join(temp, 'saved.json')
  writeFileSync(f, secret)
  assert.equal(capture(jsonl(codex), 'codex', '--out', f).status, 2)
  assert.equal(readFileSync(f, 'utf8'), secret)
})
test('agent CI gate does not silently pass missing duration', () => {
  const path = join(temp, 'test.jsonl')
  writeFileSync(path, jsonl(codex))
  const result = spawnSync(process.execPath, ['cli.mjs', path, '--max-ms', '9999'], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.equal(JSON.parse(result.stdout)[0].breach[0], 'missing-clock')
})
test('different sessions never silently merge', () => {
  assert.throws(() => parseAgent(jsonl([...claude.slice(0, 1), { ...claude[2], session_id: 'new' }])))
  assert.equal(parseAgent('{"spans":[]}'), null)
})
