// Logic + UI tests for the Average Calculator tool (2026-12-03).
// Drives the real page code through jsdom; core functions are window.TD_average.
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
const close = (a, b, tol) => Math.abs(a - b) <= tol;

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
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
function setChecked(win, sel, checked) {
  const el = win.document.querySelector(sel);
  el.checked = checked;
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}

console.log('AVERAGE STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'average-calculator', 'index.html'), 'utf8');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/average-calculator/">'), 'average: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'average: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'average: twitter card present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'average: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'average: GA4 tag present');
  ok(html.includes('Calculators · No. 89'), 'average: eyebrow is Calculators · No. 89');
  ok((html.match(/<h1/g) || []).length === 1, 'average: exactly one h1');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'average: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Average Calculator' && app.url === 'https://toolsdaily.vercel.app/average-calculator/' && app.offers.price === '0', 'average: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `average: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['percentage-calculator', 'tip-calculator', 'bmi-calculator', 'gpa-calculator', 'scientific-calculator'];
  const navHrefs = [...nav.matchAll(/href="\.\.\/([^/]+)\/"/g)].map((m) => m[1]);
  ok(JSON.stringify(navHrefs) === JSON.stringify(related), 'average: More-tools nav lists exactly the 5 related tools in order');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'average: footer count line says "103 tools"');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'average: no emoji anywhere in the page');
  for (const id of ['numbers', 'strict', 'calc', 'sample', 'clear', 'results', 'r-count', 'r-sum', 'r-mean', 'r-median', 'r-mode', 'r-range', 'r-stddev', 'msg']) {
    ok(html.includes(`id="${id}"`), `average: element #${id} exists`);
  }
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'average: no download button (single-number calculator family)');
}

