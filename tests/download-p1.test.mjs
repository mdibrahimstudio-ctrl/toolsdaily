// Download tests for the P1 missing-download tools (2026-11-14 download fix pass,
// GROUP C): text-case-converter, qr-reader, stopwatch-countdown-timer, emi-calculator.
// Drives the real page code through jsdom. For each tool: (a) the #download button
// is visible on page load, (b) clicking it with no output shows a hint and downloads
// nothing, (c) after producing output, clicking it sets the #dl anchor href/filename
// and shows a success message, (d) the downloaded text content is correct.
// Blob content is captured by wrapping window.Blob in beforeParse, before any page
// script runs; URL.createObjectURL is stubbed to 'blob:fake' like the lorem tests.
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

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      // Capture every Blob's text parts so tests can verify download content.
      window.__blobParts = [];
      const OrigBlob = window.Blob;
      function CapturingBlob(parts, options) {
        const text = (parts || []).map((x) => (typeof x === 'string' ? x : String(x))).join('');
        window.__blobParts.push(text);
        return new OrigBlob(parts, options);
      }
      window.Blob = CapturingBlob;
    },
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
// Visible on load: no `hidden` class on the element or any ancestor, and the
// computed display (site CSS: .hidden{display:none!important}) is not none.
function isVisibleOnLoad(win, el) {
  if (!el) return false;
  let n = el;
  while (n && n !== win.document) {
    if (n.classList && n.classList.contains('hidden')) return false;
    n = n.parentNode;
  }
  return win.getComputedStyle(el).display !== 'none';
}
function stubDownload(win) {
  win.URL.createObjectURL = () => 'blob:fake';
}
function blobCount(win) { return win.__blobParts.length; }
function lastBlob(win) { return win.__blobParts[win.__blobParts.length - 1]; }

console.log('DOWNLOAD-P1 STATIC');
{
  const checks = [
    { slug: 'text-case-converter', file: 'converted-text.txt', howto: 'Download .txt' },
    { slug: 'qr-reader', file: 'qr-content.txt', howto: 'download it as a .txt file' },
    { slug: 'stopwatch-countdown-timer', file: 'laps.txt', howto: 'Download laps' },
    { slug: 'emi-calculator', file: 'emi-summary.txt', howto: 'download the summary as a .txt file' },
  ];
  for (const c of checks) {
    const html = fs.readFileSync(path.join(SITE, c.slug, 'index.html'), 'utf8');
    ok(html.includes('id="download"') && html.includes('class="secondary"'), `${c.slug}: visible secondary #download button in markup`);
    ok(html.includes(`<a id="dl" class="hidden" href="#" download="${c.file}">`), `${c.slug}: hidden #dl trigger anchor with download="${c.file}"`);
    ok(html.includes(c.howto), `${c.slug}: How-to mentions the download`);
    ok(!html.includes('id="download" class="hidden"') && !html.includes('class="hidden" id="download"'), `${c.slug}: #download button itself carries no hidden class`);
  }
}

console.log('TEXT-CASE DOWNLOAD');
{
  const dom = await loadPage('text-case-converter/');
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(btn && btn.textContent.trim() === 'Download .txt' && btn.classList.contains('secondary'), 'text-case: Download .txt button exists, secondary style');
  ok(isVisibleOnLoad(w, btn), 'text-case: Download button is visible on page load');
  stubDownload(w);
  // (b) Empty textarea -> hint, no download.
  const before = blobCount(w);
  setVal(w, '#text', '');
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — enter some text first.' && d.querySelector('#msg').className === 'msg err', 'text-case: empty text shows the hint message');
  ok(blobCount(w) === before && d.querySelector('#dl').getAttribute('href') === '#', 'text-case: empty text triggers no download (no Blob, #dl href untouched)');
  // (c)+(d) Convert, then download: anchor, filename, message, content.
  setVal(w, '#text', 'Hello World');
  d.querySelector('[data-case="upper"]').click();
  ok(d.querySelector('#text').value === 'HELLO WORLD', 'text-case: UPPERCASE transform applied before download');
  btn.click();
  const dl = d.querySelector('#dl');
  ok(dl.getAttribute('href') === 'blob:fake' && dl.getAttribute('download') === 'converted-text.txt', 'text-case: download link points at blob with converted-text.txt name');
  ok(d.querySelector('#msg').textContent === 'Downloaded converted-text.txt.' && d.querySelector('#msg').className === 'msg ok', 'text-case: download shows a visible success message');
  ok(lastBlob(w) === 'HELLO WORLD', 'text-case: downloaded content is the converted text');
  dom.window.close();
}

