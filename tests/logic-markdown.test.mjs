// Logic + UI tests for the Markdown to HTML Converter (2026-11-30 daily tool).
// Drives the real page code through jsdom; core function is window.TD_markdown.markdownToHtml.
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

const SAMPLE_EXPECTED = [
  '<h1>Markdown to HTML</h1>',
  '<p>Type <strong>bold</strong>, <em>italic</em>, or <strong><em>both</em></strong> — and <code>inline code</code>.</p>',
  '<h2>Lists</h2>',
  '<ul><li>First item</li><li>Second item</li></ul>',
  '<ol><li>Step one</li><li>Step two</li></ol>',
  '<blockquote><p>A wise quote goes here.</p></blockquote>',
  '<p><a href="https://toolsdaily.vercel.app/">Visit ToolsDaily</a></p>',
  '<hr>',
  '<pre><code>const hello = 42;</code></pre>',
].join('\n');

console.log('MD STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'markdown-to-html-converter', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Converters · No. 76</p>'), 'md: eyebrow is Converters · No. 76');
  ok(html.includes('<h1 class="rise rise-1">Markdown to HTML Converter</h1>'), 'md: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'md: exactly one H1');
  ok(html.includes('<title>Markdown to HTML Converter — Free Markdown to HTML Converter — ToolsDaily</title>'), 'md: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/markdown-to-html-converter/">'), 'md: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/markdown-to-html-converter/">'), 'md: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'md: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'md: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'md: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'md: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'md: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'md: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'md: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'md: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Markdown to HTML Converter' && app.url === 'https://toolsdaily.vercel.app/markdown-to-html-converter/' && app.offers.price === '0', 'md: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4 && JSON.stringify(visible) === JSON.stringify(schema), `md: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['text-case-converter', 'word-counter', 'lorem-ipsum-generator', 'fancy-text-generator', 'json-formatter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'md: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'md: More-tools nav links the 5 related tools');
  ok(nav.indexOf('text-case-converter') < nav.indexOf('word-counter') && nav.indexOf('word-counter') < nav.indexOf('lorem-ipsum-generator') && nav.indexOf('lorem-ipsum-generator') < nav.indexOf('fancy-text-generator') && nav.indexOf('fancy-text-generator') < nav.indexOf('json-formatter'), 'md: More-tools nav links are in the required order');
  ok(nav.includes('>Text Case Converter<') && nav.includes('>Word Counter<') && nav.includes('>Lorem Ipsum Generator<') && nav.includes('>Fancy Text Generator<') && nav.includes('>JSON Formatter<'), 'md: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'md: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'md: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `md: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('>Download .html<'), 'md: download button is "Download .html"');
  ok(html.includes('id="dl"') && html.includes('href="#"'), 'md: hidden #dl anchor starts at href="#"');
  ok(html.includes('never sent anywhere'), 'md: privacy note present');
  ok(html.includes('escaped before conversion'), 'md: page states input HTML is escaped');
  for (const id of ['#input', '#sample', '#copy', '#clear', '#download', '#dl', '#preview', '#html-out', '#msg']) {
    ok(html.includes(`id="${id.slice(1)}"`), `md: element ${id} present`);
  }
}

