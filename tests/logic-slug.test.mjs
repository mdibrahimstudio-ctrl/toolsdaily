// Logic + UI tests for the Slug Generator (2026-12-01 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_slug.
// Note: jsdom does not implement URL.createObjectURL, so the page is loaded
// with a beforeParse shim that supplies it; the page itself uses the real
// browser API when present and falls back to a data: URI otherwise.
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

async function loadPage(p, shimBlob = true) {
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
    beforeParse(window) {
      if (shimBlob) {
        let n = 0;
        window.URL.createObjectURL = () => 'blob:http://127.0.0.1:8800/fake-' + (++n);
        window.URL.revokeObjectURL = () => {};
      }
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

console.log('SLUG STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'slug-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Text Tools · No. 80</p>'), 'slug: eyebrow is Text Tools · No. 80');
  ok(html.includes('<h1 class="rise rise-1">Slug Generator</h1>'), 'slug: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'slug: exactly one H1');
  ok(html.includes('<title>Slug Generator — Free Slug Generator — ToolsDaily</title>'), 'slug: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Turn any title into a clean URL slug — with separator, lowercase and stop-word options, plus a bulk mode for many titles at once.">'), 'slug: meta description is the verbatim description');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/slug-generator/">'), 'slug: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/slug-generator/">'), 'slug: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'slug: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'slug: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'slug: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'slug: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'slug: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'slug: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'slug: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'slug: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Slug Generator' && app.url === 'https://toolsdaily.vercel.app/slug-generator/' && app.offers.price === '0', 'slug: WebApplication schema fields correct');
    ok(app && app.description === 'Turn any title into a clean URL slug — with separator, lowercase and stop-word options, plus a bulk mode for many titles at once.', 'slug: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `slug: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['word-counter', 'text-case-converter', 'url-encoder-decoder', 'lorem-ipsum-generator', 'remove-duplicate-lines'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'slug: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'slug: More-tools nav links the 5 related tools');
  ok(nav.indexOf('word-counter') < nav.indexOf('text-case-converter') && nav.indexOf('text-case-converter') < nav.indexOf('url-encoder-decoder') && nav.indexOf('url-encoder-decoder') < nav.indexOf('lorem-ipsum-generator') && nav.indexOf('lorem-ipsum-generator') < nav.indexOf('remove-duplicate-lines'), 'slug: More-tools nav links are in the required order');
  ok(nav.includes('>Word Counter<') && nav.includes('>Text Case Converter<') && nav.includes('>URL Encoder / Decoder<') && nav.includes('>Lorem Ipsum Generator<') && nav.includes('>Remove Duplicate Lines<'), 'slug: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'slug: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'slug: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `slug: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download .txt'), 'slug: download button is "Download .txt"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="slugs.txt"'), 'slug: hidden #dl anchor starts at href="#" with download="slugs.txt"');
  ok(html.includes('Your titles are converted locally in your browser and never sent anywhere.'), 'slug: privacy note present');
  for (const id of ['input', 'bulk', 'separator', 'lowercase', 'stopwords', 'maxlength', 'output', 'copy', 'clear', 'msg', 'download', 'dl', 'st-chars', 'st-removed', 'st-slugs']) {
    ok(html.includes(`id="${id}"`), `slug: element #${id} present`);
  }
  const home = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok((home.match(/class="tool-card[\s"]/g) || []).length === 103, 'home has exactly 103 tool cards (current count; coordinator bumps it later)');
}

