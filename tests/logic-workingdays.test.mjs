// Logic + UI tests for the Working Days Calculator (2026-12-03 daily tool).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_workingDays), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-workingdays.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const html = fs.readFileSync(path.join(SITE, 'working-days-calculator', 'index.html'), 'utf8');

console.log('WORKINGDAYS STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/working-days-calculator/">'), 'workingdays: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'workingdays: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'workingdays: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/working-days-calculator/">'), 'workingdays: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'workingdays: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'workingdays: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'workingdays: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'workingdays: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'workingdays: skip link present');
  ok(html.includes('id="theme-toggle"'), 'workingdays: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'workingdays: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Working Days Calculator' && app.url === 'https://toolsdaily.vercel.app/working-days-calculator/' && app.offers.price === '0', 'workingdays: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `workingdays: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'workingdays: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 93</p>'), 'workingdays: eyebrow is Calculators · No. 89');
  ok(html.includes('<h1 class="rise rise-1">Working Days Calculator</h1>'), 'workingdays: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'workingdays: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'workingdays: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['date-difference-calculator', 'age-calculator', 'countdown-to-date', 'percentage-calculator', 'bmi-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'workingdays: More-tools nav links exactly its 5 related tools');
  ok((html.match(/<button[^>]*id="download"/g) || []).length === 1, 'workingdays: exactly ONE download button on the page');
  ok(html.includes('Download result (.txt)'), 'workingdays: download button label is "Download result (.txt)"');
  ok(html.includes('<a id="dl" class="hidden" href="#" download="working-days.txt">'), 'workingdays: hidden download anchor uses working-days.txt');
  ok(html.includes('Date.UTC') && html.includes('getUTCDay'), 'workingdays: date math uses UTC (Date.UTC / getUTCDay)');
  const requiredIds = ['mode-count', 'mode-add', 'start', 'end', 'inclusive', 'holidays', 'days', 'direction', 'calc', 'results', 'r-working', 'r-weekends', 'r-holidays', 'r-total', 'r-result-date', 'download', 'msg', 'dl'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `workingdays: element #${id} exists`);
  }
  ok(html.includes('id="panel-count"') && html.includes('id="panel-add"'), 'workingdays: mode panels #panel-count / #panel-add exist');
}

