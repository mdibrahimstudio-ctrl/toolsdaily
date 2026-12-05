// Logic + UI tests for the Image Rotator & Flipper tool.
// Drives the real page code through jsdom; core functions are window.TD_rotate.
// jsdom has no canvas/Image decoding, so UI tests stub Image (800x600)
// and the canvas pipeline the same way the cropper tests do.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8808/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function stubRotatorEnv(win) {
  win.__calls = [];
  win.__toBlobCalls = [];
  win.URL.createObjectURL = () => 'blob:fake';
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () {
    const calls = win.__calls;
    return {
      save: () => { calls.push(['save']); },
      restore: () => { calls.push(['restore']); },
      translate: (x, y) => { calls.push(['translate', x, y]); },
      rotate: (a) => { calls.push(['rotate', a]); },
      scale: (x, y) => { calls.push(['scale', x, y]); },
      drawImage: (...a) => { calls.push(['drawImage', ...a]); },
      fillRect: () => {},
      fillStyle: '',
    };
  };
  win.HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
    win.__toBlobCalls.push({ type, quality });
    cb(new win.Blob(['x'.repeat(1500)], { type: type || 'image/png' }));
  };
  win.Image = class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get naturalWidth() { return 800; }
    get naturalHeight() { return 600; }
  };
}

async function loadPage(p, stub) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (stub) stubRotatorEnv(win); },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return dom;
}

console.log('ROTATOR STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'image-rotator-flipper', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Image Tools · No. 87</p>'), 'rotator: eyebrow is Image Tools · No. 87');
  ok(html.includes('<h1 class="rise rise-1">Image Rotator &amp; Flipper</h1>'), 'rotator: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'rotator: exactly one H1');
  ok(html.includes('<title>Image Rotator &amp; Flipper — Rotate and Flip Images Online — ToolsDaily</title>'), 'rotator: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Free image rotator and flipper: rotate any photo 90°, 180° or flip it horizontally or vertically, then download the result as PNG or JPG. Fast, private — files never leave your device.">'), 'rotator: meta description is verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/image-rotator-flipper/">'), 'rotator: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/image-rotator-flipper/">'), 'rotator: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'rotator: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'rotator: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'rotator: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'rotator: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'rotator: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'rotator: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'rotator: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'rotator: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Image Rotator & Flipper' && app.url === 'https://toolsdaily.vercel.app/image-rotator-flipper/' && app.offers.price === '0', 'rotator: WebApplication schema fields correct');
    ok(app && app.description === 'Free image rotator and flipper: rotate any photo 90°, 180° or flip it horizontally or vertically, then download the result as PNG or JPG. Fast, private — files never leave your device.', 'rotator: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `rotator: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['image-cropper', 'image-resizer', 'image-compressor', 'image-converter', 'image-synthid-remover'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'rotator: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'rotator: More-tools nav links the 5 related tools');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'rotator: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'rotator: no emoji anywhere on the page');
  // Both download buttons visible from page load, with their hidden anchors.
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download (PNG|JPG)/i.test(m[1]));
  ok(downloadButtons.length === 2, `rotator: exactly TWO visible download buttons (${downloadButtons.length})`);
  ok(html.includes('id="download-png"') && html.includes('Download PNG'), 'rotator: Download PNG button present');
  ok(html.includes('id="download-jpg"') && html.includes('Download JPG'), 'rotator: Download JPG button present');
  ok(html.includes('id="dl-png"') && html.includes('href="#"') && html.includes('download="image-rotated.png"'), 'rotator: hidden #dl-png anchor starts at href="#" with download="image-rotated.png"');
  ok(html.includes('id="dl-jpg"') && html.includes('download="image-rotated.jpg"'), 'rotator: hidden #dl-jpg anchor with download="image-rotated.jpg"');
  for (const id of ['file', 'drop', 'preview-canvas', 'state-text', 'rot-cw', 'rot-ccw', 'rot-180', 'flip-h', 'flip-v', 'reset', 'download-png', 'download-jpg', 'dl-png', 'dl-jpg', 'msg']) {
    ok(html.includes(`id="${id}"`), `rotator: element #${id} present`);
  }
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `rotator: related tool page ${s}/ exists`);
  }
}

