// Logic + UI tests for the CSV to JSON Converter (2026-11-30 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_csvjson.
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
function setSelect(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}

const SAMPLE_CSV = 'name,age,city\nAlice,30,"New York, NY"\nBob,25,London';
const SAMPLE_CSV_JSON = '[\n  {\n    "name": "Alice",\n    "age": "30",\n    "city": "New York, NY"\n  },\n  {\n    "name": "Bob",\n    "age": "25",\n    "city": "London"\n  }\n]';
const SAMPLE_JSON = '[\n  {\n    "name": "Alice",\n    "age": 30,\n    "city": "New York, NY"\n  },\n  {\n    "name": "Bob",\n    "age": 25,\n    "city": "London"\n  }\n]';
const SAMPLE_JSON_CSV = 'name,age,city\nAlice,30,"New York, NY"\nBob,25,London';

console.log('CSVJSON STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'csv-to-json-converter', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Converters · No. 75</p>'), 'csvjson: eyebrow is Converters · No. 75');
  ok(html.includes('<h1 class="rise rise-1">CSV to JSON Converter</h1>'), 'csvjson: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'csvjson: exactly one H1');
  ok(html.includes('<title>CSV to JSON Converter — Convert CSV to JSON and Back — ToolsDaily</title>'), 'csvjson: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/csv-to-json-converter/">'), 'csvjson: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/csv-to-json-converter/">'), 'csvjson: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'csvjson: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'csvjson: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'csvjson: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'csvjson: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'csvjson: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'csvjson: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'csvjson: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'csvjson: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'CSV to JSON Converter' && app.url === 'https://toolsdaily.vercel.app/csv-to-json-converter/' && app.offers.price === '0', 'csvjson: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4 && JSON.stringify(visible) === JSON.stringify(schema), `csvjson: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['json-formatter', 'base64-encoder-decoder', 'binary-text-converter', 'unit-converter', 'roman-numeral-converter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'csvjson: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'csvjson: More-tools nav links the 5 related tools');
  ok(nav.indexOf('json-formatter') < nav.indexOf('base64-encoder-decoder') && nav.indexOf('base64-encoder-decoder') < nav.indexOf('binary-text-converter') && nav.indexOf('binary-text-converter') < nav.indexOf('unit-converter') && nav.indexOf('unit-converter') < nav.indexOf('roman-numeral-converter'), 'csvjson: More-tools nav links are in the required order');
  ok(nav.includes('>JSON Formatter<') && nav.includes('>Base64 Encoder / Decoder<') && nav.includes('>Binary / Text Converter<') && nav.includes('>Unit Converter<') && nav.includes('>Roman Numeral Converter<'), 'csvjson: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'csvjson: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'csvjson: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `csvjson: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('>Download JSON<'), 'csvjson: download button starts as "Download JSON"');
  ok(html.includes('id="dl"') && html.includes('href="#"'), 'csvjson: hidden #dl anchor starts at href="#"');
  ok(html.includes('never leave your device'), 'csvjson: privacy note present');
  ok(html.includes('quoted fields'), 'csvjson: page explains quoted-field handling');
  for (const id of ['input', 'output', 'convert', 'sample-csv', 'sample-json', 'copy', 'download', 'dl', 'msg', 'delimiter', 'headers', 'mode-csvjson', 'mode-jsoncsv', 'clear', 'st-rows']) {
    ok(html.includes(`id="${id}"`), `csvjson: element #${id} present`);
  }
}

