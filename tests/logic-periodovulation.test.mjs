// Logic + UI tests for the Period & Ovulation Calculator (2026-12-04 daily tool).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_periodOvulation), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-periodovulation.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const html = fs.readFileSync(path.join(SITE, 'period-ovulation-calculator', 'index.html'), 'utf8');

console.log('PERIODOVULATION STATIC');
{
  ok(html.includes('<title>Period &amp; Ovulation Calculator — Next Period, Fertile Window &amp; Ovulation — ToolsDaily</title>'), 'periodovulation: title present');
  ok(html.includes('<meta name="description" content="Free period and ovulation calculator: find your next periods, fertile window and ovulation day from your last period and cycle length. All in your browser.">'), 'periodovulation: description present');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/period-ovulation-calculator/">'), 'periodovulation: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'periodovulation: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'periodovulation: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/period-ovulation-calculator/">'), 'periodovulation: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'periodovulation: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'periodovulation: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'periodovulation: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'periodovulation: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'periodovulation: skip link present');
  ok(html.includes('id="theme-toggle"'), 'periodovulation: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'periodovulation: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Period & Ovulation Calculator' && app.url === 'https://toolsdaily.vercel.app/period-ovulation-calculator/' && app.offers.price === '0', 'periodovulation: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `periodovulation: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'periodovulation: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 97</p>'), 'periodovulation: eyebrow is Calculators · No. 97');
  ok(html.includes('<h1 class="rise rise-1">Period &amp; Ovulation Calculator</h1>'), 'periodovulation: h1 present');
  ok((html.match(/<h1/g) || []).length === 1, 'periodovulation: exactly ONE h1');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'periodovulation: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'periodovulation: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['pregnancy-due-date-calculator', 'age-calculator', 'date-difference-calculator', 'countdown-to-date', 'working-days-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'periodovulation: More-tools nav links exactly its 5 related tools');
  ok((html.match(/<button[^>]*id="download"/g) || []).length === 1, 'periodovulation: exactly ONE download button on the page');
  ok(html.includes('Download summary (.txt)'), 'periodovulation: download button label is "Download summary (.txt)"');
  ok(html.includes('<a id="dl" class="hidden" href="#" download="period-ovulation-summary.txt">'), 'periodovulation: hidden download anchor uses period-ovulation-summary.txt');
  ok(html.includes('Date.UTC') && html.includes('getUTCDay'), 'periodovulation: date math uses UTC (Date.UTC / getUTCDay)');
  ok(html.includes('Estimates only') && html.includes('not medical advice'), 'periodovulation: sensitive non-medical-advice note present');
  const requiredIds = ['lmp', 'cycle', 'periodlen', 'calc', 'msg', 'results', 'r-next', 'r-ovulation', 'r-fertile', 'r-cycle-day', 'more-results', 'next-list', 'calendar-title', 'calendar', 'download', 'dl'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `periodovulation: element #${id} exists`);
  }
}

// ---- Load the real page script in a vm with a stub DOM ----
function makeEl(id, cls) {
  const el = {
    id, value: '', checked: false, textContent: '', innerHTML: '', className: cls || '', href: '#', download: '',
    _listeners: {}, _classes: new Set((cls || '').split(/\s+/).filter(Boolean)), _attrs: {},
    classList: {
      add(c) { el._classes.add(c); },
      remove(c) { el._classes.delete(c); },
      contains(c) { return el._classes.has(c); },
      toggle(c, force) { if (force === undefined) { el._classes.has(c) ? el._classes.delete(c) : el._classes.add(c); } else if (force) { el._classes.add(c); } else { el._classes.delete(c); } },
    },
    addEventListener(ev, fn) { (el._listeners[ev] = el._listeners[ev] || []).push(fn); },
    click() { (el._listeners.click || []).forEach((fn) => fn.call(el)); },
    setAttribute(k, v) { el._attrs[k] = String(v); },
    getAttribute(k) { return k in el._attrs ? el._attrs[k] : null; },
  };
  return el;
}
const els = {};
for (const m of html.matchAll(/<([a-zA-Z0-9]+)[^>]*\sid="([^"]+)"[^>]*>/g)) {
  const tag = m[1], id = m[2];
  const clsMatch = m[0].match(/class="([^"]*)"/);
  els[id] = makeEl(id, clsMatch ? clsMatch[1] : '');
}
// Defaults from the markup: cycle = 28, period length = 5.
els.cycle.value = '28';
els.periodlen.value = '5';

