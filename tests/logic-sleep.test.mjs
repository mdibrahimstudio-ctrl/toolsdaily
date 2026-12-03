// Logic + UI tests for the Sleep Calculator tool (No. 92).
// Self-contained: runs with plain `node tests/logic-sleep.test.mjs`.
// The real page script is extracted from sleep-calculator/index.html and
// executed in a vm sandbox with a stub DOM, so the tested code IS the
// shipped code (window.TD_sleep pure functions + DOM wiring).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML_PATH = path.join(SITE, 'sleep-calculator', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name); }
}
function eq(a, b, name) { ok(a === b, name + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
function deepEq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }

const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// ---------------------------------------------------------------- STATIC
console.log('SLEEP STATIC');
ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/sleep-calculator/">'), 'sleep: canonical present');
ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'sleep: og:image present');
ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'sleep: twitter card present');
ok(html.includes('G-KX85CZXTR4'), 'sleep: GA4 tag present');
ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'sleep: no external resource loads except the GA4 tag');
ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'sleep: uses shared design.css');
ok(html.includes('Calculators · No. 92'), 'sleep: eyebrow is Calculators · No. 89');
ok((html.match(/<h1/g) || []).length === 1, 'sleep: exactly one h1');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'sleep: no emoji anywhere');
const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
let data = null;
try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
ok(Array.isArray(data) && data.length === 2, 'sleep: JSON-LD parses as [WebApplication, FAQPage]');
if (Array.isArray(data)) {
  const app = data.find((d) => d['@type'] === 'WebApplication');
  const faq = data.find((d) => d['@type'] === 'FAQPage');
  ok(app && app.name === 'Sleep Calculator' && app.url === 'https://toolsdaily.vercel.app/sleep-calculator/' && app.offers.price === '0', 'sleep: WebApplication schema fields correct');
  const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
    .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
  const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
  ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), 'sleep: FAQPage schema exactly matches the 3 visible FAQs');
}
const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
  .filter((m) => /download/i.test(m[1]));
ok(downloadButtons.length === 1, 'sleep: exactly ONE download button on the page');
ok((html.match(/id="download"/g) || []).length === 1, 'sleep: exactly one #download element');
ok(html.includes('download="sleep-plan.txt"'), 'sleep: download filename is sleep-plan.txt');
ok(html.includes('Download sleep plan (.txt)'), 'sleep: download button label is "Download sleep plan (.txt)"');

// Every ID the page JS touches must exist in the HTML.
const toolScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1]).find((s) => s.includes('TD_sleep'));
ok(typeof toolScript === 'string' && toolScript.length > 0, 'sleep: tool script found in page');
const jsIds = [...new Set([...toolScript.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]))];
for (const id of jsIds) {
  ok(html.includes('id="' + id + '"'), 'sleep: JS id #' + id + ' exists in HTML');
}
for (const id of ['mode-wake', 'mode-bed', 'wake-time', 'bed-time', 'fall-asleep', 'calc', 'now-btn', 'results', 'download', 'msg']) {
  ok(html.includes('id="' + id + '"'), 'sleep: required id #' + id + ' present');
}

