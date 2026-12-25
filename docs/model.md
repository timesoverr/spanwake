# What changes when one operation gets faster?

A span has observed start s, duration d and finish f. Predecessors P are explicit finish-to-start constraints. At every join keep the residual delay w fixed. For an empty predecessor set the maximum finish is zero.

```text
w[i]  = s[i] − max(f[p] for p in P[i])
f'[i] = max(f'[p] for p in P[i]) + w[i] + d'[i]
T'    = max(f') + tail
gain  = T − T'
```

This preserves the original run at zero reduction. Parallel work is only counted when it changes the final finish time. An operation with no links keeps its original start. A changed operation cannot make its successors start before their other requirements finish. Tail time is fixed overhead after the final leaf. Tiny negative residuals within the floating point tolerance are clamped to zero.

## Criticality and paired interventions

The reverse pass computes each latest allowed finish as the minimum of the observed last leaf finish and each child's latest start minus the child's wait. Slack is latest finish minus observed finish. Multiple zero-slack paths can coexist. If two equally long branches join, shortening either alone might save nothing.

The pair search evaluates all pairs containing at least one zero-slack span. Two off-critical spans cannot improve the makespan because an unaffected longest path remains. The signed interaction is the joint gain minus the sum of two independent gains. Positive means that joint work unlocked additional savings. Negative means the isolated gains overlapped. For one target every path either contains it once or misses it. Its gain therefore saturates when an unchanged path ties for the finish.

Graph construction and a single reschedule are O(V + E). Coverage uses a sorted interval union, peak uses a sweep with endings before starts. Zero-duration events consume no parallel capacity. Ranking k critical spans costs O(k(V + E)). The pair scan is bounded to 96 spans and takes O(kV(V + E)) worst case. A test checks 250 seeded graphs against independent enumeration of all paths, once per target. This validates the schedule model, not the accuracy of assumptions for a production trace.

## Interchange

- One native object has a name, optional nonnegative tail and an array named spans. Each span needs unique string id, start and duration in relative ms. Supply name and an optional kind from agent, model, retrieval, tool, task. Optional fields include deps (string array), input and output (integer token counts), error (boolean). An explicit empty deps means a root. Omission means unknown dependencies.
- OTLP inputs can be a single JSON export, a JSON array of exports or one complete export per line. Each resourceSpans / scopeSpans / spans record requires traceId, spanId, decimal string startTimeUnixNano and endTimeUnixNano. Normalize absolute nanoseconds as integers before converting offsets to floating point ms. IDs are matched literally. A missing external parent doesn't create an invented span.
- All spans referenced as parents are excluded from the simulated leaves and from token/error totals. Root envelope boundaries preserve leading and trailing time. Uninstrumented work inside a parent may therefore be unaccounted for. Add explicit leaves when parent work matters. Duplicate IDs, cycles and impossible dependencies reject the file. Avoid overlapping exports of the same spans.
- The adapter recognizes gen_ai.operation.name, gen_ai.tool.name, gen_ai.request.model, gen_ai.usage.input_tokens and gen_ai.usage.output_tokens. Status code 2 marks an error. Phase dependencies use the project-specific spanwake.depends_on string array of **leaf** span IDs, in the same trace. Generic links and timestamps alone are insufficient to establish causality.
- At most 4000 spans per file, 16000 links per run. The browser holds at most 300 runs / 16000 spans including samples. For large graphs it shows the selected node with up to five adjacent links on either side. The timeline remains searchable. Imports accept JSON text, not binary protobuf, live collectors or vendor chat archives.
- Group comparisons match normalized names truncated to 110 characters plus kind. Names that collapse after truncation or repeated calls merge into the same group. Token sums only reflect populated fields. The optional token gate rejects missing usage on model spans and runs with no usage.

Read the [OTLP specification](https://opentelemetry.io/docs/specs/otlp/) and [OpenTelemetry GenAI definitions](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/model/gen-ai/spans.yaml) for upstream field semantics. This adapter implements a subset for local replay.
