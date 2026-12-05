// Logic + UI tests for the CSS Minifier (2026-12-05 daily tool, batch 15).
// Self-contained: pure logic is loaded from the real page script via node:vm
// (window.TD_cssMin), the DOM wiring is driven through a small stub DOM,
// and the page markup is checked statically. No server, no jsdom.
// Run: cd ~/workspace/tools-site && node tests/logic-cssmin.test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const html = fs.readFileSync(path.join(SITE, 'css-minifier', 'index.html'), 'utf8');

console.log('CSSMIN STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/css-minifier/">'), 'cssmin: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'cssmin: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'cssmin: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/css-minifier/">'), 'cssmin: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'cssmin: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'cssmin: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'cssmin: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'cssmin: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'cssmin: skip link present');
  ok(html.includes('id="theme-toggle"'), 'cssmin: theme toggle present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'cssmin: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'CSS Minifier' && app.url === 'https://toolsdaily.vercel.app/css-minifier/' && app.offers.price === '0', 'cssmin: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `cssmin: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'cssmin: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">Generators · No. 103</p>'), 'cssmin: eyebrow is Generators · No. 103');
  ok((html.match(/<h1/g) || []).length === 1, 'cssmin: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">CSS Minifier</h1>'), 'cssmin: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'cssmin: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'cssmin: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['css-gradient-generator', 'markdown-to-html-converter', 'json-formatter', 'regex-tester', 'slug-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'cssmin: More-tools nav links exactly its 5 related tools');
  ok(nav.indexOf('css-gradient-generator') < nav.indexOf('markdown-to-html-converter') && nav.indexOf('markdown-to-html-converter') < nav.indexOf('json-formatter') && nav.indexOf('json-formatter') < nav.indexOf('regex-tester') && nav.indexOf('regex-tester') < nav.indexOf('slug-generator'), 'cssmin: More-tools nav links are in the required order');
  ok(nav.includes('>CSS Gradient Generator<') && nav.includes('>Markdown to HTML Converter<') && nav.includes('>JSON Formatter<') && nav.includes('>Regex Tester<') && nav.includes('>Slug Generator<'), 'cssmin: More-tools nav uses the tools’ display names');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `cssmin: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('>Download .css<'), 'cssmin: download button is "Download .css"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="minified.css"'), 'cssmin: hidden #dl anchor starts at href="#" with download="minified.css"');
  const requiredIds = ['input', 'output', 'minify', 'sample', 'clear', 'copy', 'download', 'dl', 'msg', 'stats', 'st-orig', 'st-min', 'st-saved', 'st-pct'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `cssmin: element #${id} exists`);
  }
  ok(html.includes('<textarea id="output"') && html.includes('readonly'), 'cssmin: output textarea is readonly');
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

let copied = null;
let lastBlobParts = null;
class CapBlob { constructor(parts) { lastBlobParts = parts; } }
const sandbox = {
  window: {},
  document: { getElementById(id) { return els[id] || null; } },
  Blob: CapBlob,
  URL: { createObjectURL: () => 'blob:mock-url', revokeObjectURL: () => {} },
  TextEncoder,
  navigator: { clipboard: { writeText: async (t) => { copied = t; } } },
};
vm.createContext(sandbox);
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const toolCode = inlineScripts.find((s) => s.includes('TD_cssMin'));
ok(typeof toolCode === 'string' && toolCode.length > 0, 'cssmin: inline tool script found in page');
vm.runInContext(toolCode, sandbox);
const TD = sandbox.window.TD_cssMin;