console.log('AVERAGE CORE');
{
  const dom = await loadPage('average-calculator/');
  const w = dom.window, TD = w.TD_average;
  ok(TD && typeof TD.parseNumbers === 'function' && typeof TD.mean === 'function' && typeof TD.median === 'function' && typeof TD.mode === 'function' && typeof TD.stdDev === 'function' && typeof TD.calculate === 'function' && typeof TD.fmtNum === 'function', 'TD_average exposed with parseNumbers/mean/median/mode/stdDev/calculate/fmtNum');
  // fmtNum.
  ok(TD.fmtNum(30) === '30' && TD.fmtNum(150) === '150', 'fmtNum: integers stay plain (30 / 150)');
  ok(TD.fmtNum(15.811388300841896) === '15.8114', 'fmtNum: 15.811388… rounds to 15.8114 (4 dp)');
  ok(TD.fmtNum(5050) === '5,050' && TD.fmtNum(0.5) === '0.5' && TD.fmtNum(-2.5) === '-2.5', 'fmtNum: 5,050 / 0.5 / -2.5');
  // parseNumbers: separators.
  const p1 = TD.parseNumbers('10, 20, 30, 40, 50');
  ok(JSON.stringify(p1.numbers) === '[10,20,30,40,50]' && p1.ignored === 0, 'parseNumbers: comma-separated "10, 20, 30, 40, 50"');
  const p2 = TD.parseNumbers('2 4 4 4 5 5 7 9');
  ok(JSON.stringify(p2.numbers) === '[2,4,4,4,5,5,7,9]' && p2.ignored === 0, 'parseNumbers: space-separated list');
  const p3 = TD.parseNumbers('1\n2\n3');
  ok(JSON.stringify(p3.numbers) === '[1,2,3]' && p3.ignored === 0, 'parseNumbers: newline-separated list');
  const p4 = TD.parseNumbers('1, 2 3\n4;5');
  ok(JSON.stringify(p4.numbers) === '[1,2,3,4,5]' && p4.ignored === 0, 'parseNumbers: mixed comma/space/newline/semicolon separators');
  const p5 = TD.parseNumbers('10, abc, 20, xyz');
  ok(JSON.stringify(p5.numbers) === '[10,20]' && p5.ignored === 2, 'parseNumbers: non-numeric tokens ignored with count 2');
  ok(TD.parseNumbers('10, abc', true).error, 'parseNumbers: strict mode errors on "abc"');
  ok(!TD.parseNumbers('10, 20', true).error, 'parseNumbers: strict mode passes clean input');
  const p6 = TD.parseNumbers('  ');
  ok(JSON.stringify(p6.numbers) === '[]' && p6.ignored === 0, 'parseNumbers: blank input gives no numbers and no ignored tokens');
  const p7 = TD.parseNumbers('-5, 2.5, -0.25, 1e3');
  ok(JSON.stringify(p7.numbers) === '[-5,2.5,-0.25,1000]' && p7.ignored === 0, 'parseNumbers: negatives, decimals and 1e3 notation parse');
  // Exact sample 1: "10, 20, 30, 40, 50".
  const a = TD.calculate('10, 20, 30, 40, 50');
  ok(!a.error && a.count === 5, 'exact 1: count 5');
  ok(!a.error && a.sum === 150, 'exact 1: sum 150');
  ok(!a.error && a.mean === 30, 'exact 1: mean 30');
  ok(!a.error && a.median === 30, 'exact 1: median 30');
  ok(!a.error && JSON.stringify(a.mode) === '[]', 'exact 1: no mode (all values appear once)');
  ok(!a.error && a.min === 10 && a.max === 50 && a.range === 40, 'exact 1: range 40 (10–50)');
  ok(!a.error && close(a.stddev, 15.8114, 0.0001), 'exact 1: sample std dev ≈ 15.8114 (got ' + (a.error || a.stddev) + ')');
  // Exact sample 2: "2 4 4 4 5 5 7 9".
  const b = TD.calculate('2 4 4 4 5 5 7 9');
  ok(!b.error && b.count === 8 && b.sum === 40, 'exact 2: count 8, sum 40');
  ok(!b.error && b.mean === 5, 'exact 2: mean 5');
  ok(!b.error && b.median === 4.5, 'exact 2: median 4.5');
  ok(!b.error && JSON.stringify(b.mode) === '[4]', 'exact 2: mode 4');
  ok(!b.error && b.min === 2 && b.max === 9 && b.range === 7, 'exact 2: range 7 (2–9)');
  ok(!b.error && close(b.stddev, 2.1381, 0.0001), 'exact 2: sample std dev ≈ 2.1381 (got ' + (b.error || b.stddev) + ')');
  // Single value.
  const one = TD.calculate('5');
  ok(!one.error && one.count === 1 && one.mean === 5 && one.median === 5 && JSON.stringify(one.mode) === '[5]', 'single 5: mean/median/mode all 5');
  ok(!one.error && one.stddev === 0 && one.range === 0, 'single 5: std dev 0 and range 0 (not undefined)');
  // Errors.
  ok(TD.calculate('').error === 'Please enter at least one number.', 'empty input: friendly error, no crash');
  ok(TD.calculate('   \n  ').error === 'Please enter at least one number.', 'whitespace-only input: friendly error');
  ok(TD.calculate('abc').error, 'all-non-numeric input: error, no crash');
  ok(TD.calculate('10, abc', { strict: true }).error, 'strict mode with "abc": error');
  ok(!TD.calculate('10, abc, 20').error && TD.calculate('10, abc, 20').ignored === 1 && TD.calculate('10, abc, 20').count === 2 && TD.calculate('10, abc, 20').mean === 15, 'default mode: "10, abc, 20" ignores 1 token, count 2, mean 15');
  // Median: odd, even, single, unsorted input.
  ok(TD.median([3, 1, 2]) === 2, 'median odd [3,1,2] is 2');
  ok(TD.median([1, 2, 3, 4]) === 2.5, 'median even [1,2,3,4] is 2.5');
  ok(TD.median([7]) === 7, 'median single [7] is 7');
  ok(TD.median([9, 1, 5, 3]) === 4, 'median unsorted [9,1,5,3] is 4');
  ok(TD.mean([1, 2, 3]) === 2 && TD.mean([-4, 4]) === 0, 'mean: [1,2,3] is 2, [-4,4] is 0');
  // Mode: ties, no mode, single value.
  ok(JSON.stringify(TD.mode([1, 1, 2, 2, 3])) === '[1,2]', 'mode tie [1,1,2,2,3] is [1,2]');
  ok(JSON.stringify(TD.mode([1, 1, 2, 2, 3, 3])) === '[1,2,3]', 'mode three-way tie is [1,2,3]');
  ok(JSON.stringify(TD.mode([1, 2, 3])) === '[]', 'mode [1,2,3] has no mode');
  ok(JSON.stringify(TD.mode([5])) === '[5]', 'mode [5] is [5]');
  ok(JSON.stringify(TD.mode([4, 4, 4, 5, 5])) === '[4]', 'mode [4,4,4,5,5] is [4]');
  // stdDev: identical values, two values.
  ok(TD.stdDev([7, 7, 7]) === 0, 'stdDev identical values is 0');
  ok(close(TD.stdDev([0, 10]), 7.0711, 0.0001), 'stdDev [0,10] is ≈ 7.0711');
  ok(TD.stdDev([5]) === 0, 'stdDev single value is 0');
  // Negatives.
  const neg = TD.calculate('-5, -3, -1');
  ok(!neg.error && neg.mean === -3 && neg.median === -3 && neg.range === 4 && neg.min === -5 && neg.max === -1, 'negatives: mean -3, median -3, range 4 (-5–-1)');
  const mix = TD.calculate('-10, 0, 10');
  ok(!mix.error && mix.mean === 0 && mix.median === 0 && mix.sum === 0, 'mixed signs: mean 0, median 0, sum 0');
  // Decimals.
  const dec = TD.calculate('0.1, 0.2, 0.3');
  ok(!dec.error && close(dec.mean, 0.2, 1e-9) && close(dec.sum, 0.6, 1e-9), 'decimals: mean ≈ 0.2, sum ≈ 0.6');
  const dec2 = TD.calculate('1.5, 2.5, 3.5');
  ok(!dec2.error && dec2.mean === 2.5 && dec2.median === 2.5 && dec2.range === 2, 'decimals: mean 2.5, median 2.5, range 2');
  // Large list: 1..100.
  const big = Array.from({ length: 100 }, (_, i) => i + 1).join(', ');
  const bigR = TD.calculate(big);
  ok(!bigR.error && bigR.count === 100, 'large 1..100: count 100');
  ok(!bigR.error && bigR.sum === 5050, 'large 1..100: sum 5050');
  ok(!bigR.error && bigR.mean === 50.5 && bigR.median === 50.5, 'large 1..100: mean 50.5, median 50.5');
  ok(!bigR.error && bigR.range === 99 && bigR.min === 1 && bigR.max === 100, 'large 1..100: range 99 (1–100)');
  ok(!bigR.error && JSON.stringify(bigR.mode) === '[]', 'large 1..100: no mode');
  ok(!bigR.error && close(bigR.stddev, 29.0115, 0.0001), 'large 1..100: sample std dev ≈ 29.0115 (got ' + (bigR.error || bigR.stddev) + ')');
  // Cap: 10,001 numbers errors, 10,000 passes.
  const tooMany = Array.from({ length: 10001 }, () => 1).join(',');
  ok(TD.calculate(tooMany).error, 'cap: 10,001 numbers returns an error');
  const atCap = Array.from({ length: 10000 }, () => 1).join(',');
  const capR = TD.calculate(atCap);
  ok(!capR.error && capR.count === 10000 && capR.mean === 1 && capR.stddev === 0, 'cap: 10,000 numbers calculates (count 10000, mean 1, std dev 0)');
  dom.window.close();
}