console.log('QR-READER DOWNLOAD');
{
  const dom = await loadPage('qr-reader/');
  const w = dom.window, d = w.document;
  const btn = d.querySelector('#download');
  ok(btn && btn.textContent.trim() === 'Download .txt' && btn.classList.contains('secondary'), 'qr-reader: Download .txt button exists, secondary style');
  ok(isVisibleOnLoad(w, btn), 'qr-reader: Download button is visible on page load (outside the hidden results box)');
  stubDownload(w);
  // (b) Nothing decoded yet -> hint, no download.
  const before = blobCount(w);
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — decode a QR code first.' && d.querySelector('#msg').className === 'msg err', 'qr-reader: no decoded content shows the hint message');
  ok(blobCount(w) === before && d.querySelector('#dl').getAttribute('href') === '#', 'qr-reader: no decoded content triggers no download');
  // (c)+(d) Simulate a decoded result (canvas decoding itself needs a real browser;
  // the decode function is covered by logic-qrreader.test.mjs), then download.
  d.querySelector('#result').value = 'https://example.com/hello';
  d.querySelector('#results').classList.remove('hidden');
  btn.click();
  const dl = d.querySelector('#dl');
  ok(dl.getAttribute('href') === 'blob:fake' && dl.getAttribute('download') === 'qr-content.txt', 'qr-reader: download link points at blob with qr-content.txt name');
  ok(d.querySelector('#msg').textContent === 'Downloaded qr-content.txt.' && d.querySelector('#msg').className === 'msg ok', 'qr-reader: download shows a visible success message');
  ok(lastBlob(w) === 'https://example.com/hello', 'qr-reader: downloaded content is exactly the decoded text');
  dom.window.close();
}

console.log('TIMER DOWNLOAD');
{
  const dom = await loadPage('stopwatch-countdown-timer/');
  const w = dom.window, d = w.document, TD = w.TD_timer;
  const btn = d.querySelector('#download');
  ok(btn && btn.textContent.trim() === 'Download laps' && btn.classList.contains('secondary'), 'timer: Download laps button exists, secondary style');
  ok(isVisibleOnLoad(w, btn), 'timer: Download laps button is visible on page load, in the stopwatch card');
  stubDownload(w);
  // (b) No laps -> hint, no download.
  const before = blobCount(w);
  btn.click();
  ok(d.querySelector('#sw-msg').textContent === 'Nothing to download yet — record a lap first.' && d.querySelector('#sw-msg').className === 'msg err', 'timer: no laps shows the hint message');
  ok(blobCount(w) === before && d.querySelector('#dl').getAttribute('href') === '#', 'timer: no laps triggers no download');
  // (d) Deterministic content check via the exposed lapsText builder.
  ok(typeof TD.lapsText === 'function', 'timer: TD_timer.lapsText exposed');
  ok(TD.lapsText([]) === null && TD.lapsText(null) === null, 'timer: lapsText returns null with no laps');
  const built = TD.lapsText([
    { n: 1, lapMs: 12345, totalMs: 12345 },
    { n: 2, lapMs: 5000, totalMs: 17345 },
  ]);
  ok(built === [
    'Stopwatch laps',
    'Lap 1: 00:12.34 (total 00:12.34)',
    'Lap 2: 00:05.00 (total 00:17.34)',
    'Fastest lap: Lap 2 — 00:05.00',
    'Slowest lap: Lap 1 — 00:12.34',
  ].join('\n'), 'timer: lapsText builds the exact lap report (lap + total per lap, fastest/slowest)');
  // (c) Record real laps through the UI, then download.
  d.querySelector('#sw-start').click();
  await sleep(110);
  d.querySelector('#sw-lap').click();
  await sleep(110);
  d.querySelector('#sw-lap').click();
  ok(d.querySelectorAll('#sw-laps li').length === 2, 'timer: two laps recorded through the UI');
  btn.click();
  const dl = d.querySelector('#dl');
  ok(dl.getAttribute('href') === 'blob:fake' && dl.getAttribute('download') === 'laps.txt', 'timer: download link points at blob with laps.txt name');
  ok(d.querySelector('#sw-msg').textContent === 'Downloaded laps.txt.' && d.querySelector('#sw-msg').className === 'msg ok', 'timer: download shows a visible success message');
  const content = lastBlob(w);
  ok(typeof content === 'string' && content.startsWith('Stopwatch laps\n'), 'timer: downloaded content starts with the "Stopwatch laps" header');
  ok(/Lap 1: \d\d:\d\d\.\d\d \(total \d\d:\d\d\.\d\d\)/.test(content) && /Lap 2: \d\d:\d\d\.\d\d \(total \d\d:\d\d\.\d\d\)/.test(content), 'timer: downloaded content lists both laps with lap time and total time');
  ok(/Fastest lap: Lap \d — \d\d:\d\d\.\d\d/.test(content) && /Slowest lap: Lap \d — \d\d:\d\d\.\d\d/.test(content), 'timer: downloaded content includes fastest/slowest summary lines');
  // Reset clears laps, so the hint returns.
  d.querySelector('#sw-reset').click();
  const before2 = blobCount(w);
  btn.click();
  ok(d.querySelector('#sw-msg').textContent === 'Nothing to download yet — record a lap first.' && blobCount(w) === before2, 'timer: after Reset, download shows the hint again and downloads nothing');
  dom.window.close();
}

