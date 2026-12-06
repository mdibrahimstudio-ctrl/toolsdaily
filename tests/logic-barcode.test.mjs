// Logic + UI tests for the Barcode Generator (daily tool, homepage card No. 101).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_barcode) with a stub DOM + stubbed JsBarcode, the page markup is
// checked statically, and the real page is driven through jsdom over a local
// server (started by this test on port 8813) with the canvas/Image pipeline
// stubbed the way the favicon tests do it (jsdom has no canvas/Image).
// Run: cd ~/workspace/tools-site && node tests/logic-barcode.test.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const PORT = 8813;
const BASE = process.env.TD_BASE || `http://127.0.0.1:${PORT}/`;
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// ---- Local static server for the jsdom section (killed at the end) ----
let server = null;
// Server probe via node:http — NOT undici fetch(): fetch() against
// `python3 -m http.server` intermittently crashes the whole process with
// undici's `assert(!this.paused)` in Parser.finish (socket-end race;
// reproduced in the sibling invoice test, 1-in-6 runs, no TOTAL line).
// node:http handles the server's `Connection: close` cleanly.
function isUp(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); res.on('end', () => resolve(true)); });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}
async function ensureServer() {
  if (await isUp(BASE + 'barcode-generator/')) return;
  server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: SITE, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    if (await isUp(BASE + 'barcode-generator/')) return;
  }
  throw new Error('local http server did not come up on port ' + PORT);
}

const html = fs.readFileSync(path.join(SITE, 'barcode-generator', 'index.html'), 'utf8');

console.log('BARCODE STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/barcode-generator/">'), 'barcode: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'barcode: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'barcode: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/barcode-generator/">'), 'barcode: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'barcode: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'barcode: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'barcode: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'barcode: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'barcode: skip link present');
  ok(html.includes('id="theme-toggle"'), 'barcode: theme toggle present');
  ok(html.includes('<script src="../assets/vendor/jsbarcode.all.min.js"></script>'), 'barcode: vendored JsBarcode loaded');
  ok(fs.existsSync(path.join(SITE, 'assets/vendor/jsbarcode.all.min.js')), 'barcode: vendored JsBarcode file exists');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'barcode: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Barcode Generator' && app.url === 'https://toolsdaily.vercel.app/barcode-generator/' && app.offers.price === '0', 'barcode: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `barcode: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'barcode: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Generators · No. 101</p>'), 'barcode: eyebrow is Generators · No. 101');
  ok((html.match(/<h1/g) || []).length === 1, 'barcode: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Barcode Generator</h1>'), 'barcode: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'barcode: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'barcode: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['qr-generator', 'qr-reader', 'favicon-generator', 'password-generator', 'uuid-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'barcode: More-tools nav links exactly its 5 related tools');
  // Exactly ONE visible download button (id="download") + hidden <a id="dl">.
  const downloadButtons = [...html.matchAll(/<button[^>]*\bid="download"[^>]*>/g)];
  ok(downloadButtons.length === 1, 'barcode: exactly ONE button with id="download"');
  ok(!downloadButtons[0][0].includes('hidden') && !downloadButtons[0][0].includes('disabled'), 'barcode: download button is visible and enabled from page load');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="barcode.png"'), 'barcode: hidden #dl anchor starts at href="#" with download="barcode.png"');
  ok((html.match(/<button[^>]*>Download PNG<\/button>/g) || []).length === 1, 'barcode: only one visible "Download PNG" button label on the page');
  const requiredIds = ['input', 'format', 'width', 'height', 'generate', 'download', 'dl', 'msg', 'preview', 'barcode', 'format-note'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `barcode: element #${id} exists`);
  }
  ok(html.includes('<svg id="barcode"'), 'barcode: preview is an inline <svg id="barcode">');
  ok(html.includes('value="CODE128"') && html.includes('value="CODE39"'), 'barcode: format select offers CODE128 and CODE39');
  ok(html.includes('value="CODE128" selected'), 'barcode: CODE128 is the default format');
  ok(html.includes('lowercase letters are converted to capitals automatically'), 'barcode: page notes CODE39 auto-uppercases lowercase input');
}

