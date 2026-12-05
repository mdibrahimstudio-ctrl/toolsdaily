// Logic + UI tests for the Text Diff Checker (2026-11-30 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_textdiff.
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
const countOps = (ops, type) => ops.filter((o) => o.type === type).length;

console.log('TEXTDIFF STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'text-diff-checker', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Text Tools · No. 78</p>'), 'textdiff: eyebrow is Text Tools · No. 78');
  ok(html.includes('<h1 class="rise rise-1">Text Diff Checker</h1>'), 'textdiff: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'textdiff: exactly one H1');
  ok(html.includes('<title>Text Diff Checker — Compare Two Texts Side by Side — ToolsDaily</title>'), 'textdiff: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/text-diff-checker/">'), 'textdiff: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/text-diff-checker/">'), 'textdiff: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'textdiff: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'textdiff: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'textdiff: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'textdiff: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'textdiff: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'textdiff: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'textdiff: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'textdiff: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Text Diff Checker' && app.url === 'https://toolsdaily.vercel.app/text-diff-checker/' && app.offers.price === '0', 'textdiff: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4 && JSON.stringify(visible) === JSON.stringify(schema), `textdiff: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['word-counter', 'remove-duplicate-lines', 'text-case-converter', 'word-frequency-counter', 'json-formatter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'textdiff: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'textdiff: More-tools nav links the 5 related tools');
  ok(nav.indexOf('word-counter') < nav.indexOf('remove-duplicate-lines') && nav.indexOf('remove-duplicate-lines') < nav.indexOf('text-case-converter') && nav.indexOf('text-case-converter') < nav.indexOf('word-frequency-counter') && nav.indexOf('word-frequency-counter') < nav.indexOf('json-formatter'), 'textdiff: More-tools nav links are in the required order');
  ok(nav.includes('>Word Counter<') && nav.includes('>Remove Duplicate Lines<') && nav.includes('>Text Case Converter<') && nav.includes('>Word Frequency Counter<') && nav.includes('>JSON Formatter<'), 'textdiff: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'textdiff: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'textdiff: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `textdiff: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download summary (.txt)'), 'textdiff: download button is "Download summary (.txt)"');
  ok(html.includes('id="dl"') && html.includes('href="#"'), 'textdiff: hidden #dl anchor starts at href="#"');
  ok(html.includes('Your text is compared locally in your browser and never sent anywhere.'), 'textdiff: privacy note present');
  for (const id of ['input-a', 'input-b', 'mode-line', 'mode-word', 'compare', 'sample', 'swap', 'clear', 'download', 'dl', 'msg', 'st-added', 'st-removed', 'st-unchanged', 'st-changed', 'out-a', 'out-b', 'diff-out']) {
    ok(html.includes(`id="${id}"`), `textdiff: element #${id} present`);
  }
}

