"""Build first. Optional --shots writes documentation screenshots."""
import json
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root = Path(__file__).resolve().parents[1]
url = (root/'dist/index.html').as_uri()
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL') or None)
    page=browser.new_page(offline=True,locale='en-US',reduced_motion='reduce',viewport={'width':1440,'height':1100})
    page.set_default_timeout(3500)
    errors, requests=[],[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda req:requests.append(req.url) if req.url.startswith('http') else None)
    q=page.locator
    click=lambda a:q(f'[data-a="{a}"]').first.click()
    def upload(value):
        q('#file').set_input_files({'name':'input.json','mimeType':'application/json','buffer':json.dumps(value).encode()})
    def shot(n):
        if '--shots' in sys.argv:
            (root/'docs').mkdir(exist_ok=True)
            page.screenshot(path=root/f'docs/{n}.png',full_page=True)
    page.goto(url)
    expect(q('#estimate')).to_contain_text('10.3 s')
    expect(q('#note')).to_contain_text('Rank')
    shot('replay')
    for width in (320,375,390,540,720,900,960,1080,1280,1440):
        page.set_viewport_size({'width':width,'height':1040})
        page.wait_for_function("()=>document.querySelector('.stage').clientWidth<=document.querySelector('canvas').clientWidth+1")
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        if width==390:shot('mobile')
    click('s3')
    expect(q('#estimate')).to_contain_text('No gain')
    click('best')
    expect(q('#detail')).to_contain_text('Review')
    q('#cut').fill('25')
    expect(q('#estimate')).to_contain_text('11.13 s')
    click('group')
    expect(q('#change')).to_contain_text('2 × Model')
    click('play')
    page.wait_for_function("()=>document.querySelector('#seek').valueAsNumber<990")
    click('play')
    q('#seek').fill('500')
    expect(q('#clock')).to_contain_text('6.4 s')
    click('critical')
    expect(q('.spanrow')).to_have_count(5)
    q('#search').fill('Rev')
    expect(q('.spanrow')).to_have_count(1)
    click('impact')
    expect(q('table').first).to_contain_text('Review')
    expect(q('table').first).to_contain_text('+600 ms')
    expect(q('table').first).to_contain_text('−750 ms')
    shot('optimize')
    click('inspect5')
    expect(q('#note')).to_contain_text('Rank')
    click('compare')
    expect(q('table')).to_contain_text('−3.55 s')
    click('pickB')
    click('r2')
    expect(q('table')).to_contain_text('Compress')
    click('guide')
    expect(q('pre')).to_contain_text('Search')
    click('replay')
    click('pick')
    click('r2')
    expect(q('#nodes .node')).to_have_count(5)
    click('lang')
    expect(q('#lab')).to_contain_text('提速实验室')
    click('pick')
    click('r0')
    shot('zh')
    click('lang')
    click('s5')
    click('link')
    q('dialog input:checked').uncheck()
    click('saveLinks')
    expect(q('.subtitle')).to_contain_text('Scenario')
    upload({'spans':[{'id':'secret','name':'<img src=x onerror=alert()>','start':10,'duration':42,'prompt':'secret'}]})
    expect(q('#detail')).to_contain_text('<img')
    expect(q('img')).to_have_count(0)
    with page.expect_download() as down:
        click('export')
    path=Path(tmp)/'timing.json'
    down.value.save_as(path)
    text=path.read_text()
    assert 'secret' not in text and '<img' not in text
    upload(json.loads(text))
    expect(q('.choose')).to_contain_text('Timing snapshot')
    upload(json.loads((root/'examples/measured.json').read_text()))
    expect(q('.choose')).to_contain_text('Local corpus audit')
    upload({'spans':[{'id':str(i),'name':'op'+str(i),'start':i,'duration':1,'deps':[str(i-1)] if i else []} for i in range(4000)]})
    expect(q('#rows .spanrow')).to_have_count(100)
    q('#search').fill('op3999')
    q('.spanrow').first.click()
    expect(q('#detail')).to_contain_text('op3999')
    upload({'spans':[]})
    expect(q('#notice')).to_contain_text('Import failed')
    assert not errors,errors
    assert not requests,requests
    print('PASS',browser.version,'10 widths | playback | simulation | comparison | scenario | OTLP | 4000 spans | 0 HTTP requests')
    browser.close()