console.log('EMI DOWNLOAD');
{
  const dom = await loadPage('emi-calculator/');
  const w = dom.window, d = w.document, TD = w.TD_emi;
  const btn = d.querySelector('#download');
  ok(btn && btn.textContent.trim() === 'Download .txt' && btn.classList.contains('secondary'), 'emi: Download .txt button exists, secondary style');
  ok(isVisibleOnLoad(w, btn), 'emi: Download button is visible on page load');
  stubDownload(w);
  // (b) Invalid inputs -> hint, no download.
  const before = blobCount(w);
  setVal(w, '#amount', '');
  btn.click();
  ok(d.querySelector('#msg').textContent === 'Nothing to download yet — calculate your EMI first.' && d.querySelector('#msg').className === 'msg err', 'emi: invalid inputs show the hint message');
  ok(blobCount(w) === before && d.querySelector('#dl').getAttribute('href') === '#', 'emi: invalid inputs trigger no download');
  // (d) Deterministic content check via the exposed summary builder.
  ok(typeof TD === 'function' && typeof TD.summary === 'function', 'emi: TD_emi is still a function and exposes summary');
  const fmtT = (x) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r = TD(100000, 10, 12);
  ok(TD.summary(100000, 10, '1 year (12 months)', r) === [
    'EMI summary',
    'Loan amount: 100,000.00',
    'Annual interest rate: 10%',
    'Tenure: 1 year (12 months)',
    'Monthly EMI: ' + fmtT(r.emi),
    'Total interest: ' + fmtT(r.totalInterest),
    'Total payment: ' + fmtT(r.totalPayment),
  ].join('\n'), 'emi: summary builds the exact report (inputs + EMI + interest + total)');
  // (c) Valid inputs through the UI, then download.
  setVal(w, '#amount', '100000'); setVal(w, '#rate', '10'); setVal(w, '#tenure', '1'); setVal(w, '#tenure-unit', 'years');
  ok(d.querySelector('#r-emi').textContent === '8,791.59', 'emi: UI shows EMI 8,791.59 for 100000 at 10% over 1 year');
  btn.click();
  const dl = d.querySelector('#dl');
  ok(dl.getAttribute('href') === 'blob:fake' && dl.getAttribute('download') === 'emi-summary.txt', 'emi: download link points at blob with emi-summary.txt name');
  ok(d.querySelector('#msg').textContent === 'Downloaded emi-summary.txt.' && d.querySelector('#msg').className === 'msg ok', 'emi: download shows a visible success message');
  const content = lastBlob(w);
  ok(typeof content === 'string' && content.includes('EMI summary'), 'emi: downloaded content has the summary header');
  ok(content.includes('Loan amount: 100,000.00') && content.includes('Annual interest rate: 10%') && content.includes('Tenure: 1 year (12 months)'), 'emi: downloaded content lists the inputs (amount, rate, tenure)');
  // Total interest/total payment are computed from the unrounded EMI, so match
  // the page's own formatted values rather than a hard-coded float tail.
  ok(content.includes('Monthly EMI: 8,791.59') && content.includes('Total interest: ' + fmtT(r.totalInterest)) && content.includes('Total payment: ' + fmtT(r.totalPayment)), 'emi: downloaded content lists EMI, total interest and total payment');
  dom.window.close();
}

console.log(`\nDOWNLOAD-P1 TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
