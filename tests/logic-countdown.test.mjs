// Logic + UI tests for Countdown to Date (2026-11-29 daily tool, No. 71).
// Drives the real page code through jsdom; core functions are window.TD_countdown.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8798/';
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

console.log('COUNTDOWN STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'countdown-to-date', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Calculators · No. 71</p>'), 'countdown: eyebrow is Calculators · No. 71');
  ok(html.includes('<h1 class="rise rise-1">Countdown to Date</h1>'), 'countdown: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'countdown: exactly one H1');
  ok(html.includes('<title>Countdown to Date — Free Countdown Timer — ToolsDaily</title>'), 'countdown: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/countdown-to-date/">'), 'countdown: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'countdown: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'countdown: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/countdown-to-date/">'), 'countdown: og:url present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'countdown: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'countdown: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'countdown: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'countdown: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'countdown: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'countdown: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Countdown to Date' && app.url === 'https://toolsdaily.vercel.app/countdown-to-date/' && app.offers.price === '0', 'countdown: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `countdown: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'countdown: NO #download button and NO #dl anchor (shown values only)');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['date-difference-calculator', 'stopwatch-countdown-timer', 'age-calculator', 'time-zone-converter', 'unix-timestamp-converter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'countdown: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'countdown: More-tools nav links the 5 related tools');
  ok(nav.indexOf('date-difference-calculator') < nav.indexOf('stopwatch-countdown-timer') && nav.indexOf('stopwatch-countdown-timer') < nav.indexOf('age-calculator') && nav.indexOf('age-calculator') < nav.indexOf('time-zone-converter') && nav.indexOf('time-zone-converter') < nav.indexOf('unix-timestamp-converter'), 'countdown: More-tools nav links are in the required order');
  ok(nav.includes('>Date Difference Calculator<') && nav.includes('>Stopwatch &amp; Countdown Timer<') && nav.includes('>Age Calculator<') && nav.includes('>Time Zone Converter<') && nav.includes('>Unix Timestamp Converter<'), 'countdown: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'countdown: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'countdown: no emoji anywhere on the page');
  for (const id of ['#event-name', '#target-date', '#target-time', '#start', '#reset', '#copy-link', '#msg', '#cd-status', '#cd-summary', '#cd-days', '#cd-hours', '#cd-mins', '#cd-secs']) {
    ok(html.includes(`id="${id.slice(1)}"`), `countdown: element ${id} present`);
  }
  ok((html.match(/data-preset="/g) || []).length === 4, 'countdown: exactly 4 preset buttons');
  for (const p of ['newyear', 'christmas', 'valentines', '30days']) {
    ok(html.includes(`data-preset="${p}"`), `countdown: preset ${p} present`);
  }
}

console.log('COUNTDOWN CORE');
{
  const { dom, jsErrors } = await loadPage('countdown-to-date/');
  const w = dom.window, TD = w.TD_countdown;
  ok(jsErrors === 0, `countdown: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.diffParts === 'function' && typeof TD.buildShareUrl === 'function' && typeof TD.parseShareParams === 'function', 'TD_countdown exposed with diffParts, buildShareUrl, parseShareParams');
  const eq = (a, b) => a.days === b.days && a.hours === b.hours && a.minutes === b.minutes && a.seconds === b.seconds && a.passed === b.passed;
  // Hand-computed on FIXED dates (never "now").
  const from = Date.UTC(2026, 0, 1, 0, 0, 0);
  ok(eq(TD.diffParts(Date.UTC(2026, 0, 2, 1, 2, 3), from), { days: 1, hours: 1, minutes: 2, seconds: 3, passed: false }), 'diffParts 2026-01-01 -> 2026-01-02T01:02:03Z = 1d 1h 2m 3s');
  ok(eq(TD.diffParts(Date.UTC(2027, 0, 1, 0, 0, 0), from), { days: 365, hours: 0, minutes: 0, seconds: 0, passed: false }), 'diffParts 2026-01-01 -> 2027-01-01 = 365 days');
  ok(eq(TD.diffParts(Date.UTC(2026, 0, 1, 0, 0, 0), from), { days: 0, hours: 0, minutes: 0, seconds: 0, passed: false }), 'diffParts same instant = 0, not passed');
  ok(eq(TD.diffParts(Date.UTC(2026, 0, 1, 0, 0, 1), from), { days: 0, hours: 0, minutes: 0, seconds: 1, passed: false }), 'diffParts +1 second');
  // Past target: passed=true, parts are the positive elapsed time.
  const past = TD.diffParts(Date.UTC(2025, 11, 30, 22, 57, 57), from);
  ok(past.passed === true && past.days === 1 && past.hours === 1 && past.minutes === 2 && past.seconds === 3, 'diffParts past target: passed=true, elapsed 1d 1h 2m 3s (positive, no negatives)');
  const past2 = TD.diffParts(Date.UTC(2025, 0, 1, 0, 0, 0), from);
  ok(past2.passed === true && past2.days === 365 && past2.hours === 0 && past2.minutes === 0 && past2.seconds === 0, 'diffParts 2025-01-01 -> 2026-01-01 elapsed = 365 days');
  // Leap day: 2028 is a leap year, so 2028-02-29 exists and is a valid target.
  const leap = TD.diffParts(Date.UTC(2028, 1, 29, 0, 0, 0), from);
  ok(leap.passed === false && leap.days === 789, 'diffParts 2026-01-01 -> leap day 2028-02-29 = 789 days');
  // parseTarget: valid, leap day, and invalid inputs.
  {
    const t = TD.parseTarget('2028-02-29', '00:00');
    const d = new Date(t);
    ok(d.getFullYear() === 2028 && d.getMonth() === 1 && d.getDate() === 29 && d.getHours() === 0 && d.getMinutes() === 0, 'parseTarget accepts leap day 2028-02-29');
  }
  {
    const t = TD.parseTarget('2028-02-29', '12:30');
    const d = new Date(t);
    ok(d.getFullYear() === 2028 && d.getMonth() === 1 && d.getDate() === 29 && d.getHours() === 12 && d.getMinutes() === 30, 'parseTarget 2028-02-29 12:30 round-trips through local fields');
  }
  ok(TD.parseTarget('2027-02-29', '00:00') === null, 'parseTarget rejects 2027-02-29 (not a leap year)');
  ok(TD.parseTarget('2026-13-01', '00:00') === null, 'parseTarget rejects month 13');
  ok(TD.parseTarget('', '00:00') === null, 'parseTarget rejects empty date');
  ok(TD.parseTarget('2026-01-01', '25:00') === null, 'parseTarget rejects hour 25');
  // Share URL round-trip.
  const url = TD.buildShareUrl('2027-06-15', '09:30', 'Summer Trip');
  const back = TD.parseShareParams(url.split('?')[1] ? '?' + url.split('?')[1] : '');
  ok(back.date === '2027-06-15' && back.time === '09:30' && back.name === 'Summer Trip', 'share URL round-trips date/time/name');
  const url2 = TD.buildShareUrl('2028-02-29', '00:00', "Valentine's Day");
  const back2 = TD.parseShareParams('?' + url2.split('?')[1]);
  ok(back2.date === '2028-02-29' && back2.name === "Valentine's Day", 'share URL round-trips leap day + apostrophe in name');
  ok(TD.parseShareParams('?date=not-a-date&time=99:99').date === null && TD.parseShareParams('?date=not-a-date&time=99:99').time === null, 'parseShareParams rejects malformed date/time');
  ok(TD.parseShareParams('').date === null && TD.parseShareParams('').time === null && TD.parseShareParams('').name === null, 'parseShareParams empty query returns nulls');
  // Presets land on the right dates (fixed reference "now").
  const ref = new Date(2026, 5, 15, 10, 0, 0); // 2026-06-15
  ok(TD.presetDate('newyear', ref).date === '2027-01-01', 'preset New Year from 2026-06-15 -> 2027-01-01');
  ok(TD.presetDate('christmas', ref).date === '2026-12-25', 'preset Christmas from 2026-06-15 -> 2026-12-25');
  ok(TD.presetDate('christmas', new Date(2026, 11, 26)).date === '2027-12-25', 'preset Christmas after Dec 25 rolls to next year');
  ok(TD.presetDate('valentines', ref).date === '2027-02-14', 'preset Valentine\'s Day from 2026-06-15 -> 2027-02-14');
  ok(TD.presetDate('valentines', new Date(2026, 0, 10)).date === '2026-02-14', 'preset Valentine\'s Day from 2026-01-10 -> 2026-02-14');
  ok(TD.presetDate('30days', ref).date === '2026-07-15', 'preset 30 days from 2026-06-15 -> 2026-07-15');
  dom.window.close();
}

console.log('COUNTDOWN UI');
{
  const { dom } = await loadPage('countdown-to-date/');
  const w = dom.window;
  const txt = (sel) => w.document.querySelector(sel).textContent;
  // Defaults on load: next New Year pre-filled and ticking.
  ok(w.document.querySelector('#event-name').value === 'New Year', 'UI defaults: event name is New Year on load');
  ok(/^\d{4}-01-01$/.test(w.document.querySelector('#target-date').value), 'UI defaults: target date is next Jan 1 on load');
  ok(txt('#cd-days') !== '–' && /^\d+$/.test(txt('#cd-days')), 'UI defaults: days number is shown on load');
  ok(/^\d{2}$/.test(txt('#cd-hours')) && /^\d{2}$/.test(txt('#cd-mins')) && /^\d{2}$/.test(txt('#cd-secs')), 'UI defaults: hours/mins/secs are two-digit on load');
  ok(txt('#cd-summary').includes('days left'), 'UI defaults: summary shows "days left"');
  // Set a far-future date: numbers appear and the summary names the event.
  setVal(w, '#event-name', 'Test Event');
  setVal(w, '#target-date', '2030-01-01');
  setVal(w, '#target-time', '00:00');
  w.document.querySelector('#start').click();
  await sleep(1200);
  ok(/^\d+$/.test(txt('#cd-days')) && Number(txt('#cd-days')) > 1000, 'UI future date: days number appears and is > 1000');
  ok(txt('#cd-summary').includes('Test Event') && txt('#cd-summary').includes('days left'), 'UI future date: summary names the event and says days left');
  // Live tick: seconds change within ~2.5s.
  const s1 = txt('#cd-secs');
  await sleep(2100);
  ok(txt('#cd-secs') !== s1, `UI live tick: seconds changed (${s1} -> ${txt('#cd-secs')})`);
  // Past date: "already passed", no negative numbers anywhere.
  setVal(w, '#event-name', 'Old Event');
  setVal(w, '#target-date', '2020-01-01');
  setVal(w, '#target-time', '00:00');
  w.document.querySelector('#start').click();
  await sleep(150);
  ok(txt('#cd-status').includes('already passed'), 'UI past date: status says "already passed"');
  ok(!txt('#cd-days').startsWith('-') && !txt('#cd-hours').startsWith('-') && !txt('#cd-mins').startsWith('-') && !txt('#cd-secs').startsWith('-'), 'UI past date: no negative numbers in the display');
  ok(txt('#cd-summary').includes('ago'), 'UI past date: summary says how long ago');
  // Preset button fills the fields.
  w.document.querySelector('[data-preset="christmas"]').click();
  await sleep(150);
  ok(w.document.querySelector('#event-name').value === 'Christmas' && /-12-25$/.test(w.document.querySelector('#target-date').value), 'UI preset Christmas fills name + Dec 25 date');
  w.document.querySelector('[data-preset="30days"]').click();
  await sleep(150);
  ok(w.document.querySelector('#event-name').value === '30 days from now', 'UI preset 30 days fills the name');
  // Copy share link writes a URL with the params (stubbed clipboard).
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  setVal(w, '#event-name', 'My Party');
  setVal(w, '#target-date', '2027-06-15');
  setVal(w, '#target-time', '09:30');
  w.document.querySelector('#copy-link').click();
  await sleep(150);
  ok(copied && copied.includes('date=2027-06-15') && copied.includes('time=09%3A30') && copied.includes('name=My+Party'), 'UI copy share link writes a URL with date/time/name params');
  ok(txt('#share-msg') === 'Share link copied to clipboard.' && w.document.querySelector('#share-msg').className === 'msg ok', 'UI copy share link shows a visible success message');
  // Reset restores the New Year default.
  w.document.querySelector('#reset').click();
  await sleep(150);
  ok(w.document.querySelector('#event-name').value === 'New Year' && /^\d{4}-01-01$/.test(w.document.querySelector('#target-date').value), 'UI Reset restores the New Year default');
  // Empty date shows an error.
  setVal(w, '#target-date', '');
  w.document.querySelector('#start').click();
  await sleep(100);
  ok(txt('#msg').length > 0, 'UI empty date shows an error message');
  dom.window.close();
}

console.log('COUNTDOWN SHARE PARAMS');
{
  // Load with ?date= &time= &name= : the page pre-fills the countdown.
  const { dom, jsErrors } = await loadPage('countdown-to-date/?date=2027-06-15&time=09%3A30&name=Summer+Trip');
  const w = dom.window;
  ok(jsErrors === 0, `countdown share: zero JS errors on load (${jsErrors})`);
  ok(w.document.querySelector('#event-name').value === 'Summer Trip', 'share load: event name pre-filled from ?name=');
  ok(w.document.querySelector('#target-date').value === '2027-06-15', 'share load: date pre-filled from ?date=');
  ok(w.document.querySelector('#target-time').value === '09:30', 'share load: time pre-filled from ?time=');
  ok(/^\d+$/.test(w.document.querySelector('#cd-days').textContent), 'share load: countdown numbers appear for the shared date');
  ok(w.document.querySelector('#cd-summary').textContent.includes('Summer Trip'), 'share load: summary names the shared event');
  dom.window.close();
}

console.log(`\nLOGIC-COUNTDOWN TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
