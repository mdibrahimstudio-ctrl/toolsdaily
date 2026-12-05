// Logic + UI tests for the Meme Generator (daily tool).
// Drives the real page code through jsdom; core functions are window.TD_meme.
// jsdom has no canvas/Image decoding, so UI tests stub the canvas pipeline
// the same way the cropper tests do.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8807/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function stubMemeEnv(win) {
  win.__tdBlobs = {};
  win.__fillTexts = [];
  win.__strokeTexts = [];
  win.__drawImages = [];
  win.__toBlobCalls = [];
  win.__ctx = null;
  let n = 0;
  win.URL.createObjectURL = (blob) => {
    const id = 'blob:td-test/' + (++n);
    win.__tdBlobs[id] = blob;
    return id;
  };
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () {
    const ctx = {
      fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
      textAlign: '', textBaseline: '', lineJoin: '',
      fillRect: () => {},
      drawImage: (...a) => { win.__drawImages.push(a); },
      fillText: function (text, x, y) { win.__fillTexts.push({ text: String(text), x, y, font: this.font }); },
      strokeText: function (text, x, y) { win.__strokeTexts.push({ text: String(text), x, y, font: this.font }); },
    };
    win.__ctx = ctx;
    return ctx;
  };
  win.HTMLCanvasElement.prototype.toBlob = function (cb, type) {
    win.__toBlobCalls.push({ type, w: this.width, h: this.height });
    cb(new win.Blob(['x'.repeat(1500)], { type: type || 'image/png' }));
  };
  win.Image = class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get naturalWidth() { return 2000; }
    get naturalHeight() { return 1000; }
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
    beforeParse(win) { if (stub) stubMemeEnv(win); },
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

const DESCRIPTION = 'Make a classic meme in seconds — upload a photo or start from a blank canvas, add top and bottom captions in bold Impact style, and download your meme as a PNG.';

console.log('MEME STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'meme-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Image Tools · No. 86</p>'), 'meme: eyebrow is Image Tools · No. 86');
  ok(html.includes('<h1 class="rise rise-1">Meme Generator</h1>'), 'meme: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'meme: exactly one H1');
  ok(html.includes('<title>Meme Generator — Free Meme Generator — ToolsDaily</title>'), 'meme: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="' + DESCRIPTION + '">'), 'meme: meta description is verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/meme-generator/">'), 'meme: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/meme-generator/">'), 'meme: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'meme: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'meme: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'meme: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'meme: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'meme: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'meme: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'meme: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'meme: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Meme Generator' && app.url === 'https://toolsdaily.vercel.app/meme-generator/' && app.offers.price === '0', 'meme: WebApplication schema fields correct');
    ok(app && app.description === DESCRIPTION, 'meme: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `meme: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['image-resizer', 'image-compressor', 'image-converter', 'image-synthid-remover', 'background-remover'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'meme: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'meme: More-tools nav links the 5 related tools');
  ok(nav.indexOf('image-resizer') < nav.indexOf('image-compressor') && nav.indexOf('image-compressor') < nav.indexOf('image-converter') && nav.indexOf('image-converter') < nav.indexOf('image-synthid-remover') && nav.indexOf('image-synthid-remover') < nav.indexOf('background-remover'), 'meme: More-tools nav links are in the required order');
  ok(nav.includes('>Image Resizer<') && nav.includes('>Image Compressor<') && nav.includes('>Image Converter<') && nav.includes('>Image SynthID Remover<') && nav.includes('>AI Background Remover<'), 'meme: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'meme: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'meme: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `meme: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download PNG'), 'meme: download button is "Download PNG"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="meme.png"'), 'meme: hidden #dl anchor starts at href="#" with download="meme.png"');
  ok(html.includes('Your meme is built locally in your browser and never sent anywhere.'), 'meme: privacy note present');
  for (const id of ['file', 'top-text', 'bottom-text', 'font-size', 'outline-width', 'text-color', 'outline-color', 'canvas-size', 'meme-canvas', 'blank-canvas', 'download', 'dl', 'msg']) {
    ok(html.includes(`id="${id}"`), `meme: element #${id} present`);
  }
  ok(html.includes('value="TOP TEXT"') && html.includes('value="BOTTOM TEXT"'), 'meme: default captions are TOP TEXT / BOTTOM TEXT');
  ok(html.includes('<option value="800x800" selected>') && html.includes('<option value="1080x1080">') && html.includes('<option value="1200x630">'), 'meme: canvas size options 800x800 / 1080x1080 / 1200x630 present');
  // The 5 related tool pages exist on the site.
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `meme: related tool page ${s}/ exists`);
  }
}

