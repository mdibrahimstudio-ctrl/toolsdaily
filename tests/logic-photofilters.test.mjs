// Logic + UI tests for the Photo Filters Editor (daily tool).
// Drives the real page code through jsdom; core functions are window.TD_filters.
// jsdom has no canvas/Image decoding, so UI tests stub Image (800x600)
// and the canvas pipeline the same way the cropper tests do.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8805/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function stubFilterEnv(win) {
  win.__ctxFilter = null;
  win.__drawn = null;
  win.__toBlob = null;
  win.URL.createObjectURL = (blob) => 'blob:fake-' + ((blob && blob.type) || 'file');
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () {
    const ctx = {
      _filter: 'none',
      fillStyle: '',
      fillRect: () => {},
      drawImage: (...a) => { win.__drawn = a; },
    };
    Object.defineProperty(ctx, 'filter', {
      get() { return this._filter; },
      set(v) { this._filter = v; win.__ctxFilter = v; },
    });
    return ctx;
  };
  win.HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
    win.__toBlob = { type: type || 'image/png', quality, w: this.width, h: this.height };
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
  let jsErrors = 0;
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
    // External-resource failures and jsdom's unimplemented navigation are
    // environment limits, not page JS errors.
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { if (stub) stubFilterEnv(win); },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return { dom, jsErrors };
}
function setVal(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}

const DEFAULT_FILTER = 'brightness(100%) contrast(100%) saturate(100%) blur(0px) grayscale(0%) sepia(0%) hue-rotate(0deg)';

console.log('PHOTOFILTERS STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'photo-filters-editor', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Image Tools · No. 84</p>'), 'photofilters: eyebrow is Image Tools · No. 84');
  ok(html.includes('<h1 class="rise rise-1">Photo Filters Editor</h1>'), 'photofilters: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'photofilters: exactly one H1');
  ok(html.includes('<title>Photo Filters Editor — Apply Brightness, Contrast &amp; More Filters to Photos — ToolsDaily</title>'), 'photofilters: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Free photo filters editor: adjust brightness, contrast, saturation, blur, grayscale, sepia and hue on any photo in your browser, preview the result live, and download it as PNG or JPG.">'), 'photofilters: meta description is verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/photo-filters-editor/">'), 'photofilters: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/photo-filters-editor/">'), 'photofilters: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'photofilters: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'photofilters: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'photofilters: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'photofilters: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'photofilters: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'photofilters: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'photofilters: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'photofilters: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Photo Filters Editor' && app.url === 'https://toolsdaily.vercel.app/photo-filters-editor/' && app.offers.price === '0', 'photofilters: WebApplication schema fields correct');
    ok(app && app.description === 'Free photo filters editor: adjust brightness, contrast, saturation, blur, grayscale, sepia and hue on any photo in your browser, preview the result live, and download it as PNG or JPG.', 'photofilters: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `photofilters: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['image-compressor', 'image-resizer', 'image-cropper', 'image-converter', 'image-synthid-remover'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'photofilters: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'photofilters: More-tools nav links the 5 related tools');
  ok(nav.indexOf('image-compressor') < nav.indexOf('image-resizer') && nav.indexOf('image-resizer') < nav.indexOf('image-cropper') && nav.indexOf('image-cropper') < nav.indexOf('image-converter') && nav.indexOf('image-converter') < nav.indexOf('image-synthid-remover'), 'photofilters: More-tools nav links are in the required order');
  ok(nav.includes('>Image Compressor<') && nav.includes('>Image Resizer<') && nav.includes('>Image Cropper<') && nav.includes('>Image Converter<') && nav.includes('>Image SynthID Remover<'), 'photofilters: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'photofilters: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'photofilters: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download (PNG|JPG)/i.test(m[1]));
  ok(downloadButtons.length === 2, `photofilters: exactly TWO visible download buttons (${downloadButtons.length})`);
  ok(html.includes('id="download-png"') && html.includes('>Download PNG<'), 'photofilters: Download PNG button present');
  ok(html.includes('id="download-jpg"') && html.includes('>Download JPG<'), 'photofilters: Download JPG button present');
  ok(html.includes('id="dl-png"') && html.includes('href="#"') && html.includes('download="photo-filters.png"'), 'photofilters: hidden #dl-png anchor starts at href="#" with download="photo-filters.png"');
  ok(html.includes('id="dl-jpg"') && html.includes('download="photo-filters.jpg"'), 'photofilters: hidden #dl-jpg anchor starts at href="#" with download="photo-filters.jpg"');
  ok(html.includes('Your photo is filtered locally in your browser and never sent anywhere.'), 'photofilters: privacy note present');
  for (const id of ['file', 'drop', 'preview', 'out-canvas', 'f-brightness', 'f-contrast', 'f-saturate', 'f-blur', 'f-grayscale', 'f-sepia', 'f-hue', 'reset', 'download-png', 'download-jpg', 'dl-png', 'dl-jpg', 'msg', 'filter-out']) {
    ok(html.includes(`id="${id}"`), `photofilters: element #${id} present`);
  }
  // Slider ranges and defaults.
  const sliderSpecs = [
    ['f-brightness', '0', '200', '100'], ['f-contrast', '0', '200', '100'],
    ['f-saturate', '0', '200', '100'], ['f-blur', '0', '10', '0'],
    ['f-grayscale', '0', '100', '0'], ['f-sepia', '0', '100', '0'],
    ['f-hue', '0', '360', '0'],
  ];
  for (const [id, min, max, val] of sliderSpecs) {
    const m = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`));
    ok(!!m && m[0].includes(`min="${min}"`) && m[0].includes(`max="${max}"`) && m[0].includes(`value="${val}"`), `photofilters: slider #${id} is ${min}–${max}, default ${val}`);
  }
  // The 5 related tool pages exist on the site.
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `photofilters: related tool page ${s}/ exists`);
  }
}