console.log('TEXTDIFF CORE');
{
  const { dom, jsErrors } = await loadPage('text-diff-checker/');
  const w = dom.window, TD = w.TD_textdiff;
  ok(jsErrors === 0, `textdiff: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.diffLines === 'function' && typeof TD.diffWords === 'function' && typeof TD.summarizeDiff === 'function', 'TD_textdiff exposed with diffLines, diffWords and summarizeDiff');
  // Identical texts: all 'same', nothing added or removed.
  const ident = TD.diffLines('alpha\nbeta\ngamma', 'alpha\nbeta\ngamma');
  ok(ident.every((o) => o.type === 'same'), 'diffLines identical: every op is same');
  ok(ident.map((o) => o.text).join('\n') === 'alpha\nbeta\ngamma', 'diffLines identical: same ops reconstruct the text');
  const si = TD.summarizeDiff(ident, 'lines');
  ok(si.added === 0 && si.removed === 0 && si.unchanged === 3 && si.changed === 0 && si.total === 3, 'summarizeDiff identical lines: 0 added, 0 removed, 3 unchanged, 0 changed, total 3');
  const identW = TD.diffWords('The quick brown fox', 'The quick brown fox');
  ok(identW.every((o) => o.type === 'same'), 'diffWords identical: every op is same');
  const siw = TD.summarizeDiff(identW, 'words');
  ok(siw.added === 0 && siw.removed === 0 && siw.unchanged === 4 && siw.changed === 0 && siw.total === 4, 'summarizeDiff identical words: 0 added, 0 removed, 4 unchanged, 0 changed, total 4');
  // One word changed: exactly 1 del + 1 add, rest same.
  const fox = TD.diffWords('The quick brown fox', 'The quick red fox');
  ok(countOps(fox, 'del') === 1 && countOps(fox, 'add') === 1, 'diffWords one word changed: exactly 1 del + 1 add op');
  ok(fox.find((o) => o.type === 'del').text === 'brown', 'diffWords one word changed: removed word is "brown"');
  ok(fox.find((o) => o.type === 'add').text === 'red', 'diffWords one word changed: added word is "red"');
  const sf = TD.summarizeDiff(fox, 'words');
  ok(sf.added === 1 && sf.removed === 1 && sf.unchanged === 3 && sf.changed === 2 && sf.total === 5, 'summarizeDiff fox pair: 1 added, 1 removed, 3 unchanged, 2 changed, total 5');
  // Same pair in line mode: whole line replaced.
  const foxL = TD.diffLines('The quick brown fox', 'The quick red fox');
  ok(countOps(foxL, 'del') === 1 && countOps(foxL, 'add') === 1 && countOps(foxL, 'same') === 0, 'diffLines one line changed: 1 del + 1 add, 0 same');
  const sfl = TD.summarizeDiff(foxL, 'lines');
  ok(sfl.added === 1 && sfl.removed === 1 && sfl.unchanged === 0 && sfl.changed === 2 && sfl.total === 2, 'summarizeDiff fox pair lines: 1 added, 1 removed, 0 unchanged, 2 changed, total 2');
  // One line added / one line removed.
  const add1 = TD.diffLines('a\nb', 'a\nb\nc');
  ok(countOps(add1, 'add') === 1 && add1.find((o) => o.type === 'add').text === 'c', 'diffLines one line added: 1 add op "c"');
  ok(TD.summarizeDiff(add1, 'lines').added === 1 && TD.summarizeDiff(add1, 'lines').unchanged === 2, 'summarizeDiff one line added: 1 added, 2 unchanged');
  const del1 = TD.diffLines('a\nb\nc', 'a\nb');
  ok(countOps(del1, 'del') === 1 && del1.find((o) => o.type === 'del').text === 'c', 'diffLines one line removed: 1 del op "c"');
  ok(TD.summarizeDiff(del1, 'lines').removed === 1 && TD.summarizeDiff(del1, 'lines').unchanged === 2, 'summarizeDiff one line removed: 1 removed, 2 unchanged');
  // Empty vs text: all add; text vs empty: all del. Never throws.
  const emptyA = TD.diffLines('', 'a\nb');
  ok(emptyA.every((o) => o.type === 'add') && TD.summarizeDiff(emptyA, 'lines').added === 2, 'diffLines empty vs text: all add, 2 lines added');
  const emptyB = TD.diffLines('a\nb', '');
  ok(emptyB.every((o) => o.type === 'del') && TD.summarizeDiff(emptyB, 'lines').removed === 2, 'diffLines text vs empty: all del, 2 lines removed');
  const emptyW = TD.diffWords('', 'hello world');
  ok(emptyW.every((o) => o.type === 'add') && TD.summarizeDiff(emptyW, 'words').added === 2, 'diffWords empty vs text: all add, 2 words added');
  ok(TD.diffLines('', '').length === 0 && TD.diffWords('', '').length === 0, 'diff empty vs empty: no ops');
  ok(TD.summarizeDiff([], 'lines').total === 0 && TD.summarizeDiff([], 'words').total === 0, 'summarizeDiff empty ops: all counts 0');
  // Determinism: same inputs give the same ops.
  ok(JSON.stringify(TD.diffLines('x\ny\nz', 'x\nw\nz')) === JSON.stringify(TD.diffLines('x\ny\nz', 'x\nw\nz')), 'diffLines is deterministic across calls');
  ok(JSON.stringify(TD.diffWords('a b c', 'a x c')) === JSON.stringify(TD.diffWords('a b c', 'a x c')), 'diffWords is deterministic across calls');
  // Case-sensitive: 'Apple' vs 'apple' is a change, not a match.
  const cs = TD.diffLines('Apple', 'apple');
  ok(countOps(cs, 'del') === 1 && countOps(cs, 'add') === 1, 'diffLines is case-sensitive: Apple vs apple is del + add');
  // CRLF and LF are treated as the same line endings.
  ok(TD.diffLines('a\r\nb', 'a\nb').every((o) => o.type === 'same'), 'diffLines CRLF vs LF: identical');
  // Empty lines are real lines: dropping one is a removal.
  const el = TD.diffLines('a\n\nb', 'a\nb');
  ok(countOps(el, 'del') === 1 && TD.summarizeDiff(el, 'lines').removed === 1, 'diffLines empty line dropped: 1 del');
  // Word mode keeps whitespace changes visible: double space vs single space.
  const ws = TD.diffWords('a  b', 'a b');
  ok(countOps(ws, 'del') === 1 && ws.find((o) => o.type === 'del').text === '  ', 'diffWords double space: del op is the two spaces');
  ok(countOps(ws, 'add') === 1 && ws.find((o) => o.type === 'add').text === ' ', 'diffWords double space: add op is the single space');
  // Null inputs do not throw.
  ok(TD.diffLines(null, 'a').every((o) => o.type === 'add'), 'diffLines(null, text): all add, no throw');
  ok(TD.diffWords(null, null).length === 0, 'diffWords(null, null): no ops, no throw');
  ok(TD.summarizeDiff(null, 'lines').total === 0, 'summarizeDiff(null): all counts 0, no throw');
  // Ops reconstruct both sides.
  const pair = TD.diffLines('one\ntwo\nthree', 'one\nTWO\nthree\nfour');
  const reconA = pair.filter((o) => o.type !== 'add').map((o) => o.text).join('\n');
  const reconB = pair.filter((o) => o.type !== 'del').map((o) => o.text).join('\n');
  ok(reconA === 'one\ntwo\nthree' && reconB === 'one\nTWO\nthree\nfour', 'diffLines ops reconstruct both input texts');
  dom.window.close();
}

console.log('TEXTDIFF UI');
{
  const { dom, jsErrors } = await loadPage('text-diff-checker/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  ok(jsErrors === 0, `textdiff UI: zero JS errors on load (${jsErrors})`);
  // Download button visible from page load; hidden link starts at '#'.
  ok(q('#download') && !q('#download').classList.contains('hidden'), 'UI download button visible from page load');
  ok(q('#download').textContent.trim() === 'Download summary (.txt)', 'UI download button label is "Download summary (.txt)"');
  ok(q('#dl').getAttribute('href') === '#', 'UI #dl href is "#" before any comparison');
  ok(q('#st-added').textContent === '–' && q('#st-removed').textContent === '–', 'UI stats start as dashes');
  // Download before any comparison: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Compare two texts first') && q('#msg').className === 'msg err', 'UI download before compare: hint shown');
  ok(q('#dl').getAttribute('href') === '#', 'UI download before compare: #dl href stays #');
  // Empty inputs: prompt, never a crash.
  q('#compare').click();
  ok(q('#msg').textContent.includes('Paste some text') && q('#msg').className === 'msg err', 'UI compare with both boxes empty: prompt shown');
  // Sample button fills both panes and compares (line mode by default).
  q('#sample').click();
  ok(q('#input-a').value === 'The quick brown fox\njumps over the lazy dog\nand runs into the forest', 'UI sample: original pane filled');
  ok(q('#input-b').value === 'The quick red fox\njumps over the lazy dog\nand runs into the forest\nto hide from the hunter', 'UI sample: revised pane filled');
  ok(q('#out-a').querySelectorAll('.diff-line.del').length === 1 && q('#out-a').textContent.includes('brown'), 'UI sample line mode: original column highlights the removed line "brown"');
  ok(q('#out-b').querySelectorAll('.diff-line.add').length === 2 && q('#out-b').textContent.includes('to hide from the hunter'), 'UI sample line mode: revised column highlights 2 added lines');
  ok(q('#st-added').textContent === '2' && q('#st-removed').textContent === '1' && q('#st-unchanged').textContent === '2' && q('#st-changed').textContent === '3', 'UI sample line mode: stats are 2 added, 1 removed, 2 unchanged, 3 changed');
  ok(q('#msg').textContent.includes('2 added') && q('#msg').className === 'msg ok', 'UI sample line mode: success message shown');
  ok(q('#dl').getAttribute('href') !== '#' && /^(blob:|data:)/.test(q('#dl').getAttribute('href')), 'UI sample: #dl href is a blob/data URL after a run');
  // Word mode re-compares the same sample with word counts and inline spans.
  q('#mode-word').click();
  ok(q('#mode-word').getAttribute('aria-pressed') === 'true' && q('#mode-line').getAttribute('aria-pressed') === 'false', 'UI word mode: aria-pressed moves to Word diff');
  ok(q('#out-a').querySelector('.diff-del') && q('#out-a').querySelector('.diff-del').textContent === 'brown', 'UI sample word mode: original highlights the changed word "brown" inline');
  ok(q('#out-b').querySelector('.diff-add') && q('#out-b').querySelector('.diff-add').textContent === 'red', 'UI sample word mode: revised highlights the changed word "red" inline');
  ok(q('#st-added').textContent === '6' && q('#st-removed').textContent === '1' && q('#st-unchanged').textContent === '13' && q('#st-changed').textContent === '7', 'UI sample word mode: stats are 6 added, 1 removed, 13 unchanged, 7 changed');
  // Back to line mode.
  q('#mode-line').click();
  ok(q('#mode-line').getAttribute('aria-pressed') === 'true' && q('#st-added').textContent === '2', 'UI line mode: switching back restores line stats');
  // Identical texts show "No differences found".
  setVal(w, '#input-a', 'same text\nhere');
  setVal(w, '#input-b', 'same text\nhere');
  q('#compare').click();
  ok(q('#msg').textContent.includes('No differences found') && q('#msg').className === 'msg ok', 'UI identical texts: "No differences found" shown');
  ok(q('#st-added').textContent === '0' && q('#st-removed').textContent === '0' && q('#st-changed').textContent === '0', 'UI identical texts: stats are all 0 changed');
  // One word changed via the UI in word mode.
  q('#mode-word').click();
  setVal(w, '#input-a', 'The quick brown fox');
  setVal(w, '#input-b', 'The quick red fox');
  q('#compare').click();
  ok(q('#st-added').textContent === '1' && q('#st-removed').textContent === '1' && q('#st-unchanged').textContent === '3', 'UI word mode fox pair: 1 added, 1 removed, 3 unchanged');
  // Swap exchanges the two panes.
  setVal(w, '#input-a', 'one');
  setVal(w, '#input-b', 'two');
  q('#swap').click();
  ok(q('#input-a').value === 'two' && q('#input-b').value === 'one', 'UI swap: pane contents exchanged');
  // HTML in the input is escaped, not rendered as markup.
  setVal(w, '#input-a', '<script>alert(1)</script>');
  setVal(w, '#input-b', 'plain');
  q('#mode-line').click();
  q('#compare').click();
  ok(q('#out-a').innerHTML.includes('&lt;script&gt;') && !q('#out-a').innerHTML.includes('<script>alert'), 'UI HTML input is escaped in the diff output');
  // Clear resets everything.
  q('#clear').click();
  ok(q('#input-a').value === '' && q('#input-b').value === '', 'UI Clear: both panes emptied');
  ok(q('#st-added').textContent === '–' && q('#dl').getAttribute('href') === '#', 'UI Clear: stats reset and #dl href back to #');
  // Download after a fresh compare works (no hint, href stays set).
  q('#sample').click();
  q('#download').click();
  ok(q('#msg').textContent.includes('Downloaded') && q('#msg').className === 'msg ok', 'UI download after compare: success message shown');
  ok(q('#dl').getAttribute('href') !== '#', 'UI download after compare: #dl href still set');
  dom.window.close();
}

console.log(`\nLOGIC-TEXTDIFF TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