// ------------------------------------------------------- VM + STUB DOM
function makeEl(id) {
  const el = {
    id, value: '', textContent: '', className: '', href: '#', download: '',
    clicked: false, _attrs: {}, _handlers: {}, _html: '',
    addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k]; },
    click() { this.clicked = true; },
  };
  el.classList = {
    toggle(c, force) {
      const parts = el.className.split(/\s+/).filter(Boolean);
      const has = parts.includes(c);
      const want = force === undefined ? !has : !!force;
      if (want && !has) parts.push(c);
      if (!want && has) parts.splice(parts.indexOf(c), 1);
      el.className = parts.join(' ');
    },
    contains(c) { return el.className.split(/\s+/).includes(c); },
    add(c) { if (!el.classList.contains(c)) el.className = (el.className + ' ' + c).trim(); },
    remove(c) { el.className = el.className.split(/\s+/).filter((x) => x !== c).join(' '); },
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._html; },
    set(v) { this._html = String(v); },
  });
  // Seed value/class from the matching tag in the real HTML (like a browser would).
  const tag = html.match(new RegExp('<[^>]*\\bid="' + id + '"[^>]*>', ''));
  if (tag) {
    const v = tag[0].match(/\bvalue="([^"]*)"/);
    if (v) el.value = v[1];
    const c = tag[0].match(/\bclass="([^"]*)"/);
    if (c) el.className = c[1];
  }
  return el;
}
const elements = {};
function getEl(id) {
  if (!elements[id]) elements[id] = makeEl(id);
  return elements[id];
}
let capturedBlob = null;
class FakeBlob {
  constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; }
}
const sandbox = {
  console,
  document: {
    getElementById: (id) => getEl(id),
    createElement: (tag) => makeEl('created-' + tag),
  },
  navigator: {},
  Blob: FakeBlob,
  URL: {
    createObjectURL(b) { capturedBlob = b; return 'blob:fake-url'; },
    revokeObjectURL() {},
  },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(toolScript, sandbox);
const TD = sandbox.window.TD_sleep;
ok(TD && typeof TD.parseTime === 'function', 'sleep: window.TD_sleep exposed');
function fire(el, ev) { (el._handlers[ev] || []).forEach((fn) => fn.call(el)); }

// ------------------------------------------------------------- parseTime
console.log('SLEEP parseTime');
eq(TD.parseTime('07:00'), 420, 'parseTime 07:00 -> 420');
eq(TD.parseTime('23:00'), 1380, 'parseTime 23:00 -> 1380');
eq(TD.parseTime('00:00'), 0, 'parseTime 00:00 -> 0');
eq(TD.parseTime('12:00'), 720, 'parseTime 12:00 -> 720');
eq(TD.parseTime('00:30'), 30, 'parseTime 00:30 -> 30');
eq(TD.parseTime('12:30'), 750, 'parseTime 12:30 -> 750');
eq(TD.parseTime('7:00'), 420, 'parseTime 7:00 (1-digit hour) -> 420');
eq(TD.parseTime('23:59'), 1439, 'parseTime 23:59 -> 1439');
eq(TD.parseTime(''), null, 'parseTime empty -> null');
eq(TD.parseTime(null), null, 'parseTime null -> null');
eq(TD.parseTime('25:00'), null, 'parseTime 25:00 invalid');
eq(TD.parseTime('24:00'), null, 'parseTime 24:00 invalid');
eq(TD.parseTime('12:60'), null, 'parseTime 12:60 invalid');
eq(TD.parseTime('abc'), null, 'parseTime abc invalid');
eq(TD.parseTime('7'), null, 'parseTime 7 (no minutes) invalid');
eq(TD.parseTime('07:00:00'), null, 'parseTime 07:00:00 (seconds) invalid');
eq(TD.parseTime('12:5'), null, 'parseTime 12:5 (1-digit minutes) invalid');
eq(TD.parseTime('-1:00'), null, 'parseTime -1:00 invalid');

// ------------------------------------------------------------- formatTime
console.log('SLEEP formatTime');
eq(TD.formatTime(0), '12:00 AM', 'formatTime 0 -> 12:00 AM');
eq(TD.formatTime(30), '12:30 AM', 'formatTime 30 -> 12:30 AM');
eq(TD.formatTime(45), '12:45 AM', 'formatTime 45 -> 12:45 AM');
eq(TD.formatTime(60), '1:00 AM', 'formatTime 60 -> 1:00 AM');
eq(TD.formatTime(135), '2:15 AM', 'formatTime 135 -> 2:15 AM');
eq(TD.formatTime(420), '7:00 AM', 'formatTime 420 -> 7:00 AM');
eq(TD.formatTime(495), '8:15 AM', 'formatTime 495 -> 8:15 AM');
eq(TD.formatTime(720), '12:00 PM', 'formatTime 720 -> 12:00 PM (noon, not AM)');
eq(TD.formatTime(750), '12:30 PM', 'formatTime 750 -> 12:30 PM');
eq(TD.formatTime(780), '1:00 PM', 'formatTime 780 -> 1:00 PM');
eq(TD.formatTime(1305), '9:45 PM', 'formatTime 1305 -> 9:45 PM');
eq(TD.formatTime(1395), '11:15 PM', 'formatTime 1395 -> 11:15 PM');
eq(TD.formatTime(1439), '11:59 PM', 'formatTime 1439 -> 11:59 PM');
eq(TD.formatTime(1440), '12:00 AM', 'formatTime 1440 wraps -> 12:00 AM');
eq(TD.formatTime(-45), '11:15 PM', 'formatTime -45 wraps -> 11:15 PM');
eq(TD.formatTime(1500), '1:00 AM', 'formatTime 1500 wraps -> 1:00 AM');

// ------------------------------------------------------- bedtimesForWake
console.log('SLEEP bedtimesForWake');
eq(TD.CYCLE_MIN, 90, 'CYCLE_MIN is 90');
deepEq(TD.CYCLES, [6, 5, 4, 3], 'cycle counts are 6, 5, 4, 3');
// Exact brief values: wake 7:00 AM, fall asleep 15 min.
const wake7 = TD.bedtimesForWake(420, 15);
eq(wake7.length, 4, 'wake 7:00 fall 15 -> 4 suggestions');
deepEq(wake7.map((r) => r.cycles), [6, 5, 4, 3], 'wake 7:00: cycles 6,5,4,3 in order');
deepEq(wake7.map((r) => r.minutes), [1305, 1395, 45, 135], 'wake 7:00 fall 15 -> minutes 1305,1395,45,135');
deepEq(wake7.map((r) => r.time), ['9:45 PM', '11:15 PM', '12:45 AM', '2:15 AM'], 'wake 7:00 fall 15 -> 9:45 PM, 11:15 PM, 12:45 AM, 2:15 AM');
deepEq(wake7.map((r) => r.hours), [9, 7.5, 6, 4.5], 'wake 7:00: hours 9, 7.5, 6, 4.5');
eq(wake7[0].cycles, 6, 'wake 7:00: first suggestion is 6 cycles (best)');
eq(TD.bedtimesForWake(420, 0)[0].time, '10:00 PM', 'wake 7:00 fall 0 -> 6 cycles 10:00 PM');
eq(TD.bedtimesForWake(420, 0)[0].minutes, 1320, 'wake 7:00 fall 0 -> 6 cycles 1320 min');
eq(TD.bedtimesForWake(420, 30)[0].time, '9:30 PM', 'wake 7:00 fall 30 -> 6 cycles 9:30 PM');
eq(TD.bedtimesForWake(420, 30)[1].time, '11:00 PM', 'wake 7:00 fall 30 -> 5 cycles 11:00 PM');
eq(TD.bedtimesForWake(420, 30)[3].time, '2:00 AM', 'wake 7:00 fall 30 -> 3 cycles 2:00 AM');
// Midnight wrap: wake 12:30 AM.
const wake1230 = TD.bedtimesForWake(30, 15);
deepEq(wake1230.map((r) => r.time), ['3:15 PM', '4:45 PM', '6:15 PM', '7:45 PM'], 'wake 12:30 AM fall 15 wraps past midnight correctly');
deepEq(wake1230.map((r) => r.minutes), [915, 1005, 1095, 1185], 'wake 12:30 AM: minutes wrap to afternoon/evening');
// Noon wake.
const wakeNoon = TD.bedtimesForWake(720, 15);
eq(wakeNoon[0].time, '2:45 AM', 'wake 12:00 PM fall 15 -> 6 cycles 2:45 AM');
eq(wakeNoon[1].time, '4:15 AM', 'wake 12:00 PM fall 15 -> 5 cycles 4:15 AM');
// PM wake.
eq(TD.bedtimesForWake(1080, 15)[0].time, '8:45 AM', 'wake 6:00 PM fall 15 -> 6 cycles 8:45 AM');

// ------------------------------------------------------- wakeTimesForBed
console.log('SLEEP wakeTimesForBed');
// Exact brief values: bed 11:00 PM, fall asleep 15 min.
const bed11 = TD.wakeTimesForBed(1380, 15);
eq(bed11.length, 4, 'bed 11:00 PM fall 15 -> 4 suggestions');
deepEq(bed11.map((r) => r.cycles), [6, 5, 4, 3], 'bed 11:00 PM: cycles 6,5,4,3 in order');
deepEq(bed11.map((r) => r.minutes), [495, 405, 315, 225], 'bed 11:00 PM fall 15 -> minutes 495,405,315,225');
deepEq(bed11.map((r) => r.time), ['8:15 AM', '6:45 AM', '5:15 AM', '3:45 AM'], 'bed 11:00 PM fall 15 -> 8:15 AM, 6:45 AM, 5:15 AM, 3:45 AM');
deepEq(bed11.map((r) => r.hours), [9, 7.5, 6, 4.5], 'bed 11:00 PM: hours 9, 7.5, 6, 4.5');
eq(TD.wakeTimesForBed(1380, 0)[0].time, '8:00 AM', 'bed 11:00 PM fall 0 -> 6 cycles 8:00 AM');
eq(TD.wakeTimesForBed(1380, 0)[1].time, '6:30 AM', 'bed 11:00 PM fall 0 -> 5 cycles 6:30 AM');
eq(TD.wakeTimesForBed(1380, 30)[0].time, '8:30 AM', 'bed 11:00 PM fall 30 -> 6 cycles 8:30 AM');
eq(TD.wakeTimesForBed(1380, 30)[3].time, '4:00 AM', 'bed 11:00 PM fall 30 -> 3 cycles 4:00 AM');
// Midnight / early-morning beds.
eq(TD.wakeTimesForBed(0, 15)[0].time, '9:15 AM', 'bed 12:00 AM fall 15 -> 6 cycles 9:15 AM');
eq(TD.wakeTimesForBed(60, 15)[0].time, '10:15 AM', 'bed 1:00 AM fall 15 -> 6 cycles 10:15 AM');
eq(TD.wakeTimesForBed(1410, 15)[0].time, '8:45 AM', 'bed 11:30 PM fall 15 wraps -> 6 cycles 8:45 AM');
eq(TD.wakeTimesForBed(720, 15)[0].time, '9:15 PM', 'bed 12:00 PM fall 15 -> 6 cycles 9:15 PM');

// ------------------------------------------------- hoursLabel / day hints
console.log('SLEEP labels + hints');
eq(TD.cycleHours(6), 9, 'cycleHours 6 -> 9');
eq(TD.cycleHours(5), 7.5, 'cycleHours 5 -> 7.5');
eq(TD.hoursLabel(6), '9 hours', 'hoursLabel 6 -> 9 hours');
eq(TD.hoursLabel(5), '7.5 hours', 'hoursLabel 5 -> 7.5 hours');
eq(TD.wakeModeDayHint(1305, 420), 'tonight', 'bedtime 9:45 PM before 7:00 AM wake -> tonight');
eq(TD.wakeModeDayHint(45, 420), 'early morning', 'bedtime 12:45 AM before 7:00 AM wake -> early morning');
eq(TD.bedModeDayHint(495, 1380), 'tomorrow morning', 'wake 8:15 AM after 11:00 PM bed -> tomorrow morning');
eq(TD.bedModeDayHint(555, 0), 'later today', 'wake 9:15 AM after 12:00 AM bed -> later today');

// ---------------------------------------------------------- buildPlanText
console.log('SLEEP buildPlanText');
const planWake = TD.buildPlanText('wake', 420, 15, wake7);
ok(planWake.includes('Wake up at: 7:00 AM'), 'plan (wake): states wake time');
ok(planWake.includes('Time to fall asleep: 15 minutes'), 'plan (wake): states fall-asleep time');
ok(planWake.includes('- 9:45 PM (tonight) — 6 cycles, 9 hours of sleep'), 'plan (wake): 6-cycle line exact');
ok(planWake.includes('- 11:15 PM (tonight) — 5 cycles, 7.5 hours of sleep'), 'plan (wake): 5-cycle line exact');
ok(planWake.includes('- 12:45 AM (early morning) — 4 cycles, 6 hours of sleep'), 'plan (wake): 4-cycle line exact');
ok(planWake.includes('- 2:15 AM (early morning) — 3 cycles, 4.5 hours of sleep'), 'plan (wake): 3-cycle line exact');
const planBed = TD.buildPlanText('bed', 1380, 15, bed11);
ok(planBed.includes('Bedtime: 11:00 PM'), 'plan (bed): states bedtime');
ok(planBed.includes('- 8:15 AM (tomorrow morning) — 6 cycles, 9 hours of sleep'), 'plan (bed): 6-cycle line exact');
ok(planBed.includes('- 6:45 AM (tomorrow morning) — 5 cycles, 7.5 hours of sleep'), 'plan (bed): 5-cycle line exact');
ok(planBed.includes('sleep-calculator'), 'plan: includes page link');

// ------------------------------------------------------------- DOM wiring
console.log('SLEEP DOM');
// On load the page auto-calculates the defaults (wake 7:00 AM, fall 15).
const resultsEl = getEl('results');
ok(resultsEl.innerHTML.includes('9:45 PM'), 'DOM: default load shows 9:45 PM');
ok(resultsEl.innerHTML.includes('11:15 PM'), 'DOM: default load shows 11:15 PM');
ok(resultsEl.innerHTML.includes('12:45 AM'), 'DOM: default load shows 12:45 AM');
ok(resultsEl.innerHTML.includes('2:15 AM'), 'DOM: default load shows 2:15 AM');
ok((resultsEl.innerHTML.match(/data-cycles="/g) || []).length === 4, 'DOM: default load renders 4 suggestions with data-cycles');
ok(resultsEl.innerHTML.includes('data-cycles="6"'), 'DOM: a suggestion carries data-cycles="6"');
ok(getEl('summary').textContent.includes('9:45 PM'), 'DOM: summary names the best bedtime 9:45 PM');
// Wake at 7:00 quick button.
getEl('wake-time').value = '06:00';
fire(getEl('wake7-btn'), 'click');
eq(getEl('wake-time').value, '07:00', 'DOM: Wake at 7:00 sets wake-time to 07:00');
ok(resultsEl.innerHTML.includes('9:45 PM'), 'DOM: Wake at 7:00 recalculates to 9:45 PM');
// Fall-asleep 0 via the input.
getEl('fall-asleep').value = '0';
fire(getEl('calc'), 'click');
ok(resultsEl.innerHTML.includes('10:00 PM'), 'DOM: fall-asleep 0 -> best bedtime 10:00 PM');
// Bedtime now quick button switches to bed mode and uses the current time.
fire(getEl('now-btn'), 'click');
ok(/^\d{2}:\d{2}$/.test(getEl('bed-time').value), 'DOM: Bedtime now fills bed-time with current HH:MM');
eq(getEl('mode-bed').getAttribute('aria-selected'), 'true', 'DOM: Bedtime now switches to bed mode');
ok((resultsEl.innerHTML.match(/data-cycles="/g) || []).length === 4, 'DOM: bed mode renders 4 wake-time suggestions');
ok(/AM|PM/.test(resultsEl.innerHTML), 'DOM: bed mode suggestions use 12-hour AM/PM');
// Invalid time: error message, no results.
fire(getEl('mode-wake'), 'click');
getEl('wake-time').value = '25:00';
fire(getEl('calc'), 'click');
ok(getEl('msg').textContent.toLowerCase().includes('valid'), 'DOM: invalid wake time shows a "valid time" error');
eq(resultsEl.innerHTML, '', 'DOM: invalid wake time clears results');
// Invalid fall-asleep.
getEl('wake-time').value = '07:00';
getEl('fall-asleep').value = '200';
fire(getEl('calc'), 'click');
ok(getEl('msg').textContent.includes('0 and 120'), 'DOM: fall-asleep 200 shows range error');
// Download: Blob download of the current plan, filename sleep-plan.txt.
getEl('fall-asleep').value = '15';
fire(getEl('calc'), 'click');
capturedBlob = null;
getEl('dl').clicked = false;
fire(getEl('download'), 'click');
ok(getEl('dl').clicked, 'DOM: download triggers the hidden link click');
eq(getEl('dl').download, 'sleep-plan.txt', 'DOM: download filename is sleep-plan.txt');
ok(capturedBlob !== null, 'DOM: download creates a Blob');
const planText = capturedBlob ? capturedBlob.parts.join('') : '';
ok(planText.includes('9:45 PM'), 'DOM: downloaded plan contains 9:45 PM');
ok(planText.includes('Wake up at: 7:00 AM'), 'DOM: downloaded plan contains the wake time');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