console.log('MD CORE');
{
  const { dom, jsErrors } = await loadPage('markdown-to-html-converter/');
  const w = dom.window, TD = w.TD_markdown;
  ok(jsErrors === 0, `md: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.markdownToHtml === 'function', 'TD_markdown exposed with markdownToHtml');
  const md = TD.markdownToHtml;
  ok(md('# Hello World') === '<h1>Hello World</h1>', 'md h1: "# Hello World"');
  ok(md('## Sub Heading') === '<h2>Sub Heading</h2>', 'md h2: "## Sub Heading"');
  ok(md('### Three') === '<h3>Three</h3>', 'md h3: "### Three"');
  ok(md('###### Deep') === '<h6>Deep</h6>', 'md h6: "###### Deep"');
  ok(md('**bold text**') === '<p><strong>bold text</strong></p>', 'md bold: "**bold text**"');
  ok(md('*italic text*') === '<p><em>italic text</em></p>', 'md italic: "*italic text*"');
  ok(md('***both***') === '<p><strong><em>both</em></strong></p>', 'md bold+italic: "***both***"');
  ok(md('Use `code` here') === '<p>Use <code>code</code> here</p>', 'md inline code: "Use `code` here"');
  ok(md('```\nconst x = 1;\n```') === '<pre><code>const x = 1;</code></pre>', 'md code fence');
  ok(md('```js\nlet a = 1;\n```') === '<pre><code>let a = 1;</code></pre>', 'md code fence with language tag');
  ok(md('[ToolsDaily](https://toolsdaily.vercel.app/)') === '<p><a href="https://toolsdaily.vercel.app/">ToolsDaily</a></p>', 'md link with href');
  ok(md('- one\n- two\n- three') === '<ul><li>one</li><li>two</li><li>three</li></ul>', 'md ul with "- " markers');
  ok(md('* a\n* b') === '<ul><li>a</li><li>b</li></ul>', 'md ul with "* " markers');
  ok(md('1. first\n2. second') === '<ol><li>first</li><li>second</li></ol>', 'md ol');
  ok(md('> Stay hungry.') === '<blockquote><p>Stay hungry.</p></blockquote>', 'md blockquote');
  ok(md('> line one\n> line two') === '<blockquote><p>line one line two</p></blockquote>', 'md blockquote joins lines');
  ok(md('Before\n\n---\n\nAfter') === '<p>Before</p>\n<hr>\n<p>After</p>', 'md hr between paragraphs');
  ok(md('First paragraph.\n\nSecond paragraph.') === '<p>First paragraph.</p>\n<p>Second paragraph.</p>', 'md two paragraphs');
  ok(md('line one\nline two') === '<p>line one line two</p>', 'md soft line break joins paragraph lines');
  ok(md('<script>alert(1)</script>') === '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>', 'md escape: script tag is escaped in output');
  ok(!md('<script>alert(1)</script>').includes('<script>'), 'md escape: no live <script> tag in output');
  ok(md('Fish & Chips') === '<p>Fish &amp; Chips</p>', 'md escape: ampersand is escaped');
  ok(md('') === '', 'md empty input → empty output');
  ok(md('   \n  ') === '', 'md whitespace-only input → empty output');
  ok(md(null) === '', 'md null input → empty output');
  ok(md('[click](javascript:alert(1))') === '<p><a href="#">click</a></p>', 'md link: javascript: URL is neutralised to #');
  ok(md('`**not bold**`') === '<p><code>**not bold**</code></p>', 'md code span protects formatting inside it');
  ok(md('# Hello **World**') === '<h1>Hello <strong>World</strong></h1>', 'md heading with bold inline');
  ok(md('# Hi\r\n\r\nBye') === '<h1>Hi</h1>\n<p>Bye</p>', 'md CRLF line endings handled');
  ok(md('**oops') === '<p>**oops</p>', 'md unclosed bold stays literal');
  ok(md(TD.sample) === SAMPLE_EXPECTED, 'md mixed sample: full demo converts to the exact expected HTML');
  dom.window.close();
}

console.log('MD UI');
{
  const { dom, jsErrors } = await loadPage('markdown-to-html-converter/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  ok(jsErrors === 0, `md UI: zero JS errors on load (${jsErrors})`);
  const dlBtn = q('#download');
  ok(dlBtn && w.getComputedStyle(dlBtn).display !== 'none' && w.getComputedStyle(dlBtn).visibility !== 'hidden', 'UI download button visible from page load');
  ok(q('#dl').getAttribute('href') === '#', 'UI download: #dl href is "#" before a run');
  // Type the sample: preview renders, raw HTML matches, download arms.
  setVal(w, '#input', w.TD_markdown.sample);
  ok(q('#preview').querySelector('h1') && q('#preview').querySelector('h1').textContent === 'Markdown to HTML', 'UI live: preview renders the h1');
  ok(q('#preview').querySelector('a') && q('#preview').querySelector('a').getAttribute('href') === 'https://toolsdaily.vercel.app/', 'UI live: preview link has the right href');
  ok(q('#html-out').textContent === SAMPLE_EXPECTED, 'UI live: raw HTML output matches the exact expected HTML');
  ok(q('#dl').getAttribute('href') !== '#', 'UI live: hidden #dl href is set once Markdown is entered');
  ok(q('#dl').getAttribute('download') === 'markdown-to-html.html', 'UI live: #dl download filename is markdown-to-html.html');
  // Copy button with a stubbed clipboard.
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  q('#copy').click();
  await sleep(80);
  ok(copied === SAMPLE_EXPECTED, 'UI copy: clipboard gets the exact converted HTML');
  ok(q('#msg').textContent === 'HTML copied to clipboard.' && q('#msg').className === 'msg ok', 'UI copy: success message shown');
  // Download with content: success message.
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded markdown-to-html.html.' && q('#msg').className === 'msg ok', 'UI download with content: success message shown');
  // Sample button fills the demo and renders it.
  setVal(w, '#input', '');
  q('#sample').click();
  ok(q('#input').value === w.TD_markdown.sample, 'UI Sample button: fills the demo Markdown');
  ok(q('#preview').querySelector('h1') && q('#preview').querySelector('h1').textContent === 'Markdown to HTML', 'UI Sample button: preview renders the demo');
  // Script in input is escaped in the preview, never a live tag.
  setVal(w, '#input', '<script>alert(1)</script>');
  ok(!q('#preview').querySelector('script'), 'UI escape: no live script element in the preview');
  ok(q('#preview').textContent.includes('<script>alert(1)</script>'), 'UI escape: preview shows the script tag as text');
  ok(q('#html-out').textContent === '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>', 'UI escape: raw HTML output shows the escaped tag');
  // Clear resets everything.
  q('#clear').click();
  ok(q('#input').value === '' && q('#html-out').textContent.includes('will appear here') && q('#dl').getAttribute('href') === '#', 'UI Clear: input, outputs and download reset');
  // Download with nothing entered: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Nothing to download yet'), 'UI download with no input: hint shown instead of downloading');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no input: #dl href stays #');
  // Copy with nothing entered copies nothing and shows a hint.
  copied = null;
  q('#copy').click();
  await sleep(80);
  ok(copied === null && q('#msg').textContent.length > 0, 'UI copy with no input: copies nothing and shows a hint');
  dom.window.close();
}

console.log(`\nLOGIC-MARKDOWN TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