console.log('CSSMIN CORE');
{
  ok(TD && typeof TD.minify === 'function', 'TD_cssMin exposed with minify function');
  ok(typeof TD.sample === 'string' && TD.sample.length > 0, 'TD_cssMin exposes a sample');

  // (1) Hand-verified: comment stripped, whitespace collapsed, hex NOT shortened.
  // Input bytes (all ASCII): "/* comment */" 13 + "\n" 1 + "body {" 6 + "\n" 1
  //   + "  margin: 0;" 12 + "\n" 1 + "  color: #ffffff;" 17 + "\n" 1 + "}" 1 = 53.
  // Output "body{margin:0;color:#ffffff}": 5 + 9 + 13 + 1 = 28.
  // Saved 25 bytes, 25/53 = 47.1698...% -> 47.2%.
  let r = TD.minify('/* comment */\nbody {\n  margin: 0;\n  color: #ffffff;\n}');
  ok(r.css === 'body{margin:0;color:#ffffff}', 'sample (1): comment + whitespace minified, #ffffff kept whole');
  ok(r.originalBytes === 53, `sample (1): original bytes = 53 (got ${r.originalBytes})`);
  ok(r.minifiedBytes === 28, `sample (1): minified bytes = 28 (got ${r.minifiedBytes})`);
  ok(r.savedBytes === 25, `sample (1): saved bytes = 25 (got ${r.savedBytes})`);
  ok(r.savedPct === 47.2, `sample (1): saved % = 47.2 (got ${r.savedPct})`);
  ok(r.commentsRemoved === 1, 'sample (1): 1 comment removed');

  // (2) Double space between selectors kept (descendant), spaces around : ; { dropped.
  r = TD.minify('a  b { color : red ; }');
  ok(r.css === 'a b{color:red}', 'sample (2): "a  b { color : red ; }" -> "a b{color:red}"');

  // (3) License comments are preserved verbatim.
  r = TD.minify('/*! License */\np{margin:0}');
  ok(r.css === '/*! License */p{margin:0}', 'sample (3): license comment preserved');
  ok(r.commentsRemoved === 0, 'sample (3): license comment does not count as removed');

  // (4) Comment-like text inside a string is never stripped.
  r = TD.minify('p::after{content:"/* not a comment */";color:red}');
  ok(r.css === 'p::after{content:"/* not a comment */";color:red}', 'sample (4): string content preserved verbatim');
  ok(r.commentsRemoved === 0, 'sample (4): no comment counted inside a string');

  // (5) calc() keeps the spaces its - operator needs.
  r = TD.minify('div{width:calc(100% - 20px);height:10px}');
  ok(r.css === 'div{width:calc(100% - 20px);height:10px}', 'sample (5): calc(100% - 20px) kept intact');
  r = TD.minify('div{width:calc(calc(100% - 10px) - 5px)}');
  ok(r.css === 'div{width:calc(calc(100% - 10px) - 5px)}', 'calc: nested calc keeps its spaces');

  // (6) Empty rules disappear.
  r = TD.minify('a{}b{color:blue}');
  ok(r.css === 'b{color:blue}', 'sample (6): empty rule a{} removed');
  r = TD.minify('@media x{}a{color:red}');
  ok(r.css === 'a{color:red}', 'empty rule: empty @media block removed too');
  r = TD.minify('a{color:red;&:hover{}}');
  ok(r.css === 'a{color:red}', 'empty rule: empty nested rule removed, outer rule kept');

  // (7) Media query: space kept after "and", spaces around : and { dropped.
  r = TD.minify('@media screen and (max-width: 600px){ p { display: none; } }');
  ok(r.css === '@media screen and (max-width:600px){p{display:none}}', 'sample (7): media query minified');
  r = TD.minify('@media only screen and (min-width: 100px) or (max-width: 200px){a{b:c}}');
  ok(r.css === '@media only screen and (min-width:100px) or (max-width:200px){a{b:c}}', 'media: only/and/or keywords keep their spaces');

  // (8) Stats are UTF-8 byte counts, not character counts.
  r = TD.minify('p::after{content:"café"}');
  ok(r.css === 'p::after{content:"café"}', 'stats: unicode string preserved');
  ok(r.originalBytes === Buffer.byteLength('p::after{content:"café"}', 'utf8'), 'stats: original bytes are UTF-8 bytes');
  ok(r.minifiedBytes === r.originalBytes && r.savedBytes === 0 && r.savedPct === 0, 'stats: already-minified input saves 0 bytes, 0%');

  // Empty / comment-only / whitespace-only inputs.
  r = TD.minify('');
  ok(r.css === '' && r.originalBytes === 0 && r.minifiedBytes === 0 && r.savedBytes === 0 && r.savedPct === 0 && r.commentsRemoved === 0, 'empty input: empty result, 0 bytes, not an error');
  r = TD.minify('/* just a comment */');
  ok(r.css === '' && r.commentsRemoved === 1 && r.savedPct === 100, 'comment-only input: empty css, 1 comment removed, 100% saved');
  r = TD.minify('   \n  \t ');
  ok(r.css === '' && r.commentsRemoved === 0, 'whitespace-only input: empty css');
  r = TD.minify(null);
  ok(r.css === '' && r.originalBytes === 0, 'null input: empty result, not an error');

  // Idempotence: minifying the output changes nothing.
  const samples = [
    '/* comment */\nbody {\n  margin: 0;\n  color: #ffffff;\n}',
    'a  b { color : red ; }',
    '/*! License */\np{margin:0}',
    'p::after{content:"/* not a comment */";color:red}',
    'div{width:calc(100% - 20px);height:10px}',
    'a{}b{color:blue}',
    '@media screen and (max-width: 600px){ p { display: none; } }',
    'div p .a .b{margin:0 .5em !important}',
    '@keyframes x{0%{opacity:0}100%{opacity:1}}',
  ];
  for (const s of samples) {
    const once = TD.minify(s);
    const twice = TD.minify(once.css);
    ok(twice.css === once.css, `idempotence: minify(minify(x)) === minify(x) for ${JSON.stringify(s.slice(0, 30))}`);
  }

  // More hand-verified behaviour.
  r = TD.minify('a{background:url(images/bg.png)}');
  ok(r.css === 'a{background:url(images/bg.png)}', 'url: bare url(...) preserved verbatim');
  r = TD.minify("a{background:url('a)b.png')}");
  ok(r.css === "a{background:url('a)b.png')}", 'url: quoted url with ) inside preserved');
  r = TD.minify('a{background:url( images/bg.png )}');
  ok(r.css === 'a{background:url( images/bg.png )}', 'url: spaces inside bare url() preserved verbatim');
  r = TD.minify('p{margin:0 !important}');
  ok(r.css === 'p{margin:0!important}', '!important: space before ! removed');
  r = TD.minify('div p{color:red}');
  ok(r.css === 'div p{color:red}', 'selector: descendant space kept');
  r = TD.minify('.a .b{color:red}');
  ok(r.css === '.a .b{color:red}', 'selector: class descendant space kept');
  r = TD.minify('a > b + c ~ d{color:red}');
  ok(r.css === 'a>b+c~d{color:red}', 'selector: combinators > + ~ lose their spaces');
  r = TD.minify('p:not(.a){color:red}');
  ok(r.css === 'p:not(.a){color:red}', 'selector: :not( keeps no space before (');
  r = TD.minify('a{color:rgb(255, 0, 0)}');
  ok(r.css === 'a{color:rgb(255,0,0)}', 'function: rgb( keeps no space before (');
  r = TD.minify('p{margin:0 .5em}');
  ok(r.css === 'p{margin:0 .5em}', 'value: space before .5em kept (0.5em would mean something else)');
  r = TD.minify('p{width:var(--gap, 10px)}');
  ok(r.css === 'p{width:var(--gap,10px)}', 'var: space after comma removed');
  r = TD.minify('p{content:"a\\"b"}');
  ok(r.css === 'p{content:"a\\"b"}', 'string: escaped quote inside string preserved');
  r = TD.minify('a{\r\ncolor:red;\r\n}');
  ok(r.css === 'a{color:red}', 'line endings: CRLF normalised');
  r = TD.minify('@charset "utf-8";a{color:red}');
  ok(r.css === '@charset "utf-8";a{color:red}', 'at-rule: space after @charset kept before its string');
  r = TD.minify('@font-face{font-family:X;src:url(y.woff2)}');
  ok(r.css === '@font-face{font-family:X;src:url(y.woff2)}', 'at-rule: @font-face with url() kept');
  r = TD.minify('a/*x*/b{color:red}');
  ok(r.css === 'a b{color:red}', 'comment: a comment between two idents leaves a space (never merges tokens)');
  r = TD.minify('p{margin:0/*x*/auto}');
  ok(r.css === 'p{margin:0 auto}', 'comment: a comment between two values leaves a space');
  r = TD.minify('a{b:c} /* multi\nline */ d{e:f}');
  ok(r.css === 'a{b:c}d{e:f}' && r.commentsRemoved === 1, 'comment: multi-line comment stripped, rules joined');
  r = TD.minify('/* unterminated');
  ok(r.css === '' && r.commentsRemoved === 1, 'comment: unterminated comment stripped to end of input');
}

