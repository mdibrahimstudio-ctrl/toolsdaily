// Logic + UI tests for the Color Palette Generator (daily tool).
// Drives the real page code through jsdom; core functions are window.TD_palette.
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
    // External-resource failures and jsdom's unimplemented APIs are
    // environment limits, not page JS errors.
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    // jsdom has no URL.createObjectURL; stub it so the page's standard
    // blob-download path runs exactly as it does in a real browser.
    beforeParse(window) {
      window.URL.createObjectURL = function () { return 'blob:http://127.0.0.1:8800/' + Math.random().toString(36).slice(2); };
      window.URL.revokeObjectURL = function () {};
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
// Shortest signed distance between two hues, in degrees (0..180).
function hueDiff(a, b) { return Math.abs((((a - b) % 360) + 540) % 360 - 180); }
// Circular spread of a set of hues: smallest arc covering all of them.
function hueSpread(hues) {
  const s = hues.slice().sort((x, y) => x - y);
  let maxGap = 0;
  for (let i = 0; i < s.length; i++) {
    const next = s[(i + 1) % s.length] + (i === s.length - 1 ? 360 : 0);
    maxGap = Math.max(maxGap, next - s[i]);
  }
  return 360 - maxGap;
}

console.log('PALETTE STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'color-palette-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Generators · No. 82</p>'), 'palette: eyebrow is Generators · No. 82');
  ok(html.includes('<h1 class="rise rise-1">Color Palette Generator</h1>'), 'palette: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'palette: exactly one H1');
  ok(html.includes('<title>Color Palette Generator — Free Color Palette Generator — ToolsDaily</title>'), 'palette: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Generate beautiful harmonious color palettes in one click — lock the colors you love, copy HEX or RGB, and export the palette as text.">'), 'palette: meta description verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/color-palette-generator/">'), 'palette: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/color-palette-generator/">'), 'palette: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'palette: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'palette: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'palette: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'palette: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'palette: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'palette: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'palette: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'palette: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Color Palette Generator' && app.url === 'https://toolsdaily.vercel.app/color-palette-generator/' && app.offers.price === '0', 'palette: WebApplication schema fields correct');
    ok(app && app.description === 'Generate beautiful harmonious color palettes in one click — lock the colors you love, copy HEX or RGB, and export the palette as text.', 'palette: WebApplication description verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `palette: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['color-converter', 'fancy-text-generator', 'image-compressor', 'random-number-generator', 'username-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'palette: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'palette: More-tools nav links the 5 related tools');
  ok(related.every((s, i) => i === 0 || nav.indexOf(related[i - 1]) < nav.indexOf(s)), 'palette: More-tools nav links are in the required order');
  ok(nav.includes('>Color Converter<') && nav.includes('>Fancy Text Generator<') && nav.includes('>Image Compressor<') && nav.includes('>Random Number Generator<') && nav.includes('>Username Generator<'), 'palette: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'palette: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'palette: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `palette: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download .txt'), 'palette: download button is "Download .txt"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="color-palette.txt"'), 'palette: hidden #dl anchor starts at href="#" with download="color-palette.txt"');
  ok(html.includes('Your palette is generated locally in your browser and never sent anywhere.'), 'palette: privacy note present');
  for (const id of ['harmony', 'generate', 'reset', 'fmt-hex', 'fmt-rgb', 'download', 'dl', 'msg', 'palette']) {
    ok(html.includes(`id="${id}"`), `palette: element #${id} present`);
  }
  for (let i = 0; i < 5; i++) {
    ok(html.includes(`id="swatch-${i}"`) && html.includes(`id="code-${i}"`) && html.includes(`id="lock-${i}"`), `palette: swatch ${i} has swatch/code/lock elements`);
  }
  for (const mode of ['random', 'analogous', 'complementary', 'triadic', 'monochromatic']) {
    ok(html.includes(`value="${mode}"`), `palette: harmony mode ${mode} present`);
  }
  ok(html.includes('aria-pressed') && html.includes('>Lock<'), 'palette: lock buttons carry aria-pressed and a Lock label');
}

