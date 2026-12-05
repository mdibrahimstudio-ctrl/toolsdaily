// Logic + UI tests for the Data Size Converter (2026-12-05 daily tool, batch 15).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_dataSize), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-datasize.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

const html = fs.readFileSync(path.join(SITE, 'data-size-converter', 'index.html'), 'utf8');

console.log('DATASIZE STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/data-size-converter/">'), 'datasize: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'datasize: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'datasize: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/data-size-converter/">'), 'datasize: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'datasize: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'datasize: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'datasize: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'datasize: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'datasize: skip link present');
  ok(html.includes('id="theme-toggle"'), 'datasize: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'datasize: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Data Size Converter' && app.url === 'https://toolsdaily.vercel.app/data-size-converter/' && app.offers.price === '0', 'datasize: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `datasize: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'datasize: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Converters · No. 99</p>'), 'datasize: eyebrow is Converters · No. 99');
  ok((html.match(/<h1/g) || []).length === 1, 'datasize: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Data Size Converter</h1>'), 'datasize: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'datasize: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'datasize: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['unit-converter', 'gold-weight-converter', 'land-area-converter', 'currency-converter', 'number-to-words-converter'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'datasize: More-tools nav links exactly its 5 related tools');
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'datasize: NO download button on the page');
  ok(!/download/i.test(html), 'datasize: no download wording anywhere on the page');
  const requiredIds = ['value', 'from-unit', 'to-unit', 'convert', 'results', 'result', 'all-units', 'all-rows', 'msg'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `datasize: element #${id} exists`);
  }
  const units = ['b', 'Kb', 'Mb', 'Gb', 'Tb', 'B', 'KB', 'MB', 'GB', 'TB', 'KiB', 'MiB', 'GiB', 'TiB'];
  for (const u of units) {
    ok(html.includes(`value="${u}"`), `datasize: unit option ${u} exists`);
  }
  ok((html.match(/value="MB" selected/g) || []).length === 1 && (html.match(/value="GB" selected/g) || []).length === 1, 'datasize: default from MB, to GB');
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
// Defaults from the markup: value 1, from MB, to GB.
els.value.value = '1';
els['from-unit'].value = 'MB';
els['to-unit'].value = 'GB';

const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_dataSize'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'datasize: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_dataSize;

