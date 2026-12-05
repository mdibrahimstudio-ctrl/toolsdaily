// Logic + UI tests for the Debt Payoff Calculator (2026-12-04 daily tool, batch 14).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_debtPayoff), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-debtpayoff.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const html = fs.readFileSync(path.join(SITE, 'debt-payoff-calculator', 'index.html'), 'utf8');

console.log('DEBTPAYOFF STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/debt-payoff-calculator/">'), 'debtpayoff: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'debtpayoff: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'debtpayoff: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/debt-payoff-calculator/">'), 'debtpayoff: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'debtpayoff: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'debtpayoff: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'debtpayoff: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'debtpayoff: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'debtpayoff: skip link present');
  ok(html.includes('id="theme-toggle"'), 'debtpayoff: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'debtpayoff: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Debt Payoff Calculator' && app.url === 'https://toolsdaily.vercel.app/debt-payoff-calculator/' && app.offers.price === '0', 'debtpayoff: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `debtpayoff: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'debtpayoff: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 94</p>'), 'debtpayoff: eyebrow is Calculators · No. 94');
  ok(html.includes('<title>Debt Payoff Calculator — Snowball &amp; Avalanche Debt Payoff Plan — ToolsDaily</title>'), 'debtpayoff: title exact');
  ok(html.includes('<meta name="description" content="Free debt payoff calculator: compare snowball vs avalanche, see months to debt-free, total interest and a month-by-month payoff table. All in your browser.">'), 'debtpayoff: description exact');
  ok((html.match(/<h1/g) || []).length === 1, 'debtpayoff: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Debt Payoff Calculator</h1>'), 'debtpayoff: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'debtpayoff: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'debtpayoff: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['loan-calculator', 'mortgage-calculator', 'compound-interest-calculator', 'savings-goal-calculator', 'emi-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'debtpayoff: More-tools nav links exactly its 5 related tools');
  ok((html.match(/<button[^>]*id="download"/g) || []).length === 1, 'debtpayoff: exactly ONE download button on the page');
  ok(html.includes('Download payoff plan (.csv)'), 'debtpayoff: download button label is "Download payoff plan (.csv)"');
  ok(html.includes('<a id="dl" class="hidden" href="#" download="debt-payoff-plan.csv">'), 'debtpayoff: hidden download anchor uses debt-payoff-plan.csv');
  ok(html.includes('getUTC'), 'debtpayoff: date math uses UTC');
  const requiredIds = ['debts', 'debt-1', 'debt-2', 'debt-3', 'debt-4', 'name-1', 'balance-1', 'apr-1', 'min-1', 'name-2', 'balance-2', 'apr-2', 'min-2', 'add-debt', 'remove-1', 'remove-2', 'extra', 'method', 'calc', 'results', 'r-months', 'r-interest', 'r-total', 'r-date', 'table-wrap', 'payoff-body', 'download', 'msg', 'dl'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `debtpayoff: element #${id} exists`);
  }
  // Default sample pre-filled in the markup
  ok(html.includes('value="5000"') && html.includes('value="20"') && html.includes('value="100"'), 'debtpayoff: debt A sample pre-filled ($5000 @ 20% min $100)');
  ok(html.includes('value="2000"') && html.includes('value="10"') && html.includes('value="50"'), 'debtpayoff: debt B sample pre-filled ($2000 @ 10% min $50)');
  ok(html.includes('id="extra"') && html.includes('value="200"'), 'debtpayoff: extra payment defaults to $200');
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
// Defaults from the markup
els['name-1'].value = 'Debt A'; els['balance-1'].value = '5000'; els['apr-1'].value = '20'; els['min-1'].value = '100';
els['name-2'].value = 'Debt B'; els['balance-2'].value = '2000'; els['apr-2'].value = '10'; els['min-2'].value = '50';
els.extra.value = '200'; els.method.value = 'snowball';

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
const toolCode = inlineScripts.find((s) => s.includes('TD_debtPayoff'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'debtpayoff: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_debtPayoff;

const SAMPLE = [
  { name: 'A', balance: 5000, apr: 20, min: 100 },
  { name: 'B', balance: 2000, apr: 10, min: 50 },
];
function expectedDebtFreeLabel(months) {
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const now = new Date();
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() + months;
  return MONTHS[total % 12] + ' ' + Math.floor(total / 12);
}

console.log('DEBTPAYOFF CORE');
{
  ok(TD && typeof TD.calculatePayoff === 'function' && typeof TD.buildCSV === 'function', 'TD_debtPayoff exposed with calculatePayoff + buildCSV');

  // Canonical sample — snowball
  let r = TD.calculatePayoff(SAMPLE, 200, 'snowball');
  ok(!r.error, 'snowball sample: no error');
  ok(r.months === 28, `snowball sample: 28 months (got ${r.months})`);
  ok(r.totalInterest === 1599.23, `snowball sample: total interest $1,599.23 (got ${r.totalInterest})`);
  ok(r.schedule[0].balance === 6750.00, `snowball sample: month-1 remaining balance $6,750.00 (got ${r.schedule[0].balance})`);
  ok(r.schedule[11].balance === 3990.46, `snowball sample: month-12 balance $3,990.46 (got ${r.schedule[11].balance})`);
  ok(r.schedule.length === 28, 'snowball sample: schedule has 28 rows');
  ok(r.schedule[27].balance === 0, 'snowball sample: final balance is $0.00');
  ok(r.totalPaid === 8599.23, `snowball sample: total paid $8,599.23 (got ${r.totalPaid})`);
  ok(r.debtFreeDate === expectedDebtFreeLabel(28), `snowball sample: debt-free date is ${expectedDebtFreeLabel(28)} (got ${r.debtFreeDate})`);

  // Canonical sample — avalanche
  r = TD.calculatePayoff(SAMPLE, 200, 'avalanche');
  ok(!r.error, 'avalanche sample: no error');
  ok(r.months === 25, `avalanche sample: 25 months (got ${r.months})`);
  ok(r.totalInterest === 1213.82, `avalanche sample: total interest $1,213.82 (got ${r.totalInterest})`);
  ok(r.schedule[11].balance === 3729.06, `avalanche sample: month-12 balance $3,729.06 (got ${r.schedule[11].balance})`);
  ok(r.schedule.length === 25, 'avalanche sample: schedule has 25 rows');
  ok(r.debtFreeDate === expectedDebtFreeLabel(25), `avalanche sample: debt-free date is ${expectedDebtFreeLabel(25)} (got ${r.debtFreeDate})`);

  // Avalanche beats snowball on this sample
  const s = TD.calculatePayoff(SAMPLE, 200, 'snowball');
  const a = TD.calculatePayoff(SAMPLE, 200, 'avalanche');
  ok(a.months < s.months, 'avalanche takes fewer months than snowball on the sample');
  ok(a.totalInterest < s.totalInterest, 'avalanche costs less interest than snowball on the sample');

  // Single debt, 0% APR
  r = TD.calculatePayoff([{ name: 'X', balance: 1000, apr: 0, min: 100 }], 0, 'snowball');
  ok(r.months === 10, `0% APR single debt: 10 months (got ${r.months})`);
  ok(r.totalInterest === 0, `0% APR single debt: $0.00 interest (got ${r.totalInterest})`);
  ok(r.totalPaid === 1000, '0% APR single debt: total paid $1,000.00');
  ok(r.schedule.length === 10 && r.schedule.every((row) => row.payment === 100), '0% APR single debt: every monthly payment is $100.00');

  // Error: minimum payments do not cover the interest
  r = TD.calculatePayoff([{ name: 'X', balance: 10000, apr: 24, min: 100 }], 0, 'snowball');
  ok(!!r.error && r.error === 'Minimum payments do not cover the interest — increase the payment or add extra.', 'error case: $10,000 @ 24% min $100 returns the interest-not-covered error');
  r = TD.calculatePayoff([{ name: 'X', balance: 10000, apr: 24, min: 100 }], 0, 'avalanche');
  ok(!!r.error, 'error case: same debt errors under avalanche too');

  // No debts / zero balances
  ok(!!TD.calculatePayoff([], 200, 'snowball').error, 'empty debt list returns an error');
  ok(!!TD.calculatePayoff([{ name: 'X', balance: 0, apr: 10, min: 50 }], 200, 'snowball').error, 'zero-balance debt alone returns an error');

  // Extra payment shortens the payoff
  const noExtra = TD.calculatePayoff(SAMPLE, 0, 'snowball');
  const withExtra = TD.calculatePayoff(SAMPLE, 200, 'snowball');
  ok(noExtra.months > withExtra.months, 'extra $200/mo shortens the snowball payoff vs $0 extra');
  ok(noExtra.totalInterest > withExtra.totalInterest, 'extra $200/mo cuts total interest vs $0 extra');

  // Schedule rows are consistent: payment = interest + principal, balance falls to 0
  const full = TD.calculatePayoff(SAMPLE, 200, 'snowball');
  ok(full.schedule.every((row) => Math.abs(row.payment - row.interest - row.principal) < 0.011), 'schedule: payment = interest + principal on every row');
  ok(full.schedule.every((row, i) => i === 0 || row.balance <= full.schedule[i - 1].balance + 0.01), 'schedule: balance never rises month to month');
  ok(full.schedule[0].payment === 350.00, `schedule: month-1 payment is $350.00 (got ${full.schedule[0].payment})`);

  // CSV
  const csv = TD.buildCSV(full);
  const lines = csv.trimEnd().split('\n');
  ok(lines[0] === 'Month,Payment,Interest,Principal,Balance', 'CSV: header row exact');
  ok(lines.length === 29, `CSV: header + 28 data rows for snowball sample (got ${lines.length})`);
  ok(lines[1] === '1,350.00,100.00,250.00,6750.00', `CSV: first data row is 1,350.00,100.00,250.00,6750.00 (got ${lines[1]})`);
  ok(lines[28].startsWith('28,'), 'CSV: last data row is month 28');
  ok(lines[28].endsWith(',0.00'), 'CSV: last data row ends with a $0.00 balance');
  console.log('  INFO snowball CSV byte size:', Buffer.byteLength(csv, 'utf8'));
}

console.log('DEBTPAYOFF UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  // Download before any calculation: hint, no download
  els.download.click();
  ok(els.msg.textContent === 'Calculate first, then download the plan.', 'UI: download before calculating shows a hint');
  ok(els.msg.className === 'msg err', 'UI: pre-calc download hint uses the error style');
  ok(els.dl.href === '#', 'UI: no download happens before a calculation');

  // Sample via the UI (snowball, defaults already filled)
  els.method.value = 'snowball';
  els.calc.click();
  ok(els['r-months'].textContent === '28', 'UI snowball: shows 28 months to debt-free');
  ok(els['r-interest'].textContent === '$1,599.23', 'UI snowball: shows $1,599.23 total interest');
  ok(els['r-total'].textContent === '$8,599.23', 'UI snowball: shows $8,599.23 total paid');
  ok(els['r-date'].textContent === expectedDebtFreeLabel(28), `UI snowball: debt-free date is ${expectedDebtFreeLabel(28)}`);
  ok(!els.results.classList.contains('hidden'), 'UI: results become visible after calculating');
  ok(!els['table-wrap'].classList.contains('hidden'), 'UI: payoff table becomes visible after calculating');
  ok(els['payoff-body'].innerHTML.includes('<td>1</td>'), 'UI: payoff table contains month 1');
  ok(els['payoff-body'].innerHTML.includes('$6,750.00'), 'UI: payoff table shows month-1 balance $6,750.00');

  // Download after calculation
  lastBlobParts = null;
  els.download.click();
  ok(els.dl.href === 'blob:mock-url', 'UI: download sets the hidden anchor href to a blob URL');
  ok(lastBlobParts && lastBlobParts[0].startsWith('Month,Payment,Interest,Principal,Balance\n'), 'UI: downloaded CSV starts with the header row');
  ok(lastBlobParts && lastBlobParts[0].includes('\n1,350.00,100.00,250.00,6750.00\n'), 'UI: downloaded CSV contains the month-1 row');
  ok(lastBlobParts && lastBlobParts[0].trimEnd().split('\n').length === 29, 'UI: downloaded CSV has header + 28 data rows');

  // Avalanche via the UI
  els.method.value = 'avalanche';
  els.calc.click();
  ok(els['r-months'].textContent === '25', 'UI avalanche: shows 25 months to debt-free');
  ok(els['r-interest'].textContent === '$1,213.82', 'UI avalanche: shows $1,213.82 total interest');

  // Add a debt, then remove it again
  ok(els['debt-3'].classList.contains('hidden'), 'UI: debt 3 starts hidden');
  els['add-debt'].click();
  ok(!els['debt-3'].classList.contains('hidden'), 'UI: Add a debt reveals debt 3');
  els['remove-3'].click();
  ok(els['debt-3'].classList.contains('hidden'), 'UI: Remove hides debt 3 again');

  // Keep at least one debt: remove debt 2, then try removing debt 1
  els['remove-2'].click();
  ok(els['debt-2'].classList.contains('hidden'), 'UI: Remove hides debt 2');
  els['remove-1'].click();
  ok(!els['debt-1'].classList.contains('hidden'), 'UI: last visible debt cannot be removed');
  ok(els.msg.textContent === 'Keep at least one debt.', 'UI: removing the last debt shows a hint');
  // Restore debt 2 for the error test
  els['add-debt'].click();
  ok(!els['debt-2'].classList.contains('hidden'), 'UI: Add a debt restores debt 2');

  // Error case via the UI
  setVal('balance-1', '10000'); setVal('apr-1', '24'); setVal('min-1', '100');
  setVal('balance-2', '0'); setVal('extra', '0');
  els.method.value = 'snowball';
  els.calc.click();
  ok(els.msg.textContent === 'Minimum payments do not cover the interest — increase the payment or add extra.', 'UI: interest-not-covered debt shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');
  ok(els.dl.href === '#', 'UI: download anchor resets to # on error');
}

console.log(`\nLOGIC-DEBTPAYOFF TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
