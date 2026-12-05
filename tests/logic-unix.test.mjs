// Logic + UI tests for the Unix Timestamp Converter (2026-11-29 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_unix.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8797/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function loadPage(p) {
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

console.log('UNIX STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'unix-timestamp-converter', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Converters · No. 70</p>'), 'unix: eyebrow is Converters · No. 70');
  ok(html.includes('<h1 class="rise rise-1">Unix Timestamp Converter</h1>'), 'unix: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'unix: exactly one H1');
  ok(html.includes('<title>Unix Timestamp Converter — Free Unix Timestamp Converter — ToolsDaily</title>'), 'unix: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/unix-timestamp-converter/">'), 'unix: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'unix: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'unix: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/unix-timestamp-converter/">'), 'unix: og:url present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'unix: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'unix: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'unix: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'unix: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'unix: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'unix: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Unix Timestamp Converter' && app.url === 'https://toolsdaily.vercel.app/unix-timestamp-converter/' && app.offers.price === '0', 'unix: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `unix: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'unix: NO #download button and NO #dl anchor (shown values only)');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['time-zone-converter', 'date-difference-calculator', 'countdown-to-date', 'binary-text-converter', 'roman-numeral-converter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'unix: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'unix: More-tools nav links the 5 related tools');
  ok(nav.indexOf('time-zone-converter') < nav.indexOf('date-difference-calculator') && nav.indexOf('date-difference-calculator') < nav.indexOf('countdown-to-date') && nav.indexOf('countdown-to-date') < nav.indexOf('binary-text-converter') && nav.indexOf('binary-text-converter') < nav.indexOf('roman-numeral-converter'), 'unix: More-tools nav links are in the required order');
  ok(nav.includes('>Time Zone Converter<') && nav.includes('>Date Difference Calculator<') && nav.includes('>Countdown to Date<') && nav.includes('>Binary / Text Converter<') && nav.includes('>Roman Numeral Converter<'), 'unix: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'unix: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'unix: no emoji anywhere on the page');
  for (const id of ['#epoch', '#unit-s', '#unit-ms', '#convert', '#reset', '#use-now', '#now-epoch', '#now-date', '#r-utc', '#r-local', '#r-iso', '#r-relative', '#msg', '#copy-epoch', '#copy-date', '#rev-date', '#rev-time', '#rev-convert', '#rev-msg', '#r-epoch-s', '#r-epoch-ms']) {
    ok(html.includes(`id="${id.slice(1)}"`), `unix: element ${id} present`);
  }
}

