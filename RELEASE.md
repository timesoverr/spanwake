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