console.log('PHOTOFILTERS CORE');
{
  const { dom, jsErrors } = await loadPage('photo-filters-editor/', true);
  const w = dom.window, T = w.TD_filters;
  ok(jsErrors === 0, `photofilters: zero JS errors on load (${jsErrors})`);
  ok(T && typeof T.buildFilterString === 'function' && typeof T.clampSettings === 'function' && typeof T.resetSettings === 'function', 'TD_filters exposed with buildFilterString, clampSettings and resetSettings');
  // Exact filter strings for concrete inputs.
  const defaults = { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hue: 0 };
  ok(T.buildFilterString(defaults) === DEFAULT_FILTER, 'buildFilterString defaults: exact filter string');
  ok(T.buildFilterString({ brightness: 150, contrast: 80, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hue: 0 }) === 'brightness(150%) contrast(80%) saturate(100%) blur(0px) grayscale(0%) sepia(0%) hue-rotate(0deg)', 'buildFilterString brightness 150 + contrast 80: exact filter string');
  ok(T.buildFilterString({ brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 100, sepia: 0, hue: 0 }) === 'brightness(100%) contrast(100%) saturate(100%) blur(0px) grayscale(100%) sepia(0%) hue-rotate(0deg)', 'buildFilterString grayscale 100: exact filter string');
  ok(T.buildFilterString({ brightness: 100, contrast: 100, saturate: 100, blur: 5, grayscale: 0, sepia: 50, hue: 180 }) === 'brightness(100%) contrast(100%) saturate(100%) blur(5px) grayscale(0%) sepia(50%) hue-rotate(180deg)', 'buildFilterString sepia 50 + hue 180 + blur 5: exact filter string');
  ok(T.buildFilterString({ brightness: 120, contrast: 110, saturate: 90, blur: 2.5, grayscale: 10, sepia: 20, hue: 45 }) === 'brightness(120%) contrast(110%) saturate(90%) blur(2.5px) grayscale(10%) sepia(20%) hue-rotate(45deg)', 'buildFilterString mixed values incl. fractional blur: exact filter string');
  // buildFilterString clamps out-of-range input too.
  ok(T.buildFilterString({ brightness: 500, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hue: 0 }) === DEFAULT_FILTER.replace('brightness(100%)', 'brightness(200%)'), 'buildFilterString clamps brightness 500 to 200');
  // clampSettings.
  const clamped = T.clampSettings({ brightness: 500, contrast: 100, saturate: 100, blur: -3, grayscale: -10, sepia: 0, hue: 400 });
  ok(clamped.brightness === 200 && clamped.blur === 0 && clamped.hue === 360 && clamped.grayscale === 0, 'clampSettings: brightness 500 -> 200, blur -3 -> 0, hue 400 -> 360, grayscale -10 -> 0');
  ok(T.clampSettings({ brightness: 100, contrast: 250, saturate: -5, blur: 0, grayscale: 0, sepia: 150, hue: 0 }).contrast === 200, 'clampSettings: contrast 250 -> 200');
  ok(T.clampSettings({ brightness: 100, contrast: 100, saturate: -5, blur: 0, grayscale: 0, sepia: 150, hue: 0 }).saturate === 0, 'clampSettings: saturate -5 -> 0');
  ok(T.clampSettings({ brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 150, hue: 0 }).sepia === 100, 'clampSettings: sepia 150 -> 100');
  ok(T.clampSettings({ brightness: 100, contrast: 100, saturate: 100, blur: 99, grayscale: 0, sepia: 0, hue: 0 }).blur === 10, 'clampSettings: blur 99 -> 10');
  ok(JSON.stringify(T.clampSettings(defaults)) === JSON.stringify(defaults), 'clampSettings: in-range values pass through unchanged');
  // resetSettings.
  ok(JSON.stringify(T.resetSettings()) === JSON.stringify(defaults), 'resetSettings: returns the defaults');
  const r1 = T.resetSettings(); r1.brightness = 1;
  ok(T.resetSettings().brightness === 100, 'resetSettings: returns a fresh object each call');
  dom.window.close();
}

