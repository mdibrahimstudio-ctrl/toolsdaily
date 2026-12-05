// Logic + UI tests for the Regex Tester (2026-11-30 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_regex.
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
function setChecked(win, sel, checked) {
  const el = win.document.querySelector(sel);
  el.checked = checked;
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}

console.log('REGEX STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'regex-tester', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Text Tools · No. 74</p>'), 'regex: eyebrow is Text Tools · No. 74');
  ok(html.includes('<h1 class="rise rise-1">Regex Tester</h1>'), 'regex: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'regex: exactly one H1');
  ok(html.includes('<title>Regex Tester — Free Regex Tester — ToolsDaily</title>'), 'regex: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/regex-tester/">'), 'regex: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/regex-tester/">'), 'regex: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'regex: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'regex: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'regex: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'regex: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'regex: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'regex: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'regex: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'regex: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Regex Tester' && app.url === 'https://toolsdaily.vercel.app/regex-tester/' && app.offers.price === '0', 'regex: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4 && JSON.stringify(visible) === JSON.stringify(schema), `regex: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['text-case-converter', 'word-counter', 'remove-duplicate-lines', 'json-formatter', 'url-encoder-decoder'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'regex: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'regex: More-tools nav links the 5 related tools');
  ok(nav.indexOf('text-case-converter') < nav.indexOf('word-counter') && nav.indexOf('word-counter') < nav.indexOf('remove-duplicate-lines') && nav.indexOf('remove-duplicate-lines') < nav.indexOf('json-formatter') && nav.indexOf('json-formatter') < nav.indexOf('url-encoder-decoder'), 'regex: More-tools nav links are in the required order');
  ok(nav.includes('>Text Case Converter<') && nav.includes('>Word Counter<') && nav.includes('>Remove Duplicate Lines<') && nav.includes('>JSON Formatter<') && nav.includes('>URL Encoder / Decoder<'), 'regex: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'regex: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'regex: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `regex: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download results (.txt)'), 'regex: download button is "Download results (.txt)"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="regex-results.txt"'), 'regex: hidden #dl anchor starts at href="#" with download="regex-results.txt"');
  ok(html.includes('Your pattern and test text are processed locally in your browser and never sent anywhere.'), 'regex: privacy note present');
  for (const id of ['pattern', 'flag-g', 'flag-i', 'flag-m', 'flag-s', 'flag-u', 'input', 'sample', 'clear', 'msg', 'download', 'dl', 'highlighted', 'match-count', 'match-list', 'replace', 'replace-btn', 'replace-out']) {
    ok(html.includes(`id="${id}"`), `regex: element #${id} present`);
  }
  for (const p of ['email', 'url', 'phone', 'date', 'ipv4', 'hex']) {
    ok(html.includes(`data-preset="${p}"`), `regex: preset button ${p} present`);
  }
}

