// Download-guard tests for the json-formatter empty-state guard (download fix
// pass, Group D, 2026-11-14). Originally this file also covered P2 calculator
// summaries + color-converter; those were dropped on Ibrahim's ruling
// ("download only where genuinely needed") and the file now covers the
// json-formatter guard only. Drives the real page code through jsdom; Blob
// contents are captured by wrapping window.Blob before the page scripts run,
// and anchor clicks are recorded so the formatter's temporary anchor is
// observable too.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8791/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Installed via beforeParse, so the page scripts see the wrapped Blob and the
// recording anchor click from the very first line they run.
function downloadStubs(win) {
  const RealBlob = win.Blob;
  win.__blobParts = [];
  win.Blob = class extends RealBlob {
    constructor(parts, options) {
      super(parts, options);
      win.__blobParts.push(parts);
    }
  };
  win.__anchorClicks = [];
  const origClick = win.HTMLAnchorElement.prototype.click;
  win.HTMLAnchorElement.prototype.click = function () {
    win.__anchorClicks.push({ href: this.getAttribute('href'), download: this.getAttribute('download') });
    try { return origClick.call(this); } catch (e) { /* jsdom navigation is a stub; ignore */ }
  };
}

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: downloadStubs,
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  const w = dom.window;
  w.__objectUrlCalls = 0;
  w.URL.createObjectURL = () => { w.__objectUrlCalls++; return 'blob:fake'; };
  w.URL.revokeObjectURL = () => {};
  return dom;
}
function setVal(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}
function lastBlobText(w) {
  const parts = w.__blobParts[w.__blobParts.length - 1];
  return parts ? parts.map((p) => String(p)).join('') : null;
}
// Visible on page load: the element exists and neither it nor any ancestor hides it.
function visibleOnLoad(w, sel) {
  let el = w.document.querySelector(sel);
  if (!el) return false;
  while (el) {
    if (el.classList && el.classList.contains('hidden')) return false;
    el = el.parentElement;
  }
  return true;
}
function msgIs(w, text, cls) {
  const m = w.document.querySelector('#msg');
  return m && m.textContent === text && m.className === cls;
}

/* ---------------- STATIC: guard present, raw-input fallback gone ---------------- */
console.log('DOWNLOAD-P2 STATIC');
{
  const jsonHtml = fs.readFileSync(path.join(SITE, 'json-formatter', 'index.html'), 'utf8');
  ok(jsonHtml.includes("if(!out.value){ msg.textContent='Nothing to download yet — format some JSON first.'; msg.className='msg err'; return; }"), 'json-formatter: empty-state guard present');
  ok(!jsonHtml.includes('out.value||inp.value'), 'json-formatter: raw-input fallback removed');
  // The dropped P2/color tools must carry no download additions at all.
  for (const slug of ['age-calculator', 'bmi-calculator', 'date-difference-calculator', 'percentage-calculator', 'unit-converter', 'word-counter', 'color-converter']) {
    const html = fs.readFileSync(path.join(SITE, slug, 'index.html'), 'utf8');
    ok(!html.includes('id="download"') && !html.includes('id="dl"') && !html.includes('Nothing to download yet'), `${slug}: no download additions present`);
  }
}

/* ---------------- JSON FORMATTER GUARD ---------------- */
console.log('JSON FORMATTER DOWNLOAD GUARD');
{
  const dom = await loadPage('json-formatter/');
  const w = dom.window;
  ok(visibleOnLoad(w, '#dl-json'), 'json: Download .json button visible on page load');
  // On load the input is pre-filled but nothing has been formatted yet: the old
  // code would have downloaded the raw input as formatted.json.
  w.document.querySelector('#dl-json').click();
  ok(msgIs(w, 'Nothing to download yet — format some JSON first.', 'msg err'), 'json: unformatted input shows the hint');
  ok(w.__blobParts.length === 0 && w.__objectUrlCalls === 0 && w.__anchorClicks.length === 0, 'json: unformatted input downloads nothing (no raw-input fallback)');
  // No input at all: the old code would have downloaded an empty file.
  setVal(w, '#json-in', '');
  w.document.querySelector('#dl-json').click();
  ok(msgIs(w, 'Nothing to download yet — format some JSON first.', 'msg err'), 'json: empty input shows the hint');
  ok(w.__blobParts.length === 0 && w.__objectUrlCalls === 0 && w.__anchorClicks.length === 0, 'json: empty input downloads nothing (no empty file)');
  // After formatting, the formatted output downloads as formatted.json.
  setVal(w, '#json-in', '{"x":[3,2,1]}');
  w.document.querySelector('#fmt').click();
  w.document.querySelector('#dl-json').click();
  ok(w.__objectUrlCalls === 1 && w.__anchorClicks.length === 1, 'json: formatted output triggers exactly one download');
  ok(w.__anchorClicks[0].href === 'blob:fake' && w.__anchorClicks[0].download === 'formatted.json', 'json: download anchor has blob href and formatted.json name');
  ok(lastBlobText(w) === '{\n  "x": [\n    3,\n    2,\n    1\n  ]\n}', 'json: downloaded content is the formatted output, not the raw input');
  dom.window.close();
}

console.log(`\nDOWNLOAD-P2 TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
