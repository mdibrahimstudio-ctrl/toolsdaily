// Logic + UI tests for the Number Base Converter (2026-12-05 daily tool, batch 15).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_numBase), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-numbase.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const html = fs.readFileSync(path.join(SITE, 'number-base-converter', 'index.html'), 'utf8');

console.log('NUMBASE STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/number-base-converter/">'), 'numbase: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'numbase: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'numbase: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/number-base-converter/">'), 'numbase: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'numbase: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'numbase: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'numbase: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'numbase: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'numbase: skip link present');
  ok(html.includes('id="theme-toggle"'), 'numbase: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'numbase: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Number Base Converter' && app.url === 'https://toolsdaily.vercel.app/number-base-converter/' && app.offers.price === '0', 'numbase: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `numbase: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'numbase: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Converters · No. 100</p>'), 'numbase: eyebrow is Converters · No. 100');
  ok((html.match(/<h1/g) || []).length === 1, 'numbase: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Number Base Converter</h1>'), 'numbase: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'numbase: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'numbase: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['binary-text-converter', 'roman-numeral-converter', 'number-to-words-converter', 'unit-converter', 'scientific-calculator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'numbase: More-tools nav links exactly its 5 related tools');
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'numbase: NO download button on the page');
  ok(!/download/i.test(html), 'numbase: no download wording anywhere on the page');
  const requiredIds = ['in-dec', 'in-bin', 'in-oct', 'in-hex', 'msg', 'bits-row', 'bits', 'bits-dec'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `numbase: element #${id} exists`);
  }
  ok(html.includes('id="in-dec"') && html.includes('id="in-bin"') && html.includes('id="in-oct"') && html.includes('id="in-hex"'), 'numbase: all four base fields present');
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
const toolCode = inlineScripts.find((s) => s.includes('TD_numBase'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'numbase: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_numBase;

console.log('NUMBASE CORE');
{
  ok(TD && typeof TD.convertAll === 'function' && typeof TD.isValidForBase === 'function', 'TD_numBase exposed with convertAll and isValidForBase');

  // Canonical sample: 255 decimal
  // 255 = 128+64+32+16+8+4+2+1 -> bin 11111111, oct 3*64+7*8+7 = 377, hex F*16+F = FF
  let r = TD.convertAll('255', 10);
  ok(!r.error, '255 dec: no error');
  ok(r.dec === '255' && r.bin === '11111111' && r.oct === '377' && r.hex === 'FF', '255 dec: bin 11111111, oct 377, hex FF');

  // 0x1A3F: 1*4096 + 10*256 + 3*16 + 15 = 4096+2560+48+15 = 6719
  r = TD.convertAll('0x1A3F', 16);
  ok(!r.error, '0x1A3F hex: no error');
  ok(r.dec === '6719', '0x1A3F hex: dec 6719 (1*4096+10*256+3*16+15)');
  ok(r.bin === '1101000111111', '0x1A3F hex: bin 1101000111111');
  ok(r.oct === '15077', '0x1A3F hex: oct 15077 (1*4096+5*512+0*64+7*8+7 = 6719)');
  r = TD.convertAll('1a3f', 16);
  ok(!r.error && r.dec === '6719', 'lowercase 1a3f hex: also dec 6719');

  // Zero
  r = TD.convertAll('0', 10);
  ok(!r.error && r.dec === '0' && r.bin === '0' && r.oct === '0' && r.hex === '0', '0 dec: all zeros');

  // 10 decimal: 8+2 -> bin 1010, 1*8+2 -> oct 12, hex A
  r = TD.convertAll('10', 10);
  ok(!r.error && r.bin === '1010' && r.oct === '12' && r.hex === 'A', '10 dec: bin 1010, oct 12, hex A');

  // Negative: -42 = -(32+8+2) -> bin -101010, oct -(5*8+2) = -52, hex -(2*16+10) = -2A
  r = TD.convertAll('-42', 10);
  ok(!r.error && r.dec === '-42' && r.bin === '-101010' && r.oct === '-52' && r.hex === '-2A', '-42 dec: bin -101010, oct -52, hex -2A');
  r = TD.convertAll('-0xFF', 16);
  ok(!r.error && r.dec === '-255' && r.bin === '-11111111' && r.oct === '-377' && r.hex === '-FF', '-0xFF hex: dec -255');

  // Invalid digits for the source base
  ok(!!TD.convertAll('2', 2).error, 'error: "2" is not valid binary');
  ok(!!TD.convertAll('8', 8).error, 'error: "8" is not valid octal');
  ok(!!TD.convertAll('G', 16).error, 'error: "G" is not valid hex');
  ok(!!TD.convertAll('19', 8).error, 'error: "19" is not valid octal (9 out of range)');
  ok(!!TD.convertAll('1.5', 10).error, 'error: "1.5" is not valid decimal (no fractions)');
  ok(!!TD.convertAll('', 10).error, 'error: empty string rejected by convertAll');
  ok(!!TD.convertAll('0x', 16).error, 'error: bare "0x" rejected');
  ok(!!TD.convertAll('-', 10).error, 'error: bare "-" rejected');

  // isValidForBase
  ok(TD.isValidForBase('1010', 2) === true, 'isValid: 1010 valid binary');
  ok(TD.isValidForBase('2', 2) === false, 'isValid: 2 invalid binary');
  ok(TD.isValidForBase('777', 8) === true, 'isValid: 777 valid octal');
  ok(TD.isValidForBase('8', 8) === false, 'isValid: 8 invalid octal');
  ok(TD.isValidForBase('0x1A3F', 16) === true, 'isValid: 0x1A3F valid hex (prefix allowed)');
  ok(TD.isValidForBase('ff', 16) === true, 'isValid: ff valid hex (lowercase ok)');
  ok(TD.isValidForBase('G', 16) === false, 'isValid: G invalid hex');
  ok(TD.isValidForBase('-42', 10) === true, 'isValid: -42 valid decimal (minus allowed)');
  ok(TD.isValidForBase('', 10) === false, 'isValid: empty string invalid');
  ok(TD.isValidForBase(' 255 ', 10) === true, 'isValid: surrounding whitespace trimmed');

  // Max safe integer: 9007199254740991 = 2^53 - 1 -> 53 ones in binary
  r = TD.convertAll('9007199254740991', 10);
  ok(!r.error, 'max safe: no error');
  ok(r.bin === '1'.repeat(53), 'max safe: bin is 53 ones');
  ok(r.oct === '377777777777777777', 'max safe: oct 377777777777777777');
  ok(r.hex === '1FFFFFFFFFFFFF', 'max safe: hex 1FFFFFFFFFFFFF (uppercase)');
  r = TD.convertAll('0x1FFFFFFFFFFFFF', 16);
  ok(!r.error && r.dec === '9007199254740991', 'max safe from hex: dec 9007199254740991');

  // Beyond max safe: 9007199254740992 = 2^53
  r = TD.convertAll('9007199254740992', 10);
  ok(!!r.error && /too large/i.test(r.error), 'too large: 9007199254740992 rejected with too-large error');
  r = TD.convertAll('0x20000000000000', 16);
  ok(!!r.error && /too large/i.test(r.error), 'too large: 0x20000000000000 (2^53) rejected');
  r = TD.convertAll('-9007199254740992', 10);
  ok(!!r.error && /too large/i.test(r.error), 'too large: negative beyond max safe rejected');

  // Independent cross-checks
  r = TD.convertAll('777', 8);
  ok(!r.error && r.dec === '511' && r.bin === '111111111' && r.hex === '1FF', 'cross-check: 777 oct = 511 dec, bin 111111111, hex 1FF (7*64+7*8+7)');
  r = TD.convertAll('1010', 2);
  ok(!r.error && r.dec === '10' && r.oct === '12' && r.hex === 'A', 'cross-check: 1010 bin = 10 dec');
  r = TD.convertAll('ABC', 16);
  ok(!r.error && r.dec === '2748' && r.bin === '101010111100' && r.oct === '5274', 'cross-check: ABC hex = 2748 dec (10*256+11*16+12)');
  r = TD.convertAll('007', 10);
  ok(!r.error && r.dec === '7' && r.hex === '7', 'cross-check: leading zeros 007 = 7');

  // Round trips: dec -> hex -> dec and dec -> bin -> dec agree
  for (const n of ['0', '1', '42', '255', '1024', '6719', '123456', '9007199254740991']) {
    const h = TD.convertAll(n, 10);
    const back = TD.convertAll(h.hex, 16);
    ok(!h.error && !back.error && back.dec === n, `round trip: ${n} dec -> hex ${h.hex} -> dec ${back.dec}`);
  }

  // Bit length helper
  ok(TD.bitLength('255', 10) === 8, 'bits: 255 is 8 bits');
  ok(TD.bitLength('0', 10) === 1, 'bits: 0 is 1 bit');
  ok(TD.bitLength('-42', 10) === 6, 'bits: -42 is 6 bits');
  ok(TD.bitLength('0x1A3F', 16) === 13, 'bits: 0x1A3F is 13 bits');
  ok(TD.bitLength('9007199254740991', 10) === 53, 'bits: max safe is 53 bits');
  ok(TD.bitLength('2', 2) === null, 'bits: invalid input gives null');
}

console.log('NUMBASE UI');
{
  const setVal = (id, v) => { els[id].value = v; };
  const fireInput = (id) => { (els[id]._listeners.input || []).forEach((fn) => fn.call(els[id])); };

  // Type 255 in decimal: the other three update live
  setVal('in-dec', '255'); fireInput('in-dec');
  ok(els['in-bin'].value === '11111111', 'UI dec 255: binary shows 11111111');
  ok(els['in-oct'].value === '377', 'UI dec 255: octal shows 377');
  ok(els['in-hex'].value === 'FF', 'UI dec 255: hex shows FF (uppercase)');
  ok(els['in-dec'].value === '255', 'UI dec 255: source field keeps its value');
  ok(els.msg.textContent === '' && els.msg.className === 'msg', 'UI dec 255: no error message');
  ok(els.bits.textContent === '8 bits', 'UI dec 255: bit length shows 8 bits');
  ok(els['bits-dec'].textContent === '255', 'UI dec 255: decimal readout shows 255');
  ok(!els['bits-row'].classList.contains('hidden'), 'UI dec 255: bit readout row becomes visible');

  // Type hex 1A3F: decimal updates
  setVal('in-hex', '1A3F'); fireInput('in-hex');
  ok(els['in-dec'].value === '6719', 'UI hex 1A3F: decimal shows 6719');
  ok(els['in-bin'].value === '1101000111111', 'UI hex 1A3F: binary shows 1101000111111');
  ok(els['in-oct'].value === '15077', 'UI hex 1A3F: octal shows 15077');
  ok(els.bits.textContent === '13 bits', 'UI hex 1A3F: bit length shows 13 bits');

  // 0x-prefixed hex input
  setVal('in-hex', '0x1A3F'); fireInput('in-hex');
  ok(els['in-dec'].value === '6719', 'UI hex 0x1A3F: 0x prefix accepted, decimal shows 6719');

  // Negative number
  setVal('in-dec', '-42'); fireInput('in-dec');
  ok(els['in-bin'].value === '-101010', 'UI dec -42: binary shows -101010');
  ok(els['in-oct'].value === '-52', 'UI dec -42: octal shows -52');
  ok(els['in-hex'].value === '-2A', 'UI dec -42: hex shows -2A');
  ok(els.bits.textContent === '6 bits', 'UI dec -42: bit length shows 6 bits');

  // Invalid binary digit: error shown, other fields left untouched
  const prevDec = els['in-dec'].value, prevOct = els['in-oct'].value, prevHex = els['in-hex'].value;
  setVal('in-bin', '2'); fireInput('in-bin');
  ok(els.msg.textContent !== '' && els.msg.className === 'msg err', 'UI invalid binary: error message shown in error style');
  ok(/binary/.test(els.msg.textContent), 'UI invalid binary: error names the binary base');
  ok(els['in-dec'].value === prevDec && els['in-oct'].value === prevOct && els['in-hex'].value === prevHex, 'UI invalid binary: other fields left untouched');
  ok(els['bits-row'].classList.contains('hidden'), 'UI invalid binary: bit readout hides on error');

  // Fixing the error clears it and updates again
  setVal('in-bin', '1010'); fireInput('in-bin');
  ok(els.msg.textContent === '' && els.msg.className === 'msg', 'UI fixed binary: error clears');
  ok(els['in-dec'].value === '10' && els['in-oct'].value === '12' && els['in-hex'].value === 'A', 'UI fixed binary: 1010 converts to 10 / 12 / A');

  // Too-large input: error, other fields untouched
  const keepDec = els['in-dec'].value;
  setVal('in-dec', '9007199254740992'); fireInput('in-dec');
  ok(els.msg.textContent !== '' && /too large/i.test(els.msg.textContent), 'UI too large: too-large error shown');
  ok(els['in-bin'].value === '1010', 'UI too large: binary field left untouched');
  ok(els['in-oct'].value === '12', 'UI too large: octal field left untouched');

  // Max safe through the UI converts exactly
  setVal('in-dec', '9007199254740991'); fireInput('in-dec');
  ok(els.msg.textContent === '', 'UI max safe: no error');
  ok(els['in-hex'].value === '1FFFFFFFFFFFFF', 'UI max safe: hex shows 1FFFFFFFFFFFFF');
  ok(els['in-bin'].value === '1'.repeat(53), 'UI max safe: binary is 53 ones');
  ok(els.bits.textContent === '53 bits', 'UI max safe: bit length shows 53 bits');

  // Zero through the UI
  setVal('in-dec', '0'); fireInput('in-dec');
  ok(els['in-bin'].value === '0' && els['in-oct'].value === '0' && els['in-hex'].value === '0', 'UI zero: all fields show 0');
  ok(els.bits.textContent === '1 bit', 'UI zero: bit length shows 1 bit');

  // Empty input clears the other fields
  setVal('in-dec', ''); fireInput('in-dec');
  ok(els['in-bin'].value === '' && els['in-oct'].value === '' && els['in-hex'].value === '', 'UI empty: clearing decimal clears the other fields');
  ok(els.msg.textContent === '' && els.msg.className === 'msg', 'UI empty: no error message');
  ok(els['bits-row'].classList.contains('hidden'), 'UI empty: bit readout hides');
}

console.log(`\nLOGIC-NUMBASE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
