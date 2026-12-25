import { recorder } from '../recorder.mjs'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
const trace = recorder('Document pipeline')
const step = trace.step
step('Prepare', 'task', [], () => Buffer.from('sample text '.repeat(300000)))
step('Compress', 'tool', ['Prepare'], ([data]) => promisify(gzip)(data))
step('Fingerprint', 'tool', ['Prepare'], ([data]) => createHash('sha256').update(data).digest('hex'))
await step('Summarize', 'agent', ['Compress', 'Fingerprint'], ([compressed, key]) => ({
  size: compressed.length,
  key,
}))
console.log(JSON.stringify(trace.snapshot(), null, 2))
