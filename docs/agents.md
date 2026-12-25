# Codex and Claude Code

[Open Agents](https://timesoverr.github.io/spanwake/#agents) · [Recorder kit](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip) · [中文](../README.zh-CN.md)

Spanwake reads the JSONL event stream of **one CLI session**. No background scanner, account connection or desktop history access. Browser import can be used offline without an installed agent. The public demo buttons use synthetic metadata.

The recorder warns on repeated loops as soon as evidence arrives. Use `--quiet-loops` to suppress those stderr alerts. See [live warnings, local history, pricing and Actions](history.md) for details.

## Choose an input

1. **Existing stream.** Drag a Codex `exec --json` file or a Claude Code `-p --verbose --output-format stream-json` file into the lab. Events without a receipt clock keep their order. Timing isn't reconstructed from file read speed. Do not use a vendor's internal conversation archive, a Markdown transcript or a file containing multiple sessions.
2. **New session.** Extract the release kit and open a terminal in its directory. Alternatively, run `node build.mjs` from a source checkout. Node 20+ and a working, signed-in CLI on PATH are required for direct launch.
3. **Existing agent command.** Pipe its JSONL stdout to the recorder. Keep stderr separate. You retain control over model, workspace, permissions and provider settings.

### Direct launch

Run one command with a short, non-sensitive test prompt. Use a fresh output name each time. On Windows, PowerShell 7 is recommended.

```sh
echo "Reply OK" | node capture.mjs codex --run --live --html run-codex.html --out codex.json
echo "Reply OK" | node capture.mjs claude --run --live --html run-claude.html --out claude.json
```

Open the printed loopback URL while the command is running. When it exits, use the saved HTML. The report opens directly on that session. Drop the JSON into another copy of Spanwake to inspect it there. Use a trusted directory. A prompt sent to the CLI is still processed under its provider's account, privacy rules, settings and usage charges. Only run commands you intend to send.

The launcher forwards stdin without shell interpolation. It invokes Codex in ephemeral read-only mode without subagents. On Windows it avoids inheriting a desktop Core process identity in the separate CLI. Claude Code gets only the Read tool, noninteractive permissions, user settings, strict MCP config, no slash commands and no session persistence. The launcher does not edit your CLI configuration. Neither choice guarantees that provider logs are disabled. Launching a CLI can load user configuration. Use pipe mode for other permissions or older client versions. Spanwake suppresses child stderr in direct mode to avoid spilling sensitive text. If sign-in fails, check the CLI directly in a trusted terminal.

### Pipe mode

```sh
codex exec --json --ephemeral --sandbox read-only "Summarize the public README" | node capture.mjs codex --live --html run-a.html
claude -p "Summarize the public README" --tools Read --verbose --output-format stream-json | node capture.mjs claude --out run-b.json
```

When the input is a saved file add `--order-only`. Without --out or --html the recorder emits the projected JSON on stdout. It never emits the agent's answer. Use fresh filenames outside a tracked source tree for private work. Existing outputs are never overwritten. A failed run may leave empty reserved files.

### Budget checks

```sh
node cli.mjs codex.json --fail-errors --max-tokens 50000 --max-ms 60000
node cli.mjs claude.json --anonymous > projected.json
```

The CLI accepts raw streams and projected JSON. It selects the terminal provider duration where available, otherwise the receipt interval. Missing requested measurements fail the check. An incomplete run or unmatched tool event also fails the check. Use --fail-errors to gate on individual error flags. Use --baseline with a second agent session for [diagnostics, session diff and regression checks](diagnostics.md). DAG optimization requires a native or OTLP trace with dependencies. Exit codes are 0 for success, 1 for a failed check (or a recorder session with errors), and 2 for an invalid input or setup.

## Reading the report

- **Clock.** Capture starts on the first input line. Tool intervals are the gap between matching start/end events arriving at the recorder. They include transport and buffering effects. CLI-reported elapsed time can include additional startup time. A buffered pipe can make intervals appear tiny. Raw imports show event positions only. Playback advances one event per step.
- **Codex.** Thread and turn boundaries, completed message markers, supported item starts and completions, failure flags and terminal turn usage. Cached input is part of input. Reasoning output is part of output. Neither is added twice.
- **Claude Code.** Initialization, API retries, assistant response markers, tool_use and tool_result pairs, and terminal result usage. Cache reads and cache creation are separate input buckets. Intermediate token deltas and partial messages are skipped. No terminal usage means unknown totals. Errors are counted as flagged events, so two flags can describe one failure.
- **Data minimization.** Only generic tool categories, remapped numeric IDs, timing, event labels, selected error classes, token counters, broad model families, session-local equality groups, byte sizes and overlap counts are kept. Raw lines are parsed in process memory. In-memory dictionaries compare tool arguments and results for this session. Prompts, reasoning, messages, commands, tool arguments/results, paths, provider identifiers and session IDs are excluded from generated artifacts. Timing and counts may still identify a workload. Inspect before sharing. The original file and the agent's own storage are unaffected.
- **Limits.** 8 MiB for drag-and-drop, 64 MiB stream limit, 100000 input records, 12000 projected events, 32 browser sessions including examples. The timeline shows up to 14 tools and 80 events around the cursor. Move the slider for other events. One top-level session per file. Unknown event types are skipped. This is a subset of each CLI's protocol.
- **Live mode.** Opt-in, read-only loopback server bound to 127.0.0.1 on a random port with an unguessable per-run path. It sends metadata snapshots via SSE. No remote upload, arbitrary file route or agent control endpoint. Keep the local URL private. The stream closes at EOF. The hosted page never connects to this server.

## Protocol and validation

See [Codex noninteractive mode](https://developers.openai.com/codex/noninteractive/) and [Claude Code programmatic usage](https://code.claude.com/docs/en/headless). CLI versions change, so verify the flags with your installed client's help.

Run `npm test`, `npm run build` and `python test/agents-browser.py`. The optional `node test/claude-local.mjs` requires a separate Claude Code executable supporting --bare. It provides a synthetic loopback Messages service with a test-only key, an isolated home and a generated text fixture. The real client reads that file, returns the tool result and the test checks pairing. This test does not verify a hosted Claude account.