console.log('ROTATOR CORE');
{
  const dom = await loadPage('image-rotator-flipper/', false);
  const w = dom.window, T = w.TD_rotate;
  ok(T && typeof T.outputDims === 'function' && typeof T.normalizeRotation === 'function' && typeof T.applyStep === 'function' && typeof T.describeState === 'function', 'TD_rotate exposed with outputDims, normalizeRotation, applyStep and describeState');
  // outputDims: 90/270 swap, 0/180 keep.
  ok(JSON.stringify(T.outputDims(800, 600, 90)) === '{"w":600,"h":800}', 'outputDims(800,600,90) -> {w:600,h:800}');
  ok(JSON.stringify(T.outputDims(800, 600, 180)) === '{"w":800,"h":600}', 'outputDims(800,600,180) -> {w:800,h:600}');
  ok(JSON.stringify(T.outputDims(800, 600, 270)) === '{"w":600,"h":800}', 'outputDims(800,600,270) -> {w:600,h:800}');
  ok(JSON.stringify(T.outputDims(100, 100, 90)) === '{"w":100,"h":100}', 'outputDims(100,100,90) -> {w:100,h:100}');
  ok(JSON.stringify(T.outputDims(800, 600, 0)) === '{"w":800,"h":600}', 'outputDims(800,600,0) -> unchanged');
  ok(JSON.stringify(T.outputDims(800, 600, 450)) === '{"w":600,"h":800}', 'outputDims(800,600,450) -> 450 normalizes to 90, swapped');
  ok(JSON.stringify(T.outputDims(800, 600, -90)) === '{"w":600,"h":800}', 'outputDims(800,600,-90) -> -90 normalizes to 270, swapped');
  // normalizeRotation.
  ok(T.normalizeRotation(450) === 90, 'normalizeRotation(450) -> 90');
  ok(T.normalizeRotation(-90) === 270, 'normalizeRotation(-90) -> 270');
  ok(T.normalizeRotation(720) === 0, 'normalizeRotation(720) -> 0');
  ok(T.normalizeRotation(0) === 0 && T.normalizeRotation(360) === 0 && T.normalizeRotation(180) === 180, 'normalizeRotation(0/360/180) -> 0/0/180');
  // applyStep chains.
  const start = { rotation: 0, flipH: false, flipV: false };
  let s = T.applyStep(start, 'cw');
  ok(JSON.stringify(s) === '{"rotation":90,"flipH":false,"flipV":false}', 'applyStep cw from identity -> rotation 90');
  s = T.applyStep(s, 'cw');
  ok(s.rotation === 180, 'applyStep cw again -> rotation 180');
  s = T.applyStep(s, 'ccw');
  ok(s.rotation === 90, 'applyStep ccw -> rotation 90');
  s = T.applyStep(s, 'flipH');
  ok(s.flipH === true && s.rotation === 90, 'applyStep flipH -> flipH true, rotation kept');
  s = T.applyStep(s, 'flipH');
  ok(s.flipH === false, 'applyStep flipH again -> flipH false');
  s = T.applyStep(s, '180');
  ok(s.rotation === 270, 'applyStep 180 -> rotation 270');
  s = T.applyStep(s, 'reset');
  ok(JSON.stringify(s) === '{"rotation":0,"flipH":false,"flipV":false}', 'applyStep reset -> all zero/false');
  ok(T.applyStep(start, 'cw').rotation === 90 && start.rotation === 0, 'applyStep does not mutate the input state');
  ok(T.applyStep({ rotation: 270, flipH: false, flipV: false }, 'cw').rotation === 0, 'applyStep cw wraps 270 -> 0');
  ok(T.applyStep({ rotation: 0, flipH: false, flipV: false }, 'ccw').rotation === 270, 'applyStep ccw wraps 0 -> 270');
  ok(T.applyStep({ rotation: 90, flipH: false, flipV: true }, 'flipV').flipV === false, 'applyStep flipV toggles off');
  // describeState exact strings.
  ok(T.describeState({ rotation: 0, flipH: false, flipV: false }) === 'Rotation: 0° · Flipped: none', 'describeState identity -> "Rotation: 0° · Flipped: none"');
  ok(T.describeState({ rotation: 90, flipH: true, flipV: false }) === 'Rotation: 90° · Flipped: horizontal', 'describeState 90 + flipH -> "Rotation: 90° · Flipped: horizontal"');
  ok(T.describeState({ rotation: 0, flipH: true, flipV: true }) === 'Rotation: 0° · Flipped: horizontal + vertical', 'describeState flipH+flipV -> "Rotation: 0° · Flipped: horizontal + vertical"');
  ok(T.describeState({ rotation: 180, flipH: false, flipV: true }) === 'Rotation: 180° · Flipped: vertical', 'describeState 180 + flipV -> "Rotation: 180° · Flipped: vertical"');
  ok(T.describeState({ rotation: 450, flipH: false, flipV: false }) === 'Rotation: 90° · Flipped: none', 'describeState 450 normalizes to 90° in the string');
  dom.window.close();
}

