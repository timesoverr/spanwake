# Diagnose a Codex or Claude Code run

[Open Diagnose](https://timesoverr.github.io/spanwake/#diagnose) · [Capture guide](agents.md) · [中文快速上手](../README.zh-CN.md)

Start with the **Codex simulation**. The same MCP and Shell calls repeat three times between events #7 and #18. Click #7 to inspect the first call. The last two cycles contain 4.26 s of observed tool time. The session contains 28 KiB of repeated tool text, including a separate repeated read. These figures overlap. Adding them or converting either to a cost saving would be misleading.

## Try it locally

Open the offline HTML file in the release and choose **Diagnose**. Import a single Codex exec JSONL stream, a Claude Code stream-json file or an exported Spanwake agent JSON. Use [the recorder](agents.md) to get receipt timestamps. A raw stream keeps its event order. Import a second run of the same task, open **Session diff**, select the baseline and check the direction of the change. The two built-in simulations stay separate from imports. Click **Models** to group repeated trials.

The source and recorder kit include two simulated runs. From the kit directory or source root with Node 20+ run the following.

```sh
node cli.mjs examples/loop.json --diagnose
node cli.mjs examples/loop.json --baseline examples/compact-agent.json --markdown
node cli.mjs examples/compact-agent.json --baseline examples/loop.json --fail-regression --threshold 20 --fail-loops --max-repeat-bytes 1024
```

The third command passes. Switching the two files intentionally trips the checks. Run `node cli.mjs examples/loop.json --fail-loops` to exercise a failing check alone.

- **JSON** returns a CLI array. Read `[0].diagnostics` for the same report format as the browser JSON download and `[0].breach` for failed gates. The report includes English rule text, stable codes, metrics and one-based event references. Browser downloads follow the selected language.
- **Markdown** provides an evidence summary for review. Treat the report as potentially sensitive. The **Agents** tab exports replayable metadata. A diagnostics report is an analysis artifact and cannot be imported as a new session.
- **Exit codes** are 0 for pass, 1 for a failed gate or incomplete/unpaired session and 2 for a bad input or option. Agent and dependency traces cannot be mixed. Combine with `--fail-errors` for any provider or tool error marker.
- **Missing data** stays unknown. The loop gate also fails if any call lacks an identity. The repeat budget fails if tools ran without any usable text. The regression gate requires paired complete sessions, a common clock and token totals. Extra metrics use available evidence, so inspect coverage before relying on a green check.

## How the evidence is built

| Signal | Rule | What to verify |
| --- | --- | --- |
| Loops | Within one turn, find the leftmost shortest pattern of 1–6 serial paired tool calls repeated at least three consecutive times. Compare tool identity and canonical arguments. Advance past each selected block. | A repeated failure pattern with stable supporting reads, or identical successful text in every cycle, triggers a flag. Changing or missing results stay visible as lower-confidence observations. Check whether polling or a deliberate retry was expected. |
| Context | Count extra copies of exact nonempty text in UTF-8 bytes. For distinct multiline results, also count whole lines of at least 64 bytes already observed in earlier results. The newline is part of a line. Retain up to 50,000 distinct eligible lines for matching. | No double counting of full copies. Short lines, binary and mixed-media blocks, semantic similarity and hidden prompt context are outside the estimate. The event link for partial overlap identifies one contributing source. Text may be truncated or filtered before the model sees it. |
| Cache | Divide reported cache reads by total input, with a complete set of consistent counters. Claude input includes separate read and creation buckets. Codex already includes cached input. | Below 25% on at least 4,096 input tokens, test a stable prefix with warmed runs. A low read share can be normal. |
| MCP | Group by a session-local tool number. Use nearest-rank p50 and p95 on paired receipt intervals. Missing clocks stay blank. | The slow-call rule needs at least three intervals and p95 of at least 1 s. The interval includes client buffering. Inspect failures and server-side timings separately. |
| Session diff | Align tool classes with a longest common subsequence. Preserve additions, removals and changed failure status. Skip alignment above 2.5 million matrix cells. | Local identifiers never match across runs. The same class may refer to different commands. No scheduling dependency is inferred. |
| Model comparison | Group by provider and coarse family, or choose a local A/B/C label. Show medians with separate sample counts for receipt time, reported time and tokens. | Exclude incomplete sessions, missing pairs and failed terminal events. Keep recoverable errors visible. Match prompt, data, quality checks, tool access, cache state and task difficulty before comparing. |

## Regression policy and suggestions

Use a 20% default increase threshold or set `--threshold N` from 0 to 1000. The minimum absolute increases are 100 ms, 100 tokens, one tool or 1,024 repeated bytes. Both thresholds must be reached. A zero baseline uses only the absolute minimum. Any increase in error markers or flagged loops triggers a warning. Prefer reported duration when both clients supply it, otherwise compare receipt durations when both are present. The rules flag changes for investigation. One comparison cannot establish statistical significance or model quality.

Local rules recommend bounded retries, smaller ranges, incremental reads, warm cache experiments and MCP profiling. Exact duplicates and partial overlap each trigger at 1 KiB. The recommendations list covers up to eight flagged cycles and twelve MCP tool groups. The JSON report keeps the full measurements. Spanwake never changes a prompt, cancels a run, retries a tool or submits data to another model.

## Data boundaries and checks

The parser compares argument objects with sorted keys. It keeps matching dictionaries in process memory while reading a session. Generated metadata includes coarse model families, numeric equality groups, result sizes and overlap counts. It excludes raw argument strings, commands, results, prompts, provider IDs and paths. The same group number in different runs has no relation. Repetition, sizes and timing may still identify a workload. Review artifacts before sharing. Earlier projections can lack request or text metadata. Re-import an original supported stream locally if available. No history directories are scanned.

Run `npm test`, `npm run build` and `python test/diagnostics-browser.py` from source. The optional `node test/codex-local.mjs` and `node test/claude-local.mjs` require compatible installed CLIs. They use isolated temporary homes and loopback model fixtures. The Codex fixture calls a local MCP tool three times. The Claude fixture reads a generated text file. These tests exercise client behavior and parsing without measuring hosted services.
