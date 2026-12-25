import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { parseAgent } from './agents.mjs'
import { parse } from './engine.mjs'
const text = (p) => read(p, 'utf8').replace(/\r\n/g, '\n')
const cases = ['review', 'compact', 'measured'].map((x) => text('examples/' + x + '.json'))
cases.forEach(parse)
const agentCases = ['loop', 'compact-agent'].map(
  (name) => parseAgent(text('examples/' + name + '.json')).data,
)
const app =
  '(()=>{"use strict";const samples=' +
  JSON.stringify(cases).replaceAll('<', '\\u003c') +
  ';\nconst agentCases=' +
  JSON.stringify(agentCases).replaceAll('<', '\\u003c') +
  ';\n' +
  text('engine.mjs').replace(/^export /gm, '') +
  '\nconst boot=/*session*/null;\n' +
  text('agents.mjs').replace(/^export /gm, '') +
  '\n' +
  text('diagnostics.mjs').replace(/^export /gm, '') +
  '\n' +
  text('ledger.mjs')
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, '') +
  '\n' +
  text('web/history.mjs') +
  '\n' +
  text('web/diagnostics.mjs') +
  '\n' +
  text('web/agents.mjs') +
  '\n' +
  text('web/ui.mjs') +
  '\n})();'
const page = text('web/shell.html')
  .replace(
    '/*css*/',
    () =>
      text('web/style.css') +
      '\n' +
      text('web/agents.css') +
      '\n' +
      text('web/diagnostics.css') +
      '\n' +
      text('web/history.css'),
  )
  .replace('/*app*/', () => app)
mkdirSync('dist', { recursive: true })
write('dist/index.html', page)
console.log('Offline build:', Buffer.byteLength(page), 'bytes')