console.log('ROTATOR UI (stubbed Image + canvas)');
{
  const dom = await loadPage('image-rotator-flipper/', true);
  const w = dom.window, d = w.document;
  const q = (sel) => d.querySelector(sel);
  // Download buttons visible from page load; hint when no image yet.
  ok(q('#download-png') && !q('#download-png').classList.contains('hidden') && q('#download-png').closest('.hidden') === null, 'UI load: Download PNG button is visible from page load');
  ok(q('#download-jpg') && !q('#download-jpg').classList.contains('hidden') && q('#download-jpg').closest('.hidden') === null, 'UI load: Download JPG button is visible from page load');
  ok(q('#state-text').textContent === 'Rotation: 0° · Flipped: none', 'UI load: state text starts at identity');
  q('#download-png').click();
  ok(q('#msg').textContent === 'Upload an image first', 'UI no-image: Download PNG shows the "Upload an image first" hint');
  ok(q('#dl-png').getAttribute('href') === '#', 'UI no-image: Download PNG downloads nothing (dl-png stays #)');
  ok(w.__toBlobCalls.length === 0, 'UI no-image: toBlob never called');
  q('#download-jpg').click();
  ok(q('#msg').textContent === 'Upload an image first' && q('#dl-jpg').getAttribute('href') === '#', 'UI no-image: Download JPG shows the hint and downloads nothing');
  // Non-image rejected.
  const input = q('#file');
  Object.defineProperty(input, 'files', { value: [{ name: 'note.txt', type: 'text/plain', size: 100 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(q('#msg').className.includes('err'), 'UI: non-image file is rejected with an error');
  // Real image flow (stub 800x600).
  Object.defineProperty(input, 'files', { value: [{ name: 'photo.png', type: 'image/png', size: 5000 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(80);
  const canvas = q('#preview-canvas');
  ok(canvas.width === 800 && canvas.height === 600, 'UI: canvas is 800x600 after image loads');
  ok(q('#orig-dims').textContent === '800 × 600', 'UI: original dimensions shown');
  ok(q('#out-dims').textContent === '800 × 600', 'UI: output dimensions shown (identity)');
  ok(q('#msg').className === 'msg ok', 'UI: success message shown with class "msg ok"');
  // Rotate 90° CW: canvas swaps, ctx.rotate called with PI/2.
  w.__calls = [];
  q('#rot-cw').click();
  ok(canvas.width === 600 && canvas.height === 800, 'UI: Rotate 90° CW sets canvas to 600x800');
  const rotCall = w.__calls.find((c) => c[0] === 'rotate');
  ok(rotCall && rotCall[1] === Math.PI / 2, 'UI: Rotate 90° CW calls ctx.rotate(Math.PI/2)');
  ok(w.__calls.some((c) => c[0] === 'translate' && c[1] === 300 && c[2] === 400), 'UI: Rotate 90° CW translates to the swapped canvas centre (300, 400)');
  ok(q('#state-text').textContent === 'Rotation: 90° · Flipped: none', 'UI: state text shows Rotation: 90° after CW');
  ok(q('#out-dims').textContent === '600 × 800', 'UI: output dimensions update to 600 × 800');
  // Rotate again -> 180°, canvas back to 800x600.
  q('#rot-cw').click();
  ok(canvas.width === 800 && canvas.height === 600, 'UI: second CW rotation returns canvas to 800x600');
  ok(q('#state-text').textContent === 'Rotation: 180° · Flipped: none', 'UI: state text shows Rotation: 180°');
  // Counter-clockwise -> back to 90°.
  q('#rot-ccw').click();
  ok(q('#state-text').textContent === 'Rotation: 90° · Flipped: none', 'UI: CCW returns state to Rotation: 90°');
  // Flip horizontal calls ctx.scale(-1, 1).
  w.__calls = [];
  q('#flip-h').click();
  ok(w.__calls.some((c) => c[0] === 'scale' && c[1] === -1 && c[2] === 1), 'UI: Flip horizontal calls ctx.scale(-1, 1)');
  ok(q('#state-text').textContent === 'Rotation: 90° · Flipped: horizontal', 'UI: state text shows horizontal flip');
  // Flip vertical.
  w.__calls = [];
  q('#flip-v').click();
  ok(w.__calls.some((c) => c[0] === 'scale' && c[1] === -1 && c[2] === -1), 'UI: Flip vertical with flipH on calls ctx.scale(-1, -1)');
  ok(q('#state-text').textContent === 'Rotation: 90° · Flipped: horizontal + vertical', 'UI: state text shows both flips');
  // Reset.
  q('#reset').click();
  ok(canvas.width === 800 && canvas.height === 600, 'UI: Reset returns canvas to 800x600');
  ok(q('#state-text').textContent === 'Rotation: 0° · Flipped: none', 'UI: Reset returns state text to identity');
  ok(q('#msg').className === 'msg ok', 'UI: Reset shows a success message');
  // Download PNG after a rotation: toBlob image/png, dl-png set.
  q('#rot-cw').click();
  w.__toBlobCalls = [];
  q('#download-png').click();
  ok(w.__toBlobCalls.length === 1 && w.__toBlobCalls[0].type === 'image/png', 'UI: Download PNG calls toBlob with image/png');
  ok(q('#dl-png').getAttribute('href') === 'blob:fake' && q('#dl-png').getAttribute('download') === 'image-rotated.png', 'UI: Download PNG sets dl-png href + image-rotated.png name');
  ok(q('#msg').textContent === 'Downloaded image-rotated.png.' && q('#msg').className === 'msg ok', 'UI: Download PNG success message shown with class "msg ok"');
  // Download JPG: image/jpeg at quality 0.92.
  w.__toBlobCalls = [];
  q('#download-jpg').click();
  ok(w.__toBlobCalls.length === 1 && w.__toBlobCalls[0].type === 'image/jpeg' && w.__toBlobCalls[0].quality === 0.92, 'UI: Download JPG calls toBlob with image/jpeg at quality 0.92');
  ok(q('#dl-jpg').getAttribute('href') === 'blob:fake' && q('#dl-jpg').getAttribute('download') === 'image-rotated.jpg', 'UI: Download JPG sets dl-jpg href + image-rotated.jpg name');
  ok(q('#msg').textContent === 'Downloaded image-rotated.jpg.' && q('#msg').className === 'msg ok', 'UI: Download JPG success message shown with class "msg ok"');
  dom.window.close();
}

console.log(`\nLOGIC-ROTATOR TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
