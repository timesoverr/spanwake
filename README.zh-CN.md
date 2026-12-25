# Spanwake

**让某个 AI 调用快一倍，整个任务能省多少时间？** 导入任务执行记录，调整一个步骤或一组步骤的耗时，观察并行分支怎样影响最终结果。

[打开交互实验室](https://timesoverr.github.io/spanwake/) · [下载单文件离线版](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake.html) · [English](README.md) · [算法与格式](docs/model.md)

## 0.4 新增运行历史、实时预警和费用预测

[**打开运行历史**](https://timesoverr.github.io/spanwake/#history) · [下载采集与分析工具包](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip) · [详细说明](docs/history.md)

![历史页展示每日趋势、跨任务对比及可编辑的费用预测](docs/history-zh.png)

1. **本地历史数据库**。演示里有 14 天、42 条模拟记录。切换到“本地历史”，导入自己的会话，选择任务类别和日期后点击“保存汇总”。刷新后仍可查看。支持单条删除、清空和备份恢复。不要把备份放进公开仓库。
2. **跨任务趋势**。按任务、客户端、模型组和日期筛选，比较词元中位数、P95 耗时、循环比例和成本。表格中的小折线会跟随上方选中的指标。缺失值不参与统计。
3. **实时预警**。运行采集器时，第三轮相同调用结束后，若返回内容未变或出现重复失败，终端和实时网页会发出提示。点击“查看证据”可定位事件。程序不会中断智能体。加上 `--quiet-loops` 可关闭终端预警。
4. **费用预测**。分别填写普通输入、缓存读取、缓存写入、输出每百万词元的美元单价。至少三条有效记录后，按中位数乘以预计次数，给出 P10 和 P90 情景。请先筛选同类任务与模型。示例价格不代表官方报价，结果不含订阅、工具附加费和阶梯计价。
5. **GitHub Actions**。在生成会话文件后，使用下方步骤自动写入工作流摘要。即使检查未通过，也能看到触发原因。公开工作流的汇总指标可被其他人看到，只传入适合公开分析的记录。

```yaml
- uses: timesoverr/spanwake@v0.4.0
  with:
    trace: candidate.json
    baseline: baseline.json
    fail-loops: 'true'
    fail-regression: 'true'
```

解压工具包即可运行下面的模拟示例。SQLite 命令推荐用 Node.js 24。第一条命令用示例价格估算把同一次运行重复 30 次的费用，后续命令演示保存、查询和导出。导出后在网页的“本地历史 → 导入备份”中选择文件。

```sh
node cli.mjs examples/loop.json --rates 2,0.5,2.5,8 --runs 30 --markdown
node history.mjs add examples/loop.json --task review --db demo.sqlite
node history.mjs report --db demo.sqlite
node history.mjs export spanwake-history.json --db demo.sqlite
```

浏览器数据库与 SQLite 独立保存，默认不会同步。临时实时地址、离线文件和网页版的浏览器存储可能不同，请在关闭临时页面前导出。省略 `--db` 时，SQLite 使用个人目录下的 `.spanwake/history.sqlite`。两种数据库都只保存汇总，最多 10,000 条。相同备份重复导入时按记录编号去重。重新采集或再次导入原始文件会被当成新的观测。

## 智能体诊断

[**打开诊断页面**](https://timesoverr.github.io/spanwake/#diagnose) · [下载采集工具包](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip) · [规则及边界](docs/diagnostics.md)

先试模拟记录。点击 **#7**，查看 MCP 和 Shell 为什么连续执行了三轮。后两轮调用共耗时 **4.26 秒**，整场出现 **28 KiB 重复输出**。这些数字可以帮助你定位问题，实际节省的时间和费用需要在修改后重新测量。

![诊断页展示三轮重复调用、文本重合、缓存和优化建议](docs/diagnostics-zh.png)

- **循环检测**会检查单轮内连续重复至少三次、每组一至六步的串行调用。参数相同且重复失败或返回相同文本时会提醒检查。正常轮询也可能重复，可点击事件编号核对。
- **上下文分析**会区分完整副本和跨结果重复的长行，按 UTF-8 字节数统计。配合缓存读取占比、MCP 工具的 P50、P95 和失败记录，给出缩小读取范围、限制重试、优化缓存等建议。
- **会话对比**可导入两次同任务记录，对齐工具类型并检查性能回归。默认增幅阈值为 20%，另有最小变化量。模型对比会按客户端和模型家族展示中位数与有效样本数，也可以手动分组。内置示例与导入记录分开。
- **本地报告**支持 Markdown 和 JSON。建议由本地规则生成，不会改动客户端或再次调用模型。旧版脱敏记录可能缺少请求和输出分组，可以在本机重新导入原始事件流。

解压工具包，在目录中使用 Node.js 20+ 执行以下命令即可复现模拟对比。第二条可放入 CI，检查循环、重复字节和回归。

```sh
node cli.mjs examples/loop.json --baseline examples/compact-agent.json --markdown
node cli.mjs examples/compact-agent.json --baseline examples/loop.json --fail-loops --max-repeat-bytes 1024 --fail-regression
```

## 接入 Codex 与 Claude Code

[打开智能体面板](https://timesoverr.github.io/spanwake/#agents) · [下载采集工具包](https://github.com/timesoverr/spanwake/releases/latest/download/spanwake-kit.zip) · [详细接入说明](docs/agents.md)

网页中可以直接拖入一份 Codex 的 `exec --json` 或 Claude Code 的 `-p --verbose --output-format stream-json` 输出文件。网页不扫描历史对话，也不能直接控制你的客户端。没有采集时间的文件只显示先后顺序。

已有 Node.js 20+ 且相应客户端可正常使用时，解压采集包，在工具包目录打开终端，按需执行一条命令。客户端按账户正常消耗用量。

```sh
echo "Reply OK" | node capture.mjs codex --run --live --html run-codex.html
echo "Reply OK" | node capture.mjs claude --run --live --html run-claude.html
```

运行时打开终端显示的本机地址，结束后双击生成的 HTML 回放。请为每次运行使用新文件名。直接启动使用 Codex 只读沙箱或 Claude Code 的 Read 工具。已有工作流可将原始 CLI 的 JSONL 输出管道接入采集器。计时是事件到达采集器的间隔，缓冲会影响数值。没有明确依赖的会话不能直接用于下方的提速预测。

工具包生成的报告只保留事件类型、脱敏工具类别、相对时间、用量和错误标记等元数据。客户端仍会按自己的配置处理输入，原始 JSONL 也可能含有敏感内容，请勿直接分享。导出的报告即便刷新也会保留内嵌的记录。

![模拟智能体轨迹](docs/agents-zh.png)

## 依赖分析

![并行代码审查回放](docs/zh.png)

## 第一次打开

右上角可以切换语言。在“并行代码审查”模拟案例里，试试三种改动。

| 把这些步骤的耗时减半 | 总用时减少 | 原因 |
| --- | ---: | --- |
| Tests | 0 | 其他分支仍然更慢 |
| Review | 2.5 秒 | 本来能省 3.35 秒，后来要等 Rank |
| Review 和 Rank | 3.1 秒 | 同时加速后，Tests 开始限制整体收益 |

“优化”页按收益排列单项和组合。另一个组合 Review 和 Verify 可省 3.625 秒。两项单独收益相加可能高估或低估一起优化的效果。

点击播放或拖动进度条查看执行顺序。图中连线表示明确声明的依赖。下方时间线用彩色条表示原始执行时间，绿色细条标出模拟后的起止位置。短任务会放慢回放，长任务会压缩显示。

顶部的“对比”可以比较两份运行记录，按名称和类型汇总调用次数、耗时和已报告的词元。并行任务的耗时有重叠，不能把各行直接相加当作真实总耗时。

## 使用你自己的记录

- 把一个 Spanwake JSON 文件，或带有 resourceSpans 的 OTLP JSON / JSONL 文件拖入页面。右上角也有导入按钮。文件上限 8 MiB，最多 4000 个片段。普通对话文本和任意聊天记录不属于这两种格式。
- 片段需要唯一 id、相对起点 start 和持续时间 duration，单位为毫秒。deps 数组写必须先完成的片段 ID。查看[最小示例和采集方法](README.md)或[完整样例](examples/review.json)。
- OTLP 只取叶片段，避免父子重复计时。默认不会根据嵌套关系猜测调度顺序。未声明依赖的起点固定，可在“片段详情”编辑依赖，另存为假设情景。
- 想看真实采集数据，切换到“本地语料分析”。这是 Python OpenTelemetry SDK 对本机生成文本的扫描、压缩和摘要运算实测，不含 AI 模型调用。另两条代码审查记录是模拟案例。
- 预测假设等待、重试次数和依赖不变。真实系统的队列、限流、缓存和模型输出变化都需要再次实测。

## 本地运行

下载 spanwake.html 后直接双击打开。源码方式需要 Node.js 20 或更高版本，核心和网页无需安装 npm 依赖。

```sh
node examples/demo.mjs > trace.json
node cli.mjs trace.json --json
node cli.mjs examples/review.json --max-ms 13000 --max-tokens 25000 --fail-errors
npm test
npm run build
```

在 dist 里打开 index.html 即可。命令行状态码为 0 表示通过，1 表示超过预算或词元门槛所需的数据缺失，2 表示输入或参数错误。

## 保护数据

网页在本机内存里处理文件，刷新会清空临时导入。手动保存的历史汇总会留在浏览器数据库中，直到删除或清理存储。导出替换原名称和 ID，不保留原始属性或提示词。时序、任务类型、拓扑、模型家族、重复分组、文本长度、词元数和错误标记仍可能暴露业务特征，分享前请再检查。处理敏感数据建议下载离线版，断网使用。
