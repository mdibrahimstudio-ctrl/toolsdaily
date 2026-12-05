// Logic + UI tests for the Time Zone Converter (2026-11-29 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_timezone.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8796/';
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

console.log('TIMEZONE STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'time-zone-converter', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Converters · No. 69</p>'), 'timezone: eyebrow is Converters · No. 69');
  ok(html.includes('<h1 class="rise rise-1">Time Zone Converter</h1>'), 'timezone: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'timezone: exactly one H1');
  ok(html.includes('<title>Time Zone Converter — Free Time Zone Converter — ToolsDaily</title>'), 'timezone: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/time-zone-converter/">'), 'timezone: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'timezone: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'timezone: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/time-zone-converter/">'), 'timezone: og:url present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'timezone: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'timezone: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'timezone: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'timezone: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'timezone: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'timezone: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Time Zone Converter' && app.url === 'https://toolsdaily.vercel.app/time-zone-converter/' && app.offers.price === '0', 'timezone: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `timezone: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'timezone: NO #download button and NO #dl anchor (shown-values-only tool)');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['date-difference-calculator', 'countdown-to-date', 'unix-timestamp-converter', 'stopwatch-countdown-timer', 'age-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'timezone: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'timezone: More-tools nav links the 5 related tools');
  ok(nav.indexOf('date-difference-calculator') < nav.indexOf('countdown-to-date') && nav.indexOf('countdown-to-date') < nav.indexOf('unix-timestamp-converter') && nav.indexOf('unix-timestamp-converter') < nav.indexOf('stopwatch-countdown-timer') && nav.indexOf('stopwatch-countdown-timer') < nav.indexOf('age-calculator'), 'timezone: More-tools nav links are in the required order');
  ok(nav.includes('>Date Difference Calculator<') && nav.includes('>Countdown to Date<') && nav.includes('>Unix Timestamp Converter<') && nav.includes('>Stopwatch &amp; Countdown Timer<') && nav.includes('>Age Calculator<'), 'timezone: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'timezone: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'timezone: no emoji anywhere on the page');
  for (const id of ['#tz-date', '#tz-time', '#tz-from', '#tz-to', '#convert', '#swap', '#reset', '#tz-result', '#tz-offsets', '#msg', '#world-clock']) {
    ok(html.includes(`id="${id.slice(1)}"`), `timezone: element ${id} present`);
  }
  for (const z of ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo', 'Asia/Dhaka', 'Australia/Sydney', 'Asia/Dubai', 'Asia/Kolkata', 'America/Chicago', 'Europe/Berlin']) {
    ok(html.includes(`value="${z}"`), `timezone: zone select includes ${z}`);
  }
}