console.log('SLUG CORE');
{
  const { dom, jsErrors } = await loadPage('slug-generator/');
  const w = dom.window, TD = w.TD_slug;
  ok(jsErrors === 0, `slug: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.slugify === 'function' && typeof TD.slugifyBulk === 'function', 'TD_slug exposed with slugify and slugifyBulk');
  ok(TD.slugify('Hello World!') === 'hello-world', 'slugify "Hello World!" -> "hello-world"');
  ok(TD.slugify('The Quick & Easy Guide to SEO', { removeStopWords: true }) === 'quick-easy-guide-seo', 'slugify stop-words on: "The Quick & Easy Guide to SEO" -> "quick-easy-guide-seo"');
  ok(TD.slugify('The Quick & Easy Guide to SEO') === 'the-quick-easy-guide-to-seo', 'slugify stop-words off (default): keeps "the" and "to"');
  ok(TD.slugify('Hello World!', { separator: '_' }) === 'hello_world', 'slugify separator "_": "Hello World!" -> "hello_world"');
  ok(TD.slugify('Hello World!', { lowercase: false }) === 'Hello-World', 'slugify lowercase off: keeps "Hello-World"');
  ok(TD.slugify('Café au lait') === 'cafe-au-lait', 'slugify "Café au lait" -> "cafe-au-lait"');
  ok(TD.slugify('  Multiple   spaces  ') === 'multiple-spaces', 'slugify collapses multiple spaces: "  Multiple   spaces  " -> "multiple-spaces"');
  ok(TD.slugify('Top 10 Tips') === 'top-10-tips', 'slugify keeps numbers: "Top 10 Tips" -> "top-10-tips"');
  ok(TD.slugify('') === '', 'slugify empty input -> ""');
  ok(TD.slugify(null) === '' && TD.slugify(undefined) === '', 'slugify null/undefined -> ""');
  ok(TD.slugify('naïve façade') === 'naive-facade', 'slugify transliterates diacritics: "naïve façade" -> "naive-facade"');
  ok(TD.slugify('Straße und Œuvre') === 'strasse-und-oeuvre', 'slugify manual map: "Straße und Œuvre" -> "strasse-und-oeuvre"');
  ok(TD.slugify('Hello World!', { maxLength: 5 }) === 'hello', 'slugify maxLength 5 truncates to "hello"');
  ok(TD.slugify('Hello World This Is A Long Title', { maxLength: 10 }) === 'hello-worl', 'slugify maxLength 10 truncates to "hello-worl"');
  ok(TD.slugify('Hello World', { maxLength: 6 }) === 'hello', 'slugify maxLength 6 truncates without a trailing separator: "hello"');
  ok(TD.slugify('Hello World This Is A Long Title', { maxLength: 0 }) === 'hello-world-this-is-a-long-title', 'slugify maxLength 0 means no limit');
  const long = TD.slugify('Word '.repeat(20));
  ok(long.length <= 60 && !long.endsWith('-'), `slugify default maxLength 60 truncates a long title (len ${long.length}, no trailing separator)`);
  const bulk = TD.slugifyBulk('Hello World!\n\nTop 10 Tips\nCafé au lait\n', {});
  ok(bulk.length === 3 && bulk[0] === 'hello-world' && bulk[1] === 'top-10-tips' && bulk[2] === 'cafe-au-lait', 'slugifyBulk: 3 lines in -> 3 slugs out, blank lines skipped');
  ok(TD.slugifyBulk('', {}).length === 0 && TD.slugifyBulk('\n\n', {}).length === 0, 'slugifyBulk empty/blank-only input -> []');
  ok(TD.slugifyBulk('The Quick Guide', { removeStopWords: true })[0] === 'quick-guide', 'slugifyBulk honours stop-word removal');
  ok(TD.countStopWords('The Quick & Easy Guide to SEO', { removeStopWords: true }) === 2, 'countStopWords: "The Quick & Easy Guide to SEO" loses 2 words (the, to)');
  ok(TD.countStopWords('The Quick Guide', {}) === 0, 'countStopWords is 0 when stop-word removal is off');
  ok(Array.isArray(TD.STOP_WORDS) && TD.STOP_WORDS.length === 14 && TD.STOP_WORDS.includes('the') && TD.STOP_WORDS.includes('from'), 'TD_slug.STOP_WORDS lists the 14 stop words');
  dom.window.close();
}

console.log('SLUG UI');
{
  const { dom } = await loadPage('slug-generator/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; nothing to download yet.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: hidden #dl href is # before any input');
  ok(q('#output').value === '', 'UI load: output starts empty');
  ok(q('#st-chars').textContent === '–', 'UI load: character stat starts as –');
  // Download with no slug: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Type a title first') && q('#msg').className === 'msg err', 'UI download with no slug: hint shown, no download');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no slug: #dl href stays #');
  // Copy with no slug: error, not ok.
  q('#copy').click();
  ok(q('#msg').className === 'msg err', 'UI copy with no slug: error message shown');
  // Type a title: live slug, stats and a blob: download href.
  setVal(w, '#input', 'Hello World!');
  ok(q('#output').value === 'hello-world', 'UI live: typing "Hello World!" updates the output to "hello-world"');
  ok(q('#st-chars').textContent === '11', 'UI live: character stat is 11 for "hello-world"');
  ok(q('#st-slugs').textContent === '1', 'UI live: slug stat is 1 in single mode');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI live: hidden #dl href is a blob: URL after input');
  ok(q('#dl').getAttribute('download') === 'slugs.txt', 'UI live: #dl download filename is slugs.txt');
  // Download after typing: success message.
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded slugs.txt.' && q('#msg').className === 'msg ok', 'UI download after input: success message shown');
  // Copy after typing: success message with class "msg ok".
  q('#copy').click();
  ok(q('#msg').textContent === 'Copied to clipboard.' && q('#msg').className === 'msg ok', 'UI copy after input: "msg ok" success message shown');
  // Stop words on: slug shortens, removed count shows.
  setChecked(w, '#stopwords', true);
  setVal(w, '#input', 'The Quick & Easy Guide to SEO');
  ok(q('#output').value === 'quick-easy-guide-seo', 'UI stop words: "The Quick & Easy Guide to SEO" -> "quick-easy-guide-seo"');
  ok(q('#st-removed').textContent === '2', 'UI stop words: 2 words removed');
  setChecked(w, '#stopwords', false);
  // Separator underscore.
  setVal(w, '#input', 'Hello World!');
  setVal(w, '#separator', '_');
  ok(q('#output').value === 'hello_world', 'UI separator: "_" gives "hello_world"');
  setVal(w, '#separator', '-');
  // Lowercase off.
  setChecked(w, '#lowercase', false);
  ok(q('#output').value === 'Hello-World', 'UI lowercase off: output keeps "Hello-World"');
  setChecked(w, '#lowercase', true);
  ok(q('#output').value === 'hello-world', 'UI lowercase back on: output is "hello-world" again');
  // Max length truncates without a trailing separator.
  setVal(w, '#maxlength', '6');
  ok(q('#output').value === 'hello', 'UI max length 6: "Hello World!" -> "hello"');
  setVal(w, '#maxlength', '60');
  // Bulk mode: one slug per line, blank lines skipped.
  setChecked(w, '#bulk', true);
  setVal(w, '#input', 'Hello World!\nTop 10 Tips\n\nCafé au lait');
  ok(q('#output').value === 'hello-world\ntop-10-tips\ncafe-au-lait', 'UI bulk: 3 titles -> 3 slugs, one per line, blank line skipped');
  ok(q('#st-slugs').textContent === '3', 'UI bulk: slug stat is 3');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI bulk: #dl href stays a blob: URL in bulk mode');
  setChecked(w, '#bulk', false);
  // Clear resets everything.
  setVal(w, '#input', 'Hello World!');
  q('#clear').click();
  ok(q('#input').value === '' && q('#output').value === '' && q('#dl').getAttribute('href') === '#', 'UI Clear: input, output and download reset');
  ok(q('#st-chars').textContent === '–' && q('#st-slugs').textContent === '–', 'UI Clear: stats reset');
  dom.window.close();
}

console.log('SLUG UI FALLBACK');
{
  // Without the createObjectURL shim (plain jsdom), the page falls back to
  // a data: URI download href instead of throwing.
  const { dom } = await loadPage('slug-generator/', false);
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  setVal(w, '#input', 'Hello World!');
  ok(q('#output').value === 'hello-world', 'UI fallback: output still updates without createObjectURL');
  ok(q('#dl').getAttribute('href').startsWith('data:text/plain'), 'UI fallback: #dl href is a data: URI when createObjectURL is missing');
  dom.window.close();
}

console.log(`\nLOGIC-SLUG TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
