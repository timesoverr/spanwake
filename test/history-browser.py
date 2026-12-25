"""Synthetic records, isolated browser storage and a real recording pipe."""
from pathlib import Path
import os, json, subprocess, sys
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = (root / 'dist/index.html').as_uri() + '#history'
marker = 'HISTORY_PRIVATE_TEST_MARKER'
events = [{'type': 'turn.started'}]
for i in range(4):
    item = {'id': str(i), 'type': 'command_execution'}
    events += [{'type': 'item.started', 'item': dict(item,command=marker)},
               {'type': 'item.completed', 'item': dict(item,aggregated_output=marker)}]
end = {'type':'turn.completed','usage':dict(input_tokens=400, cached_input_tokens=50, output_tokens=100)}
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL') or None)
    page = b.new_page(locale='en-US',viewport={'width':1440,'height':980})
    q = page.locator
    page.set_default_timeout(6000)
    errors, requests = [], []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('request',lambda r: requests.append(r.url) if r.url.startswith('http') else None)
    page.context.set_offline(True)
    page.on('dialog',lambda dialog:dialog.accept())
    def click(key):
        q(f'[data-a="{key}"]').first.click()
    def widths():
        for width in [320,360,381,390,430,540,720,734,810,836,920,960,1081,1231,1440]:
            page.set_viewport_size({'width':width,'height':980})
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
            assert page.evaluate("""() => {
                const a=document.querySelector('nav button:last-child').getBoundingClientRect()
                const b=document.querySelector('.tools button').getBoundingClientRect()
                return a.top >= b.bottom || a.right <= b.left+1
            }"""),width
    page.goto(url)
    expect(q('#hPlot circle')).to_have_count(14)
    for lang in ['en','zh']:
        widths()
        if '--shots' in sys.argv:
            page.screenshot(path=root/('docs/history' + ('-zh' if lang=='zh' else '')+'.png'),full_page=True)
        click('lang')
    q('#histTask').select_option('debug')
    expect(q('#hBreak tbody tr')).to_have_count(1)
    q('#histDays').select_option('7')
    expect(q('#hPlot circle')).to_have_count(7)
    q('#histMetric').select_option('costs')
    before = q('#hEstimate').inner_text()
    q('#histRate3').fill('30')
    assert before != q('#hEstimate').inner_text()
    click('hist-local')
    expect(q('[data-a="hist-save"]')).to_have_count(0)
    for i,kind in enumerate(['review','docs','tests']):
        q('#file').set_input_files({'name':'synthetic.json','mimeType':'application/json',
            'buffer':json.dumps(events+[end]).encode()})
        save = q('[data-a="hist-save"]')
        expect(save).to_be_visible()
        q('#histCategory').select_option(kind)
        q('#histDay').fill('2026-05-0'+str(i+1))
        save.click()
        expect(q('#hRows tbody tr')).to_have_count(i+1)
        expect(save).to_have_count(0)
    widths()
    assert not requests, requests
    page.reload()
    expect(q('#hRows tbody tr')).to_have_count(3)
    expect(q('#histRate0')).to_have_value('')
    for i,value in enumerate(['2','0.5','2.5','8']):
        q('#histRate'+str(i)).fill(value)
    expect(q('#hEstimate')).to_contain_text('$0.01525')
    q('#histRuns').fill('20')
    expect(q('#hEstimate')).to_contain_text('$0.0305')
    with page.expect_download() as d:
        click('export')
    raw = d.value.path().read_text(encoding='utf-8')
    assert marker not in raw and 'events' not in raw and 'command' not in raw
    assert len(json.loads(raw)['rows'])==3
    click('hist-clear')
    expect(q('#hRows tbody tr')).to_have_count(0)
    for _ in range(2):
        q('#histFile').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':raw.encode()})
        expect(q('#hRows tbody tr')).to_have_count(3)
    q('#hRows tbody button').first.click()
    expect(q('#hRows tbody tr')).to_have_count(2)
    page.reload()
    expect(q('#hRows tbody tr')).to_have_count(2)
    assert not errors,errors
    page.context.set_offline(False)
    proc = subprocess.Popen(['node','capture.mjs','codex','--live'],stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',cwd=root)
    try:
        address=proc.stderr.readline().strip().split(' ')[-1]
        assert address.startswith('http://127.0.0.1:')
        page.goto(address)
        def feed(data):
            proc.stdin.write(''.join(json.dumps(x)+'\n' for x in data))
            proc.stdin.flush()
        feed(events[:5])
        expect(q('#liveWarning')).to_be_hidden()
        feed(events[5:7])
        expect(q('#liveWarning')).to_be_visible()
        expect(q('#liveWarning')).to_contain_text('3 × Shell')
        assert proc.poll() is None
        click('goWarning')
        expect(q('#eventNum')).to_contain_text('2 /')
        click('dismissWarning')
        feed(events[7:]+[end])
        proc.stdin.close()
        assert proc.wait(timeout=10)==0
        expect(q('.subtitle')).to_contain_text('Complete')
        expect(q('#liveWarning')).to_be_hidden()
        assert proc.stderr.read().count('loop warning')==1
        assert marker not in proc.stdout.read() and marker not in page.content()
        assert not errors,errors
    finally:
        if proc.poll() is None:
            proc.terminate()
    print('PASS history | 15 widths | indexedDB reload, merge, clear | pricing | warning before EOF')
    b.close()