console.log('TIMEZONE CORE');
{
  const { dom, jsErrors } = await loadPage('time-zone-converter/');
  const w = dom.window, TD = w.TD_timezone;
  ok(jsErrors === 0, `timezone: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.convert === 'function' && typeof TD.convertInstant === 'function' && typeof TD.getOffsetMinutes === 'function', 'TD_timezone exposed with convert, convertInstant, getOffsetMinutes');
  // Hand-computed conversions from UTC.
  let r = TD.convert('2026-01-15', '12:00', 'UTC', 'America/New_York');
  ok(!r.error && r.date === '2026-01-15' && r.time === '07:00', 'convert: 2026-01-15 12:00 UTC -> 07:00 New York (EST)');
  ok(r.toOffset === -300 && r.fromOffset === 0, 'convert: offsets UTC 0 and New York -300 in January');
  ok(r.toOffsetLabel === 'UTC-5' && r.fromOffsetLabel === 'UTC+0', 'convert: offset labels UTC+0 and UTC-5 in January');
  r = TD.convert('2026-07-15', '12:00', 'UTC', 'America/New_York');
  ok(!r.error && r.date === '2026-07-15' && r.time === '08:00', 'convert: 2026-07-15 12:00 UTC -> 08:00 New York (EDT)');
  ok(r.toOffset === -240 && r.toOffsetLabel === 'UTC-4', 'convert: New York offset -240 / UTC-4 in July');
  // DST boundary: US spring forward 2026-03-08 at 07:00 UTC; 12:00 UTC is already EDT.
  r = TD.convert('2026-03-08', '12:00', 'UTC', 'America/New_York');
  ok(!r.error && r.date === '2026-03-08' && r.time === '08:00' && r.toOffset === -240, 'convert: DST boundary 2026-03-08 12:00 UTC -> 08:00 New York (EDT)');
  // Same instant the day before the jump is still EST.
  r = TD.convert('2026-03-07', '12:00', 'UTC', 'America/New_York');
  ok(!r.error && r.time === '07:00' && r.toOffset === -300, 'convert: 2026-03-07 12:00 UTC -> 07:00 New York (still EST)');
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Europe/London');
  ok(!r.error && r.date === '2026-01-15' && r.time === '12:00' && r.toOffset === 0, 'convert: 2026-01-15 12:00 UTC -> 12:00 London (GMT)');
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Europe/Paris');
  ok(!r.error && r.date === '2026-01-15' && r.time === '13:00' && r.toOffset === 60, 'convert: 2026-01-15 12:00 UTC -> 13:00 Paris (CET, UTC+1)');
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Asia/Dhaka');
  ok(!r.error && r.date === '2026-01-15' && r.time === '18:00' && r.toOffset === 360, 'convert: 2026-01-15 12:00 UTC -> 18:00 Dhaka (UTC+6)');
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Asia/Tokyo');
  ok(!r.error && r.time === '21:00' && r.toOffset === 540, 'convert: 2026-01-15 12:00 UTC -> 21:00 Tokyo (UTC+9)');
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Asia/Kolkata');
  ok(!r.error && r.time === '17:30' && r.toOffset === 330 && r.toOffsetLabel === 'UTC+5:30', 'convert: 2026-01-15 12:00 UTC -> 17:30 Kolkata (UTC+5:30)');
  // Date rollover across the day line.
  r = TD.convert('2026-01-15', '12:00', 'UTC', 'Australia/Sydney');
  ok(!r.error && r.date === '2026-01-15' && r.time === '23:00', 'convert: 2026-01-15 12:00 UTC -> 23:00 Sydney (AEDT, UTC+11)');
  r = TD.convert('2026-01-15', '20:00', 'UTC', 'Australia/Sydney');
  ok(!r.error && r.date === '2026-01-16' && r.time === '07:00', 'convert: 2026-01-15 20:00 UTC -> 2026-01-16 07:00 Sydney (date rolls over)');
  // Non-UTC source zone: Dhaka -> New York (the FAQ example).
  r = TD.convert('2026-01-15', '12:00', 'Asia/Dhaka', 'America/New_York');
  ok(!r.error && r.date === '2026-01-15' && r.time === '01:00' && r.fromOffset === 360 && r.toOffset === -300, 'convert: 2026-01-15 12:00 Dhaka -> 01:00 New York');
  // Round-trip through UTC.
  const fwd = TD.convert('2026-07-15', '12:00', 'UTC', 'Asia/Tokyo');
  const back = TD.convert(fwd.date, fwd.time, 'Asia/Tokyo', 'UTC');
  ok(!back.error && back.date === '2026-07-15' && back.time === '12:00', 'convert: round-trip UTC -> Tokyo -> UTC returns 2026-07-15 12:00');
  // convertInstant: an absolute ISO instant formatted in a zone.
  r = TD.convertInstant('2026-01-15T12:00:00Z', 'America/New_York');
  ok(!r.error && r.date === '2026-01-15' && r.time === '07:00', 'convertInstant: 2026-01-15T12:00:00Z -> 07:00 New York');
  r = TD.convertInstant('2026-07-15T12:00:00Z', 'Asia/Dhaka');
  ok(!r.error && r.time === '18:00', 'convertInstant: 2026-07-15T12:00:00Z -> 18:00 Dhaka');
  // Offset function, hand-computed.
  ok(TD.getOffsetMinutes('America/New_York', new Date('2026-01-15T12:00:00Z')) === -300, 'getOffsetMinutes: New York -300 in January');
  ok(TD.getOffsetMinutes('America/New_York', new Date('2026-07-15T12:00:00Z')) === -240, 'getOffsetMinutes: New York -240 in July');
  ok(TD.getOffsetMinutes('UTC', new Date('2026-01-15T12:00:00Z')) === 0, 'getOffsetMinutes: UTC 0');
  ok(TD.getOffsetMinutes('Asia/Dhaka', new Date('2026-01-15T12:00:00Z')) === 360, 'getOffsetMinutes: Dhaka +360');
  ok(TD.getOffsetMinutes('Asia/Kolkata', new Date('2026-01-15T12:00:00Z')) === 330, 'getOffsetMinutes: Kolkata +330 (half hour)');
  ok(TD.getOffsetMinutes('Europe/London', new Date('2026-07-15T12:00:00Z')) === 60, 'getOffsetMinutes: London +60 in July (BST)');
  ok(TD.getOffsetMinutes('Europe/London', new Date('2026-01-15T12:00:00Z')) === 0, 'getOffsetMinutes: London 0 in January (GMT)');
  // formatOffset labels.
  ok(TD.formatOffset(0) === 'UTC+0' && TD.formatOffset(-300) === 'UTC-5' && TD.formatOffset(330) === 'UTC+5:30' && TD.formatOffset(540) === 'UTC+9', 'formatOffset: UTC+0, UTC-5, UTC+5:30, UTC+9');
  // Errors.
  ok(!!TD.convert('', '12:00', 'UTC', 'America/New_York').error, 'convert: empty date errors');
  ok(!!TD.convert('2026-01-15', '', 'UTC', 'America/New_York').error, 'convert: empty time errors');
  ok(!!TD.convert('not-a-date', '12:00', 'UTC', 'America/New_York').error, 'convert: bad date errors');
  ok(!!TD.convert('2026-01-15', '25:00', 'UTC', 'America/New_York').error, 'convert: hour 25 errors');
  ok(!!TD.convertInstant('not-a-date', 'UTC').error, 'convertInstant: bad ISO errors');
  ok(!!TD.getOffsetMinutes('Mars/Olympus', new Date()).error, 'getOffsetMinutes: unknown zone errors');
  dom.window.close();
}

console.log('TIMEZONE UI');
{
  const { dom } = await loadPage('time-zone-converter/');
  const w = dom.window;
  // Defaults on load: 2026-01-15 12:00 UTC -> 07:00 New York.
  ok(w.document.querySelector('#tz-date').value === '2026-01-15', 'UI defaults: date is 2026-01-15 on load');
  ok(w.document.querySelector('#tz-time').value === '12:00', 'UI defaults: time is 12:00 on load');
  ok(w.document.querySelector('#tz-from').value === 'UTC', 'UI defaults: from zone is UTC on load');
  ok(w.document.querySelector('#tz-to').value === 'America/New_York', 'UI defaults: to zone is New York on load');
  ok(w.document.querySelector('#tz-result').textContent.includes('2026-01-15') && w.document.querySelector('#tz-result').textContent.includes('07:00'), 'UI defaults: result shows 2026-01-15 07:00 on load');
  ok(w.document.querySelector('#tz-offsets').textContent.includes('UTC-5'), 'UI defaults: offsets line shows UTC-5 for New York');
  // Convert button: July UTC -> New York (EDT).
  setVal(w, '#tz-date', '2026-07-15');
  setVal(w, '#tz-time', '12:00');
  setVal(w, '#tz-from', 'UTC');
  setVal(w, '#tz-to', 'America/New_York');
  w.document.querySelector('#convert').click();
  ok(w.document.querySelector('#tz-result').textContent.includes('08:00'), 'UI Convert: 2026-07-15 12:00 UTC -> 08:00 New York');
  ok(w.document.querySelector('#tz-offsets').textContent.includes('UTC-4'), 'UI Convert: offsets line shows UTC-4 in July');
  // Live update: changing the to-zone updates without clicking Convert.
  setVal(w, '#tz-to', 'Asia/Dhaka');
  ok(w.document.querySelector('#tz-result').textContent.includes('18:00'), 'UI live: switching to Dhaka updates result to 18:00');
  // Live update: changing the date updates.
  setVal(w, '#tz-date', '2026-01-15');
  ok(w.document.querySelector('#tz-result').textContent.includes('18:00'), 'UI live: January 12:00 UTC -> 18:00 Dhaka');
  // Swap zones: Dhaka -> UTC for the same inputs.
  setVal(w, '#tz-from', 'Asia/Dhaka');
  setVal(w, '#tz-to', 'UTC');
  setVal(w, '#tz-date', '2026-01-15');
  setVal(w, '#tz-time', '12:00');
  w.document.querySelector('#convert').click();
  ok(w.document.querySelector('#tz-result').textContent.includes('06:00'), 'UI before swap: 12:00 Dhaka -> 06:00 UTC');
  w.document.querySelector('#swap').click();
  ok(w.document.querySelector('#tz-from').value === 'UTC' && w.document.querySelector('#tz-to').value === 'Asia/Dhaka', 'UI Swap: select values exchange');
  ok(w.document.querySelector('#tz-result').textContent.includes('18:00'), 'UI Swap: result flips to 18:00 Dhaka');
  // Invalid input shows an error and clears the result.
  setVal(w, '#tz-time', '25:00');
  w.document.querySelector('#convert').click();
  ok(w.document.querySelector('#msg').textContent.length > 0 && w.document.querySelector('#tz-result').textContent === '–', 'UI invalid time shows an error and clears the result');
  // Reset restores the defaults.
  w.document.querySelector('#reset').click();
  ok(w.document.querySelector('#tz-date').value === '2026-01-15' && w.document.querySelector('#tz-time').value === '12:00' && w.document.querySelector('#tz-from').value === 'UTC' && w.document.querySelector('#tz-to').value === 'America/New_York' && w.document.querySelector('#tz-result').textContent.includes('07:00'), 'UI Reset restores 2026-01-15 12:00 UTC -> New York 07:00');
  // World clock: six zones, each with a HH:MM:SS time and a date.
  const clocks = [...w.document.querySelectorAll('#world-clock .clock')];
  ok(clocks.length === 6, 'UI world clock: exactly 6 zones shown');
  const zones = clocks.map((c) => c.getAttribute('data-zone'));
  ok(['UTC', 'America/New_York', 'Europe/London', 'Europe/Paris', 'Asia/Tokyo', 'Asia/Dhaka'].every((z) => zones.includes(z)), 'UI world clock: UTC, New York, London, Paris, Tokyo, Dhaka present');
  ok(clocks.every((c) => /^\d{2}:\d{2}:\d{2}$/.test(c.querySelector('.clock-time').textContent)), 'UI world clock: every zone shows a HH:MM:SS time');
  ok(clocks.every((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.querySelector('.clock-date').textContent)), 'UI world clock: every zone shows a YYYY-MM-DD date');
  // World clock ticks: the seconds value changes within ~2.5s.
  const first = clocks[0].querySelector('.clock-time').textContent;
  await sleep(2600);
  const later = w.document.querySelector('#world-clock .clock .clock-time').textContent;
  ok(first !== later, `UI world clock: time ticks (was ${first}, now ${later})`);
  dom.window.close();
}

console.log(`\nLOGIC-TIMEZONE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
