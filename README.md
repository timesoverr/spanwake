# Spanwake

**Which agent step is worth speeding up?** Replay an execution trace, shrink one call or a pair, and see when a different branch takes over.

[**Open the lab**](https://timesoverr.github.io/spanwake/) · [Download one offline HTML file](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake.html) · [简体中文](README.zh-CN.md) · [Data & mathematics](docs/model.md) · [CI results](https://github.com/timesoverr/spanwake/actions)

## New in 0.4 · Track recurring work

[**Open run history**](https://timesoverr.github.io/spanwake/#history) · [SQLite, cost forecasting and GitHub Actions](docs/history.md) · [Download the kit](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip)

How much could the next 30 agent tasks cost? Which task type keeps looping? Explore **42 simulated runs** over 14 days, then switch to **Local history**. Choose a captured session and explicitly save its summary.

![Run history with daily medians, task comparison and editable cost forecast](docs/history.png)

- Keep summaries in browser IndexedDB or use the optional SQLite CLI. Inspect task, provider and model trends. Back up a history and restore it locally.
- See a warning in the terminal and live viewer when the third identical cycle finishes. The agent keeps running.
- Enter four USD rates per million tokens. See median and low/high scenarios based on observed usage. The demo rates are examples.
- Add the action to a workflow after capturing two sessions. The job summary includes evidence even when a budget check fails.

```yaml
- uses: timesoverr/spanwake@v0.4.0
  with:
    trace: candidate.json
    baseline: baseline.json
    fail-loops: 'true'
    fail-regression: 'true'
```

See [the runnable workflow](.github/workflows/check.yml) and [reporting guidance](docs/history.md#github-actions). Public workflow summaries expose aggregate diagnostics. Use fixtures you intend to share.

## Find repeated work

[**Open agent diagnostics**](https://timesoverr.github.io/spanwake/#diagnose) · [Rules and limits](docs/diagnostics.md) · [Recorder kit](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip)

Why did the agent ask the same tool three times? Open the simulation and follow **#7**. An MCP call and a shell command repeat for three cycles with identical output. The calls after the first cycle take **4.26 s**. Across the session **28 KiB** of tool output repeats. Both are clues to investigate. Neither proves how much time or money a change would save.

![Diagnostic view with three repeated cycles, duplicate text and evidence links](docs/diagnostics.png)

- Inspect loop candidates, overlapping output, cache reads and MCP latency. Jump from a suggestion to the event that triggered it.
- Import two runs to compare their tool sequences and check regressions. Group repeated trials by model family and see medians with sample counts.
- Export Markdown or JSON locally. Use the same checks in CI with Node 20+. Both examples are synthetic.

```sh
node cli.mjs examples/loop.json --baseline examples/compact-agent.json --markdown
node cli.mjs examples/compact-agent.json --baseline examples/loop.json --fail-loops --max-repeat-bytes 1024 --fail-regression
```

## Codex and Claude Code sessions

[Inspect Codex and Claude Code](https://timesoverr.github.io/spanwake/#agents) · [Download the recorder kit](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip) · [Integration guide](docs/agents.md)

See tool calls, matched results, error markers and cache usage. Drag one CLI JSONL stream onto the viewer or capture a fresh run locally. The direct launcher needs Node 20+ and your configured CLI. Provider usage applies. Run either command inside the extracted kit.

```sh
echo "Reply OK" | node capture.mjs codex --run --live --html run-codex.html
echo "Reply OK" | node capture.mjs claude --run --live --html run-claude.html
```

![Simulated Codex tool intervals and cache usage](docs/agents.png)

Events are projected to metadata. A pipe records arrival time. Raw JSONL files preserve order only. The optimizer below needs explicit dependencies, which the agent inspector never guesses from event order.

## Dependency replay

![An eight-span fork and join. Halving the Review call saves 2.5 s overall.](docs/replay.png)

## Try this in a minute

Open the lab with **Parallel code review** selected. This is a simulated agent trace with three concurrent branches.

1. Halve **Tests**. Its 5.2 seconds of work look expensive, but shaving off 2.6 seconds saves **zero** wall time.
2. Halve **Review**. The span shrinks by 3.35 seconds. The run only shrinks by **2.50 seconds**, from 12.80 to 10.30, because Verify must still wait for Rank.
3. Open **Optimize**. Halving **Rank** and **Review** together saves **3.10 seconds**. That's 600 ms more than the sum of their separate gains. Halving **Review** and **Verify** wins at **3.625 seconds** saved before rounding.
4. Open **Compare** to inspect a second simulated trace. The shorter version keeps the same tests and reduces the input to Review. This comparison reports what each file contains.
5. Switch the run selector to **Local corpus audit** to see a measured Python OpenTelemetry capture. Its branches really scanned, compressed and hashed generated text. There is no model in that example.

![Pair ranking, signed interactions and diminishing returns](docs/optimize.png)

## Use your own data

Drop **Spanwake JSON** or **OTLP JSON / JSONL** onto Replay. Pick one run per side in Compare. No sign-in, server, API key or network dependency. You can disconnect after loading, or open the release HTML from disk. [Mobile layout](docs/mobile.png).

One trace is enough. Use elapsed milliseconds and unique, opaque IDs. A declared dependency means the predecessor must finish before the next operation can start.

```json
{
  "name": "Document agent",
  "spans": [
    {"id":"a","name":"Fetch","kind":"tool","start":0,"duration":400,"deps":[]},
    {"id":"b","name":"Draft","kind":"model","start":420,"duration":920,"deps":["a"],"input":310,"output":82}
  ]
}
```

**A parent span does not prove a scheduling dependency.** The OTLP adapter retains leaves, groups exports by trace ID and reads optional `spanwake.depends_on` string arrays. Unknown starts stay pinned. Make assumptions explicit with **Span details → Edit dependencies**. Each change creates a separate scenario and leaves the original available. [See scope, limits and precision](docs/model.md).

## Instrument an async workflow

With Node 20+ you can run these commands from a checkout without installing packages.

```sh
node examples/demo.mjs > trace.json
node cli.mjs trace.json --json
node cli.mjs examples/compact.json --baseline examples/review.json
node cli.mjs examples/review.json --max-ms 13000 --max-tokens 25000 --fail-errors
node cli.mjs trace.json --anonymous > timing.json
```

The [Node recorder](recorder.mjs) schedules asynchronous steps after their declared parents. It retains task results in memory to pass them on, and keeps only metadata in the snapshot. Use constant labels and never put customer data in step IDs.

```js
import { recorder } from './recorder.mjs'
const { step, snapshot } = recorder('Agent')
step('search', 'retrieval', [], () => findDocuments())
step('tools', 'tool', [], () => getToolResult())
await step('draft', 'model', ['search', 'tools'], async ([docs, tools], usage) => {
  const response = await callYourModel(docs, tools)
  usage(response.inputTokens, response.outputTokens)
  return response.text
})
console.log(JSON.stringify(snapshot()))
```

Supply your own functions for this integration sketch. [The executable example](examples/demo.mjs) uses only built-in Node modules. For an existing OTLP pipeline use the [Python SDK example](examples/record.py) or point the viewer at a compatible export. The CLI returns 0 for pass, 1 for a breached budget or missing model usage under a token gate, and 2 for invalid input. DAG span indices in CLI output are zero-based. Agent diagnostic event numbers start at one and match the UI.

## Reproduce a build

```sh
npm test
npm run build
# Open dist/index.html. For the optional browser tests use a Python environment.
python -m pip install playwright==1.64.1
python -m playwright install chromium
python test/browser.py
python test/agents-browser.py
python test/diagnostics-browser.py
python test/history-browser.py
# Optional OTLP capture
python -m pip install opentelemetry-sdk==1.46.2 opentelemetry-exporter-otlp-proto-common==1.46.2
python examples/record.py local-trace.json
node cli.mjs local-trace.json
```

## Boundaries

The timeline replays recorded metadata. It never executes recorded tools. The simulator holds declared dependencies and observed waits constant. It cannot predict changing queues, rate limits, quality, retries or provider behavior. Test the winning change on real runs before deploying it.

Imports stay in browser memory. Explicitly saved summaries persist in local browser storage until deleted or evicted. Export replaces span names and IDs, removes raw attributes and retains timing, topology, status and token counts. Those patterns can still be identifying. Review files before sharing. The hosted page itself makes an initial request. Saved session reports contain the projected session even after a reload.

[MIT](LICENSE) · [Contributing](CONTRIBUTING.md) · [Release notes](RELEASE.md)
