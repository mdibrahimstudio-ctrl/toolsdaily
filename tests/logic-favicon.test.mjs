// Logic + UI tests for the Favicon Generator (daily tool, homepage card No. 85).
// Drives the real page code through jsdom; core functions are window.TD_favicon.
// jsdom has no canvas/Image decoding, so UI tests stub Image (512x512) and the
// canvas pipeline the same way the cropper tests do.
// NOTE on ICO byte positions: the task brief's test sketch listed the directory
// entry fields at bytes 8-9 (planes), 10-11 (bit count), 12-15 (size), 16-19
// (offset) — that is off by two: it counts the entry as if the header were 4
// bytes. The brief's own entry description (width, height, color count 0,
// reserved 0, planes, bit count, size, offset) is the standard 16-byte ICO
// entry, so with the 6-byte header the fields sit at bytes 10-11 (planes),
// 12-13 (bit count), 14-17 (size), 18-21 (offset). The data offsets
// (54 / 154 / 354) and total length (654) in the brief are correct under the
// standard layout and are verified exactly below.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/tmp/tooltests/package.json');
const requireSite = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require('jsdom');
const JSZip = requireSite(path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'assets/vendor/jszip.min.js'));

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8806/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] * 0x1000000)) >>> 0;
const eqBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// Fake PNG content the stubbed canvas produces for a given size, so the UI
// test can verify payload bytes round-trip verbatim through the ICO and ZIP.
function fakePngBytes(size) {
  return new TextEncoder().encode('FAKEPNG-' + size + 'x' + size + '-' + 'x'.repeat(size));
}

function stubFaviconEnv(win) {
  // jsdom limitation, not a page bug: the vendored JSZip bundles a
  // setImmediate polyfill that picks a postMessage scheduler (its sync test
  // cannot tell jsdom's postMessage is async), but jsdom delivers the
  // message with source === null, so the polyfill's handler ignores every
  // tick and JSZip's generateAsync never resolves. Define a working
  // setImmediate first: the polyfill then sees one already exists and
  // skips itself, and utils.delay uses this one. Real browsers are
  // unaffected (their postMessage sets source to the window).
  let immId = 0;
  const immTimers = {};
  win.setImmediate = (fn, ...args) => {
    const id = ++immId;
    immTimers[id] = win.setTimeout(() => { delete immTimers[id]; fn(...args); }, 0);
    return id;
  };
  win.clearImmediate = (id) => { if (immTimers[id]) { win.clearTimeout(immTimers[id]); delete immTimers[id]; } };
  win.__tdBlobs = {};
  let n = 0;
  win.URL.createObjectURL = (blob) => {
    const id = 'blob:td-test/' + (++n);
    win.__tdBlobs[id] = blob;
    return id;
  };
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () {
    return { drawImage: () => {}, fillRect: () => {}, fillStyle: '' };
  };
  win.HTMLCanvasElement.prototype.toBlob = function (cb) {
    cb(new win.Blob([fakePngBytes(this.width)], { type: 'image/png' }));
  };
  win.Image = class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get naturalWidth() { return 512; }
    get naturalHeight() { return 512; }
  };
}

async function loadPage(p, stub) {
  const vc = new VirtualConsole();
  let jsErrors = 0;
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (stub) stubFaviconEnv(win); },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return { dom, jsErrors };
}

const EXPECTED_FILES = ['favicon-16x16.png', 'favicon-32x32.png', 'favicon-48x48.png', 'apple-touch-icon-180x180.png'];

