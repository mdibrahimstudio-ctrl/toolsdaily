// Logic + UI tests for the Water Intake Calculator (2026-12-04 daily tool).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_waterIntake), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-waterintake.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const html = fs.readFileSync(path.join(SITE, 'water-intake-calculator', 'index.html'), 'utf8');

console.log('WATERINTAKE STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/water-intake-calculator/">'), 'waterintake: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'waterintake: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'waterintake: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/water-intake-calculator/">'), 'waterintake: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'waterintake: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'waterintake: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'waterintake: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'waterintake: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'waterintake: skip link present');
  ok(html.includes('id="theme-toggle"'), 'waterintake: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'waterintake: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Water Intake Calculator' && app.url === 'https://toolsdaily.vercel.app/water-intake-calculator/' && app.offers.price === '0', 'waterintake: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `waterintake: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'waterintake: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 96</p>'), 'waterintake: eyebrow is Calculators · No. 96');
  ok(html.includes('<h1 class="rise rise-1">Water Intake Calculator</h1>'), 'waterintake: h1 present');
  ok((html.match(/<h1/g) || []).length === 1, 'waterintake: exactly ONE h1');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'waterintake: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'waterintake: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['bmi-calculator', 'calorie-tdee-calculator', 'body-fat-calculator', 'sleep-calculator', 'age-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'waterintake: More-tools nav links exactly its 5 related tools');
  ok(!html.includes('id="download"') && !html.includes('id="dl"') && !/download/i.test(html), 'waterintake: NO download button or download mention on the page');
  const requiredIds = ['weight', 'unit', 'activity', 'climate', 'calc', 'msg', 'results', 'r-litres', 'r-glasses', 'r-floz', 'r-ml'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `waterintake: element #${id} exists`);
  }
  ok(html.includes('35 ml per kg') || html.includes('35 ml per kilogram'), 'waterintake: formula (35 ml per kg) stated on the page');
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
// Defaults from the markup: kg, sedentary, temperate.
els.unit.value = 'kg';
els.activity.value = 'sedentary';
els.climate.value = 'temperate';

const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_waterIntake'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'waterintake: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_waterIntake;

console.log('WATERINTAKE CORE');
{
  ok(TD && typeof TD.dailyIntake === 'function' && typeof TD.kgFrom === 'function' && typeof TD.validateWeight === 'function', 'TD_waterIntake exposed with dailyIntake / kgFrom / validateWeight');

  // Canonical sample 1: 80 kg, Moderately active, Hot -> 3800 ml
  let r = TD.dailyIntake(80, 'moderate', 'hot');
  ok(r.ml === 3800, '80 kg moderate hot = 3800 ml (2800 base + 500 activity + 500 climate)');
  ok(Math.abs(r.litres - 3.80) < 1e-9, '80 kg moderate hot = 3.80 L');
  ok(r.litres.toFixed(2) === '3.80', '80 kg moderate hot litres formats as 3.80');
  ok(r.glasses === 16, '80 kg moderate hot = 16 glasses (3800/250 = 15.2 -> ceil 16)');
  ok(r.flOz.toFixed(1) === '128.5', '80 kg moderate hot = 128.5 fl oz (3800/29.5735)');

  // Canonical sample 2: 70 kg, Sedentary, Temperate -> 2450 ml
  r = TD.dailyIntake(70, 'sedentary', 'temperate');
  ok(r.ml === 2450, '70 kg sedentary temperate = 2450 ml');
  ok(r.litres.toFixed(2) === '2.45', '70 kg sedentary temperate = 2.45 L');
  ok(r.glasses === 10, '70 kg sedentary temperate = 10 glasses (2450/250 = 9.8 -> ceil 10)');
  ok(r.flOz.toFixed(1) === '82.8', '70 kg sedentary temperate = 82.8 fl oz (2450/29.5735 = 82.85 -> 82.8)');

  // Canonical sample 3: 176 lb (~79.83 kg), Lightly active, Warm -> ~3294.1 ml
  const kg176 = TD.kgFrom(176, 'lb');
  ok(Math.abs(kg176 - 79.832) < 0.01, '176 lb converts to ~79.83 kg');
  r = TD.dailyIntake(kg176, 'light', 'warm');
  ok(Math.abs(r.ml - 3294.1) < 0.05, '176 lb light warm = ~3294.1 ml');
  ok(Math.abs(r.litres - 3.29) < 0.01, '176 lb light warm = 3.29 L (within 0.01)');
  ok(r.glasses === 14, '176 lb light warm = 14 glasses (ceil 13.18)');
  ok(r.flOz.toFixed(1) === '111.4', '176 lb light warm = 111.4 fl oz');

  // Every activity level adds the right amount (base 70 kg = 2450 ml, temperate)
  const base = TD.dailyIntake(70, 'sedentary', 'temperate').ml;
  ok(TD.dailyIntake(70, 'light', 'temperate').ml === base + 250, 'activity: Lightly active adds 250 ml');
  ok(TD.dailyIntake(70, 'moderate', 'temperate').ml === base + 500, 'activity: Moderately active adds 500 ml');
  ok(TD.dailyIntake(70, 'very', 'temperate').ml === base + 750, 'activity: Very active adds 750 ml');
  ok(TD.dailyIntake(70, 'extreme', 'temperate').ml === base + 1000, 'activity: Extremely active adds 1000 ml');

  // Every climate adds the right amount
  ok(TD.dailyIntake(70, 'sedentary', 'warm').ml === base + 250, 'climate: Warm adds 250 ml');
  ok(TD.dailyIntake(70, 'sedentary', 'hot').ml === base + 500, 'climate: Hot adds 500 ml');
  ok(TD.dailyIntake(70, 'sedentary', 'temperate').ml === base, 'climate: Temperate adds 0 ml');

  // Glasses rounding-up behaviour
  r = TD.dailyIntake(3000 / 35, 'sedentary', 'temperate');
  ok(r.ml === 3000, 'exact-multiple setup: 3000/35 kg gives exactly 3000 ml');
  ok(r.glasses === 12, 'exact multiple 3000 ml = exactly 12 glasses, not 13');
  r = TD.dailyIntake(70, 'sedentary', 'temperate');
  ok(r.glasses === 10, '2450 ml rounds UP to 10 glasses (not 9)');
  r = TD.dailyIntake(80, 'sedentary', 'temperate');
  ok(r.ml === 2800 && r.glasses === 12, '2800 ml = 12 glasses (ceil 11.2)');

  // lb -> kg conversion
  ok(Math.abs(TD.kgFrom(100, 'lb') - 45.3592) < 0.001, '100 lb = 45.3592 kg');
  ok(TD.kgFrom(80, 'kg') === 80, 'kgFrom passes kg through unchanged');
  ok(Math.abs(TD.kgFrom(220.462, 'lb') - 100) < 0.001, '220.462 lb = 100 kg');

  // Validation / error cases
  ok(TD.dailyIntake(0, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: weight 0');
  ok(TD.dailyIntake(-10, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: negative weight');
  ok(TD.dailyIntake(NaN, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: NaN weight');
  ok(TD.dailyIntake(500, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: 500 kg is unrealistic');
  ok(TD.dailyIntake(10, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: 10 kg is unrealistic');
  ok(TD.dailyIntake(401, 'sedentary', 'temperate').error === 'Enter a realistic weight.', 'error: 401 kg is unrealistic');
  ok(!TD.dailyIntake(20, 'sedentary', 'temperate').error, 'boundary: 20 kg accepted');
  ok(!TD.dailyIntake(400, 'sedentary', 'temperate').error, 'boundary: 400 kg accepted');
  ok(TD.validateWeight(0, 'kg') === 'Enter a realistic weight.', 'validateWeight: 0 kg rejected');
  ok(TD.validateWeight(-5, 'kg') === 'Enter a realistic weight.', 'validateWeight: negative kg rejected');
  ok(TD.validateWeight(500, 'kg') === 'Enter a realistic weight.', 'validateWeight: 500 kg rejected');
  ok(TD.validateWeight(20, 'lb') === 'Enter a realistic weight.', 'validateWeight: 20 lb rejected (below 45 lb)');
  ok(TD.validateWeight(1000, 'lb') === 'Enter a realistic weight.', 'validateWeight: 1000 lb rejected (above 880 lb)');
  ok(TD.validateWeight(45, 'lb') === null, 'validateWeight: 45 lb accepted');
  ok(TD.validateWeight(880, 'lb') === null, 'validateWeight: 880 lb accepted');
  ok(TD.validateWeight(80, 'kg') === null, 'validateWeight: 80 kg accepted');
}

console.log('WATERINTAKE UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  // Canonical UI flow: 80 kg / moderate / hot
  setVal('weight', '80'); setVal('unit', 'kg');
  setVal('activity', 'moderate'); setVal('climate', 'hot');
  els.calc.click();
  ok(els['r-litres'].textContent === '3.80 L', 'UI: 80 kg moderate hot shows 3.80 L');
  ok(els['r-glasses'].textContent === '16', 'UI: 80 kg moderate hot shows 16 glasses');
  ok(els['r-floz'].textContent === '128.5 fl oz', 'UI: 80 kg moderate hot shows 128.5 fl oz');
  ok(els['r-ml'].textContent === '3800 ml', 'UI: 80 kg moderate hot shows 3800 ml');
  ok(!els.results.classList.contains('hidden'), 'UI: results become visible after calculating');
  ok(els.msg.textContent === '', 'UI: no error message after a valid calculation');

  // Pounds flow: 176 lb / light / warm
  setVal('weight', '176'); setVal('unit', 'lb');
  setVal('activity', 'light'); setVal('climate', 'warm');
  els.calc.click();
  ok(els['r-litres'].textContent === '3.29 L', 'UI: 176 lb light warm shows 3.29 L');
  ok(els['r-glasses'].textContent === '14', 'UI: 176 lb light warm shows 14 glasses');
  ok(els['r-floz'].textContent === '111.4 fl oz', 'UI: 176 lb light warm shows 111.4 fl oz');

  // Invalid weight: 0
  setVal('weight', '0'); setVal('unit', 'kg');
  els.calc.click();
  ok(els.msg.textContent === 'Enter a realistic weight.', 'UI: weight 0 shows the realistic-weight error');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');

  // Invalid weight: blank
  setVal('weight', '');
  els.calc.click();
  ok(els.msg.textContent === 'Enter a realistic weight.', 'UI: blank weight shows the realistic-weight error');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on blank weight');

  // Invalid weight: 500 kg
  setVal('weight', '500'); setVal('unit', 'kg');
  els.calc.click();
  ok(els.msg.textContent === 'Enter a realistic weight.', 'UI: 500 kg shows the realistic-weight error');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on 500 kg');

  // Recover: valid input again after an error
  setVal('weight', '70'); setVal('unit', 'kg');
  setVal('activity', 'sedentary'); setVal('climate', 'temperate');
  els.calc.click();
  ok(els['r-litres'].textContent === '2.45 L', 'UI: 70 kg sedentary temperate recovers to 2.45 L');
  ok(els['r-glasses'].textContent === '10', 'UI: 70 kg sedentary temperate shows 10 glasses');
  ok(!els.results.classList.contains('hidden'), 'UI: results visible again after a valid calculation');
}

console.log(`\nLOGIC-WATERINTAKE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
