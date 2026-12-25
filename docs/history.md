# From one run to a local history

[Open History](https://timesoverr.github.io/spanwake/#history) · [Agent capture](agents.md) · [Diagnostic rules](diagnostics.md) · [中文](../README.zh-CN.md)

## Browser

1. Choose **History → Demo**. The chart contains 42 synthetic runs over 14 days. Change the metric or filter by task, client, model group and period. The small lines in the table follow the selected metric. Each line has its own vertical scale. Compare the table values for absolute magnitudes.
2. Switch to **Local history**. Import a Codex or Claude Code stream, or a projected agent JSON. Select the task and date, then choose **Save summary**. The day defaults to today in UTC. A session must have a terminal event and paired tool calls. A failed run can still be complete. Error counts remain visible. Each new import is treated as a new observation.
3. Reload the same page in the same browser profile. Explicitly saved summaries persist in IndexedDB. Filter the sample to comparable workloads before entering your prices. Empty cells mean missing evidence.
4. **Export all** saves a `spanwake.history/1` backup. **Restore backup** validates the file and asks before merging. Existing record IDs are skipped. The backup can come from SQLite. Use **Delete** for a single summary or **Clear history** for the whole local store. Neither removes separate exported files.

The hosted page, a file on disk and a live loopback URL can have different storage. A live port is temporary. Export before leaving that page. Browser storage depends on origin, profile, private mode and browser settings. Data can be evicted. For sensitive work, use a trusted local copy or a dedicated SQLite database outside the repository. Scripts on the same web origin can access that origin's browser storage.

## SQLite for repeated tasks

Use a Node build with [node:sqlite](https://nodejs.org/api/sqlite.html), such as Node 22.13+ on the 22 line or Node 24. The viewer and ordinary capture have no SQLite dependency. These examples use a dedicated demonstration database in your working directory.

```sh
node history.mjs add examples/loop.json --task review --day 2026-01-01 --db demo.sqlite
node history.mjs add examples/compact-agent.json --task tests --day 2026-01-02 --db demo.sqlite
node history.mjs add examples/compact-agent.json --task review --day 2026-01-03 --db demo.sqlite
node history.mjs report --db demo.sqlite --rates 2,0.5,2.5,8 --runs 10
node history.mjs export spanwake-history.json --db demo.sqlite
```

Omit `--db` to use `~/.spanwake/history.sqlite`. Each add creates a new random ID. Report and export open the database read-only. Export requires a new filename. Use `--task` with review, debug, tests, docs, build, research or other. Report also accepts `--provider codex`, `--provider claude`, `--model "Model A"` and `--days 30`. The day window ends today UTC. Omit the window for all days. Keep separate databases for unrelated workloads. Close the CLI before removing a dedicated database.

The browser and SQLite each accept up to 10,000 summaries. The browser backup import limit is 8 MiB. Records contain a local random ID, day, task category, provider, coarse model group, counts, duration, loop and overlap figures. They exclude event bodies, original filenames, provider IDs, prompts, tool arguments and results. This aggregate data can still reveal working patterns. Keep backups private. There is no background collection or sync.

## Trends and estimates

The daily chart shows medians, except loop rate, which divides runs with a flagged loop by runs with identifiable tool requests. Receipt time and reported duration are separate. Missing metrics are excluded and coverage is displayed. The chart connects observations over calendar time. Long charts sample points for display. The calculations use all matching rows.

Provide your own **USD per million tokens** in order of ordinary input, cache read, cache creation and output. Prices in the demo are illustrative. One rate card applies to the selected set. Filter by provider, model and task before interpreting results. No price lookup or API request occurs. Rates are kept in page memory only.

```text
ordinary = input − cached − created
estimate = (ordinary × inputRate + cached × readRate
           + created × writeRate + output × outputRate) / 1,000,000
```

Codex input already includes cached tokens. Claude input is normalized by adding reported read and creation buckets. Unavailable or inconsistent counters suppress the estimate. For a single session, the CLI prices a hypothetical repeat of exactly that usage. The example below yields $0.039240 per run and $1.177200 for 30 runs. A $1 ceiling intentionally fails.

```sh
node cli.mjs examples/loop.json --rates 2,0.5,2.5,8 --runs 30 --max-usd 1 --markdown
```

For historical forecasts each metric needs at least three eligible observations. The point estimate is the sample median times N. The scenario endpoints use the nearest-rank 10th and 90th percentiles times N. These describe typical and low/high usage scenarios. They provide no statistical coverage guarantee. Fixed subscriptions, tool surcharges, tier changes, taxes, per-request rounding and negotiated rates are outside this calculation.

## Live warning behavior

Run the [recorder](agents.md) and open its loopback URL while it is running. The recorder checks a bounded tail of up to 18 serial tool calls. At the third consecutive cycle with unchanged text or a recurring failure pattern, it prints a warning to stderr and refreshes the live banner. Select **Inspect** to jump to evidence. The same uninterrupted sequence produces one alert. A new turn resets matching. Concurrent calls break the sequence. Missing results or changing successful text alone do not trigger a warning.

Use `--quiet-loops` to suppress stderr warnings. The browser alert remains available in live mode. The watcher never stops or retries the agent. A later result can change, so the final whole-run diagnosis may differ from an earlier warning.

## GitHub Actions

Use the composite action in an existing workflow after generating an agent capture. Ensure Node 20+ and Bash are available. Use sanitized fixtures for public runs. The following complete example works in a Spanwake source checkout. In another project use `timesoverr/spanwake@v0.4.0` in place of `./` and provide your own paths. Pin an audited commit SHA for reproducibility.

```yaml
name: Agent performance
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          package-manager-cache: false
      - uses: ./
        with:
          trace: examples/compact-agent.json
          baseline: examples/loop.json
          fail-loops: 'true'
          fail-regression: 'true'
          threshold: '20'
          max-repeat-bytes: '1024'
          rates: '2,0.5,2.5,8'
          runs: '10'
          max-usd: '1'
          simulation: 'true'
```

The action appends Markdown to the [GitHub job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary). Reviewers can see the gate result, optional scenario estimate, repeated bytes, recommendations and comparison without reading raw JSON. The example rates and simulation label are optional. Remove them for production, or supply your own rate card. No repository write permission, artifact upload, PR comment or hosted model call is required. Job summaries are visible to users with access to the workflow run. Review disclosure of counts and timing before enabling it.

For shell workflows use `node cli.mjs run.json --github-summary --fail-loops` inside an Actions step. The CLI also writes its normal report to stdout. The composite action suppresses this stdout. Exit code 1 reports a breached gate, including missing evidence required by the selected check. Exit code 2 reports invalid input or configuration. Invalid input produces a generic notice when a summary path exists.
