// Logic + UI tests for the CSS Gradient Generator (daily tool).
// Drives the real page code through jsdom; core functions are window.TD_gradient.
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
    // jsdom has no URL.createObjectURL: supply the missing browser API so
    // the page takes its real blob-download path (as in a browser) instead
    // of its data-URI fallback. Blobs are kept on __tdBlobs for content checks.
    beforeParse(window) {
      window.__tdBlobs = {};
      let n = 0;
      window.URL.createObjectURL = (blob) => {
        const id = 'blob:td-test/' + (++n);
        window.__tdBlobs[id] = blob;
        return id;
      };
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

const DEFAULT_CSS = 'background: linear-gradient(90deg, #FF6B6B 0%, #6BCB77 100%);';

console.log('GRADIENT STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'css-gradient-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Generators · No. 83</p>'), 'gradient: eyebrow is Generators · No. 83');
  ok(html.includes('<h1 class="rise rise-1">CSS Gradient Generator</h1>'), 'gradient: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'gradient: exactly one H1');
  ok(html.includes('<title>CSS Gradient Generator — Free CSS Gradient Generator — ToolsDaily</title>'), 'gradient: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Design beautiful CSS gradients — linear or radial, with custom color stops and angle — and copy the code or download a ready-to-use .css file.">'), 'gradient: meta description is verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/css-gradient-generator/">'), 'gradient: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/css-gradient-generator/">'), 'gradient: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'gradient: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'gradient: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'gradient: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'gradient: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'gradient: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'gradient: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'gradient: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'gradient: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'CSS Gradient Generator' && app.url === 'https://toolsdaily.vercel.app/css-gradient-generator/' && app.offers.price === '0', 'gradient: WebApplication schema fields correct');
    ok(app && app.description === 'Design beautiful CSS gradients — linear or radial, with custom color stops and angle — and copy the code or download a ready-to-use .css file.', 'gradient: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `gradient: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['color-converter', 'fancy-text-generator', 'image-compressor', 'random-number-generator', 'username-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'gradient: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'gradient: More-tools nav links the 5 related tools');
  ok(nav.indexOf('color-converter') < nav.indexOf('fancy-text-generator') && nav.indexOf('fancy-text-generator') < nav.indexOf('image-compressor') && nav.indexOf('image-compressor') < nav.indexOf('random-number-generator') && nav.indexOf('random-number-generator') < nav.indexOf('username-generator'), 'gradient: More-tools nav links are in the required order');
  ok(nav.includes('>Color Converter<') && nav.includes('>Fancy Text Generator<') && nav.includes('>Image Compressor<') && nav.includes('>Random Number Generator<') && nav.includes('>Username Generator<'), 'gradient: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'gradient: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'gradient: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `gradient: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download .css'), 'gradient: download button is "Download .css"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="gradient.css"'), 'gradient: hidden #dl anchor starts at href="#" with download="gradient.css"');
  ok(html.includes('Your gradient is built locally in your browser and never sent anywhere.'), 'gradient: privacy note present');
  ok(html.includes('CSS preview:'), 'gradient: CSS preview note present');
  for (const id of ['type', 'angle', 'angle-num', 'stops', 'add-stop', 'remove-stop', 'preview', 'css-out', 'copy', 'download', 'dl', 'msg']) {
    ok(html.includes(`id="${id}"`), `gradient: element #${id} present`);
  }
  for (const a of ['90', '180', '45', '135']) {
    ok(html.includes(`data-angle="${a}"`), `gradient: preset direction button ${a} present`);
  }
  ok(html.includes('>To right<') && html.includes('>To bottom<'), 'gradient: preset direction labels present');
  // The 5 related tool pages exist on the site.
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `gradient: related tool page ${s}/ exists`);
  }
  // Homepage still has its current card count (the coordinator bumps it later).
  // One .card-no element per tool card on the homepage.
  const homeHtml = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok((homeHtml.match(/class="card-no"/g) || []).length === 103, 'gradient: homepage has exactly 103 tool cards (current count)');
}

