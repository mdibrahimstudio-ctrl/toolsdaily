// Download discoverability tests for the P0 image file tools (2026-11-14 fix pass).
// Every tool that produces a file must offer a download VISIBLE from page load:
// a #download button (lorem-ipsum pattern) that shows a hint when clicked before
// any output exists, and triggers the existing hidden #dl anchor once output is ready.
// Drives the real page code through jsdom with a stubbed Image/canvas pipeline,
// the same way the compressor/cropper/synthid tests do.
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

function stubImageEnv(win) {
  win.URL.createObjectURL = () => 'blob:fake';
  win.URL.revokeObjectURL = () => {};
  win.HTMLCanvasElement.prototype.getContext = function () { return { drawImage: () => {}, fillRect: () => {}, fillStyle: '' }; };
  win.HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new win.Blob(['x'.repeat(2000)], { type: 'image/png' })); };
  win.Image = class {
    set src(v) { const self = this; setTimeout(() => { if (self.onload) self.onload(); }, 0); }
    get naturalWidth() { return 2000; }
    get naturalHeight() { return 1000; }
  };
}

async function loadPage(p, stub) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: stub ? (win) => stub(win) : undefined,
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return dom;
}
function setVal(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}
function setFiles(win, sel, files) {
  const el = win.document.querySelector(sel);
  Object.defineProperty(el, 'files', { value: files, configurable: true });
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
}
// .hidden{display:none!important} in the site CSS, so a hidden class on the
// element or any ancestor means truly invisible.
function isVisible(el) {
  let n = el;
  while (n) {
    if (n.classList && n.classList.contains('hidden')) return false;
    n = n.parentElement;
  }
  return true;
}