console.log('AVERAGE UI');
{
  const dom = await loadPage('average-calculator/');
  const w = dom.window;
  const txt = (sel) => w.document.querySelector(sel).textContent;
  // Defaults on load: dashes, empty status.
  ok(txt('#r-count') === '–' && txt('#r-sum') === '–' && txt('#r-mean') === '–' && txt('#r-median') === '–' && txt('#r-mode') === '–' && txt('#r-range') === '–' && txt('#r-stddev') === '–', 'UI defaults: all results are dashes on load');
  ok(txt('#msg') === '' && w.document.querySelector('#msg').className === 'msg', 'UI defaults: status message empty on load');
  // Calculate button with the first exact sample.
  setVal(w, '#numbers', '10, 20, 30, 40, 50');
  w.document.querySelector('#calc').click();
  ok(txt('#r-count') === '5', 'UI sample 1: count 5');
  ok(txt('#r-sum') === '150', 'UI sample 1: sum 150');
  ok(txt('#r-mean') === '30', 'UI sample 1: mean 30');
  ok(txt('#r-median') === '30', 'UI sample 1: median 30');
  ok(txt('#r-mode') === 'No mode', 'UI sample 1: mode shows "No mode"');
  ok(txt('#r-range') === '40 (10–50)', 'UI sample 1: range shows "40 (10–50)"');
  ok(txt('#r-stddev') === '15.8114', 'UI sample 1: std dev 15.8114');
  ok(txt('#msg') === 'Calculated from 5 numbers.' && w.document.querySelector('#msg').className === 'msg ok', 'UI sample 1: visible success message');
  // Live update (no button click) with the second exact sample.
  setVal(w, '#numbers', '2 4 4 4 5 5 7 9');
  ok(txt('#r-mean') === '5', 'UI live: mean 5');
  ok(txt('#r-median') === '4.5', 'UI live: median 4.5');
  ok(txt('#r-mode') === '4', 'UI live: mode 4');
  ok(txt('#r-range') === '7 (2–9)', 'UI live: range "7 (2–9)"');
  // Sample-data button fills the textarea and calculates.
  setVal(w, '#numbers', '');
  w.document.querySelector('#sample').click();
  ok(w.document.querySelector('#numbers').value === '10, 20, 30, 40, 50' && txt('#r-mean') === '30' && txt('#r-stddev') === '15.8114', 'UI Sample button: fills "10, 20, 30, 40, 50" and calculates mean 30, std dev 15.8114');
  // Ignored tokens are counted in the status message.
  setVal(w, '#numbers', '10, abc, 20, xyz');
  w.document.querySelector('#calc').click();
  ok(txt('#r-count') === '2' && txt('#r-mean') === '15', 'UI ignored tokens: count 2, mean 15');
  ok(txt('#msg') === 'Calculated from 2 numbers. Ignored 2 non-numeric values.' && w.document.querySelector('#msg').className === 'msg ok', 'UI ignored tokens: status counts the 2 ignored values');
  // Strict mode rejects non-numeric values.
  setChecked(w, '#strict', true);
  ok(txt('#msg').length > 0 && w.document.querySelector('#msg').className === 'msg err' && txt('#r-mean') === '–', 'UI strict mode: "10, abc, 20, xyz" shows an error and clears results');
  setVal(w, '#numbers', '10, 20');
  ok(txt('#r-mean') === '15' && txt('#msg') === '', 'UI strict mode: clean input calculates again');
  setChecked(w, '#strict', false);
  // Empty input: live-clearing stays silent, but Calculate shows a friendly error.
  setVal(w, '#numbers', '');
  ok(txt('#msg') === '' && txt('#r-count') === '–' && txt('#r-mean') === '–' && txt('#r-stddev') === '–', 'UI empty input: live-clearing stays silent and results clear to dashes');
  w.document.querySelector('#calc').click();
  ok(txt('#msg') === 'Please enter at least one number.' && w.document.querySelector('#msg').className === 'msg err', 'UI empty input: Calculate shows a friendly error message');
  // Single value.
  setVal(w, '#numbers', '5');
  w.document.querySelector('#calc').click();
  ok(txt('#r-mean') === '5' && txt('#r-median') === '5' && txt('#r-mode') === '5' && txt('#r-stddev') === '0', 'UI single value 5: mean/median/mode 5, std dev 0');
  // Clear button empties the input and the results.
  w.document.querySelector('#clear').click();
  ok(w.document.querySelector('#numbers').value === '' && txt('#r-count') === '–' && txt('#r-mean') === '–' && txt('#msg') === '', 'UI Clear: input and results emptied, status cleared');
  dom.window.close();
}

console.log(`\nLOGIC-AVERAGE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
