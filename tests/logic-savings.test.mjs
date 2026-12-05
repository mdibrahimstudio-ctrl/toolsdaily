// Logic + UI tests for the Savings Goal Calculator tool (2026-12-03).
// Drives the real page code through jsdom; core functions are window.TD_savings.
// Run: start a static server at the site root, then
//      cd ~/workspace/tools-site && node tests/logic-savings.test.mjs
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
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.URL.createObjectURL = () => 'blob:mock-url';
      window.URL.revokeObjectURL = () => {};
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
// Independent month-by-month simulation of the brief's formula:
// B(n+1) = B(n) * (1 + annualRate/1200) + deposit, starting from `current`.
function formulaBalance(current, deposit, annualRatePct, months) {
  const m = annualRatePct / 100 / 12;
  let b = current;
  for (let i = 0; i < months; i++) b = b * (1 + m) + deposit;
  return Math.round(b * 100) / 100;
}
function formulaMonths(goal, current, deposit, annualRatePct, cap = 600) {
  const m = annualRatePct / 100 / 12;
  let b = current, n = 0;
  while (b < goal && n < cap) { b = b * (1 + m) + deposit; n++; }
  return b >= goal ? n : null;
}

console.log('SAVINGS STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'savings-goal-calculator', 'index.html'), 'utf8');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/savings-goal-calculator/">'), 'savings: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'savings: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'savings: twitter card present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'savings: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'savings: GA4 tag present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}]/u.test(html), 'savings: no emoji anywhere');
  ok((html.match(/<h1/g) || []).length === 1, 'savings: exactly one h1');
  ok(html.includes('<title>Savings Goal Calculator — Reach Your Savings Goal — ToolsDaily</title>'), 'savings: title correct');
  ok(html.includes('Calculators · No. 91'), 'savings: eyebrow says Calculators · No. 89');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'savings: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Savings Goal Calculator' && app.url === 'https://toolsdaily.vercel.app/savings-goal-calculator/' && app.offers.price === '0', 'savings: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3, 'savings: exactly 3 visible FAQs');
    ok(JSON.stringify(visible) === JSON.stringify(schema), 'savings: FAQPage schema exactly matches the visible FAQs');
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['compound-interest-calculator', 'emi-calculator', 'loan-calculator', 'mortgage-calculator', 'percentage-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'savings: More-tools nav links exactly its 5 related tools in order');
  const navHrefs = [...nav.matchAll(/href="\.\.\/([^/]+)\/"/g)].map((m) => m[1]);
  ok(JSON.stringify(navHrefs) === JSON.stringify(related), 'savings: nav.more order is compound, emi, loan, mortgage, percentage');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'savings: footer count line says 103 tools');
  // Every ID the JS uses exists in the file (brief contract).
  const requiredIds = ['goal', 'current', 'deposit', 'rate', 'target-date', 'calc', 'results', 'r-months', 'r-date', 'r-deposits', 'r-interest', 'r-balance', 'year-table', 'year-body', 'download', 'dl', 'msg', 'target-info'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `savings: id="${id}" exists in the page`);
  }
  // Exactly ONE download button on the page (brief contract).
  ok((html.match(/id="download"/g) || []).length === 1, 'savings: exactly one #download element');
  ok((html.match(/Download plan \(\.csv\)/g) || []).length === 1, 'savings: "Download plan (.csv)" appears exactly once');
  ok((html.match(/<button[^>]*>[^<]*[Dd]ownload[^<]*<\/button>/g) || []).length === 1, 'savings: exactly one download button in the markup');
  ok(html.includes('download="savings-plan.csv"'), 'savings: hidden download anchor names savings-plan.csv');
  ok(html.includes('id="year-table"') && html.includes('<th>Year</th>') && html.includes('<th>Deposits</th>') && html.includes('<th>Interest</th>') && html.includes('<th>Balance</th>'), 'savings: year table has Year/Deposits/Interest/Balance columns');
}