console.log('COMPRESSOR DOWNLOAD');
{
  const dom = await loadPage('image-compressor/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'compressor: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'compressor: #download visible and enabled on page load');
  ok(btn && btn.textContent === 'Download compressed image', 'compressor: #download label is "Download compressed image"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — compress an image first.' && d.querySelector('#msg').className.includes('err'), 'compressor: early click shows the hint with err class');
  ok(clicks === 0, 'compressor: early click does not trigger a download');
  setFiles(w, '#file', [{ name: 'photo.png', type: 'image/png', size: 5000 }]);
  d.querySelector('#compress').click();
  await sleep(80);
  ok(dl.getAttribute('href') === 'blob:fake', 'compressor: after compress, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'compressed.jpg', 'compressor: after compress, #dl download name is compressed.jpg');
  ok(dl.classList.contains('hidden'), 'compressor: after compress, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'compressor: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded compressed.jpg.' && d.querySelector('#msg').className.includes('ok'), 'compressor: download shows "Downloaded compressed.jpg." with ok class');
  dom.window.close();
}

console.log('CONVERTER DOWNLOAD');
{
  const dom = await loadPage('image-converter/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'converter: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'converter: #download visible and enabled on page load');
  ok(btn && btn.textContent === 'Download converted image', 'converter: #download label is "Download converted image"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — convert an image first.' && d.querySelector('#msg').className.includes('err'), 'converter: early click shows the hint with err class');
  ok(clicks === 0, 'converter: early click does not trigger a download');
  setFiles(w, '#file', [{ name: 'pic.webp', type: 'image/webp', size: 4000 }]);
  d.querySelector('#convert').click();
  await sleep(80);
  ok(dl.getAttribute('href') === 'blob:fake', 'converter: after convert, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'converted.png', 'converter: default output name is converted.png');
  ok(dl.classList.contains('hidden'), 'converter: after convert, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'converter: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded converted.png.' && d.querySelector('#msg').className.includes('ok'), 'converter: download shows "Downloaded converted.png." with ok class');
  setVal(w, '#format', 'image/jpeg');
  d.querySelector('#convert').click();
  await sleep(80);
  ok(dl.getAttribute('download') === 'converted.jpg', 'converter: JPEG target -> converted.jpg');
  btn.click();
  ok(clicks === 2 && d.querySelector('#msg').textContent === 'Downloaded converted.jpg.', 'converter: re-download after JPEG convert reports converted.jpg');
  dom.window.close();
}

console.log('CROPPER DOWNLOAD');
{
  const dom = await loadPage('image-cropper/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'cropper: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'cropper: #download visible and enabled on page load (outside the hidden editor)');
  ok(btn && btn.textContent === 'Download cropped image', 'cropper: #download label is "Download cropped image"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — crop an image first.' && d.querySelector('#msg').className.includes('err'), 'cropper: early click shows the hint with err class');
  ok(clicks === 0, 'cropper: early click does not trigger a download');
  setFiles(w, '#file', [{ name: 'photo.png', type: 'image/png', size: 5000 }]);
  await sleep(80);
  ok(!d.querySelector('#editor').classList.contains('hidden'), 'cropper: editor shown after image loads');
  d.querySelector('#crop').click();
  await sleep(80);
  ok(dl.getAttribute('href') === 'blob:fake', 'cropper: after crop, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'cropped.png', 'cropper: after crop, #dl download name is cropped.png');
  ok(dl.classList.contains('hidden'), 'cropper: after crop, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'cropper: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded cropped.png.' && d.querySelector('#msg').className.includes('ok'), 'cropper: download shows "Downloaded cropped.png." with ok class');
  setVal(w, '#format', 'image/jpeg');
  d.querySelector('#crop').click();
  await sleep(80);
  ok(dl.getAttribute('download') === 'cropped.jpg', 'cropper: JPEG target -> cropped.jpg');
  btn.click();
  ok(clicks === 2 && d.querySelector('#msg').textContent === 'Downloaded cropped.jpg.', 'cropper: re-download after JPEG crop reports cropped.jpg');
  dom.window.close();
}

console.log('RESIZER DOWNLOAD');
{
  const dom = await loadPage('image-resizer/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'resizer: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'resizer: #download visible and enabled on page load');
  ok(btn && btn.textContent === 'Download resized image', 'resizer: #download label is "Download resized image"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — resize an image first.' && d.querySelector('#msg').className.includes('err'), 'resizer: early click shows the hint with err class');
  ok(clicks === 0, 'resizer: early click does not trigger a download');
  setFiles(w, '#file', [{ name: 'photo.png', type: 'image/png', size: 5000 }]);
  d.querySelector('#resize').click();
  await sleep(80);
  ok(dl.getAttribute('href') === 'blob:fake', 'resizer: after resize, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'resized.png', 'resizer: after resize, #dl download name is resized.png');
  ok(dl.classList.contains('hidden'), 'resizer: after resize, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'resizer: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded resized.png.' && d.querySelector('#msg').className.includes('ok'), 'resizer: download shows "Downloaded resized.png." with ok class');
  dom.window.close();
}

console.log('SYNTHID DOWNLOAD');
{
  const dom = await loadPage('image-synthid-remover/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'synthid: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'synthid: #download visible and enabled on page load (outside the hidden file-info)');
  ok(btn && btn.textContent === 'Download clean file', 'synthid: #download label is "Download clean file"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — remove the metadata first.' && d.querySelector('#msg').className.includes('err'), 'synthid: early click shows the hint with err class');
  ok(clicks === 0, 'synthid: early click does not trigger a download');
  // Minimal bare JPEG (SOI/EOI): scans clean, still offers a re-saved clean copy.
  setFiles(w, '#file', [new w.File([new w.Uint8Array([0xFF, 0xD8, 0xFF, 0xD9])], 'photo.jpg', { type: 'image/jpeg' })]);
  await sleep(200);
  ok(d.querySelector('#clean').disabled === false, 'synthid: Remove metadata enabled after scan');
  d.querySelector('#clean').click();
  await sleep(200);
  ok(dl.getAttribute('href') === 'blob:fake', 'synthid: after clean, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'photo-clean.jpg', 'synthid: after clean, #dl download name is photo-clean.jpg');
  ok(dl.classList.contains('hidden'), 'synthid: after clean, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'synthid: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded photo-clean.jpg.' && d.querySelector('#msg').className.includes('ok'), 'synthid: download shows "Downloaded photo-clean.jpg." with ok class');
  // PNG input keeps its own base name and extension.
  setFiles(w, '#file', [new w.File([new w.Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])], 'pic.png', { type: 'image/png' })]);
  await sleep(200);
  d.querySelector('#clean').click();
  await sleep(200);
  ok(dl.getAttribute('download') === 'pic-clean.png', 'synthid: PNG input -> pic-clean.png');
  btn.click();
  ok(clicks === 2 && d.querySelector('#msg').textContent === 'Downloaded pic-clean.png.', 'synthid: re-download after PNG clean reports pic-clean.png');
  dom.window.close();
}

console.log('IMAGE-TO-PDF DOWNLOAD');
{
  const dom = await loadPage('image-to-pdf/', stubImageEnv);
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(!!btn, 'image-to-pdf: #download button exists');
  ok(btn && isVisible(btn) && !btn.disabled, 'image-to-pdf: #download visible and enabled on page load');
  ok(btn && btn.textContent === 'Download PDF', 'image-to-pdf: #download label is "Download PDF"');
  const dl = d.querySelector('#dl');
  let clicks = 0;
  dl.click = () => { clicks++; };
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — convert images to PDF first.' && d.querySelector('#msg').className.includes('err'), 'image-to-pdf: early click shows the hint with err class');
  ok(clicks === 0, 'image-to-pdf: early click does not trigger a download');
  const pngBytes = new w.Uint8Array(fs.readFileSync(path.join(SITE, 'tests/test-image.png')));
  setFiles(w, '#file', [new w.File([pngBytes], 'test-image.png', { type: 'image/png' })]);
  d.querySelector('#convert').click();
  await sleep(700);
  ok(dl.getAttribute('href') === 'blob:fake', 'image-to-pdf: after convert, #dl href is the stubbed blob URL');
  ok(dl.getAttribute('download') === 'images.pdf', 'image-to-pdf: after convert, #dl download name is images.pdf');
  ok(dl.classList.contains('hidden'), 'image-to-pdf: after convert, the #dl anchor stays hidden (the visible button is the only affordance)');
  btn.click();
  ok(clicks === 1, 'image-to-pdf: Download click triggers the #dl anchor');
  ok(d.querySelector('#msg').textContent === 'Downloaded images.pdf.' && d.querySelector('#msg').className.includes('ok'), 'image-to-pdf: download shows "Downloaded images.pdf." with ok class');
  dom.window.close();
}

console.log(`\nDOWNLOAD-P0-IMAGES TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