let lastBlobParts = null;
class CapBlob { constructor(parts) { lastBlobParts = parts; } }
const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
  Blob: CapBlob,
  URL: { createObjectURL: () => 'blob:mock-url', revokeObjectURL: () => {} },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_periodOvulation'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'periodovulation: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_periodOvulation;

console.log('PERIODOVULATION CORE');
{
  ok(TD && typeof TD.predict === 'function' && typeof TD.buildSummary === 'function' && typeof TD.buildCalendar === 'function' && typeof TD.parseDate === 'function', 'TD_periodOvulation exposed with predict/buildSummary/buildCalendar/parseDate');

  // Canonical sample: LMP 2026-11-01, cycle 28, period 5
  let r = TD.predict('2026-11-01', 28, 5);
  ok(r.nextPeriod === '2026-11-29', 'canonical: next period = 2026-11-29');
  ok(r.ovulation === '2026-11-15', 'canonical: ovulation = 2026-11-15');
  ok(r.fertileStart === '2026-11-10' && r.fertileEnd === '2026-11-15', 'canonical: fertile window 2026-11-10 -> 2026-11-15');
  ok(JSON.stringify(r.nextPeriods) === JSON.stringify(['2026-11-29', '2026-12-27', '2027-01-24']), 'canonical: next 3 periods = 2026-11-29, 2026-12-27, 2027-01-24');
  ok(!r.error, 'canonical: no error');
  // Following periods after the next one (LMP + 28x2, x3, x4)
  ok(TD.fmtISO(TD.parseDate('2026-11-01') + 2 * 28 * 86400000) === '2026-12-27', 'canonical: LMP + 56 days = 2026-12-27');
  ok(TD.fmtISO(TD.parseDate('2026-11-01') + 3 * 28 * 86400000) === '2027-01-24', 'canonical: LMP + 84 days = 2027-01-24');
  ok(TD.fmtISO(TD.parseDate('2026-11-01') + 4 * 28 * 86400000) === '2027-02-21', 'canonical: LMP + 112 days = 2027-02-21');

  // Cycle 21 variant
  r = TD.predict('2026-11-01', 21, 5);
  ok(r.nextPeriod === '2026-11-22', 'cycle 21: next period = 2026-11-22');
  ok(r.ovulation === '2026-11-08', 'cycle 21: ovulation = 2026-11-08');
  ok(r.fertileStart === '2026-11-03' && r.fertileEnd === '2026-11-08', 'cycle 21: fertile window 2026-11-03 -> 2026-11-08');
  ok(JSON.stringify(r.nextPeriods) === JSON.stringify(['2026-11-22', '2026-12-13', '2027-01-03']), 'cycle 21: next 3 periods = 2026-11-22, 2026-12-13, 2027-01-03');

  // Cycle 35 variant (longest allowed)
  r = TD.predict('2026-11-01', 35, 5);
  ok(r.nextPeriod === '2026-12-06' && r.ovulation === '2026-11-22', 'cycle 35: next period 2026-12-06, ovulation 2026-11-22');
  ok(r.fertileStart === '2026-11-17' && r.fertileEnd === '2026-11-22', 'cycle 35: fertile window 2026-11-17 -> 2026-11-22');

  // Fertile window is exactly 6 days, ending on ovulation day
  r = TD.predict('2026-11-01', 28, 5);
  ok(Math.round((TD.parseDate(r.fertileEnd) - TD.parseDate(r.fertileStart)) / 86400000) === 5, 'fertile window spans exactly 6 days inclusive');
  ok(r.fertileEnd === r.ovulation, 'fertile window ends on ovulation day');
  ok(Math.round((TD.parseDate(r.nextPeriod) - TD.parseDate(r.ovulation)) / 86400000) === 14, 'ovulation is exactly 14 days before the next period');

  // Current cycle day (deterministic via the optional today argument)
  r = TD.predict('2026-11-01', 28, 5, '2026-11-01');
  ok(r.cycleDayToday === 1, 'cycle day is 1 on the LMP date itself');
  r = TD.predict('2026-11-01', 28, 5, '2026-11-10');
  ok(r.cycleDayToday === 10, 'cycle day is 10 on 2026-11-10');
  r = TD.predict('2026-11-01', 28, 5, '2026-11-28');
  ok(r.cycleDayToday === 28, 'cycle day is 28 on the day before the next period');
  r = TD.predict('2026-11-01', 28, 5, '2026-11-29');
  ok(r.cycleDayToday === null, 'cycle day is null once the next period starts');
  r = TD.predict('2026-11-01', 28, 5, '2026-10-31');
  ok(r.cycleDayToday === null, 'cycle day is null before the LMP date');
  r = TD.predict('2026-11-01', 28, 5, '2027-01-05');
  ok(r.cycleDayToday === null, 'cycle day is null when the LMP is more than one cycle ago');

  // UTC / DST handling: dates around the US DST change (2026-03-08) and the EU change (2026-10-25)
  r = TD.predict('2026-03-08', 28, 5);
  ok(r.nextPeriod === '2026-04-05' && r.ovulation === '2026-03-22', 'DST: LMP 2026-03-08 (US spring-forward day) -> next period 2026-04-05, ovulation 2026-03-22');
  r = TD.predict('2026-10-25', 28, 5);
  ok(r.nextPeriod === '2026-11-22' && r.ovulation === '2026-11-08', 'DST: LMP 2026-10-25 (EU fall-back day) -> next period 2026-11-22, ovulation 2026-11-08');
  // Leap year: LMP 2028-02-01, cycle 28 -> next period 2028-02-29
  r = TD.predict('2028-02-01', 28, 5);
  ok(r.nextPeriod === '2028-02-29' && r.ovulation === '2028-02-15', 'leap year: LMP 2028-02-01 -> next period 2028-02-29 (leap day), ovulation 2028-02-15');
  // Year boundary
  r = TD.predict('2026-12-20', 28, 5);
  ok(r.nextPeriod === '2027-01-17' && JSON.stringify(r.nextPeriods) === JSON.stringify(['2027-01-17', '2027-02-14', '2027-03-14']), 'year boundary: LMP 2026-12-20 -> next 3 periods cross into 2027');

  // Errors and validation
  ok(!!TD.predict('2026-11-01', 20, 5).error, 'error: cycle 20 rejected');
  ok(!!TD.predict('2026-11-01', 36, 5).error, 'error: cycle 36 rejected');
  ok(!!TD.predict('2026-11-01', 28, 1).error, 'error: period length 1 rejected');
  ok(!!TD.predict('2026-11-01', 28, 11).error, 'error: period length 11 rejected');
  ok(!!TD.predict('', 28, 5).error, 'error: missing LMP rejected');
  ok(!!TD.predict('2026-02-30', 28, 5).error, 'error: impossible date 2026-02-30 rejected');
  ok(!!TD.predict('2026-11-01', NaN, 5).error, 'error: missing cycle length rejected');
  ok(!!TD.predict('2026-11-01', 28, NaN).error, 'error: missing period length rejected');
  ok(TD.parseDate('2026-02-30') === null, 'parseDate rejects Feb 30');
  ok(TD.parseDate('2026-13-01') === null, 'parseDate rejects month 13');
  ok(TD.parseDate('') === null, 'parseDate rejects empty string');
  ok(TD.fmtISO(TD.parseDate('2026-11-01')) === '2026-11-01', 'fmtISO round-trips a parsed date');
  ok(TD.weekdayName(TD.parseDate('2026-11-01')) === 'Sunday', '2026-11-01 is a Sunday');
  ok(TD.weekdayName(TD.parseDate('2026-11-29')) === 'Sunday', '2026-11-29 is a Sunday');

  // Calendar: month of the next period (November 2026) for the canonical sample
  const cal = TD.buildCalendar('2026-11-01', 28, 5);
  ok(!cal.error && cal.label === 'November 2026' && cal.year === 2026 && cal.month === 10, 'calendar: month of the next period is November 2026');
  const cells = cal.weeks.flat().filter(Boolean);
  const kindOf = (iso) => { const c = cells.find((x) => x.date === iso); return c ? c.kind : null; };
  ok(cells.length === 30, 'calendar: November 2026 grid has 30 day cells');
  ok(cal.weeks.every((w) => w.length === 7), 'calendar: every week row has 7 cells');
  ok(kindOf('2026-11-15') === 'ovulation', 'calendar: Nov 15 is ovulation');
  for (const d of ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14']) {
    ok(kindOf(d) === 'fertile', `calendar: ${d} is a fertile day`);
  }
  ok(kindOf('2026-11-29') === 'period' && kindOf('2026-11-30') === 'period', 'calendar: Nov 29 and Nov 30 are period days (period runs into December)');
  ok(kindOf('2026-11-01') === 'plain' && kindOf('2026-11-16') === 'plain' && kindOf('2026-11-28') === 'plain', 'calendar: Nov 1, Nov 16 and Nov 28 are plain days');
  ok(kindOf('2026-12-01') === null, 'calendar: Dec 1 is not in the November grid');
  const rendered = TD.renderCalendar(cal);
  ok(rendered.includes('data-kind="ovulation" data-date="2026-11-15"'), 'calendar: rendered HTML marks Nov 15 as ovulation');
  ok(rendered.includes('data-kind="period" data-date="2026-11-29"'), 'calendar: rendered HTML marks Nov 29 as a period day');
  ok(rendered.includes('<table class="cal">'), 'calendar: rendered as a table');

  // Calendar: cycle 21 variant — next period month is still November 2026
  const cal21 = TD.buildCalendar('2026-11-01', 21, 5);
  ok(cal21.label === 'November 2026', 'calendar cycle 21: month is November 2026');
  const kind21 = (iso) => { const c = cal21.weeks.flat().filter(Boolean).find((x) => x.date === iso); return c ? c.kind : null; };
  ok(kind21('2026-11-08') === 'ovulation', 'calendar cycle 21: Nov 8 is ovulation');
  ok(kind21('2026-11-03') === 'fertile' && kind21('2026-11-07') === 'fertile', 'calendar cycle 21: Nov 3 and Nov 7 are fertile days');
  ok(kind21('2026-11-22') === 'period' && kind21('2026-11-26') === 'period', 'calendar cycle 21: Nov 22–26 are period days');
  ok(kind21('2026-11-27') === 'plain', 'calendar cycle 21: Nov 27 is plain');

  // Download summary text
  const sum = TD.buildSummary(TD.predict('2026-11-01', 28, 5, '2026-11-10'));
  ok(sum.includes('Last period started: 2026-11-01 (Sunday)'), 'summary: last period line');
  ok(sum.includes('Average cycle length: 28 days'), 'summary: cycle length line');
  ok(sum.includes('Period length: 5 days'), 'summary: period length line');
  ok(sum.includes('Next period: 2026-11-29 (Sunday)'), 'summary: next period line');
  ok(sum.includes('Ovulation day: 2026-11-15 (Sunday)'), 'summary: ovulation line');
  ok(sum.includes('Fertile window: 2026-11-10 to 2026-11-15'), 'summary: fertile window line');
  ok(sum.includes('Next 3 periods: 2026-11-29, 2026-12-27, 2027-01-24'), 'summary: next 3 periods line');
  ok(sum.includes('Current cycle day: Day 10'), 'summary: current cycle day line');
  ok(sum.includes('Estimates only') && sum.includes('not medical advice'), 'summary: carries the non-medical-advice note');
}