console.log('DATASIZE CORE');
{
  ok(TD && typeof TD.convert === 'function' && typeof TD.convertAll === 'function', 'TD_dataSize exposed with convert and convertAll functions');

  // 1 MiB = 1024 x 1024 B = 1,048,576 B; in MB = 1,048,576 / 1,000,000 = 1.048576
  let r = TD.convert(1, 'MiB', 'B');
  ok(!r.error, '1 MiB -> B: no error');
  ok(r.value === 1048576, '1 MiB = 1,048,576 B (1024 x 1024)');
  ok(r.bytes === 1048576, '1 MiB: bytes field is 1,048,576');
  ok(r.bits === 8388608, '1 MiB: bits field is 8,388,608 (1,048,576 x 8)');
  r = TD.convert(1, 'MiB', 'MB');
  ok(approx(r.value, 1.048576), '1 MiB = 1.048576 MB (1,048,576 / 1,000,000)');
  ok(r.unit === 'MB', '1 MiB -> MB: unit field is MB');

  // 1 GB = 1,000,000,000 B x 8 = 8,000,000,000 bits; in Gb = 8,000,000,000 / 1,000,000,000 = 8
  r = TD.convert(1, 'GB', 'b');
  ok(r.value === 8000000000, '1 GB = 8,000,000,000 bits (1e9 B x 8)');
  ok(r.bytes === 1000000000, '1 GB: bytes field is 1,000,000,000');
  r = TD.convert(1, 'GB', 'Gb');
  ok(r.value === 8, '1 GB = 8 Gb (8e9 bits / 1e9)');

  // 1024 B = 1 KiB (1024 / 1024)
  r = TD.convert(1024, 'B', 'KiB');
  ok(r.value === 1, '1024 B = 1 KiB (1024 / 1024)');

  // 1 TB = 1e12 B; in GB = 1e12 / 1e9 = 1000; in MB = 1e12 / 1e6 = 1,000,000
  r = TD.convert(1, 'TB', 'GB');
  ok(r.value === 1000, '1 TB = 1000 GB (1e12 / 1e9)');
  r = TD.convert(1, 'TB', 'MB');
  ok(r.value === 1000000, '1 TB = 1,000,000 MB (1e12 / 1e6)');

  // 500 KB = 500 x 1000 = 500,000 B; bits = 500,000 x 8 = 4,000,000
  r = TD.convert(500, 'KB', 'B');
  ok(r.value === 500000, '500 KB = 500,000 B (500 x 1000)');
  r = TD.convert(500, 'KB', 'b');
  ok(r.value === 4000000, '500 KB = 4,000,000 bits (500,000 B x 8)');

  // 1 byte = 8 bits
  r = TD.convert(1, 'B', 'b');
  ok(r.value === 8, '1 byte = 8 bits');
  r = TD.convert(8, 'b', 'B');
  ok(r.value === 1, '8 bits = 1 byte');

  // 0 is valid and converts to 0
  r = TD.convert(0, 'MB', 'GB');
  ok(!r.error && r.value === 0 && r.bytes === 0 && r.bits === 0, '0 MB = 0 GB, 0 bytes, 0 bits (0 is valid)');

  // Same-unit conversion is the identity
  r = TD.convert(42, 'GiB', 'GiB');
  ok(r.value === 42, 'same-unit conversion returns the input unchanged');

  // Error cases
  ok(!!TD.convert(-1, 'MB', 'GB').error, 'error: negative value rejected');
  ok(!!TD.convert(-0.5, 'B', 'b').error, 'error: negative fraction rejected');
  ok(!!TD.convert(NaN, 'MB', 'GB').error, 'error: NaN rejected');
  ok(!!TD.convert(Infinity, 'MB', 'GB').error, 'error: Infinity rejected');
  ok(!!TD.convert('5', 'MB', 'GB').error, 'error: string value rejected');
  ok(!!TD.convert(1, 'XX', 'GB').error, 'error: unknown from-unit rejected');
  ok(!!TD.convert(1, 'MB', 'XX').error, 'error: unknown to-unit rejected');
  ok(!!TD.convertAll(-2, 'MB').error, 'error: convertAll rejects a negative value');
  ok(!!TD.convertAll(NaN, 'MB').error, 'error: convertAll rejects NaN');

  // convertAll: one row per unit, in order
  const all = TD.convertAll(1, 'MB');
  ok(Array.isArray(all) && all.length === 14, 'convertAll(1, MB): exactly 14 rows, one per unit');
  const row = (u) => all.find((x) => x.unit === u);
  ok(row('GB') && approx(row('GB').value, 0.001), 'convertAll(1, MB): GB row = 0.001 (1e6 / 1e9)');
  ok(row('MiB') && approx(row('MiB').value, 0.95367431640625, 1e-9), 'convertAll(1, MB): MiB row = 0.953674... (1e6 / 1,048,576)');
  ok(row('B') && row('B').value === 1000000, 'convertAll(1, MB): B row = 1,000,000');
  ok(row('b') && row('b').value === 8000000, 'convertAll(1, MB): bit row = 8,000,000');
  ok(row('KB') && row('KB').value === 1000, 'convertAll(1, MB): KB row = 1000');
  ok(row('KiB') && approx(row('KiB').value, 976.5625), 'convertAll(1, MB): KiB row = 976.5625 (1e6 / 1024)');
  ok(row('MB') && row('MB').value === 1, 'convertAll(1, MB): MB row is the input itself, 1');
  ok(all[0].unit === 'b' && all[all.length - 1].unit === 'TiB', 'convertAll: rows run from bit (b) to tebibyte (TiB)');
  ok(all.every((x) => typeof x.label === 'string' && x.label.length > 0), 'convertAll: every row carries a label');
  const allZero = TD.convertAll(0, 'GB');
  ok(Array.isArray(allZero) && allZero.length === 14 && allZero.every((x) => x.value === 0), 'convertAll(0, GB): 14 rows, all 0');

  // Independent cross-checks
  r = TD.convert(1, 'GB', 'GiB');
  ok(approx(r.value, 0.9313225746154785, 1e-9), 'cross-check: 1 GB = 0.931323 GiB (1e9 / 1,073,741,824)');
  r = TD.convert(8, 'Gb', 'GB');
  ok(r.value === 1, 'cross-check: 8 Gb = 1 GB');
  r = TD.convert(1, 'Tb', 'GB');
  ok(r.value === 125, 'cross-check: 1 Tb = 125 GB (1e12 bits / 8e9)');
  r = TD.convert(1, 'TiB', 'GB');
  ok(approx(r.value, 1099.511627776, 1e-6), 'cross-check: 1 TiB = 1099.511628 GB (2^40 / 1e9)');
  r = TD.convert(2.5, 'GB', 'MB');
  ok(r.value === 2500, 'cross-check: 2.5 GB = 2500 MB');
  r = TD.convert(1, 'KB', 'KiB');
  ok(approx(r.value, 0.9765625), 'cross-check: 1 KB = 0.9765625 KiB (1000 / 1024)');
  // Round trip: GiB -> MB -> GiB returns the start value
  const there = TD.convert(3, 'GiB', 'MB').value;
  const back = TD.convert(there, 'MB', 'GiB').value;
  ok(approx(back, 3, 1e-9), 'round trip: 3 GiB -> MB -> GiB returns 3');

  // Formatting: trim trailing zeros, max 6 decimals, thousands separators
  ok(TD.fmt(1048576) === '1,048,576', 'fmt: 1048576 -> "1,048,576"');
  ok(TD.fmt(1.048576) === '1.048576', 'fmt: 1.048576 stays "1.048576"');
  ok(TD.fmt(0.95367431640625) === '0.953674', 'fmt: 0.95367431640625 rounds to 6 decimals -> "0.953674"');
  ok(TD.fmt(0) === '0', 'fmt: 0 -> "0"');
  ok(TD.fmt(1000) === '1,000', 'fmt: 1000 -> "1,000"');
  ok(TD.fmt(1000000) === '1,000,000', 'fmt: 1000000 -> "1,000,000"');
  ok(TD.fmt(1.5) === '1.5', 'fmt: trailing zero trimmed, 1.5 -> "1.5"');
}