console.log('GRADIENT CORE');
{
  const { dom, jsErrors } = await loadPage('css-gradient-generator/');
  const w = dom.window, TD = w.TD_gradient;
  ok(jsErrors === 0, `gradient: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.buildGradient === 'function' && typeof TD.sortStops === 'function' && typeof TD.validateHex === 'function' && typeof TD.defaultStops === 'function', 'TD_gradient exposed with buildGradient, sortStops, validateHex and defaultStops');
  // Exact linear CSS for the spec example.
  ok(TD.buildGradient({ type: 'linear', angle: 90, stops: [{ color: '#FF6B6B', position: 0 }, { color: '#FFD93D', position: 50 }, { color: '#6BCB77', position: 100 }] }) === 'background: linear-gradient(90deg, #FF6B6B 0%, #FFD93D 50%, #6BCB77 100%);', 'buildGradient linear 90deg: exact CSS string');
  // Radial variant.
  ok(TD.buildGradient({ type: 'radial', angle: 90, stops: [{ color: '#FF6B6B', position: 0 }, { color: '#FFD93D', position: 50 }, { color: '#6BCB77', position: 100 }] }) === 'background: radial-gradient(circle, #FF6B6B 0%, #FFD93D 50%, #6BCB77 100%);', 'buildGradient radial: exact CSS string');
  // Unsorted stops are sorted by position.
  ok(TD.buildGradient({ type: 'linear', angle: 45, stops: [{ color: '#6BCB77', position: 100 }, { color: '#FF6B6B', position: 0 }, { color: '#FFD93D', position: 50 }] }) === 'background: linear-gradient(45deg, #FF6B6B 0%, #FFD93D 50%, #6BCB77 100%);', 'buildGradient: unsorted stops are sorted by position');
  // Duplicate positions keep input order (stable sort).
  ok(TD.buildGradient({ type: 'linear', angle: 90, stops: [{ color: '#111111', position: 50 }, { color: '#222222', position: 50 }, { color: '#333333', position: 0 }] }) === 'background: linear-gradient(90deg, #333333 0%, #111111 50%, #222222 50%);', 'buildGradient: duplicate positions keep input order');
  const sorted = TD.sortStops([{ color: '#B', position: 80 }, { color: '#A', position: 10 }]);
  ok(sorted[0].position === 10 && sorted[1].position === 80, 'sortStops: sorts by position ascending');
  // validateHex.
  ok(TD.validateHex('#fff') && TD.validateHex('#FF6B6B') && TD.validateHex('#abc123'), 'validateHex accepts #fff, #FF6B6B and #abc123');
  ok(!TD.validateHex('red') && !TD.validateHex('#GGGGGG') && !TD.validateHex('') && !TD.validateHex('#12') && !TD.validateHex(null), 'validateHex rejects red, #GGGGGG, empty string, #12 and null');
  // Angle 0 and 360 are both valid.
  ok(TD.buildGradient({ type: 'linear', angle: 0, stops: [{ color: '#FF6B6B', position: 0 }, { color: '#6BCB77', position: 100 }] }) === 'background: linear-gradient(0deg, #FF6B6B 0%, #6BCB77 100%);', 'buildGradient: angle 0 is valid');
  ok(TD.buildGradient({ type: 'linear', angle: 360, stops: [{ color: '#FF6B6B', position: 0 }, { color: '#6BCB77', position: 100 }] }) === 'background: linear-gradient(360deg, #FF6B6B 0%, #6BCB77 100%);', 'buildGradient: angle 360 is valid');
  // Defaults: 2 stops, the page default.
  const defs = TD.defaultStops();
  ok(Array.isArray(defs) && defs.length === 2 && defs[0].color === '#FF6B6B' && defs[0].position === 0 && defs[1].color === '#6BCB77' && defs[1].position === 100, 'defaultStops: 2 default stops (#FF6B6B 0%, #6BCB77 100%)');
  // Downloadable file content wraps the CSS in a ready-to-use class.
  ok(TD.buildCssFile(DEFAULT_CSS) === '.my-gradient {\n  ' + DEFAULT_CSS + '\n}\n', 'buildCssFile: wraps the CSS in a .my-gradient class');
  dom.window.close();
}

console.log('GRADIENT UI');
{
  const { dom } = await loadPage('css-gradient-generator/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; the file is ready for the default gradient.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#css-out').textContent === DEFAULT_CSS, 'UI load: code block shows the default gradient CSS');
  ok(q('#preview').style.background.includes('linear-gradient'), 'UI load: preview background contains linear-gradient');
  ok(q('#preview').style.background.includes('90deg'), 'UI load: preview background uses the default 90deg angle');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI load: hidden #dl href is a blob: URL on load');
  ok(q('#dl').getAttribute('download') === 'gradient.css', 'UI load: #dl download filename is gradient.css');
  // The blob content holds the current gradient CSS.
  const blobText = await w.__tdBlobs[q('#dl').getAttribute('href')].text();
  ok(blobText.includes(DEFAULT_CSS) && blobText.includes('.my-gradient'), 'UI load: blob content contains the current gradient CSS inside .my-gradient');
  // Changing the angle updates the code block and the preview.
  setVal(w, '#angle-num', '45');
  ok(q('#css-out').textContent === 'background: linear-gradient(45deg, #FF6B6B 0%, #6BCB77 100%);', 'UI angle number: code block updates to 45deg');
  ok(q('#preview').style.background.includes('45deg'), 'UI angle number: preview background updates to 45deg');
  ok(q('#angle').value === '45', 'UI angle number: slider follows the number input');
  setVal(w, '#angle', '135');
  ok(q('#css-out').textContent.includes('135deg') && q('#preview').style.background.includes('135deg'), 'UI angle slider: code block and preview update to 135deg');
  // Preset direction button sets the angle.
  q('[data-angle="180"]').click();
  ok(q('#css-out').textContent.includes('180deg') && q('#angle-num').value === '180', 'UI preset: "To bottom" sets the angle to 180deg');
  // Switching to radial changes the CSS shape.
  setVal(w, '#type', 'radial');
  ok(q('#css-out').textContent.startsWith('background: radial-gradient(circle,'), 'UI type: radial switches the code to radial-gradient');
  ok(q('#preview').style.background.includes('radial-gradient'), 'UI type: radial switches the preview to radial-gradient');
  setVal(w, '#type', 'linear');
  ok(q('#css-out').textContent.includes('linear-gradient(180deg,'), 'UI type: back to linear keeps the 180deg angle');
  // Adding a stop adds a third color to the CSS.
  const before = q('#css-out').textContent;
  ok((before.match(/%/g) || []).length === 2, 'UI add stop: 2 stops before adding');
  q('#add-stop').click();
  ok((q('#css-out').textContent.match(/%/g) || []).length === 3, 'UI add stop: 3 stops after adding');
  ok(q('#css-out').textContent.includes('#FFD93D'), 'UI add stop: the new stop color #FFD93D appears in the CSS');
  ok(q('#msg').className === 'msg ok', 'UI add stop: success message shown');
  // Removing a stop goes back to 2 stops; never below 2.
  q('#remove-stop').click();
  ok((q('#css-out').textContent.match(/%/g) || []).length === 2, 'UI remove stop: back to 2 stops');
  q('#remove-stop').click();
  ok((q('#css-out').textContent.match(/%/g) || []).length === 2 && q('#msg').className === 'msg err', 'UI remove stop: cannot go below 2 stops');
  // Copy shows a success message.
  q('#copy').click();
  await sleep(50);
  ok(q('#msg').textContent === 'CSS copied to clipboard.' && q('#msg').className === 'msg ok', 'UI copy: success message shown with class "msg ok"');
  // Download after load: success message (file is ready from page load).
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded gradient.css.' && q('#msg').className === 'msg ok', 'UI download: success message shown');
  dom.window.close();
}

console.log(`\nLOGIC-GRADIENT TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