console.log('CSVJSON CORE');
{
  const { dom, jsErrors } = await loadPage('csv-to-json-converter/');
  const w = dom.window, TD = w.TD_csvjson;
  ok(jsErrors === 0, `csvjson: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.csvToJson === 'function' && typeof TD.jsonToCsv === 'function' && typeof TD.parseCsv === 'function', 'TD_csvjson exposed with csvToJson, jsonToCsv and parseCsv');
  // Task's exact example.
  const basic = TD.csvToJson('name,age\nAlice,30\nBob,25');
  ok(!basic.error, 'csvToJson basic example: no error');
  ok(basic.text === '[\n  {\n    "name": "Alice",\n    "age": "30"\n  },\n  {\n    "name": "Bob",\n    "age": "25"\n  }\n]', 'csvToJson basic example: exact pretty JSON output');
  ok(basic.rows === 2, 'csvToJson basic example: rows count is 2');
  // Quoted field with an embedded comma.
  const quoted = TD.csvToJson(SAMPLE_CSV);
  ok(!quoted.error && quoted.text === SAMPLE_CSV_JSON, 'csvToJson sample CSV: quoted comma field converts exactly');
  ok(quoted.rows === 2, 'csvToJson sample CSV: rows count is 2');
  // Escaped double-quote inside a quoted field.
  const esc = TD.csvToJson('name,note\nAlice,"says ""hi"""');
  ok(!esc.error && JSON.parse(esc.text)[0].note === 'says "hi"', 'csvToJson escaped double-quote: note is says "hi"');
  // Semicolon, tab and pipe delimiters.
  const semi = TD.csvToJson('a;b\n1;2', { delimiter: ';' });
  ok(!semi.error && JSON.parse(semi.text)[0].a === '1' && JSON.parse(semi.text)[0].b === '2', 'csvToJson semicolon delimiter: a=1, b=2');
  const tab = TD.csvToJson('a\tb\n1\t2', { delimiter: '\t' });
  ok(!tab.error && JSON.parse(tab.text)[0].a === '1' && JSON.parse(tab.text)[0].b === '2', 'csvToJson tab delimiter: a=1, b=2');
  const pipe = TD.csvToJson('a|b\n1|2', { delimiter: '|' });
  ok(!pipe.error && JSON.parse(pipe.text)[0].a === '1' && JSON.parse(pipe.text)[0].b === '2', 'csvToJson pipe delimiter: a=1, b=2');
  // Header-row off returns arrays.
  const noHdr = TD.csvToJson('name,age\nAlice,30', { headers: false });
  ok(!noHdr.error && noHdr.text === '[\n  [\n    "name",\n    "age"\n  ],\n  [\n    "Alice",\n    "30"\n  ]\n]', 'csvToJson headers off: exact arrays output');
  // Multiline quoted field and CRLF line endings.
  const multi = TD.csvToJson('a,b\n"line1\nline2",2');
  ok(!multi.error && JSON.parse(multi.text)[0].a === 'line1\nline2', 'csvToJson multiline quoted field: newline preserved inside value');
  const crlf = TD.csvToJson('a,b\r\n1,2\r\n3,4');
  ok(!crlf.error && JSON.parse(crlf.text).length === 2 && JSON.parse(crlf.text)[1].a === '3', 'csvToJson CRLF endings: 2 rows, second row a=3');
  // Empty input and ragged rows.
  ok(TD.csvToJson('').text === '', 'csvToJson empty input: empty output, no error');
  ok(TD.csvToJson('   \n  ').text === '', 'csvToJson whitespace-only input: empty output, no error');
  const raggedShort = TD.csvToJson('a,b,c\n1,2');
  ok(!raggedShort.error && JSON.parse(raggedShort.text)[0].c === '', 'csvToJson ragged short row: missing field padded with empty string');
  const raggedLong = TD.csvToJson('a,b\n1,2,3');
  ok(!raggedLong.error && JSON.parse(raggedLong.text)[0].column3 === '3', 'csvToJson ragged long row: extra value kept under column3');
  // Errors never throw.
  ok(!!TD.csvToJson('a,b\n"unterminated,2').error, 'csvToJson unterminated quote: error returned, no throw');
  ok(TD.csvToJson(null).text === '', 'csvToJson(null): empty output, no throw');
  ok(TD.csvToJson(123).text === '[]', 'csvToJson(123, number): coerced to "123", a header-only CSV, so empty array');
  // Blank lines are skipped.
  const blanks = TD.csvToJson('a,b\n1,2\n\n3,4');
  ok(!blanks.error && JSON.parse(blanks.text).length === 2, 'csvToJson blank line skipped: 2 rows');
  // JSON -> CSV exact output including header row.
  const j2c = TD.jsonToCsv(SAMPLE_JSON);
  ok(!j2c.error && j2c.text === SAMPLE_JSON_CSV, 'jsonToCsv sample JSON: exact CSV output with header row');
  ok(j2c.rows === 2, 'jsonToCsv sample JSON: rows count is 2');
  // Single object, semicolon delimiter, header row off.
  const single = TD.jsonToCsv('{"name": "Alice", "age": 30}');
  ok(!single.error && single.text === 'name,age\nAlice,30', 'jsonToCsv single object: wrapped as one row with header');
  const jsemi = TD.jsonToCsv('[{"a":1,"b":2}]', { delimiter: ';' });
  ok(!jsemi.error && jsemi.text === 'a;b\n1;2', 'jsonToCsv semicolon delimiter: a;b header and 1;2 row');
  const jnohdr = TD.jsonToCsv('[{"a":1,"b":2}]', { headers: false });
  ok(!jnohdr.error && jnohdr.text === '1,2', 'jsonToCsv headers off: values only, no header row');
  // Nested values stringified; fields needing quotes are quoted.
  const nested = TD.jsonToCsv('[{"a":{"x":1},"b":[1,2]}]');
  ok(!nested.error && nested.text === 'a,b\n"{""x"":1}","[1,2]"', 'jsonToCsv nested values: object and array written as quoted JSON text (array contains a comma, so it is quoted)');
  const needsQuote = TD.jsonToCsv('[{"city":"New York, NY"}]');
  ok(!needsQuote.error && needsQuote.text === 'city\n"New York, NY"', 'jsonToCsv field with comma: quoted in output');
  // Invalid JSON and wrong shapes error, never throw.
  ok(!!TD.jsonToCsv('{not json').error, 'jsonToCsv invalid JSON: error returned');
  ok(!!TD.jsonToCsv('42').error, 'jsonToCsv scalar JSON: error returned');
  ok(!!TD.jsonToCsv('"hello"').error, 'jsonToCsv string JSON: error returned');
  ok(!!TD.jsonToCsv('[{"a":1},[2]]').error, 'jsonToCsv mixed objects and arrays: error returned');
  ok(TD.jsonToCsv('').text === '', 'jsonToCsv empty input: empty output, no error');
  ok(TD.jsonToCsv('[]').text === '', 'jsonToCsv empty array: empty output, no error');
  const prims = TD.jsonToCsv('[1,2,3]');
  ok(!prims.error && prims.text === 'value\n1\n2\n3', 'jsonToCsv array of primitives: single value column');
  dom.window.close();
}

console.log('CSVJSON UI');
{
  const { dom } = await loadPage('csv-to-json-converter/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; nothing converted yet.
  ok(q('#download') && q('#download').textContent === 'Download JSON', 'UI load: download button visible from page load as "Download JSON"');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: #dl href is # before any run');
  ok(q('#output').value === '' && q('#st-rows').textContent === '–', 'UI load: output and row stat start empty');
  // Load CSV sample: exact JSON output, stats, success message, download armed.
  q('#sample-csv').click();
  ok(q('#output').value === SAMPLE_CSV_JSON, 'UI Load CSV sample: output is the exact pretty JSON');
  ok(q('#st-rows').textContent === '2', 'UI Load CSV sample: row count stat is 2');
  ok(q('#msg').textContent.includes('Converted') && q('#msg').className === 'msg ok', 'UI Load CSV sample: success message shown');
  ok(q('#dl').getAttribute('href') !== '#' && q('#dl').getAttribute('href').startsWith('data:'), 'UI Load CSV sample: #dl href is a data URL after a run');
  ok(q('#dl').getAttribute('download') === 'data.json', 'UI Load CSV sample: #dl download filename is data.json');
  // Live typing converts too.
  setVal(w, '#input', 'name,age\nAlice,30\nBob,25');
  ok(q('#output').value.includes('"name": "Alice"') && q('#output').value.includes('"age": "30"'), 'UI live typing: CSV typed in converts to JSON');
  // Header toggle off: arrays output.
  q('#headers').checked = false;
  q('#headers').dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(q('#output').value.includes('"Alice"') && !q('#output').value.includes('"name":'), 'UI headers off: output switches to arrays');
  q('#headers').checked = true;
  q('#headers').dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(q('#output').value.includes('"name": "Alice"'), 'UI headers back on: output is objects again');
  // Delimiter change re-converts.
  setVal(w, '#input', 'a;b\n1;2');
  setSelect(w, '#delimiter', 'semicolon');
  ok(q('#output').value.includes('"a": "1"') && q('#output').value.includes('"b": "2"'), 'UI delimiter change: semicolon CSV converts after select change');
  setSelect(w, '#delimiter', 'comma');
  // Mode switch: label + download button follow the mode.
  q('#mode-jsoncsv').click();
  ok(q('#download').textContent === 'Download CSV', 'UI mode switch: download button becomes "Download CSV"');
  ok(q('#input-label').textContent === 'JSON input' && q('#output-label').textContent === 'CSV output', 'UI mode switch: input/output labels follow the mode');
  // Load JSON sample: exact CSV output.
  q('#sample-json').click();
  ok(q('#output').value === SAMPLE_JSON_CSV, 'UI Load JSON sample: output is the exact CSV');
  ok(q('#dl').getAttribute('download') === 'data.csv', 'UI Load JSON sample: #dl download filename is data.csv');
  ok(q('#st-rows').textContent === '2', 'UI Load JSON sample: row count stat is 2');
  // Invalid JSON in JSON mode: clear error, outputs reset, download disarmed.
  setVal(w, '#input', '{not json');
  ok(q('#msg').textContent.length > 0 && q('#msg').className === 'msg err', 'UI invalid JSON: error message shown');
  ok(q('#output').value === '' && q('#st-rows').textContent === '–', 'UI invalid JSON: output and stats reset');
  ok(q('#dl').getAttribute('href') === '#', 'UI invalid JSON: #dl href reset to #');
  // Unterminated quote in CSV mode: clear error.
  q('#mode-csvjson').click();
  setVal(w, '#input', 'a,b\n"unterminated,2');
  ok(q('#msg').textContent.includes('Unterminated') && q('#msg').className === 'msg err', 'UI unterminated quote: error message shown');
  // Download with nothing converted: hint, no download.
  q('#clear').click();
  ok(q('#input').value === '' && q('#output').value === '' && q('#dl').getAttribute('href') === '#', 'UI Clear: input, output and download reset');
  q('#download').click();
  ok(q('#msg').textContent.includes('Nothing to download yet'), 'UI download with no output: hint shown instead of downloading');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no output: #dl href stays #');
  // Copy button with a stubbed clipboard.
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  q('#sample-csv').click();
  q('#copy').click();
  await sleep(80);
  ok(copied === SAMPLE_CSV_JSON, 'UI copy: clipboard gets the exact JSON output');
  // Download after a run: success message.
  q('#download').click();
  ok(q('#msg').textContent.includes('Downloaded data.json'), 'UI download after a run: success message shown');
  dom.window.close();
}

console.log(`\nLOGIC-CSVJSON TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