console.log('REGEX CORE');
{
  const { dom, jsErrors } = await loadPage('regex-tester/');
  const w = dom.window, TD = w.TD_regex;
  ok(jsErrors === 0, `regex: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.findMatches === 'function' && typeof TD.applyReplace === 'function' && typeof TD.highlightMatches === 'function' && TD.PRESETS, 'TD_regex exposed with findMatches, applyReplace, highlightMatches and PRESETS');
  // Email preset: matches a real address, rejects a non-address.
  const emailPat = TD.PRESETS.email.pattern;
  const em = TD.findMatches(emailPat, 'g', 'Contact test@example.com today.');
  ok(!em.error && em.count === 1 && em.matches[0].match === 'test@example.com', 'findMatches email preset: matches "test@example.com"');
  ok(em.matches[0].index === 8, 'findMatches email preset: match index is 8');
  const noEm = TD.findMatches(emailPat, 'g', 'not-an-email is not one.');
  ok(!noEm.error && noEm.count === 0, 'findMatches email preset: rejects "not-an-email" (0 matches)');
  // Capture groups are returned.
  const cg = TD.findMatches('(\\w+)@(\\w+)\\.com', 'g', 'a@x.com b@y.com');
  ok(cg.count === 2, 'findMatches capture groups: 2 matches for two addresses');
  ok(cg.matches[0].groups[0] === 'a' && cg.matches[0].groups[1] === 'x' && cg.matches[1].groups[0] === 'b' && cg.matches[1].groups[1] === 'y', 'findMatches capture groups: $1/$2 are a/x and b/y');
  // Invalid patterns return an error, never throw.
  const bad1 = TD.findMatches('(', 'g', 'x');
  ok(bad1.error && bad1.error.includes('Invalid regular expression') && bad1.count === 0, 'findMatches("(") returns an error, never throws');
  const bad2 = TD.findMatches('[a-', '', 'x');
  ok(bad2.error && bad2.count === 0, 'findMatches("[a-") returns an error, never throws');
  // Replace with $1 backreference.
  const rep = TD.applyReplace('(\\w+)@(\\w+)', 'g', 'a@x b@y', '$2@$1');
  ok(!rep.error && rep.result === 'x@a y@b' && rep.count === 2, 'applyReplace: $2@$1 swaps to "x@a y@b", count 2');
  const repNoG = TD.applyReplace('a', '', 'aaa', 'b');
  ok(!repNoG.error && repNoG.result === 'bbb' && repNoG.count === 3, 'applyReplace without g flag still replaces all ("aaa" -> "bbb")');
  const repBad = TD.applyReplace('(', 'g', 'x', 'y');
  ok(repBad.error && repBad.result === null, 'applyReplace invalid pattern returns an error and null result');
  // Flags: i, m, s, u.
  ok(TD.findMatches('hello', 'i', 'HELLO hello').count === 1 && TD.findMatches('hello', 'i', 'HELLO hello').matches[0].match === 'HELLO', 'findMatches flag i: case-insensitive match on "HELLO"');
  ok(TD.findMatches('hello', 'gi', 'HELLO hello').count === 2, 'findMatches flags gi: 2 matches across cases');
  ok(TD.findMatches('^b', 'gm', 'a\nb\nc').count === 1 && TD.findMatches('^b', 'gm', 'a\nb\nc').matches[0].index === 2, 'findMatches flag m: ^ matches at line start (index 2)');
  ok(TD.findMatches('^b', 'g', 'a\nb\nc').count === 0, 'findMatches without m: ^ does not match at line start');
  ok(TD.findMatches('a.b', 's', 'a\nb').count === 1, 'findMatches flag s: dot matches a newline');
  ok(TD.findMatches('a.b', '', 'a\nb').count === 0, 'findMatches without s: dot does not match a newline');
  ok(TD.findMatches('\\u{1F600}', 'u', '\u{1F600}').count === 1, 'findMatches flag u: Unicode escape matches the emoji');
  // Non-global returns only the first match.
  ok(TD.findMatches('a', '', 'banana').count === 1 && TD.findMatches('a', '', 'banana').matches[0].index === 1, 'findMatches without g: only the first match (index 1)');
  // No-match and empty-pattern cases.
  const nm = TD.findMatches('zzz', 'g', 'abc');
  ok(!nm.error && nm.count === 0 && nm.matches.length === 0, 'findMatches no-match: count 0, no error');
  ok(TD.findMatches('', 'g', 'abc').error, 'findMatches empty pattern returns an error');
  ok(TD.findMatches(null, 'g', 'abc').error, 'findMatches null pattern returns an error');
  // The other presets.
  ok(TD.findMatches(TD.PRESETS.url.pattern, 'g', 'Visit https://example.com/path?q=1 now.').count === 1, 'findMatches URL preset: matches "https://example.com/path?q=1"');
  const ph = TD.findMatches(TD.PRESETS.phone.pattern, 'g', 'Call (555) 123-4567 or +1 555-123-4567');
  ok(ph.count === 2 && ph.matches[0].match === '(555) 123-4567' && ph.matches[1].match === '+1 555-123-4567', 'findMatches Phone preset: matches "(555) 123-4567" and "+1 555-123-4567"');
  ok(TD.findMatches(TD.PRESETS.date.pattern, 'g', '2026-11-30 and 30-11-2026').count === 1, 'findMatches Date preset: matches only "2026-11-30"');
  ok(TD.findMatches(TD.PRESETS.ipv4.pattern, 'g', 'Server 192.168.0.1 and 10.0.0.255').count === 2, 'findMatches IPv4 preset: 2 matches');
  const hx = TD.findMatches(TD.PRESETS.hex.pattern, 'g', 'Colors #ff5733 and #fff but not #12');
  ok(hx.count === 2 && hx.matches[0].match === '#ff5733' && hx.matches[1].match === '#fff', 'findMatches Hex preset: matches "#ff5733" and "#fff", not "#12"');
  // Zero-length matches terminate (no infinite loop).
  ok(TD.findMatches('\\b', 'g', 'hi there').count === 4, 'findMatches zero-length pattern \\b terminates with 4 matches');
  // Highlighting escapes HTML and wraps matches.
  const hl = TD.highlightMatches('a <b> & c', [{ match: '<b>', index: 2, groups: [] }]);
  ok(hl === 'a <mark class="hl">&lt;b&gt;</mark> &amp; c', 'highlightMatches: escapes HTML and wraps the match in <mark class="hl">');
  // Results text for download.
  const rt = TD.buildResultsText('[a-z]+', 'g', 'abc 123', TD.findMatches('[a-z]+', 'g', 'abc 123'));
  ok(rt.includes('Pattern: /[a-z]+/g') && rt.includes('Matches: 1') && rt.includes('"abc" at index 0'), 'buildResultsText: pattern, count and match line present');
  dom.window.close();
}

console.log('REGEX UI');
{
  const { dom } = await loadPage('regex-tester/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; nothing to download yet.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: hidden #dl href is # before any run');
  ok(q('#match-count').textContent === '0 matches', 'UI load: match count starts at 0 matches');
  // Download with no results: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Run a match first') && q('#msg').className === 'msg err', 'UI download with no results: hint shown, no download');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no results: #dl href stays #');
  // Type a pattern + text: live matches render highlighted with a list.
  setVal(w, '#pattern', '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}');
  setVal(w, '#input', 'Contact hello@example.com or support@toolsdaily.app — not-an-email is not one.');
  ok(q('#match-count').textContent === '2 matches', 'UI live: match count is "2 matches" for two emails');
  ok(q('#highlighted').querySelectorAll('mark.hl').length === 2, 'UI live: 2 matches highlighted with <mark class="hl">');
  ok(q('#highlighted').textContent.includes('hello@example.com') && q('#highlighted').textContent.includes('support@toolsdaily.app'), 'UI live: highlighted text contains both matched emails');
  ok(q('#match-list').querySelectorAll('li').length === 2, 'UI live: match list has 2 items');
  ok(q('#match-list').textContent.includes('"hello@example.com" at index 8'), 'UI live: list shows the first match with its index');
  ok(q('#msg').textContent === 'Found 2 matches.' && q('#msg').className === 'msg ok', 'UI live: success message shown');
  ok(q('#dl').getAttribute('href').startsWith('data:text/plain'), 'UI live: hidden #dl href is a data URI once results exist');
  ok(q('#dl').getAttribute('download') === 'regex-results.txt', 'UI live: #dl download filename is regex-results.txt');
  // Download after a run: success message.
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded regex-results.txt.' && q('#msg').className === 'msg ok', 'UI download after a run: success message shown');
  // Preset button fills the pattern.
  setVal(w, '#pattern', '');
  q('#preset-date').click();
  ok(q('#pattern').value === '\\b\\d{4}-\\d{2}-\\d{2}\\b', 'UI preset Date: pattern input filled with the date pattern');
  // Sample button fills the demo and finds both emails.
  q('#sample').click();
  ok(q('#pattern').value === w.TD_regex.PRESETS.email.pattern, 'UI sample: pattern is the email preset');
  ok(q('#input').value.includes('hello@example.com') && q('#input').value.includes('support@toolsdaily.app'), 'UI sample: test text filled with the demo');
  ok(q('#match-count').textContent === '2 matches', 'UI sample: demo finds exactly 2 matches');
  // Replace mode produces output with backreferences.
  setVal(w, '#pattern', '(\\w+)@(\\w+)');
  setVal(w, '#input', 'a@x b@y');
  setVal(w, '#replace', '$2@$1');
  q('#replace-btn').click();
  ok(q('#replace-out').textContent === 'x@a y@b', 'UI replace: "a@x b@y" with $2@$1 becomes "x@a y@b"');
  ok(q('#msg').textContent === 'Replaced 2 matches.' && q('#msg').className === 'msg ok', 'UI replace: success message with the replaced count');
  // Flag i checkbox changes matching live.
  setVal(w, '#pattern', 'hello');
  setVal(w, '#input', 'HELLO hello');
  setChecked(w, '#flag-g', true);
  ok(q('#match-count').textContent === '1 match', 'UI flag: without i, "hello" matches once in "HELLO hello"');
  setChecked(w, '#flag-i', true);
  ok(q('#match-count').textContent === '2 matches', 'UI flag: with i ticked, "hello" matches twice');
  setChecked(w, '#flag-i', false);
  // Invalid pattern: clear error, download disabled.
  setVal(w, '#pattern', '(');
  ok(q('#msg').textContent.includes('Invalid regular expression') && q('#msg').className === 'msg err', 'UI invalid pattern: clear error message shown');
  ok(q('#match-count').textContent === '0 matches' && q('#dl').getAttribute('href') === '#', 'UI invalid pattern: count reset and #dl href back to #');
  // Clear resets everything.
  setVal(w, '#pattern', '\\d+');
  setVal(w, '#input', 'abc 123');
  q('#clear').click();
  ok(q('#pattern').value === '' && q('#input').value === '' && q('#match-count').textContent === '0 matches' && q('#dl').getAttribute('href') === '#', 'UI Clear: pattern, text, count and download reset');
  dom.window.close();
}

console.log(`\nLOGIC-REGEX TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
