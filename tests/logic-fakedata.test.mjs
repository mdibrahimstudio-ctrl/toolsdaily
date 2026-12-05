// Logic + UI tests for the Fake Data Generator (2026-12-01 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_fakedata.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8800/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function loadPage(p) {
  const vc = new VirtualConsole();
  let jsErrors = 0;
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
    // External-resource failures and jsdom's unimplemented navigation are
    // environment limits, not page JS errors.
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    // jsdom has no URL.createObjectURL; stub it so the page takes its blob: path.
    beforeParse(window) {
      window.URL.createObjectURL = () => 'blob:fake-data-test';
      window.URL.revokeObjectURL = () => {};
    },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return { dom, jsErrors };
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
function throws(fn) {
  try { fn(); return null; } catch (e) { return e; }
}
// Minimal CSV line parser (handles quoted fields) for asserting column counts.
function parseCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

console.log('FAKEDATA STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'fake-data-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Generators · No. 81</p>'), 'fakedata: eyebrow is Generators · No. 81');
  ok(html.includes('<h1 class="rise rise-1">Fake Data Generator</h1>'), 'fakedata: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'fakedata: exactly one H1');
  ok(html.includes('<title>Fake Data Generator — Free Fake Data Generator — ToolsDaily</title>'), 'fakedata: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Generate realistic fake data for testing — names, emails, addresses, phone numbers and company details, one row or a hundred at a time.">'), 'fakedata: meta description is the verbatim description');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/fake-data-generator/">'), 'fakedata: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/fake-data-generator/">'), 'fakedata: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'fakedata: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'fakedata: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'fakedata: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'fakedata: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'fakedata: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'fakedata: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'fakedata: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'fakedata: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Fake Data Generator' && app.url === 'https://toolsdaily.vercel.app/fake-data-generator/' && app.offers.price === '0', 'fakedata: WebApplication schema fields correct');
    ok(app && app.description === 'Generate realistic fake data for testing — names, emails, addresses, phone numbers and company details, one row or a hundred at a time.', 'fakedata: WebApplication description is the verbatim description');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `fakedata: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['username-generator', 'uuid-generator', 'random-number-generator', 'lorem-ipsum-generator', 'password-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'fakedata: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'fakedata: More-tools nav links the 5 related tools');
  ok(nav.indexOf('username-generator') < nav.indexOf('uuid-generator') && nav.indexOf('uuid-generator') < nav.indexOf('random-number-generator') && nav.indexOf('random-number-generator') < nav.indexOf('lorem-ipsum-generator') && nav.indexOf('lorem-ipsum-generator') < nav.indexOf('password-generator'), 'fakedata: More-tools nav links are in the required order');
  ok(nav.includes('>Username Generator<') && nav.includes('>UUID Generator<') && nav.includes('>Random Number Generator<') && nav.includes('>Lorem Ipsum Generator<') && nav.includes('>Password Generator<'), 'fakedata: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'fakedata: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'fakedata: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `fakedata: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('>Download</button>'), 'fakedata: download button is "Download"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="fake-data.csv"'), 'fakedata: hidden #dl anchor starts at href="#" with download="fake-data.csv"');
  ok(html.includes('All data on this page is fictional and for testing only'), 'fakedata: fictional-data note present');
  ok(html.includes('US-style data'), 'fakedata: US locale note present');
  for (const id of ['field-name', 'field-email', 'field-phone', 'field-address', 'field-city', 'field-company', 'field-job', 'count', 'format', 'include-header', 'generate', 'copy', 'clear', 'download', 'dl', 'msg', 'output', 'st-rows', 'st-fields']) {
    ok(html.includes(`id="${id}"`), `fakedata: element #${id} present`);
  }
  ok(html.includes('id="count"') && html.includes('value="10"'), 'fakedata: count defaults to 10');
  ok(html.includes('value="csv"') && html.includes('value="txt"'), 'fakedata: format select offers CSV and plain text');
  // Homepage still has its current card count (the coordinator bumps it later).
  const home = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok((home.match(/class="tool-card/g) || []).length === 103, 'home: homepage has exactly 103 tool cards (current count)');
}

console.log('FAKEDATA CORE');
{
  const { dom, jsErrors } = await loadPage('fake-data-generator/');
  const w = dom.window, TD = w.TD_fakedata;
  ok(jsErrors === 0, `fakedata: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.generateRows === 'function' && typeof TD.toCSV === 'function' && typeof TD.toText === 'function' && Array.isArray(TD.CITIES), 'TD_fakedata exposed with generateRows, toCSV, toText and CITIES');
  const KEYS = TD.FIELD_KEYS;
  // Determinism: same seed -> identical rows; different seed -> different rows.
  const a = TD.generateRows(5, KEYS, 42);
  const b = TD.generateRows(5, KEYS, 42);
  const c = TD.generateRows(5, KEYS, 43);
  ok(JSON.stringify(a) === JSON.stringify(b), 'generateRows determinism: seed 42 gives identical rows twice');
  ok(JSON.stringify(a) !== JSON.stringify(c), 'generateRows determinism: seed 43 gives different rows');
  ok(JSON.stringify(TD.toCSV(a, KEYS, true)) === JSON.stringify(TD.toCSV(b, KEYS, true)), 'toCSV determinism: same seed gives identical CSV');
  // Count respected.
  ok(TD.generateRows(5, KEYS, 7).length === 5, 'generateRows count: 5 requested -> 5 rows');
  ok(TD.generateRows(1, KEYS, 7).length === 1, 'generateRows count: 1 requested -> 1 row');
  ok(TD.generateRows(100, KEYS, 7).length === 100, 'generateRows count: 100 requested -> 100 rows');
  // Field subset: only requested keys appear.
  const sub = TD.generateRows(3, ['name', 'email'], 9);
  ok(sub.length === 3 && sub.every((r) => Object.keys(r).join(',') === 'name,email'), 'generateRows subset: name+email only returns those two keys');
  // Email format + derivation from the row's name.
  const emailRe = /^[a-z]+\.[a-z]+@[a-z]+\.[a-z]+$/;
  ok(a.every((r) => emailRe.test(r.email)), 'email format: every email matches first.last@domain');
  ok(a.every((r) => {
    const parts = r.name.split(' ');
    return r.email.split('@')[0] === parts[0].toLowerCase() + '.' + parts[1].toLowerCase();
  }), 'email derivation: local part is first.last from the row name');
  // Phone format.
  const phoneRe = /^\(\d{3}\) \d{3}-\d{4}$/;
  ok(a.every((r) => phoneRe.test(r.phone)), 'phone format: every phone matches (NNN) NNN-NNNN');
  // Postcode matches the row's city/state via the built-in table; address agrees.
  const cityRe = /^(.+), ([A-Z]{2}) (\d{5})$/;
  ok(a.every((r) => {
    const m = r.city.match(cityRe);
    if (!m) return false;
    const hit = TD.CITIES.find((cc) => cc.city === m[1] && cc.state === m[2] && cc.postcode === m[3]);
    return !!hit && r.address.endsWith(m[1] + ', ' + m[2] + ' ' + m[3]);
  }), 'postcode consistency: city/state/postcode match the built-in table and the address');
  ok(a.every((r) => /^\d+ .+, .+, [A-Z]{2} \d{5}$/.test(r.address)), 'address format: "123 Main St, City, ST 12345" style');
  // CSV output: header row, correct column count, commas inside fields quoted.
  const csv = TD.toCSV(a, KEYS, true);
  const lines = csv.split('\n');
  ok(lines.length === a.length + 1, 'toCSV: header + one line per row');
  ok(parseCSVLine(lines[0]).join('|') === 'Full name|Email|Phone|Street address|City + Postcode|Company|Job title', 'toCSV: header row has the field labels in order');
  ok(lines.slice(1).every((ln) => parseCSVLine(ln).length === KEYS.length), 'toCSV: every data row parses to the correct column count');
  ok(lines.slice(1).every((ln, i) => parseCSVLine(ln)[0] === a[i].name && parseCSVLine(ln)[1] === a[i].email), 'toCSV: parsed name/email columns match the rows');
  const manual = [{ name: 'Jane Smith', email: 'jane.smith@example.com', phone: '(555) 123-4567', address: '12 Main St, Springfield, IL 62701', city: 'Springfield, IL 62701', company: 'Parker, Reed & Associates', job: 'UX Designer' }];
  const csvManual = TD.toCSV(manual, KEYS, true);
  ok(csvManual.includes('"12 Main St, Springfield, IL 62701"') && csvManual.includes('"Springfield, IL 62701"') && csvManual.includes('"Parker, Reed & Associates"'), 'toCSV quoting: fields containing commas are wrapped in double quotes');
  ok(parseCSVLine(csvManual.split('\n')[1]).length === KEYS.length, 'toCSV quoting: a quoted-comma row still parses to the correct column count');
  const csvNoHeader = TD.toCSV(a, KEYS, false);
  ok(csvNoHeader.split('\n').length === a.length && !csvNoHeader.startsWith('Full name'), 'toCSV: header=false omits the header row');
  // Plain-text mode: one line per row, pipe separators, commas inside fields intact.
  const txt = TD.toText(a, KEYS);
  const tlines = txt.split('\n');
  ok(tlines.length === a.length, 'toText: one line per row');
  ok(tlines.every((ln) => ln.split(' | ').length === KEYS.length), 'toText: every line has one pipe-separated segment per field');
  ok(tlines.every((ln, i) => ln.split(' | ')[3] === a[i].address), 'toText: address (with commas) survives intact as one segment');
  // Count validation: 0 and >100 rejected with a clear message.
  const e0 = throws(() => TD.generateRows(0, KEYS, 1));
  ok(e0 && /between 1 and 100/.test(e0.message), 'generateRows(0) rejected with a clear 1–100 message');
  const e101 = throws(() => TD.generateRows(101, KEYS, 1));
  ok(e101 && /between 1 and 100/.test(e101.message), 'generateRows(101) rejected with a clear 1–100 message');
  const eFrac = throws(() => TD.generateRows(2.5, KEYS, 1));
  ok(eFrac && /between 1 and 100/.test(eFrac.message), 'generateRows(2.5) rejected as not a whole number');
  dom.window.close();
}

console.log('FAKEDATA UI');
{
  const { dom } = await loadPage('fake-data-generator/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; nothing to download yet.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: hidden #dl href is # before any run');
  ok(q('#output').value === '' && q('#st-rows').textContent === '–' && q('#st-fields').textContent === '–', 'UI load: output empty and stats blank');
  // Download with no data: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Generate some data first') && q('#msg').className === 'msg err', 'UI download with no data: hint shown, no download');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no data: #dl href stays #');
  // Generate 5 rows, CSV with header: 6 lines, stats set, blob: download ready.
  setVal(w, '#count', '5');
  q('#generate').click();
  ok(q('#output').value.split('\n').length === 6, 'UI generate CSV: 5 rows + header = 6 output lines');
  ok(q('#output').value.split('\n')[0].includes('Full name'), 'UI generate CSV: header row present in output');
  ok(q('#st-rows').textContent === '5' && q('#st-fields').textContent === '7', 'UI generate: stats show 5 rows, 7 fields per row');
  ok(q('#msg').textContent === 'Generated 5 rows with 7 fields per row.' && q('#msg').className === 'msg ok', 'UI generate: success message shown');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI generate: hidden #dl href is a blob: URL once data exists');
  ok(q('#dl').getAttribute('download') === 'fake-data.csv', 'UI generate CSV: #dl download filename is fake-data.csv');
  // Download after a run: success message.
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded fake-data.csv.' && q('#msg').className === 'msg ok', 'UI download after a run: success message shown');
  // Copy: success message.
  q('#copy').click();
  ok(q('#msg').textContent === 'Copied to clipboard.' && q('#msg').className === 'msg ok', 'UI copy: success message shown');
  // Plain-text mode: 5 lines, no header, .txt filename.
  setVal(w, '#format', 'txt');
  q('#generate').click();
  ok(q('#output').value.split('\n').length === 5, 'UI generate plain text: 5 rows = 5 output lines, no header');
  ok(q('#dl').getAttribute('download') === 'fake-data.txt', 'UI generate plain text: #dl download filename is fake-data.txt');
  // CSV without the header row: 5 lines.
  setVal(w, '#format', 'csv');
  setChecked(w, '#include-header', false);
  q('#generate').click();
  ok(q('#output').value.split('\n').length === 5 && !q('#output').value.startsWith('Full name'), 'UI generate CSV without header: 5 lines, no header row');
  setChecked(w, '#include-header', true);
  // Count 0 rejected in the UI with a clear message; download stays disabled.
  setVal(w, '#count', '0');
  q('#generate').click();
  ok(q('#msg').textContent.includes('between 1 and 100') && q('#msg').className === 'msg err', 'UI count 0: clear 1–100 error message shown');
  ok(q('#dl').getAttribute('href') === '#', 'UI count 0: #dl href stays #');
  // Count over 100 rejected the same way.
  setVal(w, '#count', '101');
  q('#generate').click();
  ok(q('#msg').textContent.includes('between 1 and 100') && q('#msg').className === 'msg err', 'UI count 101: clear 1–100 error message shown');
  // No data type selected: clear error.
  setVal(w, '#count', '5');
  for (const k of ['name', 'email', 'phone', 'address', 'city', 'company', 'job']) setChecked(w, '#field-' + k, false);
  q('#generate').click();
  ok(q('#msg').textContent.includes('Select at least one data type') && q('#msg').className === 'msg err', 'UI no fields: clear "select at least one data type" error');
  for (const k of ['name', 'email', 'phone', 'address', 'city', 'company', 'job']) setChecked(w, '#field-' + k, true);
  // Clear resets everything.
  q('#generate').click();
  ok(q('#output').value !== '' && q('#dl').getAttribute('href').startsWith('blob:'), 'UI pre-clear: output filled and download ready');
  q('#clear').click();
  ok(q('#output').value === '' && q('#dl').getAttribute('href') === '#' && q('#st-rows').textContent === '–' && q('#st-fields').textContent === '–', 'UI Clear: output, download link and stats reset');
  dom.window.close();
}

console.log(`\nLOGIC-FAKEDATA TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