// ---- Load the real page script in a vm with a stub DOM ----
function makeEl(id, cls) {
  const el = {
    id, value: '', checked: false, textContent: '', className: cls || '', href: '#', download: '',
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
// Defaults from the markup: inclusive checked, days = 5, direction = add.
els.inclusive.checked = true;
els.days.value = '5';
els.direction.value = 'add';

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
const toolCode = inlineScripts.find((s) => s.includes('TD_workingDays'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'workingdays: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_workingDays;

console.log('WORKINGDAYS CORE');
{
  ok(TD && typeof TD.countWorkingDays === 'function' && typeof TD.addWorkingDays === 'function' && typeof TD.parseHolidays === 'function' && typeof TD.parseDate === 'function', 'TD_workingDays exposed with count/add/parse functions');

  // Exact brief values — count mode
  let r = TD.countWorkingDays('2026-12-07', '2026-12-11', true, {});
  ok(r.working === 5, 'Mon 2026-12-07 -> Fri 2026-12-11 inclusive = 5 working days');
  ok(r.weekends === 0, 'Mon -> Fri inclusive = 0 weekend days');
  ok(r.holidays === 0, 'Mon -> Fri inclusive, no holidays = 0 holidays excluded');
  ok(r.total === 5, 'Mon -> Fri inclusive = 5 calendar days');
  r = TD.countWorkingDays('2026-12-07', '2026-12-13', true, {});
  ok(r.working === 5 && r.weekends === 2 && r.total === 7, 'Mon 2026-12-07 -> Sun 2026-12-13 inclusive = 5 working, 2 weekend, 7 calendar');
  const holWed = TD.parseHolidays('2026-12-09');
  r = TD.countWorkingDays('2026-12-07', '2026-12-13', true, holWed);
  ok(r.working === 4, 'same range with holiday Wed 2026-12-09 = 4 working days');
  ok(r.holidays === 1, 'holiday Wed 2026-12-09 counts as 1 holiday excluded');
  ok(r.weekends === 2 && r.total === 7, 'holiday range still 2 weekend days, 7 calendar days');

  // Exact brief values — add mode
  let a = TD.addWorkingDays('2026-12-07', 5, {});
  ok(a.date === '2026-12-14', 'add 5 working days to Mon 2026-12-07 = 2026-12-14');
  ok(a.weekday === 'Monday', '2026-12-14 is a Monday');
  a = TD.addWorkingDays('2026-12-11', 1, {});
  ok(a.date === '2026-12-14', 'add 1 working day to Fri 2026-12-11 = Mon 2026-12-14 (skips weekend)');

  // Reversed dates
  const fwd = TD.countWorkingDays('2026-12-07', '2026-12-11', true, {});
  const rev = TD.countWorkingDays('2026-12-11', '2026-12-07', true, {});
  ok(JSON.stringify(fwd) === JSON.stringify(rev), 'reversed dates give the identical result object');
  ok(rev.working === 5 && rev.total === 5, 'reversed Mon<->Fri still 5 working days');

  // Exclusive mode
  r = TD.countWorkingDays('2026-12-07', '2026-12-11', false, {});
  ok(r.working === 3, 'Mon -> Fri EXCLUSIVE = 3 working days (Tue/Wed/Thu)');
  ok(r.total === 3 && r.weekends === 0, 'exclusive Mon -> Fri = 3 calendar days, 0 weekends');
  r = TD.countWorkingDays('2026-12-07', '2026-12-11', false, holWed);
  ok(r.working === 2 && r.holidays === 1 && r.total === 3, 'exclusive with holiday Wed = 2 working, 1 holiday, 3 calendar');

  // Month / year boundary
  r = TD.countWorkingDays('2026-12-30', '2027-01-05', true, {});
  ok(r.total === 7 && r.working === 5 && r.weekends === 2, '2026-12-30 -> 2027-01-05 crosses year: 7 calendar, 5 working, 2 weekend');
  a = TD.addWorkingDays('2026-12-30', 3, {});
  ok(a.date === '2027-01-04', 'add 3 working days to Wed 2026-12-30 = Mon 2027-01-04');
  ok(a.weekday === 'Monday', '2027-01-04 is a Monday');

  // Leap day 2028-02-29 (a Tuesday)
  ok(TD.weekdayName(TD.parseDate('2028-02-29')) === 'Tuesday', '2028-02-29 is a Tuesday (leap day exists in 2028)');
  r = TD.countWorkingDays('2028-02-28', '2028-03-01', true, {});
  ok(r.working === 3 && r.total === 3, 'Mon 2028-02-28 -> Wed 2028-03-01 counts leap day: 3 working, 3 calendar');
  a = TD.addWorkingDays('2028-02-28', 1, {});
  ok(a.date === '2028-02-29', 'add 1 working day to Mon 2028-02-28 lands on leap day 2028-02-29');
  a = TD.addWorkingDays('2028-02-28', 2, {});
  ok(a.date === '2028-03-01', 'add 2 working days to Mon 2028-02-28 = Wed 2028-03-01');
  r = TD.countWorkingDays('2028-02-29', '2028-03-01', true, {});
  ok(r.working === 2 && r.total === 2, 'leap day itself -> Mar 1 = 2 working days');

  // Holiday on a weekend must NOT double-count
  const holSat = TD.parseHolidays('2026-12-12');
  r = TD.countWorkingDays('2026-12-07', '2026-12-13', true, holSat);
  ok(r.holidays === 0, 'holiday on Saturday 2026-12-12 is NOT counted as an excluded holiday');
  ok(r.weekends === 2 && r.working === 5, 'holiday-on-weekend range still 2 weekend days, 5 working days');
  const holSun = TD.parseHolidays('2026-12-13');
  r = TD.countWorkingDays('2026-12-07', '2026-12-13', true, holSun);
  ok(r.holidays === 0 && r.working === 5, 'holiday on Sunday 2026-12-13 also not double-counted');

  // Invalid holiday lines ignored
  const messy = TD.parseHolidays('not-a-date\n2026-13-01\n\n   \n2026-12-09 extra\n12/09/2026\n2026-02-30\n2026-12-09');
  ok(Object.keys(messy).length === 1 && messy['2026-12-09'] === true, 'invalid holiday lines ignored; only valid 2026-12-09 kept');
  r = TD.countWorkingDays('2026-12-07', '2026-12-11', true, messy);
  ok(r.working === 4 && r.holidays === 1, 'messy holiday list still excludes exactly the one valid holiday');

  // Holiday parsing: dedupe, trim, CRLF
  const dupes = TD.parseHolidays('2026-12-09\n2026-12-09\r\n 2026-12-25 ');
  ok(Object.keys(dupes).length === 2 && dupes['2026-12-09'] && dupes['2026-12-25'], 'duplicate holidays deduped; whitespace and CRLF handled');
  ok(JSON.stringify(TD.holidayList(dupes)) === JSON.stringify(['2026-12-09', '2026-12-25']), 'holidayList returns sorted ISO dates');

  // Same-day start = end
  r = TD.countWorkingDays('2026-12-07', '2026-12-07', true, {});
  ok(r.working === 1 && r.total === 1 && r.weekends === 0, 'same-day Monday inclusive = 1 working day');
  r = TD.countWorkingDays('2026-12-07', '2026-12-07', false, {});
  ok(r.working === 0 && r.total === 0, 'same-day exclusive = 0 working days, 0 calendar days');
  r = TD.countWorkingDays('2026-12-12', '2026-12-12', true, {});
  ok(r.working === 0 && r.weekends === 1 && r.total === 1, 'same-day Saturday inclusive = 0 working, 1 weekend day');
  r = TD.countWorkingDays('2026-12-13', '2026-12-13', true, {});
  ok(r.working === 0 && r.weekends === 1, 'same-day Sunday inclusive = 0 working, 1 weekend day');

  // Subtract / zero / weekend starts
  a = TD.addWorkingDays('2026-12-14', -1, {});
  ok(a.date === '2026-12-11', 'subtract 1 working day from Mon 2026-12-14 = Fri 2026-12-11');
  a = TD.addWorkingDays('2026-12-14', -5, {});
  ok(a.date === '2026-12-07', 'subtract 5 working days from Mon 2026-12-14 = Mon 2026-12-07');
  a = TD.addWorkingDays('2026-12-07', 0, {});
  ok(a.date === '2026-12-07', 'add 0 working days returns the start date unchanged');
  a = TD.addWorkingDays('2026-12-12', 1, {});
  ok(a.date === '2026-12-14', 'add 1 working day from Saturday 2026-12-12 = Mon 2026-12-14');
  a = TD.addWorkingDays('2026-12-12', 0, {});
  ok(a.date === '2026-12-12', 'add 0 from a Saturday returns the Saturday unchanged');
  a = TD.addWorkingDays('2026-01-30', 1, {});
  ok(a.date === '2026-02-02', 'add 1 working day to Fri 2026-01-30 crosses the month to Mon 2026-02-02');

  // Add with a holiday in the path
  a = TD.addWorkingDays('2026-12-07', 5, holWed);
  ok(a.date === '2026-12-15', 'add 5 working days with holiday Wed 2026-12-09 = Tue 2026-12-15');
  ok(a.weekendsSkipped === 2 && a.holidaysSkipped === 1, 'add walk skipped 2 weekend days and 1 holiday');
  a = TD.addWorkingDays('2026-12-07', 5, {});
  ok(a.weekendsSkipped === 2 && a.holidaysSkipped === 0, 'add walk without holidays skipped 2 weekend days, 0 holidays');

  // Errors and validation
  ok(!!TD.countWorkingDays('', '2026-01-01', true, {}).error, 'count errors on missing start date');
  ok(!!TD.countWorkingDays('2026-02-30', '2026-01-01', true, {}).error, 'count errors on impossible date 2026-02-30');
  ok(!!TD.addWorkingDays('', 5, {}).error, 'add errors on missing date');
  ok(!!TD.addWorkingDays('2026-01-01', null, {}).error, 'add errors on missing day count');
  ok(!!TD.addWorkingDays('2026-01-01', NaN, {}).error, 'add errors on NaN day count');
  ok(TD.parseDate('2026-02-30') === null, 'parseDate rejects Feb 30');
  ok(TD.parseDate('2026-13-01') === null, 'parseDate rejects month 13');
  ok(TD.parseDate('') === null, 'parseDate rejects empty string');
  ok(typeof TD.parseDate('2026-12-07') === 'number', 'parseDate accepts a valid date');
  ok(TD.fmtISO(TD.parseDate('2026-12-07')) === '2026-12-07', 'fmtISO round-trips a parsed date');
  ok(TD.weekdayName(TD.parseDate('2026-12-07')) === 'Monday', '2026-12-07 is a Monday');
  ok(TD.weekdayName(TD.parseDate('2026-12-11')) === 'Friday', '2026-12-11 is a Friday');

  // Larger ranges (independent cross-checks)
  r = TD.countWorkingDays('2026-12-01', '2026-12-31', true, {});
  ok(r.working === 23 && r.weekends === 8 && r.total === 31, 'full December 2026: 31 calendar, 8 weekend, 23 working');
  r = TD.countWorkingDays('2026-01-01', '2026-12-31', true, {});
  ok(r.total === 365 && r.weekends === 104 && r.working === 261, 'full year 2026: 365 calendar, 104 weekend, 261 working');
  r = TD.countWorkingDays('2026-12-07', '2026-12-11', true, TD.parseHolidays('2026-12-25'));
  ok(r.holidays === 0 && r.working === 5, 'holiday outside the range is ignored');

  // Weekday names returned by count
  r = TD.countWorkingDays('2026-12-07', '2026-12-11', true, {});
  ok(r.startWeekday === 'Monday' && r.endWeekday === 'Friday', 'count returns start/end weekday names');

  // Download summary text
  const sumCount = TD.buildSummary('count', {
    start: '2026-12-07', end: '2026-12-11', startWeekday: 'Monday', endWeekday: 'Friday',
    inclusive: true, holidayLines: ['2026-12-09'], working: 4, weekends: 0, holidays: 1, total: 5,
  });
  ok(sumCount.includes('Working days: 4') && sumCount.includes('Holidays excluded: 1') && sumCount.includes('Total calendar days: 5'), 'count summary contains working/holiday/total lines');
  ok(sumCount.includes('Holidays listed: 2026-12-09'), 'count summary lists the holidays');
  const sumAdd = TD.buildSummary('add', {
    start: '2026-12-07', startWeekday: 'Monday', direction: 'add', n: 5, holidayLines: [],
    result: TD.addWorkingDays('2026-12-07', 5, {}),
  });
  ok(sumAdd.includes('Result date: 2026-12-14 (Monday)'), 'add summary contains the result date with weekday');
  ok(sumAdd.includes('Holidays listed: none'), 'add summary says none when no holidays listed');
}

console.log('WORKINGDAYS UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  // Download before any calculation: hint, no download
  els.download.click();
  ok(els.msg.textContent === 'Calculate first, then download the result.', 'UI: download before calculating shows a hint');
  ok(els.msg.className === 'msg err', 'UI: pre-calc download hint uses the error style');
  ok(els.dl.href === '#', 'UI: no download happens before a calculation');

  // Count mode UI
  setVal('start', '2026-12-07'); setVal('end', '2026-12-11'); setVal('holidays', '');
  els.inclusive.checked = true;
  els.calc.click();
  ok(els['r-working'].textContent === '5', 'UI count: Mon -> Fri shows 5 working days');
  ok(els['r-weekends'].textContent === '0', 'UI count: Mon -> Fri shows 0 weekend days');
  ok(els['r-holidays'].textContent === '0', 'UI count: Mon -> Fri shows 0 holidays');
  ok(els['r-total'].textContent === '5', 'UI count: Mon -> Fri shows 5 calendar days');
  ok(els['r-result-date'].textContent === '2026-12-11 (Friday)', 'UI count: result date shows the end date with weekday');
  ok(!els.results.classList.contains('hidden'), 'UI count: results become visible after calculating');

  // Download after calculation
  lastBlobParts = null;
  els.download.click();
  ok(els.dl.href === 'blob:mock-url', 'UI: download sets the hidden anchor href to a blob URL');
  ok(lastBlobParts && lastBlobParts[0].includes('Working days: 5'), 'UI: downloaded text contains the working-days result');
  ok(lastBlobParts && lastBlobParts[0].includes('Start date: 2026-12-07 (Monday)'), 'UI: downloaded text contains the start date');

  // Holiday in the UI
  setVal('holidays', '2026-12-09');
  els.calc.click();
  ok(els['r-working'].textContent === '4' && els['r-holidays'].textContent === '1', 'UI count: holiday 2026-12-09 drops working days to 4, holidays to 1');

  // Switch to add mode
  els['mode-add'].click();
  ok(els['panel-add'].classList.contains('hidden') === false, 'UI: add panel visible after switching to add mode');
  ok(els['panel-count'].classList.contains('hidden') === true, 'UI: count panel hidden after switching to add mode');
  ok(els['mode-add'].getAttribute('aria-pressed') === 'true', 'UI: add tab reports aria-pressed=true');
  ok(els['mode-count'].getAttribute('aria-pressed') === 'false', 'UI: count tab reports aria-pressed=false');
  ok(els.results.classList.contains('hidden'), 'UI: results hide when switching modes');
  setVal('start', '2026-12-07'); setVal('days', '5'); setVal('holidays', '');
  els.direction.value = 'add';
  els.calc.click();
  ok(els['r-result-date'].textContent === '2026-12-14 (Monday)', 'UI add: 5 working days from Mon 2026-12-07 = 2026-12-14 (Monday)');
  ok(els['r-weekends'].textContent === '2', 'UI add: 2 weekend days skipped');
  ok(els['r-total'].textContent === '8', 'UI add: 8 calendar days spanned (Mon -> Mon)');

  // Subtract in the UI
  setVal('start', '2026-12-14'); setVal('days', '1');
  els.direction.value = 'subtract';
  els.calc.click();
  ok(els['r-result-date'].textContent === '2026-12-11 (Friday)', 'UI subtract: 1 working day back from Mon 2026-12-14 = Fri 2026-12-11');

  // Back to count mode, invalid input
  els['mode-count'].click();
  ok(els['panel-count'].classList.contains('hidden') === false, 'UI: count panel visible again after switching back');
  setVal('start', '2026-02-30'); setVal('end', '2026-03-01');
  els.calc.click();
  ok(els.msg.textContent === 'Please choose two valid dates.', 'UI: impossible date shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');
}

console.log(`\nLOGIC-WORKINGDAYS TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
