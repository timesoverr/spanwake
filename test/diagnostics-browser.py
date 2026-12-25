"""Run after node build.mjs. Uses only synthetic inputs and offline browser APIs."""
import os, sys, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = (root / 'dist/index.html').as_uri() + '#diagnose'
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL') or None)
    page = browser.new_page(locale='en-US', viewport={'width': 1440, 'height': 1024})
    page.set_default_timeout(5000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') else None)
    q = page.locator
    def click(key):
        q(f'[data-a="{key}"]').first.click()
    def export(key):
        with page.expect_download() as download:
            click(key)
        return download.value.path().read_text(encoding='utf-8')
    def upload(data):
        q('#file').set_input_files({'name':'stream.jsonl','mimeType':'text/plain','buffer':data})
    page.context.set_offline(True)
    page.goto(url)
    expect(q('.dxCycle')).to_contain_text('4.26 s')
    expect(q('.dxAdvice')).to_have_count(5)
    for lang in ['en', 'zh']:
        if '--shots' in sys.argv:
            suffix = '' if lang == 'en' else '-zh'
            page.screenshot(path=root / ('docs/diagnostics' + suffix + '.png'), full_page=True)
        for tab in ['findings', 'diff', 'models']:
            click('dx-' + tab)
            for width in [320, 360, 390, 480, 720, 740, 820, 900, 961, 1024, 1100, 1240, 1440]:
                page.set_viewport_size({'width':width,'height':1024})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,lang,tab)
                assert page.evaluate("""() => {
                    const nav=document.querySelector('nav button:last-child').getBoundingClientRect()
                    const tools=document.querySelector('.tools button').getBoundingClientRect()
                    return nav.top >= tools.bottom || nav.right <= tools.left + 1
                }"""),width
        click('dx-findings')
        click('lang')
    assert json.loads(export('dxJson'))['simulation']
    assert '28672' in export('export')
    click('jump-0-7')
    expect(q('#eventNum')).to_have_text('7 / 24')
    expect(q('#events .marked')).to_contain_text('MCP')
    click('diagnose')
    click('dx-diff')
    expect(q('.dxPair')).to_contain_text('5 ↑')
    q('#dxLimit').select_option('100')
    expect(q('#dxLimit')).to_have_value('100')
    click('dxSwap')
    expect(q('#dxRun')).to_have_value('1')
    expect(q('.dxPair')).to_contain_text('0 ↑')
    marker = 'SYNTHETIC_NEVER_EGRESS'
    events = [{'type':'turn.started'}]
    for i in range(3):
        item = {'id':str(i),'type':'command_execution'}
        events += [{'type':'item.started','item':dict(item, command=marker)},
                   {'type':'item.completed','item':dict(item, aggregated_output=marker)}]
    events.append({'type':'turn.completed','usage':{'input_tokens':45,'output_tokens':5}})
    upload(json.dumps(events).encode())
    expect(q('#dxRun')).to_have_value('2')
    assert json.loads(export('dxJson'))['comparison'] is None
    assert marker not in export('export')
    click('dx-diff')
    expect(q('.dx')).to_contain_text('Import another')
    upload((root/'examples/compact-agent.json').read_bytes())
    expect(q('#dxRun')).to_have_value('3')
    click('dx-diff')
    expect(q('#dxBase')).to_have_value('2')
    expect(q('#dxBase option')).to_have_count(1)
    click('dx-models')
    q('#dxModel').select_option('Model C')
    expect(q('.dxTable')).to_contain_text('Model C')
    expect(q('.dxTable tbody tr')).to_have_count(2)
    assert marker not in page.content()
    assert not errors, errors
    assert not requests, requests
    browser.close()
print('PASS diagnostics | 13 widths x 2 languages x 3 tabs | event jump | exports | import isolation | 0 HTTP requests')