// ---- Load the real page script in a vm with a stub DOM + stubbed JsBarcode ----
function makeEl(id, cls) {
  const el = {
    id, value: '', textContent: '', className: cls || '', _listeners: {},
    _classes: new Set((cls || '').split(/\s+/).filter(Boolean)), _attrs: {},
    firstChild: null, children: [],
    classList: {
      add(c) { el._classes.add(c); },
      remove(c) { el._classes.delete(c); },
      contains(c) { return el._classes.has(c); },
      toggle(c, force) { if (force === undefined) { el._classes.has(c) ? el._classes.delete(c) : el._classes.add(c); } else if (force) { el._classes.add(c); } else { el._classes.delete(c); } },
    },
    addEventListener(ev, fn) { (el._listeners[ev] = el._listeners[ev] || []).push(fn); },
    click() { (el._listeners.click || []).forEach((fn) => fn.call(el)); },
    setAttribute(k, v) { el._attrs[k] = String(v); },
    getAttribute(k) { return k in el._attrs ? el._attrs[k] : null; },
    removeAttribute(k) { delete el._attrs[k]; },
    removeChild() { el.firstChild = null; },
  };
  return el;
}
const els = {};
for (const m of html.matchAll(/<([a-zA-Z0-9]+)[^>]*\sid="([^"]+)"[^>]*>/g)) {
  const tag = m[1], id = m[2];
  const clsMatch = m[0].match(/class="([^"]*)"/);
  els[id] = makeEl(id, clsMatch ? clsMatch[1] : '');
}
els.input.value = 'HELLO123';
els.format.value = 'CODE128';
els.width.value = '2';
els.height.value = '80';
els.dl.setAttribute('href', '#');

const jsBarcodeCalls = [];
const sandbox = {
  window: {},
  document: {
    getElementById(id) { return els[id] || null; },
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 0, height: 0,
          getContext() { return { fillRect() {}, drawImage() {}, fillStyle: '' }; },
          toDataURL() { return 'data:image/png;base64,FAKEPNG'; },
        };
      }
      return makeEl(tag + '-created', '');
    },
  },
  JsBarcode(sel, value, opts) { jsBarcodeCalls.push({ sel, value, opts }); },
  XMLSerializer: class { serializeToString() { return '<svg></svg>'; } },
  Blob: class { constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; } },
  URL: { createObjectURL() { return 'blob:td-test/1'; }, revokeObjectURL() {} },
  Image: class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get width() { return 300; }
    get height() { return 100; }
  },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_barcode'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'barcode: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_barcode;

console.log('BARCODE CORE');
{
  ok(TD && typeof TD.validate === 'function' && typeof TD.normalise === 'function', 'TD_barcode exposed with validate and normalise');

  // Hand-verified validation samples from the brief.
  let r = TD.validate('HELLO123', 'CODE39');
  ok(r.ok === true && r.value === 'HELLO123', 'validate: "HELLO123" CODE39 ok');
  r = TD.validate('hello123', 'CODE39');
  ok(r.ok === true && r.value === 'HELLO123', 'validate: "hello123" CODE39 normalised to "HELLO123"');
  r = TD.validate('Hello, World!', 'CODE39');
  ok(r.ok === false && typeof r.error === 'string' && r.error.length > 0, 'validate: "Hello, World!" CODE39 errors (comma and ! not allowed)');
  r = TD.validate('https://example.com', 'CODE128');
  ok(r.ok === true && r.value === 'https://example.com', 'validate: "https://example.com" CODE128 ok');
  r = TD.validate('', 'CODE128');
  ok(r.ok === false && /Enter some text/.test(r.error), 'validate: empty input errors');
  r = TD.validate('x'.repeat(81), 'CODE128');
  ok(r.ok === false && /80/.test(r.error), 'validate: 81-char input errors (over 80)');
  r = TD.validate('café', 'CODE128');
  ok(r.ok === false, 'validate: "café" CODE128 errors (non-ASCII)');
  ok(TD.normalise('hello123', 'CODE39') === 'HELLO123', 'normalise: CODE39 uppercases');
  ok(TD.normalise('Hello, World!', 'CODE128') === 'Hello, World!', 'normalise: CODE128 keeps case and punctuation');

  // Boundary + charset edges.
  ok(TD.validate('x'.repeat(80), 'CODE128').ok === true, 'validate: exactly 80 chars ok');
  ok(TD.validate('ABC-123 $5.00 / A+B% C', 'CODE39').ok === true, 'validate: CODE39 full allowed set ok');
  ok(TD.validate('abc', 'CODE39').ok === true && TD.validate('abc', 'CODE39').value === 'ABC', 'validate: lowercase-only CODE39 normalises to ABC');
  ok(TD.validate('HELLO!', 'CODE39').ok === false, 'validate: "!" rejected for CODE39');
  ok(TD.validate('HELLO!', 'CODE128').ok === true, 'validate: "!" accepted for CODE128');
  ok(TD.validate('~', 'CODE128').ok === true, 'validate: "~" (char 126) accepted for CODE128');
  ok(TD.validate(' ', 'CODE128').ok === true, 'validate: single space is valid CODE128 (char 32)');
  ok(TD.validate('DEL\x7f', 'CODE128').ok === false, 'validate: DEL char (127) rejected for CODE128');
  ok(TD.validate('  ', 'CODE39').ok === true, 'validate: spaces are valid CODE39 characters');
}

