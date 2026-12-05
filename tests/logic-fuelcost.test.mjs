// Logic + UI tests for the Fuel Cost Calculator (2026-12-04 daily tool, batch 14).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_fuelCost), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-fuelcost.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const round2 = (n) => Math.round(n * 100) / 100;

const html = fs.readFileSync(path.join(SITE, 'fuel-cost-calculator', 'index.html'), 'utf8');

console.log('FUELCOST STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/fuel-cost-calculator/">'), 'fuelcost: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'fuelcost: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'fuelcost: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/fuel-cost-calculator/">'), 'fuelcost: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'fuelcost: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'fuelcost: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'fuelcost: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'fuelcost: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'fuelcost: skip link present');
  ok(html.includes('id="theme-toggle"'), 'fuelcost: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'fuelcost: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Fuel Cost Calculator' && app.url === 'https://toolsdaily.vercel.app/fuel-cost-calculator/' && app.offers.price === '0', 'fuelcost: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `fuelcost: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'fuelcost: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 98</p>'), 'fuelcost: eyebrow is Calculators · No. 98');
  ok((html.match(/<h1/g) || []).length === 1, 'fuelcost: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Fuel Cost Calculator</h1>'), 'fuelcost: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'fuelcost: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'fuelcost: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['emi-calculator', 'loan-calculator', 'percentage-calculator', 'unit-converter', 'discount-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'fuelcost: More-tools nav links exactly its 5 related tools');
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'fuelcost: NO download button on the page');
  ok(!/download/i.test(html), 'fuelcost: no download wording anywhere on the page');
  const requiredIds = ['units', 'distance', 'consumption', 'price', 'calc', 'results', 'r-fuel', 'r-cost', 'r-perunit', 'r-per100', 'msg', 'dist-label', 'cons-label', 'price-label', 'perunit-label', 'per100-label'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `fuelcost: element #${id} exists`);
  }
  ok(html.includes('id="units"') && html.includes('value="metric"') && html.includes('value="imperial"'), 'fuelcost: units selector offers metric and imperial');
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
// Default from the markup: metric units selected.
els.units.value = 'metric';

const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_fuelCost'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'fuelcost: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_fuelCost;

console.log('FUELCOST CORE');
{
  ok(TD && typeof TD.fuelCost === 'function', 'TD_fuelCost exposed with fuelCost function');

  // Canonical metric sample: 300 km, 8 L/100 km, $1.50/L
  let r = TD.fuelCost(300, 8, 1.5, 'metric');
  ok(!r.error, 'metric sample: no error');
  ok(round2(r.fuel) === 24.00, 'metric sample: fuel needed = 24.00 L');
  ok(r.fuelUnit === 'L', 'metric sample: fuel unit is L');
  ok(round2(r.cost) === 36.00, 'metric sample: total cost = $36.00');
  ok(round2(r.perUnit) === 0.12, 'metric sample: cost per km = $0.12');
  ok(round2(r.per100) === 12.00, 'metric sample: cost per 100 km = $12.00');
  ok(r.distUnit === 'km', 'metric sample: distance unit is km');

  // Canonical imperial sample: 200 miles, 30 mpg, $3.50/gal
  r = TD.fuelCost(200, 30, 3.5, 'imperial');
  ok(!r.error, 'imperial sample: no error');
  ok(round2(r.fuel) === 6.67, 'imperial sample: fuel needed = 6.67 gal (200/30 = 6.6667)');
  ok(r.fuelUnit === 'gal', 'imperial sample: fuel unit is gal');
  ok(round2(r.cost) === 23.33, 'imperial sample: total cost = $23.33');
  ok(round2(r.perUnit) === 0.12, 'imperial sample: cost per mile = $0.12 (23.333/200 = 0.11667)');
  ok(round2(r.per100) === 11.67, 'imperial sample: cost per 100 mi = $11.67');
  ok(r.distUnit === 'mi', 'imperial sample: distance unit is mi');

  // Very small trip edge: 1 km, 5 L/100 km, $2/L
  r = TD.fuelCost(1, 5, 2, 'metric');
  ok(!r.error, 'tiny trip: no error');
  ok(round2(r.fuel) === 0.05, 'tiny trip: fuel needed = 0.05 L');
  ok(round2(r.cost) === 0.10, 'tiny trip: total cost = $0.10');
  ok(round2(r.perUnit) === 0.10, 'tiny trip: cost per km = $0.10');
  ok(round2(r.per100) === 10.00, 'tiny trip: cost per 100 km = $10.00');

  // Error cases
  ok(!!TD.fuelCost(0, 8, 1.5, 'metric').error, 'error: 0 distance rejected');
  ok(!!TD.fuelCost(300, 0, 1.5, 'metric').error, 'error: 0 consumption rejected');
  ok(!!TD.fuelCost(300, 8, 0, 'metric').error, 'error: 0 price rejected');
  ok(!!TD.fuelCost(300, 8, -1.5, 'metric').error, 'error: negative price rejected');
  ok(!!TD.fuelCost(-100, 8, 1.5, 'metric').error, 'error: negative distance rejected');
  ok(!!TD.fuelCost(300, -8, 1.5, 'metric').error, 'error: negative consumption rejected');
  ok(!!TD.fuelCost(NaN, 8, 1.5, 'metric').error, 'error: NaN distance rejected');
  ok(!!TD.fuelCost(200, 0, 3.5, 'imperial').error, 'error: 0 mpg rejected');
  ok(!!TD.fuelCost(0, 30, 3.5, 'imperial').error, 'error: 0 miles rejected');

  // Metric / imperial switching gives different fuel units for the same inputs
  const m = TD.fuelCost(100, 10, 2, 'metric');
  const i = TD.fuelCost(100, 10, 2, 'imperial');
  ok(round2(m.fuel) === 10.00 && round2(i.fuel) === 10.00, 'switching: 100 units at 10 gives 10.00 fuel in both systems');
  ok(m.fuelUnit === 'L' && i.fuelUnit === 'gal', 'switching: fuel unit changes L -> gal');
  ok(m.distUnit === 'km' && i.distUnit === 'mi', 'switching: distance unit changes km -> mi');
  ok(round2(m.cost) === 20.00 && round2(i.cost) === 20.00, 'switching: cost $20.00 in both systems for these inputs');

  // Independent cross-checks
  r = TD.fuelCost(500, 6.5, 1.8, 'metric');
  ok(round2(r.fuel) === 32.50 && round2(r.cost) === 58.50, 'cross-check: 500 km, 6.5 L/100km, $1.80/L = 32.50 L, $58.50');
  ok(round2(r.perUnit) === 0.12 && round2(r.per100) === 11.70, 'cross-check: per km $0.12, per 100 km $11.70');
  r = TD.fuelCost(150, 25, 4, 'imperial');
  ok(round2(r.fuel) === 6.00 && round2(r.cost) === 24.00, 'cross-check: 150 mi, 25 mpg, $4/gal = 6.00 gal, $24.00');
  ok(round2(r.perUnit) === 0.16 && round2(r.per100) === 16.00, 'cross-check: per mile $0.16, per 100 mi $16.00');

  // per100 is always 100x perUnit
  r = TD.fuelCost(237, 7.3, 1.64, 'metric');
  ok(Math.abs(r.per100 - r.perUnit * 100) < 1e-9, 'per100 is exactly 100x perUnit (metric)');
  r = TD.fuelCost(87, 33, 3.29, 'imperial');
  ok(Math.abs(r.per100 - r.perUnit * 100) < 1e-9, 'per100 is exactly 100x perUnit (imperial)');
}