console.log('FAVICON STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'favicon-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Image Tools · No. 85</p>'), 'favicon: eyebrow is Image Tools · No. 85');
  ok(html.includes('<h1 class="rise rise-1">Favicon Generator</h1>'), 'favicon: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'favicon: exactly one H1');
  ok(html.includes('<title>Favicon Generator — Free Favicon Maker — ToolsDaily</title>'), 'favicon: title is the tool name + tagline');
  ok(html.match(/<title>([^<]*)<\/title>/)[1].length <= 60, 'favicon: title is 60 chars or fewer');
  const desc = html.match(/<meta name="description" content="([^"]*)">/)[1];
  ok(desc.length <= 160, `favicon: meta description is ${desc.length} chars (<= 160)`);
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/favicon-generator/">'), 'favicon: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/favicon-generator/">'), 'favicon: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'favicon: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'favicon: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'favicon: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'favicon: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'favicon: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'favicon: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'favicon: GA4 tag present');
  ok(html.includes('<script src="../assets/vendor/jszip.min.js"></script>'), 'favicon: vendored JSZip loaded');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'favicon: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Favicon Generator' && app.url === 'https://toolsdaily.vercel.app/favicon-generator/' && app.offers.price === '0', 'favicon: WebApplication schema fields correct');
    ok(app && app.description === desc, 'favicon: WebApplication description matches the meta description');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `favicon: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['image-resizer', 'image-compressor', 'image-converter', 'image-cropper', 'background-remover'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'favicon: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'favicon: More-tools nav links the 5 related image tools');
  ok(nav.indexOf('image-resizer') < nav.indexOf('image-compressor') && nav.indexOf('image-compressor') < nav.indexOf('image-converter') && nav.indexOf('image-converter') < nav.indexOf('image-cropper') && nav.indexOf('image-cropper') < nav.indexOf('background-remover'), 'favicon: More-tools nav links are in the required order');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'favicon: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'favicon: no emoji anywhere on the page');
  ok(html.includes('id="download-zip"') && html.includes('Download favicon set (.zip)'), 'favicon: ZIP download button present');
  ok(html.includes('id="download-ico"') && html.includes('Download .ico'), 'favicon: ICO download button present');
  ok(html.includes('id="dl-zip"') && html.includes('href="#"') && html.includes('download="favicon-set.zip"'), 'favicon: hidden #dl-zip anchor starts at href="#" with download="favicon-set.zip"');
  ok(html.includes('id="dl-ico"') && html.includes('download="favicon.ico"'), 'favicon: hidden #dl-ico anchor has download="favicon.ico"');
  ok(html.includes('id="file"') && html.includes('accept="image/*"'), 'favicon: file input accepts images');
  ok(html.includes('id="drop"'), 'favicon: drag-drop zone present');
  ok(html.includes('id="preview"'), 'favicon: preview container present');
  ok(html.includes("im.id = 'preview-16'"), 'favicon: 16px tab-size preview img gets id preview-16');
  ok(html.includes('id="checklist"'), 'favicon: size checklist present');
  for (const s of [16, 32, 48, 180]) {
    ok(html.includes(`data-size="${s}"`), `favicon: checklist covers ${s}px`);
  }
  ok(html.includes('id="msg"'), 'favicon: status message element present');
  ok(html.includes('never sent anywhere'), 'favicon: privacy note present');
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `favicon: related tool page ${s}/ exists`);
  }
}

console.log('FAVICON CORE');
{
  const { dom, jsErrors } = await loadPage('favicon-generator/', false);
  const w = dom.window, TD = w.TD_favicon;
  ok(jsErrors === 0, `favicon: zero JS errors on load (${jsErrors})`);
  ok(TD && Array.isArray(TD.SIZES) && JSON.stringify(TD.SIZES) === '[16,32,48,180]', 'TD_favicon.SIZES is [16, 32, 48, 180]');
  ok(TD && Array.isArray(TD.ICO_SIZES) && JSON.stringify(TD.ICO_SIZES) === '[16,32,48]', 'TD_favicon.ICO_SIZES is [16, 32, 48]');
  ok(TD && typeof TD.buildIco === 'function' && typeof TD.icoEntryCount === 'function', 'TD_favicon exposes buildIco and icoEntryCount');
  // Three-size ICO with known payloads: 100 / 200 / 300 bytes.
  const p16 = new Uint8Array(100); for (let i = 0; i < 100; i++) p16[i] = i & 0xff;
  const p32 = new Uint8Array(200).fill(0x20);
  const p48 = new Uint8Array(300).fill(0x30);
  const ico = TD.buildIco([{ size: 16, bytes: p16 }, { size: 32, bytes: p32 }, { size: 48, bytes: p48 }]);
  ok(Object.prototype.toString.call(ico) === '[object Uint8Array]', 'buildIco returns a Uint8Array');
  ok(ico.length === 654, `buildIco 3-size: total length is 654 (got ${ico.length})`);
  ok(u16(ico, 0) === 0, 'buildIco header: bytes 0-1 reserved = 0');
  ok(u16(ico, 2) === 1, 'buildIco header: bytes 2-3 type = 1 (ICO)');
  ok(u16(ico, 4) === 3, 'buildIco header: bytes 4-5 count = 3');
  // Entry 0 (bytes 6-21): width/height 16, color count 0, reserved 0,
  // planes 1 at 10-11, bit count 32 at 12-13, size 100 at 14-17, offset 54 at 18-21.
  ok(ico[6] === 16 && ico[7] === 16, 'buildIco entry 0: width 16, height 16');
  ok(ico[8] === 0 && ico[9] === 0, 'buildIco entry 0: color count 0, reserved 0');
  ok(u16(ico, 10) === 1, 'buildIco entry 0: bytes 10-11 planes = 1');
  ok(u16(ico, 12) === 32, 'buildIco entry 0: bytes 12-13 bit count = 32');
  ok(u32(ico, 14) === 100, 'buildIco entry 0: bytes 14-17 image size = 100');
  ok(u32(ico, 18) === 54, 'buildIco entry 0: bytes 18-21 image offset = 54 (6 + 3*16)');
  // Entry 1 (bytes 22-37): 32x32, size 200, offset 154.
  ok(ico[22] === 32 && ico[23] === 32, 'buildIco entry 1: width 32, height 32');
  ok(u16(ico, 26) === 1 && u16(ico, 28) === 32, 'buildIco entry 1: planes 1, bit count 32');
  ok(u32(ico, 30) === 200, 'buildIco entry 1: image size = 200');
  ok(u32(ico, 34) === 154, 'buildIco entry 1: image offset = 154 (54 + 100)');
  // Entry 2 (bytes 38-53): 48x48, size 300, offset 354.
  ok(ico[38] === 48 && ico[39] === 48, 'buildIco entry 2: width 48, height 48');
  ok(u16(ico, 42) === 1 && u16(ico, 44) === 32, 'buildIco entry 2: planes 1, bit count 32');
  ok(u32(ico, 46) === 300, 'buildIco entry 2: image size = 300');
  ok(u32(ico, 50) === 354, 'buildIco entry 2: image offset = 354 (154 + 200)');
  // Payload bytes appear verbatim at their offsets.
  ok(eqBytes(ico.slice(54, 154), p16), 'buildIco payload: 16px PNG bytes verbatim at offset 54');
  ok(eqBytes(ico.slice(154, 354), p32), 'buildIco payload: 32px PNG bytes verbatim at offset 154');
  ok(eqBytes(ico.slice(354, 654), p48), 'buildIco payload: 48px PNG bytes verbatim at offset 354');
  ok(TD.icoEntryCount(ico) === 3, 'icoEntryCount returns 3 for the 3-size ICO');
  // Single-size ICO.
  const solo = TD.buildIco([{ size: 16, bytes: new Uint8Array(7).fill(0xab) }]);
  ok(u16(solo, 4) === 1 && solo.length === 6 + 16 + 7, `buildIco single-size: count 1, total length 29 (got ${solo.length})`);
  ok(u32(solo, 18) === 22, 'buildIco single-size: image offset = 22 (6 + 16)');
  ok(TD.icoEntryCount(solo) === 1, 'icoEntryCount returns 1 for the single-size ICO');
  ok(TD.icoEntryCount(new Uint8Array(0)) === 0 && TD.icoEntryCount(null) === 0, 'icoEntryCount returns 0 for empty/null input');
  // squareCropRect: centre square of a wide / tall image.
  ok(JSON.stringify(TD.squareCropRect(512, 512)) === '{"x":0,"y":0,"width":512,"height":512}', 'squareCropRect: square image is unchanged');
  ok(JSON.stringify(TD.squareCropRect(800, 400)) === '{"x":200,"y":0,"width":400,"height":400}', 'squareCropRect: 800x400 -> centred 400x400');
  ok(JSON.stringify(TD.squareCropRect(400, 800)) === '{"x":0,"y":200,"width":400,"height":400}', 'squareCropRect: 400x800 -> centred 400x400');
  dom.window.close();
}

console.log('FAVICON ZIP (node, vendored JSZip)');
{
  const zip = new JSZip();
  for (const name of EXPECTED_FILES) {
    zip.file(name, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(name)]));
  }
  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });
  ok(zipBuf[0] === 0x50 && zipBuf[1] === 0x4b && zipBuf[2] === 0x03 && zipBuf[3] === 0x04, 'ZIP starts with PK magic bytes');
  const loaded = await JSZip.loadAsync(zipBuf);
  const names = Object.keys(loaded.files).sort();
  ok(JSON.stringify(names) === JSON.stringify([...EXPECTED_FILES].sort()), `ZIP contains exactly the 4 favicon filenames (${names.join(', ')})`);
  const out = await loaded.file('apple-touch-icon-180x180.png').async('nodebuffer');
  ok(out[0] === 0x89 && out[1] === 0x50 && out[2] === 0x4e && out[3] === 0x47, 'unzipped apple-touch-icon keeps PNG magic bytes');
}

console.log('FAVICON UI (stubbed Image + canvas)');
{
  const { dom, jsErrors } = await loadPage('favicon-generator/', true);
  const w = dom.window, d = w.document;
  const q = (s) => d.querySelector(s);
  ok(jsErrors === 0, `favicon UI: zero JS errors on load (${jsErrors})`);
  ok(typeof w.JSZip !== 'undefined', 'favicon UI: JSZip loaded from vendored script');
  ok(typeof w.TD_favicon === 'object' && typeof w.TD_favicon.buildIco === 'function', 'favicon UI: window.TD_favicon exposed');
  // Download buttons visible from page load; hidden anchors start at '#'.
  ok(q('#download-zip') && !q('#download-zip').classList.contains('hidden') && q('#download-zip').closest('.hidden') === null, 'UI load: ZIP download button visible from page load');
  ok(q('#download-ico') && !q('#download-ico').classList.contains('hidden') && q('#download-ico').closest('.hidden') === null, 'UI load: ICO download button visible from page load');
  ok(q('#dl-zip').getAttribute('href') === '#' && q('#dl-zip').getAttribute('download') === 'favicon-set.zip', 'UI load: #dl-zip starts at href="#" with download="favicon-set.zip"');
  ok(q('#dl-ico').getAttribute('href') === '#' && q('#dl-ico').getAttribute('download') === 'favicon.ico', 'UI load: #dl-ico starts at href="#" with download="favicon.ico"');
  ok(q('#preview').querySelectorAll('img').length === 0, 'UI load: no preview images before an upload');
  // Clicking either download with no image shows the hint and downloads nothing.
  q('#download-zip').click();
  await sleep(50);
  ok(q('#msg').textContent.includes('Upload an image first'), 'UI no-image: ZIP click shows "Upload an image first"');
  ok(q('#dl-zip').getAttribute('href') === '#', 'UI no-image: ZIP click downloads nothing (href stays #)');
  q('#download-ico').click();
  await sleep(50);
  ok(q('#msg').textContent.includes('Upload an image first'), 'UI no-image: ICO click shows "Upload an image first"');
  ok(q('#dl-ico').getAttribute('href') === '#', 'UI no-image: ICO click downloads nothing (href stays #)');
  // Non-image rejected.
  const input = q('#file');
  Object.defineProperty(input, 'files', { value: [{ name: 'note.txt', type: 'text/plain', size: 100 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(50);
  ok(q('#msg').className === 'msg err' && q('#msg').textContent.includes('not an image'), 'UI: non-image file is rejected with an error');
  // Real image flow (stub 512x512).
  Object.defineProperty(input, 'files', { value: [{ name: 'logo.png', type: 'image/png', size: 1234 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(300);
  const imgs = [...q('#preview').querySelectorAll('img')];
  ok(imgs.length === 4, `UI image: 4 preview images exist (got ${imgs.length})`);
  ok(imgs.map((i) => Number(i.getAttribute('width'))).join(',') === '16,32,48,180', 'UI image: previews are 16, 32, 48 and 180 px');
  const tab = q('#preview-16');
  ok(!!tab, 'UI image: tab-size preview img #preview-16 exists');
  ok(tab.getAttribute('width') === '16' && tab.style.width === '16px' && tab.style.height === '16px', 'UI image: #preview-16 renders at actual 16px');
  ok(q('#msg').className === 'msg ok', 'UI image: success message shown with class "msg ok"');
  ok(q('#file-name').textContent.includes('logo.png'), 'UI image: file name shown');
  ok([...q('#checklist').querySelectorAll('li')].every((li) => li.classList.contains('done') && li.querySelector('.st').textContent === 'Generated'), 'UI image: checklist marks all 4 sizes Generated');
  // Download .ico: blob parses as a valid 3-entry ICO with the fake PNG payloads.
  q('#download-ico').click();
  await sleep(50);
  const icoHref = q('#dl-ico').getAttribute('href');
  ok(icoHref.startsWith('blob:'), 'UI ICO: #dl-ico href becomes a blob URL');
  const icoBlob = w.__tdBlobs[icoHref];
  const icoBytes = new Uint8Array(await icoBlob.arrayBuffer());
  const exp16 = fakePngBytes(16), exp32 = fakePngBytes(32), exp48 = fakePngBytes(48);
  ok(w.TD_favicon.icoEntryCount(icoBytes) === 3, 'UI ICO: header count is 3');
  ok(u16(icoBytes, 0) === 0 && u16(icoBytes, 2) === 1, 'UI ICO: reserved 0, type 1');
  ok(icoBytes.length === 54 + exp16.length + exp32.length + exp48.length, `UI ICO: total length is 54 + payloads = ${54 + exp16.length + exp32.length + exp48.length} (got ${icoBytes.length})`);
  ok(u32(icoBytes, 18) === 54 && u32(icoBytes, 34) === 54 + exp16.length && u32(icoBytes, 50) === 54 + exp16.length + exp32.length, 'UI ICO: entry offsets are 54, 84, 130');
  ok(eqBytes(icoBytes.slice(54, 54 + exp16.length), exp16), 'UI ICO: 16px fake PNG verbatim at offset 54');
  ok(eqBytes(icoBytes.slice(54 + exp16.length, 54 + exp16.length + exp32.length), exp32), 'UI ICO: 32px fake PNG verbatim at its offset');
  ok(eqBytes(icoBytes.slice(54 + exp16.length + exp32.length), exp48), 'UI ICO: 48px fake PNG verbatim at its offset');
  ok(q('#msg').textContent === 'Downloaded favicon.ico — 16, 32 and 48 px.' && q('#msg').className === 'msg ok', 'UI ICO: success message shown with class "msg ok"');
  // Download .zip: blob is a valid ZIP with exactly the 4 expected filenames.
  q('#download-zip').click();
  await sleep(400);
  const zipHref = q('#dl-zip').getAttribute('href');
  ok(zipHref.startsWith('blob:'), 'UI ZIP: #dl-zip href becomes a blob URL');
  const zipBlob = w.__tdBlobs[zipHref];
  const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
  ok(zipBytes[0] === 0x50 && zipBytes[1] === 0x4b && zipBytes[2] === 0x03 && zipBytes[3] === 0x04, 'UI ZIP: blob starts with PK magic bytes');
  const loaded = await JSZip.loadAsync(Buffer.from(zipBytes));
  const zipNames = Object.keys(loaded.files).sort();
  ok(JSON.stringify(zipNames) === JSON.stringify([...EXPECTED_FILES].sort()), `UI ZIP: contains exactly the 4 expected filenames (${zipNames.join(', ')})`);
  let zipContentsOk = true;
  for (const size of [16, 32, 48, 180]) {
    const name = { 16: 'favicon-16x16.png', 32: 'favicon-32x32.png', 48: 'favicon-48x48.png', 180: 'apple-touch-icon-180x180.png' }[size];
    const out = new Uint8Array(await loaded.file(name).async('arraybuffer'));
    if (!eqBytes(out, fakePngBytes(size))) zipContentsOk = false;
  }
  ok(zipContentsOk, 'UI ZIP: every entry holds its size’s fake PNG bytes verbatim');
  ok(q('#msg').textContent.includes('Downloaded favicon-set.zip') && q('#msg').className === 'msg ok', 'UI ZIP: success message shown with class "msg ok"');
  dom.window.close();
}

console.log(`\nLOGIC-FAVICON TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
