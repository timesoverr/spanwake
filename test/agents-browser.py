"""Run after node build.mjs. Real loopback connection with simulated CLI events."""
import os, sys, json, tempfile, subprocess
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
url=(root/'dist/index.html').as_uri()
marker='SYNTHETIC_PII_XY'
seq=[
 {'type':'thread.started','thread_id':marker},
 {'type':'turn.started'},
 {'type':'item.started','item':{'type':'command_execution','command':marker,'id':'5'}},
 {'type':'item.completed','item':{'id':'5','type':'command_execution','aggregated_output':marker,'exit_code':0}},
 {'type':'turn.completed','usage':{'input_tokens':149,'output_tokens':8,'cached_input_tokens':47}}]
def line(e):
    return json.dumps(e)+'\n'
with sync_playwright() as p,tempfile.TemporaryDirectory() as d:
    b=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL') or None)
    page=b.new_page(locale='en-US',viewport={'width':1440,'height':1020})
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    q=page.locator
    click=lambda k:q(f'[data-a="{k}"]').first.click()
    page.goto(url+'#agents')
    expect(q('.choose')).to_contain_text('Codex')
    if '--shots' in sys.argv:
        page.screenshot(path=root/'docs/agents.png',full_page=True)
        click('lang')
        page.screenshot(path=root/'docs/agents-zh.png',full_page=True)
        click('lang')
    click('demo1')
    expect(q('.choose')).to_contain_text('Claude Code')
    click('eventPlay')
    page.wait_for_function("()=>document.querySelector('#eventSeek').valueAsNumber < 6")
    click('eventPlay')
    q('#eventSeek').fill('4')
    expect(q('#eventNum')).to_contain_text('5 /')
    for width in [320,375,420,650,720,740,820,850,910,960,1024,1280,1440]:
        page.set_viewport_size({'width':width,'height':950})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    q('#file').set_input_files({'name':'stream.jsonl','mimeType':'text/plain','buffer':''.join(map(line,seq)).encode()})
    expect(q('.subtitle')).to_contain_text('Order only')
    expect(q('.ring')).to_contain_text('157')
    with page.expect_download() as exp:
        click('export')
    assert marker not in exp.value.path().read_text()
    q('#file').set_input_files({'name':'session.jsonl','mimeType':'text/plain','buffer':b'{"type":"system","subtype":"init"}\n{"type":"result","is_error":false,"usage":{"input_tokens":9,"output_tokens":8}}'})
    expect(q('.choose')).to_contain_text('Claude Code')
    expect(q('.ring')).to_contain_text('17')
    html=Path(d)/'report.html'
    proc=subprocess.Popen(['node','capture.mjs','codex','--live','--html',str(html)],stdin=subprocess.PIPE,stderr=subprocess.PIPE,stdout=subprocess.PIPE,text=True,cwd=root)
    try:
        endpoint=proc.stderr.readline().strip().split(' ')[-1]
        assert endpoint.startswith('http://127.0.0.1:')
        for request,status in [(Request(endpoint,headers={'Origin':'https://example.org'}),403),(Request(endpoint+'unknown'),404)]:
            try:
                urlopen(request,timeout=3)
                raise AssertionError('unexpected success')
            except HTTPError as e:
                assert e.code==status
        page.goto(endpoint)
        expect(q('h1')).to_contain_text('Waiting')
        proc.stdin.write(''.join(map(line,seq[:3])))
        proc.stdin.flush()
        expect(q('.choose')).to_contain_text('Live')
        proc.stdin.write(''.join(map(line,seq[3:])))
        proc.stdin.close()
        assert proc.wait(timeout=10)==0
        expect(q('.ring')).to_contain_text('157')
        assert marker not in html.read_text()
        page.context.set_offline(True)
        page.goto(html.as_uri())
        expect(q('.choose')).to_contain_text('Codex')
        expect(q('.subtitle')).to_contain_text('Complete')
        expect(q('.lane[data-from]')).to_have_count(1)
        assert not errors,errors
    finally:
        if proc.poll() is None:
            proc.terminate()
    print('PASS Agents | 13 widths | 2 CLI formats | live SSE | standalone report | metadata export')
    b.close()
