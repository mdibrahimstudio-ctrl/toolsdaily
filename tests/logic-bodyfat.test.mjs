// Logic + UI tests for the Body Fat Calculator (2026-12-04 daily tool, batch 14).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_bodyFat), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-bodyfat.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const close = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

const html = fs.readFileSync(path.join(SITE, 'body-fat-calculator', 'index.html'), 'utf8');

console.log('BODYFAT STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/body-fat-calculator/">'), 'bodyfat: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'bodyfat: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'bodyfat: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/body-fat-calculator/">'), 'bodyfat: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'bodyfat: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'bodyfat: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'bodyfat: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'bodyfat: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'bodyfat: skip link present');
  ok(html.includes('id="theme-toggle"'), 'bodyfat: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'bodyfat: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Body Fat Calculator' && app.url === 'https://toolsdaily.vercel.app/body-fat-calculator/' && app.offers.price === '0', 'bodyfat: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `bodyfat: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'bodyfat: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Calculators · No. 95</p>'), 'bodyfat: eyebrow is Calculators · No. 95');
  ok(html.includes('<h1 class="rise rise-1">Body Fat Calculator</h1>'), 'bodyfat: h1 present');
  ok((html.match(/<h1/g) || []).length === 1, 'bodyfat: exactly ONE h1 on the page');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'bodyfat: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'bodyfat: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['bmi-calculator', 'calorie-tdee-calculator', 'water-intake-calculator', 'age-calculator', 'pregnancy-due-date-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'bodyfat: More-tools nav links exactly its 5 related tools');
  ok((html.match(/<button[^>]*id="download"/g) || []).length === 0, 'bodyfat: NO download button on the page');
  ok(!html.includes('id="dl"'), 'bodyfat: no hidden download anchor on the page');
  ok(html.includes('Math.log10'), 'bodyfat: formula uses Math.log10 (US Navy log form)');
  const requiredIds = ['sex-male', 'sex-female', 'units-imperial', 'units-metric', 'height', 'neck', 'waist', 'hip-row', 'hip', 'weight', 'calc', 'results', 'r-pct', 'r-category', 'r-fat', 'r-lean', 'msg'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `bodyfat: element #${id} exists`);
  }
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

const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_bodyFat'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'bodyfat: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_bodyFat;

console.log('BODYFAT CORE');
{
  ok(TD && typeof TD.bodyFatPercent === 'function' && typeof TD.categoryFor === 'function' && typeof TD.fatMass === 'function' && typeof TD.leanMass === 'function', 'TD_bodyFat exposed with bodyFatPercent/categoryFor/fatMass/leanMass');

  // Canonical samples (US Navy log forms, inches)
  const male = TD.bodyFatPercent('male', 70, 15, 34, undefined);
  ok(close(male, 17.52, 0.05), `male imperial 70/15/34 = 17.52% (got ${male})`);
  ok(TD.categoryFor('male', male) === 'Fitness', `male 17.52% -> Fitness (got ${TD.categoryFor('male', male)})`);
  const female = TD.bodyFatPercent('female', 65, 13, 30, 38);
  ok(close(female, 28.58, 0.05), `female imperial 65/13/30/38 = 28.58% (got ${female})`);
  ok(TD.categoryFor('female', female) === 'Average', `female 28.58% -> Average (got ${TD.categoryFor('female', female)})`);

  // Metric male: 180 cm / 38 cm / 86 cm converted to inches first.
  // 86.010*log10(86/2.54 - 38/2.54) - 70.041*log10(180/2.54) + 36.76 = 16.94%
  // (NOTE: the brief's "~14.5%" does not match the formula; 16.94% is the
  // value the log formula gives for these inputs, cross-checked by hand.)
  const metricMale = TD.bodyFatPercent('male', TD.cmToIn(180), TD.cmToIn(38), TD.cmToIn(86), undefined);
  ok(close(metricMale, 16.94, 0.05), `male metric 180/38/86 cm = 16.94% (got ${metricMale})`);
  ok(TD.categoryFor('male', metricMale) === 'Fitness', `male metric 16.94% -> Fitness (got ${TD.categoryFor('male', metricMale)})`);

  // Metric / imperial equivalence: same man in both unit systems
  const imp = TD.bodyFatPercent('male', 70, 15, 34, undefined);
  const met = TD.bodyFatPercent('male', TD.cmToIn(70 * 2.54), TD.cmToIn(15 * 2.54), TD.cmToIn(34 * 2.54), undefined);
  ok(close(imp, met, 0.1), `metric/imperial equivalence within 0.1 (imperial ${imp}, metric ${met})`);
  const impF = TD.bodyFatPercent('female', 65, 13, 30, 38);
  const metF = TD.bodyFatPercent('female', TD.cmToIn(65 * 2.54), TD.cmToIn(13 * 2.54), TD.cmToIn(30 * 2.54), TD.cmToIn(38 * 2.54));
  ok(close(impF, metF, 0.1), `female metric/imperial equivalence within 0.1 (imperial ${impF}, metric ${metF})`);

  // Weight example: male sample + 80 kg -> fat ~14.0 kg, lean ~66.0 kg
  const fat = TD.fatMass(80, male);
  const lean = TD.leanMass(80, male);
  ok(close(fat, 14.0, 0.15), `fat mass 80 kg at 17.52% = 14.0 kg (got ${fat})`);
  ok(close(lean, 66.0, 0.15), `lean mass 80 kg at 17.52% = 66.0 kg (got ${lean})`);
  ok(close(fat + lean, 80, 0.001), 'fat mass + lean mass = body weight');
  ok(close(TD.fatMass(176, male), 176 * male / 100, 0.001), 'fatMass works in lb too (unit-agnostic)');
  ok(close(TD.cmToIn(2.54), 1, 0.0001), 'cmToIn: 2.54 cm = 1 in');
  ok(close(TD.inToCm(1), 2.54, 0.0001), 'inToCm: 1 in = 2.54 cm');

  // Category boundaries — men (Essential 2-5, Athletes 6-13, Fitness 14-17, Average 18-24, Obese 25+)
  ok(TD.categoryFor('male', 1.9) === 'Below essential fat', 'male 1.9% -> Below essential fat');
  ok(TD.categoryFor('male', 2.0) === 'Essential fat', 'male 2.0% -> Essential fat');
  ok(TD.categoryFor('male', 5.9) === 'Essential fat', 'male 5.9% -> Essential fat');
  ok(TD.categoryFor('male', 6.0) === 'Athletes', 'male 6.0% -> Athletes');
  ok(TD.categoryFor('male', 13.9) === 'Athletes', 'male 13.9% -> Athletes');
  ok(TD.categoryFor('male', 14.0) === 'Fitness', 'male 14.0% -> Fitness');
  ok(TD.categoryFor('male', 17.9) === 'Fitness', 'male 17.9% -> Fitness');
  ok(TD.categoryFor('male', 18.0) === 'Average', 'male 18.0% -> Average');
  ok(TD.categoryFor('male', 24.9) === 'Average', 'male 24.9% -> Average');
  ok(TD.categoryFor('male', 25.0) === 'Obese', 'male 25.0% -> Obese');
  ok(TD.categoryFor('male', 40.0) === 'Obese', 'male 40.0% -> Obese');
  // Category boundaries — women (Essential 10-13, Athletes 14-20, Fitness 21-24, Average 25-31, Obese 32+)
  ok(TD.categoryFor('female', 9.9) === 'Below essential fat', 'female 9.9% -> Below essential fat');
  ok(TD.categoryFor('female', 10.0) === 'Essential fat', 'female 10.0% -> Essential fat');
  ok(TD.categoryFor('female', 13.9) === 'Essential fat', 'female 13.9% -> Essential fat');
  ok(TD.categoryFor('female', 14.0) === 'Athletes', 'female 14.0% -> Athletes');
  ok(TD.categoryFor('female', 20.9) === 'Athletes', 'female 20.9% -> Athletes');
  ok(TD.categoryFor('female', 21.0) === 'Fitness', 'female 21.0% -> Fitness');
  ok(TD.categoryFor('female', 24.9) === 'Fitness', 'female 24.9% -> Fitness');
  ok(TD.categoryFor('female', 25.0) === 'Average', 'female 25.0% -> Average');
  ok(TD.categoryFor('female', 31.9) === 'Average', 'female 31.9% -> Average');
  ok(TD.categoryFor('female', 32.0) === 'Obese', 'female 32.0% -> Obese');
  ok(TD.categoryFor('female', 45.0) === 'Obese', 'female 45.0% -> Obese');

  // Error cases
  ok(!!TD.bodyFatPercent('male', 70, 34, 34, undefined).error, 'male waist = neck -> error');
  ok(!!TD.bodyFatPercent('male', 70, 35, 34, undefined).error, 'male waist < neck -> error');
  ok(!!TD.bodyFatPercent('female', 65, 13, 30, undefined).error, 'female hip missing -> error');
  ok(!!TD.bodyFatPercent('female', 65, 13, 30, 0).error, 'female hip 0 -> error');
  ok(!!TD.bodyFatPercent('female', 65, 40, 20, 15).error, 'female waist + hip <= neck -> error');
  ok(!!TD.bodyFatPercent('male', 0, 15, 34, undefined).error, 'height 0 -> error');
  ok(!!TD.bodyFatPercent('male', 70, 0, 34, undefined).error, 'neck 0 -> error');
  ok(!!TD.bodyFatPercent('male', 70, 15, 0, undefined).error, 'waist 0 -> error');
  ok(!!TD.bodyFatPercent('male', NaN, 15, 34, undefined).error, 'height NaN -> error');
  ok(!!TD.bodyFatPercent('male', -70, 15, 34, undefined).error, 'height negative -> error');
  ok(typeof TD.bodyFatPercent('male', 70, 15, 34, 99) === 'number', 'male hip value ignored, still a number');
}

console.log('BODYFAT UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  // Male sample, imperial, no weight
  setVal('height', '70'); setVal('neck', '15'); setVal('waist', '34'); setVal('hip', ''); setVal('weight', '');
  els.calc.click();
  ok(els['r-pct'].textContent === '17.5%', `UI male sample shows 17.5% (got ${els['r-pct'].textContent})`);
  ok(els['r-category'].textContent === 'Fitness', 'UI male sample category is Fitness');
  ok(els['r-fat'].textContent === '—', 'UI no weight -> fat mass shows —');
  ok(els['r-lean'].textContent === '—', 'UI no weight -> lean mass shows —');
  ok(!els.results.classList.contains('hidden'), 'UI: results become visible after calculating');
  ok(els.msg.textContent === '', 'UI: no error message on a valid calculation');

  // Same man with weight 176 lb
  setVal('weight', '176');
  els.calc.click();
  ok(els['r-fat'].textContent === '30.8 lb', `UI weight 176 lb -> fat mass 30.8 lb (got ${els['r-fat'].textContent})`);
  ok(els['r-lean'].textContent === '145.2 lb', `UI weight 176 lb -> lean mass 145.2 lb (got ${els['r-lean'].textContent})`);

  // Switch to female -> hip field appears
  els['sex-female'].click();
  ok(els['hip-row'].classList.contains('hidden') === false, 'UI: hip field appears after switching to female');
  ok(els['sex-female'].getAttribute('aria-pressed') === 'true', 'UI: female button reports aria-pressed=true');
  ok(els['sex-male'].getAttribute('aria-pressed') === 'false', 'UI: male button reports aria-pressed=false');
  ok(els.results.classList.contains('hidden'), 'UI: results hide when switching sex');
  setVal('height', '65'); setVal('neck', '13'); setVal('waist', '30'); setVal('hip', '38'); setVal('weight', '');
  els.calc.click();
  ok(els['r-pct'].textContent === '28.6%', `UI female sample shows 28.6% (got ${els['r-pct'].textContent})`);
  ok(els['r-category'].textContent === 'Average', 'UI female sample category is Average');

  // Switch back to male -> hip field hides again
  els['sex-male'].click();
  ok(els['hip-row'].classList.contains('hidden') === true, 'UI: hip field hides again after switching back to male');

  // Metric mode: labels switch to cm/kg and the metric sample calculates
  els['units-metric'].click();
  ok(els['height-unit'].textContent === 'cm', 'UI: height unit label switches to cm in metric mode');
  ok(els['weight-unit'].textContent === 'kg', 'UI: weight unit label switches to kg in metric mode');
  ok(els['units-metric'].getAttribute('aria-pressed') === 'true', 'UI: metric button reports aria-pressed=true');
  setVal('height', '180'); setVal('neck', '38'); setVal('waist', '86'); setVal('weight', '80');
  els.calc.click();
  ok(els['r-pct'].textContent === '16.9%', `UI metric male sample shows 16.9% (got ${els['r-pct'].textContent})`);
  ok(els['r-category'].textContent === 'Fitness', 'UI metric male sample category is Fitness');
  ok(els['r-fat'].textContent === '13.5 kg', `UI metric weight 80 kg -> fat mass 13.5 kg (got ${els['r-fat'].textContent})`);
  ok(els['r-lean'].textContent === '66.5 kg', `UI metric weight 80 kg -> lean mass 66.5 kg (got ${els['r-lean'].textContent})`);

  // Back to imperial, invalid input -> error message, results hidden
  els['units-imperial'].click();
  setVal('height', '70'); setVal('neck', '34'); setVal('waist', '34'); setVal('weight', '');
  els.calc.click();
  ok(els.msg.textContent.length > 0, 'UI: waist = neck shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on error');

  // Height 0 -> error
  setVal('height', '0'); setVal('neck', '15'); setVal('waist', '34');
  els.calc.click();
  ok(els.msg.textContent.length > 0, 'UI: height 0 shows an error message');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on height 0');

  // Weight 0 -> error
  setVal('height', '70'); setVal('neck', '15'); setVal('waist', '34'); setVal('weight', '0');
  els.calc.click();
  ok(els.msg.textContent.length > 0, 'UI: weight 0 shows an error message');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on weight 0');
}

console.log(`\nLOGIC-BODYFAT TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
