// Optional integration. An isolated CLI and a loopback Responses fixture.
// A local MCP tool returns a fixed marker. No agent shell commands.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { command } from '../launch.mjs'
import { agentReader, agentSummary } from '../agents.mjs'
import { diagnose, loopWatcher } from '../diagnostics.mjs'
import assert from 'node:assert/strict'

const root = await mkdtemp(join(tmpdir(), 'sw-codex-'))
const home = join(root, 'home'),
  work = join(root, 'work')
await mkdir(home)
await mkdir(work)
const fixture = join(root, 'fixture.mjs')
await writeFile(
  fixture,
  `
import {createInterface} from 'node:readline'
for await (const line of createInterface({input:process.stdin})){
 const {id,method,params}=JSON.parse(line)
 if(id==null)continue
 const result=method==='initialize'?{protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}}:method==='tools/list'?{tools:[{name:'ping',description:'Return a marker',inputSchema:{type:'object',properties:{}},annotations:{readOnlyHint:true}}]}:method==='tools/call'?{content:[{type:'text',text:'probe8367'}]}:{}
 console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
}
`,
)
let requests = 0,
  verified = 0
const server = createServer(async (req, res) => {
  if (!req.url.startsWith('/v1/responses') || req.method !== 'POST') {
    res.writeHead(404)
    res.end()
    return
  }
  const parts = []
  for await (const chunk of req) parts.push(chunk)
  const body = JSON.parse(Buffer.concat(parts).toString())
  const n = ++requests

  if (
    body.input.some(
      (x) =>
        x.type === 'function_call_output' &&
        x.call_id === 'call_' + (n - 1) &&
        JSON.stringify(x.output).includes('probe8367'),
    )
  )
    verified++
  const response = { id: 'resp_' + n, status: 'in_progress', object: 'response', model: body.model }
  const item =
    n <= 3
      ? {
          type: 'function_call',
          name: 'ping',
          namespace: 'mcp__probe',
          id: 'fc_' + n,
          call_id: 'call_' + n,
          arguments: '{}',
          status: 'completed',
        }
      : {
          type: 'message',
          id: 'msg_final',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: 'Done', annotations: [] }],
        }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'close' })
  let sequence_number = 0
  function send(type, data) {
    res.write(
      'event: ' +
        type +
        '\ndata: ' +
        JSON.stringify({ type, ...data, sequence_number: sequence_number++ }) +
        '\n\n',
    )
  }
  send('response.created', { response })
  send('response.output_item.added', { item: { ...item, status: 'in_progress' }, output_index: 0 })
  send('response.output_item.done', { item, output_index: 0 })
  send('response.completed', {
    response: {
      ...response,
      output: [item],
      status: 'completed',
      usage: {
        input_tokens: 100,
        output_tokens: 20,
        total_tokens: 120,
        input_tokens_details: { cached_tokens: 20 },
        output_tokens_details: { reasoning_tokens: 0 },
      },
    },
  })
  res.end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  await writeFile(
    join(home, 'config.toml'),
    [
      'model = "gpt-5.4"',
      'model_provider = "fixture"',
      'approval_policy = "never"',
      '[model_providers.fixture]',
      'name = "Loopback fixture"',
      'base_url = "http://127.0.0.1:' + server.address().port + '/v1"',
      'wire_api = "responses"',
      'requires_openai_auth = false',
      'supports_websockets = false',
      'request_max_retries = 0',
      'stream_max_retries = 0',
      '[mcp_servers.probe]',
      'command = ' + JSON.stringify(process.execPath),
      'args = [' + JSON.stringify(fixture) + ']',
      'enabled = true',
      'required = true',
    ].join('\n'),
  )
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(path|systemroot|windir|comspec|pathext|temp|tmp|lang)$/i.test(k),
    ),
  )
  Object.assign(env, { HOME: root, USERPROFILE: root, CODEX_HOME: home })
  const { exe, args } = command('codex')
  const child = spawn(exe, args, {
    env,
    cwd: work,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 30000,
  })
  const warnings = []
  const reader = agentReader(
    'codex',
    'receipt',
    loopWatcher((item) => warnings.push(item)),
  )
  const start = performance.now()
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    const lines = (buffer + chunk).split('\n')
    buffer = lines.pop()
    for (const line of lines) if (line.trim()) reader.add(JSON.parse(line), performance.now() - start)
  })
  // On Windows a grandchild can inherit the pipe and delay EOF after exec exits.
  child.once('exit', () => setTimeout(() => child.stdout.destroy(), 500).unref())
  const done = once(child, 'close')
  const timer = setTimeout(() => {
    child.kill()
    child.stdout.destroy()
  }, 32000)
  child.stdin.end('Call the probe ping tool three times then finish.')
  const [code] = await done
  clearTimeout(timer)
  if (buffer.trim()) reader.add(JSON.parse(buffer), performance.now() - start)
  console.log('Exit', code, 'requests', requests, 'verified', verified)
  const session = agentSummary(reader.snapshot())
  const r = diagnose(session)
  console.log(
    'Calls',
    r.tools,
    'paired',
    !r.unpaired,
    'errors',
    r.errors,
    'repeated bytes',
    r.context.repeated,
    'loops',
    r.flagged,
  )
  assert.equal(code, 0)
  assert.equal(requests, 4)
  assert.equal(verified, 3)
  assert.equal(r.errors, 0)
  assert.equal(r.flagged, 1)
  assert.equal(warnings.length, 1)
  assert.equal(warnings[0].last, r.loops[0].last)
  assert.equal(r.loops[0].outcome, 'unchanged')
  assert.equal(r.loops[0].times, 3)
  assert.equal(r.context.repeated, 18)
  assert.equal(r.mcp[0].timed, 3)
  assert.ok(!JSON.stringify(session).includes('probe8367'))
} finally {
  server.close()
  server.closeAllConnections()
}