console.log('CSSMIN UI');
{
  const setVal = (id, v) => { els[id].value = v; };

  // Download before any minify: hint, no download.
  ok(els.dl.getAttribute('href') === null || els.dl.getAttribute('href') === '#', 'UI: #dl href is unset/# before a run');
  els.download.click();
  ok(els.msg.textContent === 'Nothing to download yet — minify some CSS first.', 'UI download with no output: hint shown');
  ok(els.msg.className === 'msg err', 'UI download with no output: hint uses the error style');
  ok(els.dl.getAttribute('href') === null || els.dl.getAttribute('href') === '#', 'UI download with no output: #dl href stays unset/#');

  // Copy before any minify: hint, copies nothing.
  copied = null;
  els.copy.click();
  await sleep(20);
  ok(copied === null && els.msg.textContent === 'Nothing to copy yet — minify some CSS first.', 'UI copy with no output: copies nothing and shows a hint');

  // Minify the sample through the UI.
  setVal('input', TD.sample);
  els.minify.click();
  ok(els.output.value === 'body{margin:0;color:#ffffff}', 'UI minify: sample output matches the hand-verified result');
  ok(els['st-orig'].textContent === '53 B', 'UI minify: original size shows 53 B');
  ok(els['st-min'].textContent === '28 B', 'UI minify: minified size shows 28 B');
  ok(els['st-saved'].textContent === '25 B', 'UI minify: bytes saved shows 25 B');
  ok(els['st-pct'].textContent === '47.2%', 'UI minify: saved % shows 47.2%');
  ok(!els.stats.classList.contains('hidden'), 'UI minify: stats become visible after minifying');
  ok(els.msg.textContent === 'Minified — saved 25 bytes (47.2%).', 'UI minify: success message with counts');
  ok(els.msg.className === 'msg ok', 'UI minify: success message uses the ok style');
  ok(els.dl.getAttribute('href') === 'blob:mock-url', 'UI minify: hidden #dl href is a blob URL once minified');
  ok(els.dl.getAttribute('download') === 'minified.css', 'UI minify: #dl download filename is minified.css');
  ok(lastBlobParts && lastBlobParts[0] === 'body{margin:0;color:#ffffff}', 'UI minify: downloaded blob holds the minified CSS');

  // Copy the minified output.
  copied = null;
  els.copy.click();
  await sleep(20);
  ok(copied === 'body{margin:0;color:#ffffff}', 'UI copy: clipboard gets the exact minified CSS');
  ok(els.msg.textContent === 'CSS copied to clipboard.' && els.msg.className === 'msg ok', 'UI copy: success message shown');

  // Download with content: success message.
  els.download.click();
  ok(els.msg.textContent === 'Downloaded minified.css.' && els.msg.className === 'msg ok', 'UI download with content: success message shown');

  // Load sample fills the demo and minifies it.
  setVal('input', '');
  els.sample.click();
  ok(els.input.value === TD.sample, 'UI Sample button: fills the demo CSS');
  ok(els.output.value === 'body{margin:0;color:#ffffff}', 'UI Sample button: minifies the demo');
  ok(els.msg.textContent === 'Sample CSS loaded.' && els.msg.className === 'msg ok', 'UI Sample button: loaded message shown');

  // Comment-only input: empty output, download stays unarmed.
  setVal('input', '/* just a comment */');
  els.minify.click();
  ok(els.output.value === '', 'UI comment-only: output is empty');
  ok(els['st-min'].textContent === '0 B' && els['st-pct'].textContent === '100%', 'UI comment-only: stats show 0 B minified, 100% saved');
  ok(els.dl.getAttribute('href') === '#', 'UI comment-only: #dl href stays # (nothing to download)');
  els.download.click();
  ok(els.msg.textContent === 'Nothing to download yet — minify some CSS first.', 'UI comment-only: download still shows the hint');

  // Empty input: error, outputs cleared.
  setVal('input', '');
  els.minify.click();
  ok(els.msg.textContent === 'Paste some CSS first.' && els.msg.className === 'msg err', 'UI empty input: error message shown');
  ok(els.output.value === '' && els.stats.classList.contains('hidden'), 'UI empty input: output cleared and stats hidden');
  ok(els.dl.getAttribute('href') === '#', 'UI empty input: download disarmed');

  // Clear resets everything.
  setVal('input', TD.sample);
  els.minify.click();
  ok(els.output.value === 'body{margin:0;color:#ffffff}', 'UI Clear setup: minified first');
  els.clear.click();
  ok(els.input.value === '' && els.output.value === '', 'UI Clear: input and output emptied');
  ok(els.stats.classList.contains('hidden') && els['st-orig'].textContent === '–', 'UI Clear: stats hidden and reset to dashes');
  ok(els.dl.getAttribute('href') === '#', 'UI Clear: download disarmed');
  ok(els.msg.textContent === '', 'UI Clear: message cleared');
}

console.log(`\nLOGIC-CSSMIN TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