console.log('UNIX CORE');
{
  const { dom, jsErrors } = await loadPage('unix-timestamp-converter/');
  const w = dom.window, TD = w.TD_unix;
  ok(jsErrors === 0, `unix: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.epochToDate === 'function' && typeof TD.dateToEpoch === 'function' && typeof TD.formatRelative === 'function', 'TD_unix exposed with epochToDate, dateToEpoch, formatRelative');
  // Hand-computed canonical conversions (UTC).
  const cases = [
    [0, '1970-01-01 00:00:00 UTC', '1970-01-01T00:00:00.000Z'],
    [1700000000, '2023-11-14 22:13:20 UTC', '2023-11-14T22:13:20.000Z'],
    [1000000000, '2001-09-09 01:46:40 UTC', '2001-09-09T01:46:40.000Z'],
  ];
  cases.forEach(([epoch, utc, iso]) => {
    const d = TD.epochToDate(epoch);
    ok(!d.error && d.utc === utc, `epochToDate(${epoch}) utc -> ${utc}`);
    ok(!d.error && d.iso === iso, `epochToDate(${epoch}) iso -> ${iso}`);
  });
  // UTC components for the headline case.
  const d1700 = TD.epochToDate(1700000000);
  ok(d1700.year === 2023 && d1700.month === 11 && d1700.day === 14 && d1700.hour === 22 && d1700.minute === 13 && d1700.second === 20, 'epochToDate(1700000000) UTC components are 2023-11-14 22:13:20');
  ok(d1700.weekday === 'Tuesday', 'epochToDate(1700000000) weekday is Tuesday');
  ok(d1700.milliseconds === 1700000000000 && d1700.seconds === 1700000000, 'epochToDate(1700000000) carries seconds + milliseconds');
  const d0 = TD.epochToDate(0);
  ok(d0.year === 1970 && d0.month === 1 && d0.day === 1 && d0.weekday === 'Thursday', 'epochToDate(0) is Thursday 1970-01-01');
  // Milliseconds parse to the same moment as seconds.
  ok(TD.parseEpoch('1700000000000', 'ms').seconds === 1700000000, 'parseEpoch(1700000000000, ms) -> 1700000000 seconds');
  ok(TD.parseEpoch('1700000000', 's').seconds === 1700000000, 'parseEpoch(1700000000, s) -> 1700000000 seconds');
  ok(TD.epochToDate(TD.parseEpoch('1700000000000', 'ms').seconds).utc === '2023-11-14 22:13:20 UTC', '1700000000000 ms converts to the same date as 1700000000 s');
  // Reverse direction (UTC).
  ok(TD.dateToEpoch(2023, 11, 14, 22, 13, 20) === 1700000000, 'dateToEpoch(2023,11,14,22,13,20) -> 1700000000');
  ok(TD.dateToEpoch(1970, 1, 1, 0, 0, 0) === 0, 'dateToEpoch(1970,1,1,0,0,0) -> 0');
  ok(TD.dateToEpoch(2001, 9, 9, 1, 46, 40) === 1000000000, 'dateToEpoch(2001,9,9,1,46,40) -> 1000000000');
  // Round-trip a sample set.
  [0, 1, 60, 3600, 86400, 1000000000, 1700000000, 2000000000].forEach((n) => {
    const back = TD.dateToEpoch(TD.epochToDate(n).year, TD.epochToDate(n).month, TD.epochToDate(n).day, TD.epochToDate(n).hour, TD.epochToDate(n).minute, TD.epochToDate(n).second);
    ok(back === n, `round-trip ${n} -> ${TD.epochToDate(n).utc} -> ${n}`);
  });
  // Errors: invalid epoch values.
  ok(!!TD.epochToDate(NaN).error, 'epochToDate(NaN) errors');
  ok(!!TD.epochToDate(Infinity).error, 'epochToDate(Infinity) errors');
  ok(!!TD.epochToDate('1700000000').error, 'epochToDate("1700000000", string) errors');
  ok(!!TD.epochToDate(null).error, 'epochToDate(null) errors');
  ok(!!TD.parseEpoch('', 's').error, 'parseEpoch(empty) errors');
  ok(!!TD.parseEpoch('   ', 's').error, 'parseEpoch(spaces only) errors');
  ok(!!TD.parseEpoch('abc', 's').error, 'parseEpoch(abc) errors');
  ok(!!TD.parseEpoch('12a34', 's').error, 'parseEpoch(12a34) errors');
  ok(!!TD.parseEpoch(null, 's').error, 'parseEpoch(null) errors');
  // Errors: invalid dates.
  ok(!!TD.dateToEpoch(2023, 13, 1, 0, 0, 0).error, 'dateToEpoch month 13 errors');
  ok(!!TD.dateToEpoch(2023, 0, 1, 0, 0, 0).error, 'dateToEpoch month 0 errors');
  ok(!!TD.dateToEpoch(2023, 2, 30, 0, 0, 0).error, 'dateToEpoch 2023-02-30 (nonexistent) errors');
  ok(!!TD.dateToEpoch(2023, 11, 14, 24, 0, 0).error, 'dateToEpoch hour 24 errors');
  ok(!!TD.dateToEpoch(2023, 11, 14, 22, 60, 0).error, 'dateToEpoch minute 60 errors');
  ok(!!TD.dateToEpoch('2023', 11, 14, 22, 13, 20).error, 'dateToEpoch("2023", string year) errors');
  // Relative time, anchored to a fixed "now" of 1700000000.
  const NOW = 1700000000;
  ok(TD.formatRelative(NOW, NOW) === 'just now', 'formatRelative(now, now) -> just now');
  ok(TD.formatRelative(NOW - 3, NOW) === 'just now', 'formatRelative(now - 3s) -> just now');
  ok(TD.formatRelative(NOW - 30, NOW) === '30 seconds ago', 'formatRelative(now - 30s) -> 30 seconds ago');
  ok(TD.formatRelative(NOW - 1, NOW) === 'just now', 'formatRelative(now - 1s) -> just now');
  ok(TD.formatRelative(NOW - 90, NOW) === '1 minute ago', 'formatRelative(now - 90s) -> 1 minute ago');
  ok(TD.formatRelative(NOW - 3600, NOW) === '1 hour ago', 'formatRelative(now - 1h) -> 1 hour ago');
  ok(TD.formatRelative(NOW - 86400 * 3, NOW) === '3 days ago', 'formatRelative(now - 3d) -> 3 days ago');
  ok(TD.formatRelative(NOW + 120, NOW) === 'in 2 minutes', 'formatRelative(now + 2m) -> in 2 minutes');
  ok(TD.formatRelative(NOW + 86400 * 400, NOW) === 'in 1 year', 'formatRelative(now + 400d) -> in 1 year');
  ok(!!TD.formatRelative(NaN).error, 'formatRelative(NaN) errors');
  dom.window.close();
}

console.log('UNIX UI');
{
  const { dom } = await loadPage('unix-timestamp-converter/');
  const w = dom.window;
  const txt = (sel) => w.document.querySelector(sel).textContent;
  // Defaults on load: 1700000000 seconds.
  ok(w.document.querySelector('#epoch').value === '1700000000', 'UI defaults: epoch input is 1700000000 on load');
  ok(w.document.querySelector('#unit-s').checked === true, 'UI defaults: seconds toggle is checked on load');
  ok(txt('#r-utc') === '2023-11-14 22:13:20 UTC', 'UI defaults: UTC output is 2023-11-14 22:13:20 UTC on load');
  ok(txt('#r-iso') === '2023-11-14T22:13:20.000Z', 'UI defaults: ISO output is 2023-11-14T22:13:20.000Z on load');
  ok(txt('#r-local').length > 0 && txt('#r-local') !== '–', 'UI defaults: local output is filled on load');
  ok(txt('#r-relative').includes('ago'), 'UI defaults: relative output says "ago" for a 2023 timestamp');
  ok(txt('#r-epoch-s') === '1700000000' && txt('#r-epoch-ms') === '1700000000000', 'UI defaults: reverse direction shows 1700000000 s / 1700000000000 ms on load');
  // Live conversion: epoch 0.
  setVal(w, '#epoch', '0');
  ok(txt('#r-utc') === '1970-01-01 00:00:00 UTC' && txt('#r-iso') === '1970-01-01T00:00:00.000Z', 'UI live: typing 0 converts to 1970-01-01 00:00:00 UTC');
  // Convert button: 1000000000.
  setVal(w, '#epoch', '1000000000');
  w.document.querySelector('#convert').click();
  ok(txt('#r-utc') === '2001-09-09 01:46:40 UTC', 'UI Convert button: 1000000000 -> 2001-09-09 01:46:40 UTC');
  // Milliseconds toggle: same moment, 1000x bigger number.
  w.document.querySelector('#unit-ms').checked = true;
  setVal(w, '#epoch', '1700000000000');
  ok(txt('#r-utc') === '2023-11-14 22:13:20 UTC', 'UI ms toggle: 1700000000000 ms -> 2023-11-14 22:13:20 UTC');
  // Seconds vs ms toggle changes the result by 1000x: 1700000000 read as ms.
  setVal(w, '#epoch', '1700000000');
  ok(txt('#r-utc') === '1970-01-20 16:13:20 UTC', 'UI ms toggle: 1700000000 ms -> 1970-01-20 16:13:20 UTC (1000x earlier)');
  // Back to seconds.
  w.document.querySelector('#unit-s').checked = true;
  setVal(w, '#epoch', '1700000000');
  ok(txt('#r-utc') === '2023-11-14 22:13:20 UTC', 'UI back to seconds: 1700000000 -> 2023-11-14 22:13:20 UTC');
  // Invalid input shows an error and clears the result (no crash).
  setVal(w, '#epoch', 'abc');
  ok(txt('#msg').length > 0 && txt('#r-utc') === '–', 'UI "abc" shows an error and clears the result');
  // Empty input shows an error and clears the result.
  setVal(w, '#epoch', '');
  ok(txt('#msg').length > 0 && txt('#r-utc') === '–', 'UI empty input shows an error and clears the result');
  // Reverse direction: date + time -> epoch.
  setVal(w, '#rev-date', '2023-11-14');
  setVal(w, '#rev-time', '22:13:20');
  w.document.querySelector('#rev-convert').click();
  ok(txt('#r-epoch-s') === '1700000000' && txt('#r-epoch-ms') === '1700000000000', 'UI reverse: 2023-11-14 22:13:20 -> 1700000000 s / 1700000000000 ms');
  setVal(w, '#rev-date', '1970-01-01');
  setVal(w, '#rev-time', '00:00:00');
  w.document.querySelector('#rev-convert').click();
  ok(txt('#r-epoch-s') === '0' && txt('#r-epoch-ms') === '0', 'UI reverse: 1970-01-01 00:00:00 -> epoch 0');
  // Reverse with no date shows an error, not a crash.
  setVal(w, '#rev-date', '');
  w.document.querySelector('#rev-convert').click();
  ok(txt('#rev-msg').length > 0, 'UI reverse with empty date shows an error');
  // Use current time fills the epoch with (approximately) now, in seconds.
  w.document.querySelector('#use-now').click();
  const nowVal = Number(w.document.querySelector('#epoch').value);
  ok(w.document.querySelector('#unit-s').checked === true && Math.abs(nowVal - Math.floor(Date.now() / 1000)) <= 5, 'UI Use current time fills the epoch with now in seconds');
  // Live "current timestamp" row is numeric and close to now.
  const nowRow = Number(txt('#now-epoch'));
  ok(Number.isFinite(nowRow) && Math.abs(nowRow - Math.floor(Date.now() / 1000)) <= 5, 'UI live now row shows the current epoch seconds');
  ok(txt('#now-date').includes('UTC'), 'UI live now row shows a UTC date');
  await sleep(1200);
  const nowRow2 = Number(txt('#now-epoch'));
  ok(Number.isFinite(nowRow2) && nowRow2 >= nowRow && Math.abs(nowRow2 - Math.floor(Date.now() / 1000)) <= 5, 'UI live now row ticks forward every second');
  // Reset restores the defaults.
  w.document.querySelector('#reset').click();
  ok(w.document.querySelector('#epoch').value === '1700000000' && txt('#r-utc') === '2023-11-14 22:13:20 UTC' && txt('#r-epoch-s') === '1700000000', 'UI Reset restores 1700000000 / 2023-11-14 22:13:20 UTC');
  // Copy buttons with a stubbed clipboard.
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  w.document.querySelector('#copy-epoch').click();
  await sleep(80);
  ok(copied === '1700000000' && txt('#msg') === 'Epoch seconds copied to clipboard.' && w.document.querySelector('#msg').className === 'msg ok', 'UI copy epoch writes 1700000000 to the clipboard and shows success');
  copied = null;
  w.document.querySelector('#copy-date').click();
  await sleep(80);
  ok(copied === '2023-11-14 22:13:20 UTC' && txt('#msg') === 'Formatted date copied to clipboard.', 'UI copy date writes the UTC string to the clipboard');
  // Copy with invalid input copies nothing and shows a hint.
  setVal(w, '#epoch', 'abc');
  copied = null;
  w.document.querySelector('#copy-epoch').click();
  await sleep(80);
  ok(copied === null && txt('#msg').length > 0, 'UI copy with invalid input copies nothing and shows a hint');
  dom.window.close();
}

console.log(`\nLOGIC-UNIX TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