console.log('MEME CORE');
{
  const { dom, jsErrors } = await loadPage('meme-generator/', true);
  const w = dom.window, TD = w.TD_meme;
  ok(jsErrors === 0, `meme: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.wrapText === 'function' && typeof TD.memeFont === 'function' && typeof TD.layoutLines === 'function', 'TD_meme exposed with wrapText, memeFont and layoutLines');
  // wrapText: exact greedy word-wrap.
  ok(JSON.stringify(TD.wrapText('HELLO WORLD THIS IS A MEME', 10)) === JSON.stringify(['HELLO', 'WORLD THIS', 'IS A MEME']), 'wrapText: "HELLO WORLD THIS IS A MEME" @10 -> ["HELLO","WORLD THIS","IS A MEME"]');
  ok(JSON.stringify(TD.wrapText('', 10)) === '[]', 'wrapText: empty string -> []');
  ok(JSON.stringify(TD.wrapText('ABCDEFGHIJKLMNOPQRST', 10)) === JSON.stringify(['ABCDEFGHIJ', 'KLMNOPQRST']), 'wrapText: single 20-char word @10 splits into two 10-char chunks');
  ok(JSON.stringify(TD.wrapText('HELLO WORLD', 5)) === JSON.stringify(['HELLO', 'WORLD']), 'wrapText: words exactly at the limit stay whole');
  ok(JSON.stringify(TD.wrapText('A B C', 1)) === JSON.stringify(['A', 'B', 'C']), 'wrapText: one-char limit puts each word on its own line');
  ok(JSON.stringify(TD.wrapText('  HELLO   WORLD  ', 10)) === JSON.stringify(['HELLO', 'WORLD']), 'wrapText: extra whitespace is ignored');
  // memeFont: exact canvas font string.
  ok(TD.memeFont(64) === "bold 64px Impact, 'Arial Black', sans-serif", 'memeFont(64): exact font string');
  ok(TD.memeFont(24) === "bold 24px Impact, 'Arial Black', sans-serif", 'memeFont(24): exact font string');
  ok(TD.memeFont(120) === "bold 120px Impact, 'Arial Black', sans-serif", 'memeFont(120): exact font string');
  // layoutLines: top block starts at pad + fontSize, bottom block ends at canvasH - pad.
  const one = TD.layoutLines(800, 800, ['TOP TEXT'], ['BOTTOM TEXT'], 64, 20);
  ok(JSON.stringify(one) === JSON.stringify({ top: [84], bottom: [780] }), 'layoutLines: 800x800, 1+1 lines, 64px, pad 20 -> top 84, bottom 780');
  const two = TD.layoutLines(800, 800, ['A', 'B'], ['C', 'D'], 64, 20);
  ok(JSON.stringify(two) === JSON.stringify({ top: [84, 158], bottom: [706, 780] }), 'layoutLines: 2+2 lines stack by 74px (64 * 1.15 rounded)');
  const big = TD.layoutLines(1080, 1080, ['TOP'], ['BOTTOM'], 80, 20);
  ok(JSON.stringify(big) === JSON.stringify({ top: [100], bottom: [1060] }), 'layoutLines: 1080x1080, 80px -> top 100, bottom 1060');
  ok(JSON.stringify(TD.layoutLines(800, 800, [], [], 64, 20)) === JSON.stringify({ top: [], bottom: [] }), 'layoutLines: no lines -> empty arrays');
  dom.window.close();
}

console.log('MEME UI (stubbed canvas + Image)');
{
  const { dom } = await loadPage('meme-generator/', true);
  const w = dom.window, d = w.document;
  const q = (s) => d.querySelector(s);
  const canvas = q('#meme-canvas');
  const fillTexts = () => w.__fillTexts.map((c) => c.text);
  const findFill = (text) => { const hits = w.__fillTexts.filter((c) => c.text === text); return hits[hits.length - 1]; };
  // Default meme is drawn on load: blank canvas, default captions.
  ok(canvas.width === 800 && canvas.height === 800, 'UI load: canvas is 800x800 by default');
  ok(findFill('TOP TEXT') && findFill('TOP TEXT').x === 400 && findFill('TOP TEXT').y === 84, 'UI load: "TOP TEXT" drawn centered at y=84');
  ok(findFill('BOTTOM TEXT') && findFill('BOTTOM TEXT').x === 400 && findFill('BOTTOM TEXT').y === 780, 'UI load: "BOTTOM TEXT" drawn centered at y=780');
  ok(findFill('TOP TEXT').font === "bold 64px Impact, 'Arial Black', sans-serif", 'UI load: captions drawn in the 64px Impact font');
  ok(w.__strokeTexts.some((c) => c.text === 'TOP TEXT') && w.__strokeTexts.some((c) => c.text === 'BOTTOM TEXT'), 'UI load: captions stroked for the black outline');
  ok(w.__drawImages.length === 0, 'UI load: no photo drawn on the blank canvas');
  // Download button is visible from page load and the file is ready.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI load: hidden #dl href is a blob: URL on load');
  ok(q('#dl').getAttribute('download') === 'meme.png', 'UI load: #dl download filename is meme.png');
  // Typing a new top caption redraws with the new text, uppercased.
  setVal(w, '#top-text', 'hello there');
  ok(fillTexts().includes('HELLO THERE'), 'UI top caption: typing "hello there" redraws as "HELLO THERE"');
  ok(findFill('HELLO THERE').y === 84, 'UI top caption: new caption drawn at the top y=84');
  // Typing a new bottom caption redraws with the new text.
  setVal(w, '#bottom-text', 'goodbye now');
  ok(fillTexts().includes('GOODBYE NOW'), 'UI bottom caption: typing "goodbye now" redraws as "GOODBYE NOW"');
  ok(findFill('GOODBYE NOW').y === 780, 'UI bottom caption: new caption drawn at the bottom y=780');
  // Changing the font size updates ctx.font to the new size string.
  setVal(w, '#font-size', '80');
  ok(w.__ctx.font === "bold 80px Impact, 'Arial Black', sans-serif", 'UI font size: slider to 80 updates ctx.font to the 80px Impact string');
  ok(findFill('HELLO THERE').font === "bold 80px Impact, 'Arial Black', sans-serif", 'UI font size: redrawn caption uses the 80px font');
  setVal(w, '#font-size', '64');
  ok(w.__ctx.font === "bold 64px Impact, 'Arial Black', sans-serif", 'UI font size: slider back to 64 restores the 64px font');
  // Outline width 0 stops stroking.
  const strokesBefore = w.__strokeTexts.length;
  setVal(w, '#outline-width', '0');
  ok(w.__strokeTexts.length === strokesBefore, 'UI outline width: 0 stops new strokeText calls');
  setVal(w, '#outline-width', '6');
  ok(w.__strokeTexts.length > strokesBefore, 'UI outline width: back to 6 resumes stroking');
  // Canvas size switch.
  setVal(w, '#canvas-size', '1080x1080');
  ok(canvas.width === 1080 && canvas.height === 1080, 'UI canvas size: select switches canvas to 1080x1080');
  ok(findFill('GOODBYE NOW').y === 1060, 'UI canvas size: bottom caption re-laid-out at y=1060 on 1080 canvas');
  ok(q('#msg').className === 'msg ok', 'UI canvas size: success message shown');
  setVal(w, '#canvas-size', '800x800');
  ok(canvas.width === 800 && canvas.height === 800, 'UI canvas size: back to 800x800');
  // Upload flow (stubbed 2000x1000 image): photo is drawn cover-fit.
  const input = q('#file');
  Object.defineProperty(input, 'files', { value: [{ name: 'photo.png', type: 'image/png', size: 5000 }], configurable: true });
  input.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(80);
  ok(w.__drawImages.length === 1, 'UI upload: photo drawn once via drawImage');
  const di = w.__drawImages[0];
  ok(di.length === 5 && di[1] === -400 && di[2] === 0 && di[3] === 1600 && di[4] === 800, 'UI upload: drawImage cover-fits the 2000x1000 photo onto 800x800 at (-400, 0, 1600, 800)');
  ok(q('#msg').className === 'msg ok', 'UI upload: success message shown');
  // Blank canvas button clears the photo.
  const drawsBeforeBlank = w.__drawImages.length;
  q('#blank-canvas').click();
  setVal(w, '#top-text', 'back to blank');
  ok(w.__drawImages.length === drawsBeforeBlank, 'UI blank canvas: no photo drawn after returning to blank');
  ok(fillTexts().includes('BACK TO BLANK'), 'UI blank canvas: captions still drawn after clearing the photo');
  ok(q('#msg').className === 'msg ok', 'UI blank canvas: success message shown');
  // Download PNG: fresh blob, correct type, dl href set, success message.
  const blobCallsBefore = w.__toBlobCalls.length;
  q('#download').click();
  await sleep(50);
  ok(w.__toBlobCalls.length > blobCallsBefore, 'UI download: clicking Download PNG calls toBlob');
  ok(w.__toBlobCalls[w.__toBlobCalls.length - 1].type === 'image/png', 'UI download: toBlob called with type image/png');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI download: #dl href is a blob: URL after clicking');
  ok(q('#msg').textContent === 'Downloaded meme.png.' && q('#msg').className === 'msg ok', 'UI download: success message shown with class "msg ok"');
  dom.window.close();
}

console.log(`\nLOGIC-MEME TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