console.log('PHOTOFILTERS UI (stubbed Image + canvas)');
{
  const { dom } = await loadPage('photo-filters-editor/', true);
  const w = dom.window, d = w.document;
  const q = (s) => d.querySelector(s);
  // Download buttons are visible from page load.
  ok(q('#download-png') && !q('#download-png').classList.contains('hidden') && q('#download-png').closest('.hidden') === null, 'UI load: Download PNG button is visible from page load');
  ok(q('#download-jpg') && !q('#download-jpg').classList.contains('hidden') && q('#download-jpg').closest('.hidden') === null, 'UI load: Download JPG button is visible from page load');
  ok(q('#preview').classList.contains('hidden'), 'UI load: preview hidden before an image is chosen');
  ok(q('#filter-out').textContent === DEFAULT_FILTER, 'UI load: filter readout shows the default filter string');
  ok(q('#preview').style.filter === DEFAULT_FILTER, 'UI load: preview filter is the default filter string');
  // Download with no image: hint, downloads nothing.
  q('#download-png').click();
  ok(q('#msg').textContent === 'Upload an image first.' && q('#msg').className === 'msg err', 'UI no image: Download PNG shows "Upload an image first." hint');
  ok(q('#dl-png').getAttribute('href') === '#', 'UI no image: #dl-png href stays #');
  ok(w.__toBlob === null, 'UI no image: Download PNG calls no canvas toBlob');
  q('#download-jpg').click();
  ok(q('#msg').textContent === 'Upload an image first.' && q('#msg').className === 'msg err', 'UI no image: Download JPG shows "Upload an image first." hint');
  ok(q('#dl-jpg').getAttribute('href') === '#', 'UI no image: #dl-jpg href stays #');
  ok(w.__toBlob === null, 'UI no image: Download JPG calls no canvas toBlob');
  // Non-image rejected.
  const input = q('#file');
  Object.defineProperty(input, 'files', { value: [{ name: 'note.txt', type: 'text/plain', size: 100 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(q('#msg').className.includes('err'), 'UI: non-image file is rejected with an error');
  ok(q('#preview').classList.contains('hidden'), 'UI: preview stays hidden for non-image');
  // Real image flow (stub 800x600).
  Object.defineProperty(input, 'files', { value: [{ name: 'photo.png', type: 'image/png', size: 5000 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(80);
  ok(!q('#preview').classList.contains('hidden'), 'UI: preview shown after image loads');
  ok(q('#preview').style.filter === DEFAULT_FILTER, 'UI: preview filter is the default string after load');
  ok(q('#msg').className === 'msg ok' && q('#msg').textContent.includes('photo.png') && q('#msg').textContent.includes('800'), 'UI: success message names the file and dimensions');
  // Slider updates the preview filter string.
  setVal(w, '#f-brightness', '150');
  ok(q('#preview').style.filter === 'brightness(150%) contrast(100%) saturate(100%) blur(0px) grayscale(0%) sepia(0%) hue-rotate(0deg)', 'UI slider: brightness 150 updates the preview filter string');
  ok(q('#filter-out').textContent === q('#preview').style.filter, 'UI slider: filter readout matches the preview filter');
  ok(q('#v-brightness').textContent === '150%', 'UI slider: brightness value label shows 150%');
  setVal(w, '#f-grayscale', '100');
  ok(q('#preview').style.filter === 'brightness(150%) contrast(100%) saturate(100%) blur(0px) grayscale(100%) sepia(0%) hue-rotate(0deg)', 'UI slider: grayscale 100 updates the preview filter string');
  setVal(w, '#f-sepia', '50');
  setVal(w, '#f-hue', '180');
  setVal(w, '#f-blur', '5');
  ok(q('#preview').style.filter === 'brightness(150%) contrast(100%) saturate(100%) blur(5px) grayscale(100%) sepia(50%) hue-rotate(180deg)', 'UI sliders: combined sepia + hue + blur update the preview filter string');
  // Download PNG through the stubbed canvas pipeline.
  q('#download-png').click();
  ok(w.__toBlob && w.__toBlob.type === 'image/png', 'UI download PNG: toBlob called with type image/png');
  ok(w.__toBlob && w.__toBlob.w === 800 && w.__toBlob.h === 600, 'UI download PNG: canvas sized 800x600');
  ok(w.__ctxFilter === q('#preview').style.filter, 'UI download PNG: ctx.filter is the same filter string as the preview');
  ok(Array.isArray(w.__drawn) && w.__drawn.length === 3 && w.__drawn[1] === 0 && w.__drawn[2] === 0, 'UI download PNG: drawImage draws the image at 0,0');
  ok(q('#dl-png').getAttribute('href').startsWith('blob:'), 'UI download PNG: #dl-png href is a blob: URL');
  ok(q('#dl-png').getAttribute('download') === 'photo-filters.png', 'UI download PNG: #dl-png download filename is photo-filters.png');
  ok(q('#msg').textContent === 'Downloaded photo-filters.png.' && q('#msg').className === 'msg ok', 'UI download PNG: success message shown with class "msg ok"');
  // Download JPG through the stubbed canvas pipeline.
  q('#download-jpg').click();
  ok(w.__toBlob && w.__toBlob.type === 'image/jpeg', 'UI download JPG: toBlob called with type image/jpeg');
  ok(w.__toBlob && w.__toBlob.quality === 0.92, 'UI download JPG: toBlob quality is 0.92');
  ok(w.__ctxFilter === q('#preview').style.filter, 'UI download JPG: ctx.filter is the same filter string as the preview');
  ok(q('#dl-jpg').getAttribute('href').startsWith('blob:'), 'UI download JPG: #dl-jpg href is a blob: URL');
  ok(q('#dl-jpg').getAttribute('download') === 'photo-filters.jpg', 'UI download JPG: #dl-jpg download filename is photo-filters.jpg');
  ok(q('#msg').textContent === 'Downloaded photo-filters.jpg.' && q('#msg').className === 'msg ok', 'UI download JPG: success message shown with class "msg ok"');
  // Reset restores defaults.
  q('#reset').click();
  ok(q('#f-brightness').value === '100' && q('#f-grayscale').value === '0' && q('#f-sepia').value === '0' && q('#f-hue').value === '0' && q('#f-blur').value === '0', 'UI reset: sliders return to defaults');
  ok(q('#preview').style.filter === DEFAULT_FILTER, 'UI reset: preview filter returns to the default string');
  ok(q('#filter-out').textContent === DEFAULT_FILTER, 'UI reset: filter readout returns to the default string');
  ok(q('#msg').textContent === 'Filters reset to defaults.' && q('#msg').className === 'msg ok', 'UI reset: success message shown with class "msg ok"');
  dom.window.close();
}

console.log(`\nLOGIC-PHOTOFILTERS TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