console.log('SAVINGS CORE');
{
  const dom = await loadPage('savings-goal-calculator/');
  const w = dom.window, TD = w.TD_savings;
  ok(TD && typeof TD.calc === 'function' && typeof TD.buildCSV === 'function' && typeof TD.fmt === 'function' && typeof TD.monthsBetween === 'function', 'TD_savings exposed with calc, buildCSV, fmt, monthsBetween');
  ok(TD.MAX_MONTHS === 600, 'TD_savings caps the simulation at 600 months (50 years)');
  ok(TD.round2(3.674) === 3.67 && TD.round2(3.676) === 3.68 && TD.round2(10 / 3) === 3.33, 'round2 rounds to 2 decimals');
  // Exact case 1 (brief): goal 10000, current 0, deposit 500/mo, 0% -> 20 months, deposits 10000, interest 0.
  const c1 = TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 0 });
  ok(!c1.error && c1.reached && c1.months === 20 && c1.totalDeposits === 10000 && c1.interest === 0 && c1.finalBalance === 10000, 'exact 0%: 10000/0/500/0% -> 20 months, deposits 10000.00, interest 0.00, final 10000.00');
  ok(c1.yearly.length === 2, 'exact 0%: yearly table has 2 rows (12 + 8 months)');
  ok(c1.yearly[0].year === 1 && c1.yearly[0].months === 12 && c1.yearly[0].deposits === 6000 && c1.yearly[0].interest === 0 && c1.yearly[0].balance === 6000, 'exact 0%: year 1 row is 12mo / 6000 / 0 / 6000');
  ok(c1.yearly[1].year === 2 && c1.yearly[1].months === 8 && c1.yearly[1].deposits === 4000 && c1.yearly[1].interest === 0 && c1.yearly[1].balance === 10000, 'exact 0%: year 2 row is 8mo / 4000 / 0 / 10000');
  // Exact case 2 (brief): goal 10000, current 2000, deposit 500/mo, 0% -> 16 months.
  const c2 = TD.calc({ goal: 10000, current: 2000, deposit: 500, annualRate: 0 });
  ok(!c2.error && c2.reached && c2.months === 16 && c2.totalDeposits === 8000 && c2.interest === 0 && c2.finalBalance === 10000, 'exact 0%: 10000/2000/500/0% -> 16 months, deposits 8000.00, interest 0.00');
  ok(c2.yearly.length === 2 && c2.yearly[0].balance === 8000 && c2.yearly[1].months === 4 && c2.yearly[1].balance === 10000, 'exact 0%: yearly rows end 8000.00 then 10000.00 (4-month final year)');
  // Exact case 3 (brief): goal 10000, current 0, deposit 500/mo, 6% annual (0.5%/mo).
  // The brief guessed 19 months, but its own formula B(n+1) = B(n)*1.005 + 500 gives
  // month 18 = 9392.89, month 19 = 9939.86 (< 10000), month 20 = 10489.56 -> 20 months.
  ok(formulaBalance(0, 500, 6, 18) === 9392.89, 'formula check: balance after 18 months at 6% is 9392.89');
  ok(formulaBalance(0, 500, 6, 19) === 9939.86, 'formula check: balance after 19 months at 6% is 9939.86 (still below goal)');
  ok(formulaBalance(0, 500, 6, 20) === 10489.56, 'formula check: balance after 20 months at 6% is 10489.56');
  ok(formulaMonths(10000, 0, 500, 6) === 20, 'formula check: independent month count for the 6% case is 20, not 19');
  const c3 = TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6 });
  ok(!c3.error && c3.reached && c3.months === 20 && c3.finalBalance === 10489.56 && c3.totalDeposits === 10000 && c3.interest === 489.56, 'exact 6%: 10000/0/500/6% -> 20 months, final 10489.56, deposits 10000.00, interest 489.56');
  ok(c3.yearly.length === 2, 'exact 6%: yearly table has 2 rows');
  ok(c3.yearly[0].year === 1 && c3.yearly[0].months === 12 && c3.yearly[0].deposits === 6000 && c3.yearly[0].interest === 167.78 && c3.yearly[0].balance === 6167.78, 'exact 6%: year 1 row is 12mo / 6000 / 167.78 / 6167.78');
  ok(c3.yearly[1].year === 2 && c3.yearly[1].months === 8 && c3.yearly[1].deposits === 4000 && c3.yearly[1].interest === 321.78 && c3.yearly[1].balance === 10489.56, 'exact 6%: year 2 row is 8mo / 4000 / 321.78 / 10489.56');
  const sumInt3 = c3.yearly.reduce((a, r) => a + r.interest, 0);
  ok(Math.abs(sumInt3 - c3.interest) <= 0.02, `exact 6%: yearly interest sums to total interest (sum ${sumInt3.toFixed(2)} vs ${c3.interest})`);
  const sumDep3 = c3.yearly.reduce((a, r) => a + r.deposits, 0);
  ok(Math.abs(sumDep3 - c3.totalDeposits) < 0.01, 'exact 6%: yearly deposits sum to total deposits');
  ok(c3.yearly[1].balance === c3.finalBalance, 'exact 6%: last yearly row balance equals finalBalance');
  // Closed-form cross-check for the 6% case: 500 * ((1.005^20 - 1) / 0.005).
  const closed20 = 500 * ((Math.pow(1.005, 20) - 1) / 0.005);
  ok(Math.abs(closed20 - 10489.56) < 0.01, `closed-form: 500*((1.005^20-1)/0.005) = ${closed20.toFixed(2)} (expected 10489.56)`);
  // 0% vs positive interest: same inputs, interest always shortens (or matches) the time.
  ok(c3.months === c1.months && c3.finalBalance > c1.finalBalance, '0% vs 6%: same months (20) here, but 6% ends higher (10489.56 vs 10000.00)');
  const faster = TD.calc({ goal: 10000, current: 2000, deposit: 200, annualRate: 0 });
  const faster6 = TD.calc({ goal: 10000, current: 2000, deposit: 200, annualRate: 6 });
  ok(faster.months === 40 && faster6.months === 35, `0% vs 6%: 10000/2000/200 takes 40 months at 0% but 35 at 6% (got ${faster.months} / ${faster6.months})`);
  // Already at goal: 0 months, nothing to deposit.
  const done = TD.calc({ goal: 10000, current: 10000, deposit: 500, annualRate: 6 });
  ok(!done.error && done.reached && done.months === 0 && done.totalDeposits === 0 && done.interest === 0 && done.finalBalance === 10000 && done.yearly.length === 0, 'already at goal: current == goal -> 0 months, 0 deposits, 0 interest, empty yearly table');
  const over = TD.calc({ goal: 10000, current: 12000, deposit: 500, annualRate: 6 });
  ok(!over.error && over.reached && over.months === 0 && over.finalBalance === 12000, 'goal <= current: current 12000 vs goal 10000 -> 0 months, finalBalance is current');
  // Deposit $0 edge cases.
  const never = TD.calc({ goal: 10000, current: 2000, deposit: 0, annualRate: 0 });
  ok(!never.error && !never.reached && never.months === null && never.finishDate === null, 'deposit $0 + 0% interest: never reaches goal (months null, no finish date)');
  ok(never.yearly.length === 50 && never.finalBalance === 2000 && never.interest === 0 && never.totalDeposits === 0, 'deposit $0 + 0%: 50-year projection has 50 yearly rows, balance stays 2000.00');
  const never0 = TD.calc({ goal: 10000, current: 0, deposit: 0, annualRate: 6 });
  ok(!never0.error && !never0.reached && never0.months === null && never0.finalBalance === 0, 'deposit $0 + current $0: balance stays 0 forever, never reaches goal even at 6%');
  const slow = TD.calc({ goal: 10000, current: 2000, deposit: 0, annualRate: 6 });
  ok(!slow.error && slow.reached && slow.months === 323 && slow.finalBalance === 10015.39 && slow.totalDeposits === 0 && slow.interest === 8015.39, 'deposit $0 + 6%: interest alone reaches the goal in 323 months, final 10015.39, interest 8015.39');
  ok(slow.yearly.length === 27 && slow.yearly[0].balance === 2123.36 && slow.yearly[0].interest === 123.36 && slow.yearly[26].months === 11, 'deposit $0 + 6%: 27 yearly rows, year 1 ends 2123.36, final year is 11 months');
  // More exact cases.
  const c4 = TD.calc({ goal: 5000, current: 0, deposit: 250, annualRate: 5 });
  ok(!c4.error && c4.months === 20 && c4.finalBalance === 5202.95 && c4.totalDeposits === 5000 && c4.interest === 202.95, 'exact: 5000/0/250/5% -> 20 months, final 5202.95, interest 202.95');
  ok(c4.yearly[0].balance === 3069.71 && c4.yearly[0].interest === 69.71, 'exact: 5000/0/250/5% year 1 ends 3069.71 (interest 69.71)');
  const c5 = TD.calc({ goal: 10000, current: 9500, deposit: 100, annualRate: 6 });
  ok(!c5.error && c5.months === 4 && c5.finalBalance === 10094.44 && c5.yearly.length === 1 && c5.yearly[0].months === 4, 'exact: 10000/9500/100/6% -> 4 months, single 4-month year row, final 10094.44');
  const c6 = TD.calc({ goal: 20000, current: 5000, deposit: 1000, annualRate: 4 });
  ok(!c6.error && c6.months === 15 && c6.finalBalance === 20611.02 && c6.totalDeposits === 15000 && c6.interest === 611.02, 'exact: 20000/5000/1000/4% -> 15 months, final 20611.02, interest 611.02');
  // Closed-form agreement across cases (independent check).
  for (const [g, cur, dep, r] of [[10000, 0, 500, 6], [5000, 0, 250, 5], [20000, 5000, 1000, 4], [10000, 2000, 500, 6]]) {
    const sim = TD.calc({ goal: g, current: cur, deposit: dep, annualRate: r });
    const cf = formulaBalance(cur, dep, r, sim.months);
    ok(!sim.error && Math.abs(sim.finalBalance - cf) < 0.01, `closed-form agrees: goal=${g} cur=${cur} dep=${dep} r=${r}% (sim ${sim.finalBalance} vs formula ${cf})`);
    ok(formulaMonths(g, cur, dep, r) === sim.months, `formula month count agrees: goal=${g} cur=${cur} dep=${dep} r=${r}% (${sim.months} months)`);
  }
  // Finish dates are anchored on `today` (deterministic via opts.today).
  const fd = TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6, today: '2026-12-03' });
  ok(fd.finishDate === '2028-08-03', `finishDate: 20 months from 2026-12-03 is 2028-08-03 (got ${fd.finishDate})`);
  const fd2 = TD.calc({ goal: 10000, current: 2000, deposit: 500, annualRate: 0, today: '2026-12-03' });
  ok(fd2.finishDate === '2028-04-03', `finishDate: 16 months from 2026-12-03 is 2028-04-03 (got ${fd2.finishDate})`);
  const fd0 = TD.calc({ goal: 10000, current: 10000, deposit: 500, annualRate: 6, today: '2026-12-03' });
  ok(fd0.finishDate === '2026-12-03', 'finishDate: already at goal finishes today (2026-12-03)');
  ok(TD.fmtDate('2028-08-03') === '3 August 2028', 'fmtDate(2028-08-03) is "3 August 2028"');
  // monthsBetween helper.
  ok(TD.monthsBetween(TD.parseDate('2026-12-03'), TD.parseDate('2026-12-03')) === 0, 'monthsBetween: same day is 0');
  ok(TD.monthsBetween(TD.parseDate('2026-12-03'), TD.parseDate('2028-08-03')) === 20, 'monthsBetween: 2026-12-03 to 2028-08-03 is 20');
  ok(TD.monthsBetween(TD.parseDate('2026-12-03'), TD.parseDate('2028-08-02')) === 19, 'monthsBetween: partial final month does not count (2028-08-02 is 19)');
  ok(TD.monthsBetween(TD.parseDate('2026-12-31'), TD.parseDate('2027-01-31')) === 1, 'monthsBetween: 2026-12-31 to 2027-01-31 is 1');
  ok(TD.parseDate('2026-02-30') === null, 'parseDate rejects impossible date 2026-02-30');
  ok(TD.parseDate('not-a-date') === null, 'parseDate rejects garbage');
  // Target date: on track vs short.
  const onTrack = TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6, today: '2026-12-03', targetDate: '2028-08-03' });
  ok(!onTrack.error && onTrack.target && onTrack.target.monthsToTarget === 20 && onTrack.target.balanceAtTarget === 10489.56 && onTrack.target.onTrack === true && onTrack.target.shortfall === 0, 'target date: 2028-08-03 (20 months) -> balance 10489.56, on track, shortfall 0');
  const short = TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6, today: '2026-12-03', targetDate: '2027-06-03' });
  ok(!short.error && short.target && short.target.monthsToTarget === 6 && short.target.balanceAtTarget === 3037.75 && short.target.onTrack === false && short.target.shortfall === 6962.25, 'target date: 2027-06-03 (6 months) -> balance 3037.75, short by 6962.25');
  ok(short.months === 20, 'target date: months-to-goal is still 20 even when a target date is set');
  const doneTarget = TD.calc({ goal: 10000, current: 10000, deposit: 500, annualRate: 6, today: '2026-12-03', targetDate: '2027-01-01' });
  ok(!doneTarget.error && doneTarget.target && doneTarget.target.onTrack === true && doneTarget.target.balanceAtTarget === 10000, 'target date: already at goal is on track for any target date');
  // Invalid inputs each return an error.
  ok(TD.calc({ goal: 0, current: 0, deposit: 500, annualRate: 6 }).error === 'Savings goal must be more than $0.', 'invalid: goal 0 returns an error');
  ok(TD.calc({ goal: -100, current: 0, deposit: 500, annualRate: 6 }).error, 'invalid: negative goal returns an error');
  ok(TD.calc({ goal: 10000, current: -1, deposit: 500, annualRate: 6 }).error === 'Current savings must be $0 or more.', 'invalid: negative current savings returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: -5, annualRate: 6 }).error === 'Monthly deposit must be $0 or more.', 'invalid: negative deposit returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: -1 }).error === 'Annual interest rate must be between 0% and 100%.', 'invalid: negative rate returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 101 }).error, 'invalid: rate 101 returns an error');
  ok(TD.calc({ goal: NaN, current: 0, deposit: 500, annualRate: 6 }).error, 'invalid: missing goal returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: NaN, annualRate: 6 }).error, 'invalid: missing deposit returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6, today: '2026-12-03', targetDate: '2026-12-02' }).error === 'Target date must be today or in the future.', 'invalid: past target date returns an error');
  ok(TD.calc({ goal: 10000, current: 0, deposit: 500, annualRate: 6, targetDate: 'not-a-date' }).error === 'Target date is not a valid date.', 'invalid: garbage target date returns an error');
  // CSV: header + rows for the 6% case.
  const csv = TD.buildCSV(c3);
  const lines = csv.split('\n');
  ok(lines[0] === 'Year,Months,Deposits,Interest,Balance', 'CSV header row correct');
  ok(lines.length === 3, 'CSV has header + 2 yearly rows for the 6% case');
  ok(lines[1] === '1,12,6000.00,167.78,6167.78', `CSV year 1 row is 1,12,6000.00,167.78,6167.78 (got ${lines[1]})`);
  ok(lines[2] === '2,8,4000.00,321.78,10489.56', `CSV year 2 row is 2,8,4000.00,321.78,10489.56 (got ${lines[2]})`);
  const csv0 = TD.buildCSV(c1).split('\n');
  ok(csv0.length === 3 && csv0[1] === '1,12,6000.00,0.00,6000.00' && csv0[2] === '2,8,4000.00,0.00,10000.00', 'CSV 0% case rows correct');
  const csvDone = TD.buildCSV(done);
  ok(csvDone === 'Year,Months,Deposits,Interest,Balance', 'CSV already-at-goal is header only (no yearly rows)');
  // fmt: $ with thousands separators and 2 decimals.
  ok(TD.fmt(10489.56) === '$10,489.56', 'fmt(10489.56) is $10,489.56');
  ok(TD.fmt(10000) === '$10,000.00', 'fmt(10000) is $10,000.00');
  ok(TD.fmt(0) === '$0.00', 'fmt(0) is $0.00');
  ok(TD.fmt(1000000.5) === '$1,000,000.50', 'fmt(1000000.5) is $1,000,000.50');
  dom.window.close();
}