console.log('BARCODE UI (vm stub DOM)');
{
  const fire = (id, ev) => { (els[id]._listeners[ev] || []).forEach((fn) => fn.call(els[id])); };
  // Page load generated the default "HELLO123" barcode via the stubbed JsBarcode.
  ok(jsBarcodeCalls.length === 1 && jsBarcodeCalls[0].value === 'HELLO123' && jsBarcodeCalls[0].opts.format === 'CODE128', 'UI vm: page load generates HELLO123 as CODE128');
  ok(jsBarcodeCalls[0].opts.width === 2 && jsBarcodeCalls[0].opts.height === 80, 'UI vm: default bar width 2 and height 80 passed to JsBarcode');
  // Live-generate on input: switch to CODE39 and type lowercase.
  els.format.value = 'CODE39';
  els.input.value = 'hello123';
  fire('input', 'input');
  ok(jsBarcodeCalls.length === 2 && jsBarcodeCalls[1].value === 'HELLO123' && jsBarcodeCalls[1].opts.format === 'CODE39', 'UI vm: typing "hello123" in CODE39 generates normalised "HELLO123"');
  // Empty input: error, no barcode drawn.
  els.input.value = '';
  fire('input', 'input');
  ok(els.msg.textContent.includes('Enter some text') && els.msg.className === 'msg err', 'UI vm: empty input shows a clear error');
  ok(jsBarcodeCalls.length === 2, 'UI vm: empty input draws no barcode');
  // Download with no barcode: hint, nothing downloaded.
  els.download.click();
  ok(els.msg.textContent.includes('Generate a barcode first'), 'UI vm: download with no barcode shows a hint');
  ok(els.dl.getAttribute('href') === '#', 'UI vm: download with no barcode downloads nothing (href stays #)');
  // Valid input again, then download: dl.href becomes a PNG data URL.
  els.input.value = 'HELLO123';
  fire('input', 'input');
  ok(jsBarcodeCalls.length === 3, 'UI vm: valid input re-generates the barcode');
  els.download.click();
  await sleep(50);
  ok(els.dl.getAttribute('href') === 'data:image/png;base64,FAKEPNG', 'UI vm: download sets dl.href to a data:image/png URL');
}

// ---- jsdom: drive the REAL page over the local server ----
function stubBarcodeEnv(win) {
  win.URL.createObjectURL = () => 'blob:td-test/1';
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () {
    // JsBarcode measures the display-value text with canvas measureText
    // before drawing the bars; jsdom has no canvas, so stub it.
    return {
      drawImage: () => {}, fillRect: () => {}, fillStyle: '',
      measureText: (t) => ({ width: String(t).length * 8 }),
    };
  };
  win.HTMLCanvasElement.prototype.toDataURL = function () {
    // Regression guard for the 2026-12-06 live bug: JsBarcode sets the SVG
    // size as e.g. width="272px", and assigning "272px" to canvas.width
    // coerced to 0, so toDataURL() returned "data:," (an empty download).
    // The download code must parse the number off, giving a real canvas.
    win.__tdCanvasSize = { w: this.width, h: this.height };
    return 'data:image/png;base64,FAKEPNG';
  };
  win.Image = class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get naturalWidth() { return 300; }
    get naturalHeight() { return 100; }
    get width() { return 300; }
    get height() { return 100; }
  };
}

async function loadPage(p) {
  const vc = new VirtualConsole();
  let jsErrors = 0;
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { stubBarcodeEnv(win); },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(200);
  return { dom, jsErrors };
}