console.log('DATASIZE UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  const fire = (id, ev) => { (els[id]._listeners[ev] || []).forEach((fn) => fn.call(els[id])); };

  // Default load: 1 MB -> GB (update() runs when the page script loads)
  ok(els.result.textContent === '1 MB = 0.001 GB', 'UI default: result shows "1 MB = 0.001 GB"');
  ok(!els.results.classList.contains('hidden'), 'UI default: results visible on load');
  ok(els.msg.textContent === '', 'UI default: no error message on load');
  ok(els['all-rows'].innerHTML.includes('<td>Byte (B)</td><td>1,000,000</td>'), 'UI default: table shows 1 MB as 1,000,000 bytes with separators');
  ok(els['all-rows'].innerHTML.includes('<td>Megabyte (MB)</td><td>1</td>'), 'UI default: table shows the input unit row as 1');
  ok((els['all-rows'].innerHTML.match(/<tr>/g) || []).length === 14, 'UI default: table has 14 rows');

  // Live update on typing: 1024 B -> KiB
  setVal('value', '1024'); els['from-unit'].value = 'B'; els['to-unit'].value = 'KiB';
  fire('value', 'input');
  ok(els.result.textContent === '1,024 B = 1 KiB', 'UI live: typing 1024 B updates result to "1,024 B = 1 KiB"');
  ok(els['all-rows'].innerHTML.includes('<td>Mebibyte (MiB)</td><td>0.000977</td>'), 'UI live: table MiB row rounds to 0.000977 (1024 / 1,048,576)');
  ok(!els.results.classList.contains('hidden'), 'UI live: results stay visible on valid input');

  // Convert button: 500 KB -> B
  setVal('value', '500'); els['from-unit'].value = 'KB'; els['to-unit'].value = 'B';
  els.convert.click();
  ok(els.result.textContent === '500 KB = 500,000 B', 'UI button: 500 KB converts to "500 KB = 500,000 B"');
  ok(els['all-rows'].innerHTML.includes('<td>Bit (b)</td><td>4,000,000</td>'), 'UI button: table bit row shows 4,000,000');
  ok(els['all-rows'].innerHTML.includes('<td>Megabyte (MB)</td><td>0.5</td>'), 'UI button: table MB row shows 0.5');

  // Change event on the To selector re-converts
  els['to-unit'].value = 'MB';
  fire('to-unit', 'change');
  ok(els.result.textContent === '500 KB = 0.5 MB', 'UI change: switching To to MB updates result to "500 KB = 0.5 MB"');

  // Invalid input: empty value
  setVal('value', '');
  fire('value', 'input');
  ok(els.msg.textContent === 'Please enter a valid number.', 'UI: empty value shows an error message');
  ok(els.msg.className === 'msg err', 'UI: error message uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results hidden on empty input');

  // Invalid input: non-numeric text
  setVal('value', 'abc');
  els.convert.click();
  ok(els.msg.textContent === 'Please enter a valid number.', 'UI: non-numeric value shows an error message');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on non-numeric input');

  // Invalid input: negative value
  setVal('value', '-5');
  els.convert.click();
  ok(els.msg.textContent === 'Please enter 0 or a positive number. Data sizes cannot be negative.', 'UI: negative value shows an error message');
  ok(els.msg.className === 'msg err', 'UI: negative error uses the error style');
  ok(els.results.classList.contains('hidden'), 'UI: results stay hidden on negative input');

  // 0 is valid through the UI
  setVal('value', '0'); els['from-unit'].value = 'MB'; els['to-unit'].value = 'GB';
  els.convert.click();
  ok(els.result.textContent === '0 MB = 0 GB', 'UI: 0 converts cleanly to "0 MB = 0 GB"');
  ok(!els.results.classList.contains('hidden'), 'UI: results visible for 0');
  ok(els.msg.textContent === '', 'UI: no error message for 0');
}

console.log(`\nLOGIC-DATASIZE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
