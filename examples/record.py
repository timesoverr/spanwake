"""A real measured fan-out/join trace. Uses only the bundled public corpus below."""
import asyncio
import json
import sys
import zlib
import hashlib
import re
from pathlib import Path
from google.protobuf.json_format import MessageToDict
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.exporter.otlp.proto.common.trace_encoder import encode_spans

sink = InMemorySpanExporter()
provider = TracerProvider(resource=Resource({"service.name": "spanwake-lab"}))
provider.add_span_processor(SimpleSpanProcessor(sink))
tracer = provider.get_tracer("demo")
words = ["index","branch","time","wait","slack","model","test","trace","async","queue"]
corpus = "\n".join(f"{i} {words[i%10]} {words[i%7]}" for i in range(240000))

async def measure(name, work, parents=()):
    with tracer.start_as_current_span(name) as span:
        span.set_attribute("gen_ai.operation.name","execute_tool")
        span.set_attribute("gen_ai.tool.name",name)
        span.set_attribute("spanwake.depends_on",list(parents))
        result = await asyncio.to_thread(work)
        return f"{span.get_span_context().span_id:016x}", result

async def main():
    with tracer.start_as_current_span("Local corpus audit"):
        key, data = await measure("Encode",corpus.encode)
        branches = await asyncio.gather(
            measure("Scan index",lambda: len(re.findall(rb"branch|slack", data)),[key]),
            measure("Compress",lambda: len(zlib.compress(data,4)),[key]),
            measure("Digest",lambda: hashlib.sha256(data).hexdigest(),[key]))
        await measure("Report",lambda: json.dumps([r[1] for r in branches]),[r[0] for r in branches])

asyncio.run(main())
# The standard protobuf JSON serializer emits base64 bytes. OTLP JSON uses hex IDs.
import base64
doc = MessageToDict(encode_spans(sink.get_finished_spans()))
for resource in doc["resourceSpans"]:
    for scope in resource["scopeSpans"]:
        for span in scope["spans"]:
            for key in ("spanId","parentSpanId","traceId"):
                if key in span:
                    span[key]=base64.b64decode(span[key]).hex()
            # OTLP JSON encodes enum values as integers.
            span["kind"] = 1
            if span.get("status")=={}:
                span.pop("status")
Path(sys.argv[1] if len(sys.argv)>1 else "local-trace.json").write_text(json.dumps(doc,indent=2)+"\n", encoding="utf8")
