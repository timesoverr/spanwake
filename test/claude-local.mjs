// Optional integration test. Real Claude Code binary, synthetic Messages endpoint.
// The temporary folder, fake API key and allowlisted environment isolate this test.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { agentReader, agentSummary } from '../agents.mjs'
import { command } from '../launch.mjs'
import { diagnose } from '../diagnostics.mjs'
import assert from 'node:assert/strict'

const root = await mkdtemp(join(tmpdir(), 'sw-claude-'))
const file = join(root, 'probe.txt')
await writeFile(file, 'probe marker 8367\n')
let verified = false
const server = createServer(async (req, res) => {
  if (!req.url.startsWith('/v1/messages') || req.method !== 'POST') {
    res.writeHead(404)
    res.end()
    return
  }
  if (req.headers['x-api-key'] !== 'fixture-key') {
    res.writeHead(401)
    res.end()
    return
  }
  const parts = []
  for await (const chunk of req) parts.push(chunk)
  const body = JSON.parse(Buffer.concat(parts).toString())
  const ok = JSON.stringify(body.messages).includes('probe marker 8367')
  verified ||= ok
  const content = ok
    ? { type: 'text', text: 'Success' }
    : { type: 'tool_use', name: 'Read', id: 'toolu_01demo', input: { file_path: file } }
  const msg = {
    id: ok ? 'msg_two' : 'msg_one',
    type: 'message',
    role: 'assistant',
    model: body.model,
    content: [content],
    stop_reason: ok ? 'end_turn' : 'tool_use',
    stop_sequence: null,
    usage: {
      input_tokens: 31,
      output_tokens: 8,
      cache_read_input_tokens: 2,
      cache_creation_input_tokens: 0,
    },
  }
  if (!body.stream) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(msg))
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const emit = (type, fields = {}) =>
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...fields }) + '\n\n')
  emit('message_start', {
    message: { ...msg, content: [], stop_reason: null, usage: { ...msg.usage, output_tokens: 0 } },
  })
  emit('content_block_start', {
    index: 0,
    content_block: ok ? { type: 'text', text: '' } : { ...content, input: {} },
  })
  emit('content_block_delta', {
    index: 0,
    delta: ok
      ? { type: 'text_delta', text: content.text }
      : { type: 'input_json_delta', partial_json: JSON.stringify(content.input) },
  })
  emit('content_block_stop', { index: 0 })
  emit('message_delta', {
    delta: { stop_reason: msg.stop_reason, stop_sequence: null },
    usage: { output_tokens: 8 },
  })
  emit('message_stop')
  res.end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|comspec|pathext|temp|tmp|lang)$/i.test(k),
    ),
  )
  Object.assign(env, {
    HOME: root,
    USERPROFILE: root,
    CLAUDE_CONFIG_DIR: join(root, 'config'),
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + server.address().port,
    ANTHROPIC_API_KEY: 'fixture-key',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  })
  const child = spawn(
    command('claude').exe,
    [
      '--bare',
      '-p',
      '--no-session-persistence',
      '--verbose',
      '--output-format',
      'stream-json',
      '--permission-mode',
      'dontAsk',
      '--strict-mcp-config',
      '--max-turns',
      '3',
      '--tools',
      'Read',
      '--allowedTools',
      'Read',
    ],
    { env, cwd: root, stdio: ['pipe', 'pipe', 'ignore'], timeout: 30000 },
  )
  const status = once(child, 'close')
  child.stdin.end('Read probe.txt once and confirm.')
  const reader = agentReader('claude', 'receipt')
  for await (const line of createInterface({ input: child.stdout })) {
    const event = JSON.parse(line)
    reader.add(event, performance.now())
  }
  const [code] = await status
  const report = agentSummary(reader.snapshot())
  console.log(
    'CLI exit',
    code,
    'result verified',
    verified,
    'tools',
    report.tools,
    'tokens',
    report.tokens,
    'errors',
    report.failures.length,
  )
  assert.equal(code, 0)
  assert.ok(verified)
  assert.equal(report.tools[0].tool, 'Read')
  assert.ok(report.tools[0].duration >= 0)
  assert.equal(report.unpaired, 0)
  assert.ok(report.complete && !report.failures.length)
  const diagnosis = diagnose(report)
  assert.equal(diagnosis.identified, 1)
  assert.equal(diagnosis.context.observed, 1)
  assert.equal(diagnosis.flagged, 0)
  assert.ok(!JSON.stringify(report).includes('probe'))
} finally {
  server.close()
  server.closeAllConnections()
}
