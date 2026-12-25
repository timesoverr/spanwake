# Spanwake 0.4.0 · Run history and live loop warnings

[**Explore 42 simulated runs**](https://timesoverr.github.io/spanwake/#history) · [Usage guide](https://github.com/timesoverr/spanwake/blob/v0.4.0/docs/history.md) · [简体中文](https://github.com/timesoverr/spanwake/blob/v0.4.0/README.zh-CN.md)

- Save aggregate session records in IndexedDB or SQLite. Restore validated backups in the browser.
- Compare daily medians and trends by task, provider and model group.
- Catch repeated failures and stalled tool calls while a Codex or Claude Code stream is still open. Warnings never stop the agent.
- Estimate future token use and spending from saved observations with user-supplied prices. Prices in the demo are illustrative.
- Run `timesoverr/spanwake@v0.4.0` in GitHub Actions for automatic job summaries, budget checks and regression evidence.

**Downloads** · Open `spanwake.html` offline. Extract `spanwake-kit.zip` for the recorder, SQLite CLI and sample runs. Use `spanwake-0.4.0-source.zip` to reproduce the build. Verify each with `SHA256SUMS.txt`. Node 20+ runs ordinary checks. Use Node 24 for the optional SQLite workflow.

**Privacy** · Explicitly saved summaries survive reloads. Keep backups and databases private. Job summaries expose aggregate measurements to workflow readers. The example workflow uses synthetic data.

**Verification** · Local tests cover history, pricing, a pre-EOF warning and safe CI output. Installed Codex and Claude Code clients were exercised with isolated local model fixtures.

# Spanwake 0.3.0 · Agent diagnostics

[**Open the interactive demo**](https://timesoverr.github.io/spanwake/#diagnose) · [How the checks work](https://github.com/timesoverr/spanwake/blob/v0.3.0/docs/diagnostics.md) · [简体中文](https://github.com/timesoverr/spanwake/blob/v0.3.0/README.zh-CN.md)

Start at event **#7** in the simulation. Inspect a three-cycle MCP → Shell loop, 28 KiB of repeated tool text and suggestions linked to the exact events.

- Detect recurring failures and unchanged results. Separate full copies from partial line overlap.
- Profile cache reads and MCP tools. Compare sessions, review model medians and set regression thresholds.
- Download Markdown and JSON reports. Add `--fail-loops`, `--max-repeat-bytes` and `--fail-regression` to CI.
- Open **spanwake.html** offline, or extract **spanwake-kit.zip** for capture, CLI checks and two example recordings. Node 20+ is required for the kit. Verify downloads with **SHA256SUMS.txt**.

**Validation** included installed Codex and Claude Code clients against isolated local model fixtures. Codex issued three real MCP calls and Claude Code read a generated file. No hosted model benchmark is implied. The examples are simulated.

**Privacy and compatibility**. The viewer processes records locally. New metadata includes coarse model families, session-local equality groups and output sizes. Older projections may lack enough information for loop or overlap analysis. Review timing and metadata before sharing.

# Spanwake 0.2.0 · Codex and Claude Code

[Open Agents](https://timesoverr.github.io/spanwake/#agents) · [Setup guide](https://github.com/timesoverr/spanwake/blob/v0.2.0/docs/agents.md) · [简体中文](https://github.com/timesoverr/spanwake/blob/v0.2.0/README.zh-CN.md)

- Download **spanwake-kit.zip** for direct CLI launch, pipeline capture, live loopback viewing and standalone reports.
- Download **spanwake.html** for offline replay and drag-and-drop of Codex exec JSONL or Claude Code stream-json.
- Tool intervals use receipt times. Raw file imports show order only. Projected reports exclude message bodies, file paths and provider IDs.
- Tested with a live Codex CLI session. Claude Code's Read round trip was exercised with the real CLI against a local simulated API. Hosted Claude success remains unverified. Example sessions in the UI are synthetic.

Node.js 20+ and a working provider login are required for direct capture. Provider usage applies. Timing and counts can be sensitive even after content is removed.

# Spanwake 0.1.0

[Launch the lab](https://timesoverr.github.io/spanwake/) or download **spanwake.html** below and open it locally. No installation or API key required.

- Replay dependency graphs with a synchronized timeline and inspect reported token counts.
- Rank individual speedups or test pairs for hidden interactions. A change can save less time than the duration removed.
- Compare two runs by operation and try alternate dependencies in separate scenarios.
- Load Spanwake JSON or OTLP JSON/JSONL. The two review examples are simulated. The Python pipeline is an actual local capture.
- Run the Node recorder and CLI from the source archive to enforce budgets in CI.

The simulator assumes fixed waits and explicit finish-to-start dependencies. With incomplete links, treat estimates as conditional. Exported timing files retain structural metadata. Inspect before sharing.

[简体中文指南](https://github.com/timesoverr/spanwake/blob/v0.1.0/README.zh-CN.md)
