// Explicit, metadata-only instrumentation for Node 20+.
import { performance } from 'node:perf_hooks'
export function recorder(name = 'Agent run') {
  const start = performance.now(),
    spans = [],
    seen = new Map()
  let active = 0
  function step(id, kind, parents, job) {
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) throw Error('Use a unique step ID')
    if (
      !Array.isArray(parents) ||
      new Set(parents).size !== parents.length ||
      parents.some((p) => !seen.has(p))
    )
      throw Error('Parents must be unique registered steps')
    const task = Promise.all(parents.map((p) => seen.get(p))).then(async (values) => {
      const t = performance.now() - start
      const s = { id, name: id, kind, start: t, deps: parents.slice() }
      spans.push(s)
      let open = true
      try {
        return await job(values, (input, output) => {
          if (!open || ![input, output].every((v) => Number.isSafeInteger(v) && v >= 0))
            throw Error('Invalid usage')
          s.input = input
          s.output = output
        })
      } catch (e) {
        s.error = true
        throw e
      } finally {
        open = false
        s.duration = Math.max(0, performance.now() - start - t)
      }
    })
    active++
    task.then(
      () => active--,
      () => active--,
    )
    seen.set(id, task)
    return task
  }
  return {
    step,
    snapshot() {
      if (active) throw Error('Wait for all steps to settle')
      return structuredClone({ name, spans })
    },
  }
}