console.log('BARCODE UI (jsdom, real page)');
{
  await ensureServer();
  const { dom, jsErrors } = await loadPage('barcode-generator/');
  const w = dom.window, d = w.document;
  const q = (s) => d.querySelector(s);
  const setVal = (sel, value, evts) => {
    const el = q(sel);
    el.value = value;
    for (const e of (evts || ['input', 'change'])) el.dispatchEvent(new w.Event(e, { bubbles: true }));
    return el;
  };
  ok(jsErrors === 0, `barcode UI: zero JS errors on load (${jsErrors})`);
  ok(typeof w.JsBarcode === 'function', 'barcode UI: real JsBarcode loaded from the vendored script');
  ok(w.TD_barcode && typeof w.TD_barcode.validate === 'function', 'barcode UI: window.TD_barcode exposed on the real page');
  // Default load: HELLO123 / CODE128 generates an SVG with bars.
  ok(q('#barcode').querySelectorAll('rect').length > 0, `barcode UI: default load renders bars (${q('#barcode').querySelectorAll('rect').length} rects)`);
  ok(q('#barcode').textContent.includes('HELLO123'), 'barcode UI: default barcode shows its value text');
  // CODE39: typing "HELLO123" generates bars; lowercase normalises.
  setVal('#format', 'CODE39');
  setVal('#input', 'HELLO123');
  await sleep(50);
  ok(q('#barcode').querySelectorAll('rect').length > 0, 'barcode UI: "HELLO123" CODE39 generates an SVG with <rect> bars');
  ok(q('#barcode').textContent.includes('HELLO123'), 'barcode UI: CODE39 barcode shows HELLO123');
  setVal('#input', 'hello123');
  await sleep(50);
  ok(q('#barcode').querySelectorAll('rect').length > 0 && q('#barcode').textContent.includes('HELLO123'), 'barcode UI: typing "hello123" CODE39 normalises to HELLO123 in the render');
  // CODE39 rejects comma/!.
  setVal('#input', 'Hello, World!');
  await sleep(50);
  ok(q('#msg').textContent.includes('CODE39') && q('#msg').className === 'msg err', 'barcode UI: "Hello, World!" CODE39 shows a CODE39 error');
  ok(q('#barcode').querySelectorAll('rect').length === 0, 'barcode UI: invalid CODE39 input clears the barcode');
  // CODE128: URL with punctuation renders.
  setVal('#format', 'CODE128');
  setVal('#input', 'https://example.com');
  await sleep(50);
  ok(q('#barcode').querySelectorAll('rect').length > 0, 'barcode UI: "https://example.com" CODE128 generates an SVG with <rect> bars');
  ok(q('#barcode').textContent.includes('https://example.com'), 'barcode UI: CODE128 barcode shows the URL text');
  // Empty input: error, no barcode.
  setVal('#input', '');
  await sleep(50);
  ok(q('#msg').textContent.includes('Enter some text') && q('#msg').className === 'msg err', 'barcode UI: empty input shows a clear error');
  ok(q('#barcode').querySelectorAll('rect').length === 0, 'barcode UI: empty input clears the barcode');
  // Overlong input: error.
  setVal('#input', 'x'.repeat(81));
  await sleep(50);
  ok(q('#msg').textContent.includes('80') && q('#msg').className === 'msg err', 'barcode UI: 81-char input shows the 80-character error');
  // Download with no barcode: hint, nothing downloaded.
  q('#download').click();
  await sleep(50);
  ok(q('#msg').textContent.includes('Generate a barcode first'), 'barcode UI: download with no barcode shows a hint');
  ok(q('#dl').getAttribute('href') === '#', 'barcode UI: download with no barcode downloads nothing (href stays #)');
  // Valid barcode, then download: dl.href becomes a PNG data URL.
  setVal('#input', 'HELLO123');
  await sleep(50);
  ok(q('#barcode').querySelectorAll('rect').length > 0, 'barcode UI: HELLO123 re-generates before download');
  q('#download').click();
  await sleep(150);
  const href = q('#dl').getAttribute('href');
  ok(typeof href === 'string' && href.startsWith('data:image/png'), `barcode UI: download sets dl.href to a data:image/png URL (got ${String(href).slice(0, 30)}…)`);
  ok(q('#dl').getAttribute('download') === 'barcode.png', 'barcode UI: dl downloads as barcode.png');
  ok(w.__tdCanvasSize && w.__tdCanvasSize.w > 0 && w.__tdCanvasSize.h > 0, `barcode UI: PNG canvas has real dimensions (${w.__tdCanvasSize ? w.__tdCanvasSize.w + 'x' + w.__tdCanvasSize.h : 'none'})`);
  // Generate button also works.
  setVal('#format', 'CODE39');
  setVal('#input', 'ABC-123');
  q('#generate').click();
  await sleep(50);
  ok(q('#barcode').querySelectorAll('rect').length > 0 && q('#barcode').textContent.includes('ABC-123'), 'barcode UI: Generate button renders ABC-123 as CODE39');
  dom.window.close();
}

if (server) server.kill();
console.log(`\nLOGIC-BARCODE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