console.log('PALETTE CORE');
{
  const { dom, jsErrors } = await loadPage('color-palette-generator/');
  const w = dom.window, TD = w.TD_palette;
  ok(jsErrors === 0, `palette: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.hexToRgb === 'function' && typeof TD.rgbToHex === 'function' && typeof TD.hslToHex === 'function' && typeof TD.hexToHsl === 'function' && typeof TD.generatePalette === 'function' && typeof TD.exportText === 'function', 'TD_palette exposed with hexToRgb, rgbToHex, hslToHex, hexToHsl, generatePalette and exportText');
  // Conversion vectors.
  ok(JSON.stringify(TD.hexToRgb('#A3E635')) === JSON.stringify({ r: 163, g: 230, b: 53 }), 'hexToRgb("#A3E635") is {r:163, g:230, b:53}');
  ok(TD.rgbToHex(163, 230, 53) === '#A3E635', 'rgbToHex(163, 230, 53) is "#A3E635"');
  const rt = TD.hexToRgb('#3B82F6');
  ok(TD.rgbToHex(rt.r, rt.g, rt.b) === '#3B82F6', 'rgbToHex round-trips "#3B82F6"');
  ok(TD.hslToHex(0, 100, 50) === '#FF0000', 'hslToHex(0, 100, 50) is "#FF0000"');
  ok(TD.hslToHex(120, 100, 50) === '#00FF00', 'hslToHex(120, 100, 50) is "#00FF00"');
  ok(TD.hslToHex(240, 100, 50) === '#0000FF', 'hslToHex(240, 100, 50) is "#0000FF"');
  const hsl = TD.hexToHsl('#FF0000');
  ok(Math.abs(hsl.h) < 1 && Math.abs(hsl.s - 100) < 1 && Math.abs(hsl.l - 50) < 1, 'hexToHsl("#FF0000") is h≈0, s≈100, l≈50');
  // Determinism: same seed + mode reproduces the exact palette; another seed differs.
  const a1 = TD.generatePalette('random', 42);
  const a2 = TD.generatePalette('random', 42);
  const a3 = TD.generatePalette('random', 43);
  ok(JSON.stringify(a1) === JSON.stringify(a2), 'generatePalette determinism: same seed + mode gives identical palette');
  ok(JSON.stringify(a1) !== JSON.stringify(a3), 'generatePalette determinism: a different seed gives a different palette');
  ok(JSON.stringify(TD.generatePalette('triadic', 42)) === JSON.stringify(TD.generatePalette('triadic', 42)), 'generatePalette determinism: triadic mode is also reproducible');
  // Every palette has 5 valid uppercase HEX colors.
  for (const mode of ['random', 'analogous', 'complementary', 'triadic', 'monochromatic']) {
    const p = TD.generatePalette(mode, 99);
    ok(p.length === 5 && p.every((c) => /^#[0-9A-F]{6}$/.test(c)), `generatePalette ${mode}: 5 valid HEX colors`);
  }
  // Harmony hue relationships.
  const comp = TD.generatePalette('complementary', 7);
  const compBase = TD.hexToHsl(comp[0]).h;
  ok(hueDiff(TD.hexToHsl(comp[1]).h, compBase + 180) <= 3, `complementary: 2nd hue is base+180 (diff ${hueDiff(TD.hexToHsl(comp[1]).h, compBase + 180).toFixed(1)}°)`);
  const tri = TD.generatePalette('triadic', 7);
  const triBase = TD.hexToHsl(tri[0]).h;
  ok(hueDiff(TD.hexToHsl(tri[1]).h, triBase + 120) <= 3, `triadic: 2nd hue is base+120 (diff ${hueDiff(TD.hexToHsl(tri[1]).h, triBase + 120).toFixed(1)}°)`);
  ok(hueDiff(TD.hexToHsl(tri[2]).h, triBase + 240) <= 3, `triadic: 3rd hue is base+240 (diff ${hueDiff(TD.hexToHsl(tri[2]).h, triBase + 240).toFixed(1)}°)`);
  const mono = TD.generatePalette('monochromatic', 7);
  const monoHues = mono.map((c) => TD.hexToHsl(c).h);
  ok(hueSpread(monoHues) <= 3, `monochromatic: all hues equal (spread ${hueSpread(monoHues).toFixed(1)}°)`);
  const ana = TD.generatePalette('analogous', 7);
  const anaBase = TD.hexToHsl(ana[0]).h;
  ok(ana.every((c) => hueDiff(TD.hexToHsl(c).h, anaBase) <= 35), 'analogous: every hue within ±35° of the base hue');
  // Locked colors survive generation.
  const locked = TD.generatePalette('random', 7, [null, '#FF0000', null, null, '#00FF00']);
  ok(locked[1] === '#FF0000' && locked[4] === '#00FF00', 'generatePalette locked: positions 2 and 5 keep their locked colors');
  ok(locked[0] !== '#FF0000' && locked[2] !== '#00FF00' && /^#[0-9A-F]{6}$/.test(locked[0]) && /^#[0-9A-F]{6}$/.test(locked[2]), 'generatePalette locked: unlocked positions are still generated');
  const lockedLower = TD.generatePalette('random', 7, ['#a3e635', null, null, null, null]);
  ok(lockedLower[0] === '#A3E635', 'generatePalette locked: lowercase locked hex is normalized to uppercase');
  // Export text.
  const demo = ['#A3E635', '#FF0000', '#00FF00', '#0000FF', '#FFFFFF'];
  const hexOut = TD.exportText(demo, 'hex');
  const hexLines = hexOut.split('\n');
  ok(hexLines.length === 5, 'exportText HEX: exactly 5 lines');
  ok(hexLines[0] === '1. #A3E635 — RGB(163, 230, 53)', 'exportText HEX: line 1 is "1. #A3E635 — RGB(163, 230, 53)"');
  ok(hexLines[4] === '5. #FFFFFF — RGB(255, 255, 255)', 'exportText HEX: line 5 is "5. #FFFFFF — RGB(255, 255, 255)"');
  const rgbOut = TD.exportText(demo, 'rgb');
  const rgbLines = rgbOut.split('\n');
  ok(rgbLines.length === 5, 'exportText RGB: exactly 5 lines');
  ok(rgbLines[0] === '1. RGB(163, 230, 53) — #A3E635', 'exportText RGB: line 1 is "1. RGB(163, 230, 53) — #A3E635"');
  ok(rgbLines.every((l) => l.includes('RGB(')), 'exportText RGB: every line contains RGB(');
  dom.window.close();
}

console.log('PALETTE UI');
{
  const { dom } = await loadPage('color-palette-generator/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  const codes = () => [0, 1, 2, 3, 4].map((i) => q('#code-' + i).textContent);
  // Initial load: 5 swatches with valid HEX codes, download ready.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#palette').querySelectorAll('.swatch').length === 5, 'UI load: 5 swatches shown');
  ok(codes().every((c) => /^#[0-9A-F]{6}$/.test(c)), `UI load: all 5 swatches show valid HEX codes (${codes().join(' ')})`);
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI load: hidden #dl href is a blob: URL for the initial palette');
  ok(q('#dl').getAttribute('download') === 'color-palette.txt', 'UI load: #dl download filename is color-palette.txt');
  // Download after load: success message.
  q('#download').click();
  ok(q('#msg').textContent === 'Downloaded color-palette.txt.' && q('#msg').className === 'msg ok', 'UI download after load: success message shown');
  // Generate changes at least one unlocked color.
  const before = codes();
  q('#generate').click();
  const after = codes();
  ok(after.some((c, i) => c !== before[i]), 'UI Generate: at least one unlocked color changes');
  ok(q('#msg').className === 'msg ok', 'UI Generate: success message shown');
  // Lock color 1, then generate twice: color 1 never changes.
  q('#lock-0').click();
  ok(q('#lock-0').getAttribute('aria-pressed') === 'true', 'UI lock: aria-pressed becomes true after locking color 1');
  const lockedHex = q('#code-0').textContent;
  q('#generate').click();
  q('#generate').click();
  ok(q('#code-0').textContent === lockedHex, `UI lock: locked color 1 keeps ${lockedHex} across two generates`);
  // Copy format toggle switches the swatch labels to RGB and back.
  q('#fmt-rgb').click();
  ok(codes().every((c) => /^RGB\(\d+, \d+, \d+\)$/.test(c)), `UI format: RGB toggle shows RGB values (${codes()[0]})`);
  ok(q('#fmt-rgb').getAttribute('aria-pressed') === 'true' && q('#fmt-hex').getAttribute('aria-pressed') === 'false', 'UI format: RGB toggle aria-pressed state is correct');
  q('#fmt-hex').click();
  ok(codes().every((c) => /^#[0-9A-F]{6}$/.test(c)), 'UI format: HEX toggle restores HEX values');
  // Clicking a swatch copies it and shows a success message.
  q('#swatch-0').click();
  ok(q('#msg').textContent.includes('Copied ' + q('#code-0').textContent) && q('#msg').className === 'msg ok', 'UI copy: clicking a swatch shows "msg ok" with the copied color');
  // Harmony select switches mode and Generate still works.
  const sel = q('#harmony');
  sel.value = 'monochromatic';
  sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  q('#lock-0').click(); // unlock color 1 again
  q('#generate').click();
  ok(codes().every((c) => /^#[0-9A-F]{6}$/.test(c)), 'UI harmony: monochromatic generate still shows 5 valid HEX codes');
  // Reset restores #dl to '#', and download then shows a hint with no download.
  q('#reset').click();
  ok(q('#dl').getAttribute('href') === '#', 'UI Reset: hidden #dl href is back to #');
  q('#download').click();
  ok(q('#msg').textContent.includes('Generate a palette first') && q('#msg').className === 'msg err', 'UI download after Reset: hint shown, no download');
  ok(q('#dl').getAttribute('href') === '#', 'UI download after Reset: #dl href stays #');
  // Generate again re-arms the download.
  q('#generate').click();
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI Generate after Reset: #dl href is a blob: URL again');
  dom.window.close();
}

console.log('HOME CARD COUNT');
{
  const { dom } = await loadPage('');
  const cards = dom.window.document.querySelectorAll('.tool-card');
  ok(cards.length === 103, `home: homepage has exactly 103 tool cards (${cards.length})`);
  dom.window.close();
}

console.log(`\nLOGIC-PALETTE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
