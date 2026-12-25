import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join, isAbsolute } from 'node:path'

// No shell interpretation of prompts, flags, trace data or current-directory shims.
export function command(provider) {
  const win = process.platform === 'win32'
  const name = provider === 'codex' ? 'codex' : 'claude'
  const args =
    provider === 'codex'
      ? [
          'exec',
          '--json',
          '--ephemeral',
          '--sandbox',
          'read-only',
          '--no-subagents',
          '--skip-git-repo-check',
          '-',
        ]
      : [
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--no-session-persistence',
          '--setting-sources',
          'user',
          '--strict-mcp-config',
          '--disable-slash-commands',
          '--permission-mode',
          'dontAsk',
          '--tools',
          'Read',
          '--allowedTools',
          'Read',
        ]
  for (const path of (process.env.PATH || '').split(delimiter)) {
    if (!isAbsolute(path)) continue
    const native = join(path, name + (win ? '.exe' : ''))
    if (existsSync(native)) return { exe: native, args }
    if (win && provider === 'codex') {
      const js = join(path, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
      if (existsSync(js)) return { exe: process.execPath, args: [js, ...args] }
    }
  }
  throw Error('missing')
}
export function launch(provider) {
  const { exe, args } = command(provider)
  // A separately installed Windows CLI is not the registered desktop Core.
  // Do not pass its parent process identity to the standalone binary.
  const env = { ...process.env }
  if (process.platform === 'win32' && provider === 'codex') delete env.CODEX_WINDOWS_REGISTERED_CORE
  const child = spawn(exe, args, {
    env,
    shell: false,
    windowsHide: true,
    stdio: ['inherit', 'pipe', 'ignore'],
  })
  const status = new Promise((resolve) => {
    child.once('error', () => resolve(2))
    child.once('close', (code) => resolve(code ?? 1))
  })
  return { child, status }
}