console.log('FUELCOST UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  const fireChange = (id) => { (els[id]._listeners.change || []).forEach((fn) => fn.call(els[id])); };

  // Metric canonical sample through the UI
  els.units.value = 'metric';
  setVal('distance', '300'); setVal('consumption', '8'); setVal('price', '1.5');
  els.calc.click();
  ok(els['r-fuel'].textContent === '24.00 L', 'UI metric: fuel needed shows 24.00 L');
  ok(els['r-cost'].textContent === '$36.00', 'UI metric: total cost shows $36.00');
  ok(els['r-perunit'].textContent === '$0.12/km', 'UI metric: cost per km shows $0.12/km');
  ok(els['r-per100'].textContent === '$12.00/100 km', 'UI metric: cost per 100 km shows $12.00/100 km');
  ok(!els.results.classList.contains('hidden'), 'UI metric: results become visible after calculating');
  ok(els.msg.textContent === '', 'UI metric: no error message on valid input');

  // Switch to imperial via the selector, then the imperial sample
  els.units.value = 'imperial';
  fireChange('units');
  ok(els['dist-label'].textContent === 'Trip distance (miles)', 'UI switch: distance label becomes miles');
  ok(els['cons-label'].textContent === 'Fuel economy (MPG)', 'UI switch: consumption label becomes MPG');
  ok(els['price-label'].textContent === 'Fuel price (per gallon)', 'UI switch: price label becomes per gallon');
  ok(els.results.classList.contains('hidden'), 'UI switch: results hide when units change');
  setVal('distance', '200'); setVal('consumption', '30'); setVal('price', '3.5');
  els.calc.click();
  ok(els['r-fuel'].textContent === '6.67 gal', 'UI imperial: fuel needed shows 6.67 gal');
  ok(els['r-cost'].textContent === '$23.33', 'UI imperial: total cost shows $23.33');
  ok(els['r-perunit'].textContent === '$0.12/mi', 'UI imperial: cost per mile shows $0.12/mi');
  ok(els['r-per100'].textContent === '$11.67/100 mi', 'UI imperial: cost per 100 mi shows $11.67/100 mi');
  ok(!els.results.classList.contains('hidden'), 'UI imperial: results become visible after calculating');

  // Invalid input: 0 distance
  setVal('distance', '0'); setVal('consumption', '30'); setVal('price', '3.5');
  els.calc.click();
  ok(els.msg.textContent === 'Please enter positive numbers for distance, fuel consumption and fuel price.', 'UI: 0 distance shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');

  // Invalid input: negative price, back in metric
  els.units.value = 'metric';
  fireChange('units');
  ok(els['dist-label'].textContent === 'Trip distance (km)', 'UI switch back: distance label becomes km again');
  setVal('distance', '300'); setVal('consumption', '8'); setVal('price', '-1.5');
  els.calc.click();
  ok(els.msg.textContent !== '' && els.msg.className === 'msg err', 'UI: negative price shows an error');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on negative price');

  // Tiny trip through the UI
  setVal('distance', '1'); setVal('consumption', '5'); setVal('price', '2');
  els.calc.click();
  ok(els['r-fuel'].textContent === '0.05 L', 'UI tiny trip: fuel shows 0.05 L');
  ok(els['r-cost'].textContent === '$0.10', 'UI tiny trip: cost shows $0.10');
  ok(els['r-perunit'].textContent === '$0.10/km', 'UI tiny trip: cost per km shows $0.10/km');
}

console.log(`\nLOGIC-FUELCOST TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
