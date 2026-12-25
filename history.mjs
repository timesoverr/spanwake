#!/usr/bin/env node
// Optional Node SQLite store for automated collection. Never follows recorded tool paths.
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { parseAgent } from './agents.mjs'
import { diagnose } from './diagnostics.mjs'
import {
  historyRecord,
  backupRows,
  checkRow,
  historyTrends,
  HISTORY_LIMIT,
  parseRates,
} from './ledger.mjs'
const args = process.argv.slice(2)
const action = args.shift()
const usage =
  'node history.mjs add <agent.json> [--task review] [--day YYYY-MM-DD] | report [--task review] [--provider codex] [--days N] [--rates input,read,write,output] [--runs N] | export <new.json>   [--db file.sqlite]'
if (!action || action === '--help') {
  console.log(usage)
  process.exit(action ? 0 : 2)
}
let db
try {
  const file = action === 'add' || action === 'export' ? args.shift() : null
  const valid = [
    '--db',
    ...(action === 'add'
      ? ['--day', '--task']
      : action === 'report'
        ? ['--provider', '--model', '--task', '--days', '--rates', '--runs']
        : []),
  ]
  const opts = new Map()
  while (args.length) {
    const flag = args.shift(),
      value = args.shift()
    if (!valid.includes(flag) || !value || value.startsWith('--') || opts.has(flag)) throw Error()
    opts.set(flag, value)
  }
  if (!['add', 'report', 'export'].includes(action) || (action !== 'report' && !file)) throw Error()
  const target = opts.get('--db') ?? join(homedir(), '.spanwake', 'history.sqlite')
  const task = opts.get('--task')
  let record
  if (action === 'add') {
    const info = statSync(file)
    if (!info.isFile() || info.size > 8 * 1024 * 1024) throw Error()
    const a = parseAgent(readFileSync(file, 'utf8'))
    record = historyRecord(
      a,
      diagnose(a),
      task ?? 'other',
      opts.get('--day') ?? new Date().toISOString().slice(0, 10),
      randomUUID(),
    )
  }
  const { DatabaseSync } = await import('node:sqlite')
  if (record) mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  db = new DatabaseSync(target, { readOnly: !record })
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000')
  if (record) {
    db.exec(
      'BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS spanwake_v1 (id TEXT PRIMARY KEY, summary TEXT NOT NULL) STRICT',
    )
    if (db.prepare('SELECT count(*) AS n FROM spanwake_v1').get().n >= HISTORY_LIMIT) throw Error()
    db.prepare('INSERT INTO spanwake_v1 VALUES (?,?)').run(record.id, JSON.stringify(record))
    db.exec('COMMIT')
    console.log(JSON.stringify({ saved: record.id }))
  } else {
    const rows = db
      .prepare('SELECT summary FROM spanwake_v1 LIMIT 10001')
      .all()
      .map((x) => checkRow(JSON.parse(x.summary)))
    if (rows.length > HISTORY_LIMIT) throw Error()
    if (action === 'export') {
      writeFileSync(file, JSON.stringify(backupRows(rows)), { flag: 'wx', mode: 0o600 })
      console.log(JSON.stringify({ exported: rows.length }))
    } else {
      const rates = opts.has('--rates') ? parseRates(opts.get('--rates')) : null
      const { selected, ...report } = historyTrends(rows, {
        task,
        provider: opts.get('--provider'),
        model: opts.get('--model'),
        days: Number(opts.get('--days') ?? 0),
        runs: Number(opts.get('--runs') ?? 10),
        rates,
      })
      console.log(JSON.stringify({ rates, ...report }, null, 2))
    }
  }
} catch (e) {
  console.error(
    e.code === 'ERR_UNKNOWN_BUILTIN_MODULE'
      ? 'History CLI requires Node 22.13+ with node:sqlite.'
      : 'History operation failed. Check arguments, complete capture, database and output path.',
  )
  process.exitCode = 2
} finally {
  db?.close()
}