console.log('PERIODOVULATION UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  // Download before any calculation: hint, no download
  els.download.click();
  ok(els.msg.textContent === 'Calculate first, then download the summary.', 'UI: download before calculating shows a hint');
  ok(els.msg.className === 'msg err', 'UI: pre-calc download hint uses the error style');
  ok(els.dl.href === '#', 'UI: no download happens before a calculation');

  // Canonical sample through the UI
  setVal('lmp', '2026-11-01'); setVal('cycle', '28'); setVal('periodlen', '5');
  els.calc.click();
  ok(els['r-next'].textContent === '2026-11-29 (Sunday)', 'UI: next period shows 2026-11-29 (Sunday)');
  ok(els['r-ovulation'].textContent === '2026-11-15 (Sunday)', 'UI: ovulation shows 2026-11-15 (Sunday)');
  ok(els['r-fertile'].textContent === '2026-11-10 → 2026-11-15', 'UI: fertile window shows 2026-11-10 → 2026-11-15');
  ok(!els.results.classList.contains('hidden'), 'UI: results become visible after calculating');
  ok(!els['more-results'].classList.contains('hidden'), 'UI: lists and calendar become visible after calculating');
  ok(els['next-list'].innerHTML.includes('2026-11-29') && els['next-list'].innerHTML.includes('2026-12-27') && els['next-list'].innerHTML.includes('2027-01-24'), 'UI: next-3-periods list shows 2026-11-29, 2026-12-27, 2027-01-24');
  ok(els['calendar-title'].textContent.includes('November 2026'), 'UI: calendar title names November 2026, the month of the next period');
  ok(els.calendar.innerHTML.includes('data-kind="ovulation" data-date="2026-11-15"'), 'UI: calendar marks Nov 15 as ovulation');
  ok(els.calendar.innerHTML.includes('data-kind="period" data-date="2026-11-29"'), 'UI: calendar marks Nov 29 as a period day');

  // Download after calculation
  lastBlobParts = null;
  els.download.click();
  ok(els.dl.href === 'blob:mock-url', 'UI: download sets the hidden anchor href to a blob URL');
  ok(lastBlobParts && lastBlobParts[0].includes('Next period: 2026-11-29 (Sunday)'), 'UI: downloaded text contains the next period');
  ok(lastBlobParts && lastBlobParts[0].includes('Ovulation day: 2026-11-15 (Sunday)'), 'UI: downloaded text contains the ovulation day');
  ok(lastBlobParts && lastBlobParts[0].includes('Fertile window: 2026-11-10 to 2026-11-15'), 'UI: downloaded text contains the fertile window');
  ok(lastBlobParts && lastBlobParts[0].includes('Next 3 periods: 2026-11-29, 2026-12-27, 2027-01-24'), 'UI: downloaded text contains the next 3 periods');

  // Cycle 21 variant through the UI
  setVal('cycle', '21');
  els.calc.click();
  ok(els['r-next'].textContent === '2026-11-22 (Sunday)', 'UI cycle 21: next period shows 2026-11-22 (Sunday)');
  ok(els['r-ovulation'].textContent === '2026-11-08 (Sunday)', 'UI cycle 21: ovulation shows 2026-11-08 (Sunday)');
  ok(els['r-fertile'].textContent === '2026-11-03 → 2026-11-08', 'UI cycle 21: fertile window shows 2026-11-03 → 2026-11-08');

  // Invalid inputs through the UI
  setVal('cycle', '20');
  els.calc.click();
  ok(els.msg.textContent === 'Cycle length must be between 21 and 35 days.', 'UI: cycle 20 shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');
  setVal('cycle', '28'); setVal('periodlen', '1');
  els.calc.click();
  ok(els.msg.textContent === 'Period length must be between 2 and 10 days.', 'UI: period length 1 shows an error message');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on period-length error');
  setVal('periodlen', '5'); setVal('lmp', '');
  els.calc.click();
  ok(els.msg.textContent === 'Please enter a valid last period date.', 'UI: missing LMP shows an error message');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on missing-LMP error');
}

console.log(`\nLOGIC-PERIODOVULATION TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