console.log('SAVINGS UI');
{
  const dom = await loadPage('savings-goal-calculator/');
  const w = dom.window;
  const doc = w.document;
  // Defaults on load: 10000/2000/500/6% -> 16 months, final $10,473.26.
  ok(doc.querySelector('#goal').value === '10000', 'UI defaults: goal 10000');
  ok(doc.querySelector('#current').value === '2000', 'UI defaults: current savings 2000');
  ok(doc.querySelector('#deposit').value === '500', 'UI defaults: monthly deposit 500');
  ok(doc.querySelector('#rate').value === '6', 'UI defaults: rate 6');
  ok(doc.querySelector('#target-date').value === '', 'UI defaults: no target date');
  ok(doc.querySelector('#r-months').textContent === '16 months', 'UI defaults: 16 months to goal on load');
  ok(doc.querySelector('#r-deposits').textContent === '$8,000.00', 'UI defaults: total deposits $8,000.00');
  ok(doc.querySelector('#r-interest').textContent === '$473.26', 'UI defaults: interest earned $473.26');
  ok(doc.querySelector('#r-balance').textContent === '$10,473.26', 'UI defaults: final balance $10,473.26');
  const expectedDate = w.TD_savings.fmtDate(w.TD_savings.calc({ goal: 10000, current: 2000, deposit: 500, annualRate: 6 }).finishDate);
  ok(doc.querySelector('#r-date').textContent === expectedDate, `UI defaults: finish date ${expectedDate} on load`);
  ok(doc.querySelectorAll('#year-body tr').length === 2, 'UI defaults: table has 2 yearly rows');
  ok(doc.querySelector('#year-body tr:last-child td:last-child').textContent === '$10,473.26', 'UI defaults: last table row ends at $10,473.26');
  ok(doc.querySelector('#year-body tr:first-child td:nth-child(2)').textContent === '12', 'UI defaults: first row covers 12 months');
  ok(doc.querySelector('#year-body tr:last-child td:nth-child(2)').textContent === '4', 'UI defaults: last row covers 4 months');
  ok(doc.querySelector('#msg').textContent === '', 'UI defaults: no message on a valid load');
  // Changing the deposit to 1000 updates everything live.
  setVal(w, '#deposit', '1000');
  const r1000 = w.TD_savings.calc({ goal: 10000, current: 2000, deposit: 1000, annualRate: 6 });
  ok(doc.querySelector('#r-months').textContent === r1000.months + ' months', `UI live update: deposit 1000 gives ${r1000.months} months`);
  ok(doc.querySelector('#r-balance').textContent === w.TD_savings.fmt(r1000.finalBalance), `UI live update: deposit 1000 gives final balance ${w.TD_savings.fmt(r1000.finalBalance)}`);
  ok(doc.querySelectorAll('#year-body tr').length === r1000.yearly.length, 'UI live update: table row count follows the new month count');
  // Calculate button re-runs the calculation.
  setVal(w, '#deposit', '500');
  setVal(w, '#rate', '0');
  doc.querySelector('#calc').click();
  ok(doc.querySelector('#r-months').textContent === '16 months', 'UI Calculate button: rate 0% gives 16 months');
  ok(doc.querySelector('#r-interest').textContent === '$0.00', 'UI Calculate button: rate 0% gives $0.00 interest');
  setVal(w, '#rate', '6');
  // Download with a stubbed createObjectURL.
  w.URL.createObjectURL = () => 'blob:fake';
  doc.querySelector('#download').click();
  const dl = doc.querySelector('#dl');
  ok(dl.getAttribute('href') === 'blob:fake' && dl.getAttribute('download') === 'savings-plan.csv', 'UI download link points at blob with savings-plan.csv name');
  ok(doc.querySelector('#msg').textContent === 'Downloaded savings-plan.csv.' && doc.querySelector('#msg').className === 'msg ok', 'UI download shows a visible success message');
  // Download button is visible from page load, and it is the only one.
  ok(doc.querySelector('#download') && doc.querySelector('#download').textContent.includes('Download plan (.csv)'), 'UI download button visible with .csv label');
  ok(!doc.querySelector('#download').classList.contains('hidden'), 'UI download button is not hidden');
  ok(doc.querySelectorAll('#download').length === 1, 'UI has exactly one #download button');
  ok(doc.querySelectorAll('button').length >= 2, 'UI has the Calculate and Download buttons');
  // Invalid input (rate 200) shows a visible error and clears results.
  setVal(w, '#rate', '200');
  ok(doc.querySelector('#msg').textContent === 'Annual interest rate must be between 0% and 100%.' && doc.querySelector('#msg').className === 'msg err', 'UI invalid rate 200: visible error message');
  ok(doc.querySelector('#r-months').textContent === '–' && doc.querySelector('#r-deposits').textContent === '–' && doc.querySelector('#r-interest').textContent === '–' && doc.querySelector('#r-balance').textContent === '–', 'UI invalid rate 200: stats cleared to dashes');
  ok(doc.querySelectorAll('#year-body tr').length === 0, 'UI invalid rate 200: table cleared');
  // Download with invalid input errors instead of downloading.
  doc.querySelector('#download').click();
  ok(doc.querySelector('#msg').textContent === 'Nothing to download yet — Annual interest rate must be between 0% and 100%.' && doc.querySelector('#msg').className === 'msg err', 'UI download with invalid input: visible error, nothing downloaded');
  // Fixing the input restores the result.
  setVal(w, '#rate', '6');
  ok(doc.querySelector('#r-months').textContent === '16 months', 'UI recovery: rate back to 6 restores 16 months');
  ok(doc.querySelector('#r-balance').textContent === '$10,473.26', 'UI recovery: rate back to 6 restores $10,473.26');
  // Never-reaches case in the UI: deposit 0 + rate 0.
  setVal(w, '#deposit', '0');
  setVal(w, '#rate', '0');
  ok(doc.querySelector('#r-months').textContent === 'Not reached in 50 years', 'UI never case: months stat says "Not reached in 50 years"');
  ok(doc.querySelector('#msg').textContent.includes('will not reach your goal within 50 years'), 'UI never case: message explains the goal is not reached in 50 years');
  ok(doc.querySelectorAll('#year-body tr').length === 50, 'UI never case: table shows the 50-year projection (50 rows)');
  ok(doc.querySelector('#r-balance').textContent === '$2,000.00', 'UI never case: final balance stays at current savings $2,000.00');
  setVal(w, '#deposit', '500');
  setVal(w, '#rate', '6');
  // Already-at-goal in the UI.
  setVal(w, '#current', '10000');
  ok(doc.querySelector('#r-months').textContent === '0 months — already there', 'UI already at goal: months stat says 0 months — already there');
  ok(doc.querySelector('#msg').textContent === 'You have already reached your goal.', 'UI already at goal: message says so');
  ok(doc.querySelectorAll('#year-body tr').length === 0, 'UI already at goal: table is empty');
  // Download with nothing to download (already at goal) errors instead.
  doc.querySelector('#download').click();
  ok(doc.querySelector('#msg').textContent.includes('Nothing to download yet'), 'UI download at goal: visible error, nothing downloaded');
  setVal(w, '#current', '2000');
  // Target date in the UI: 20 months out, on track for the default case.
  const today = new Date();
  const target = new Date(today.getFullYear(), today.getMonth() + 20, today.getDate());
  const iso = target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0') + '-' + String(target.getDate()).padStart(2, '0');
  setVal(w, '#target-date', iso);
  const tInfo = doc.querySelector('#target-info').textContent;
  ok(tInfo.includes('20 months') && tInfo.includes('on track'), `UI target date: 20 months out shows on-track info (got "${tInfo}")`);
  ok(tInfo.includes('$'), 'UI target date: info line shows a projected dollar balance');
  // Target date too soon: 3 months out, short.
  const soon = new Date(today.getFullYear(), today.getMonth() + 3, today.getDate());
  const isoSoon = soon.getFullYear() + '-' + String(soon.getMonth() + 1).padStart(2, '0') + '-' + String(soon.getDate()).padStart(2, '0');
  setVal(w, '#target-date', isoSoon);
  const tSoon = doc.querySelector('#target-info').textContent;
  ok(tSoon.includes('3 months') && tSoon.includes('short by'), `UI target date: 3 months out shows shortfall info (got "${tSoon}")`);
  setVal(w, '#target-date', '');
  ok(doc.querySelector('#target-info').textContent === '', 'UI target date cleared: info line empties');
  dom.window.close();
}

console.log(`\nLOGIC-SAVINGS TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
