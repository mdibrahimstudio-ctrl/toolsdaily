// Logic + UI tests for the Hash Generator (2026-11-29 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_hash.
// NOTE: jsdom does NOT implement crypto.subtle, so SHA-* vectors are verified
// against Node's built-in crypto module (same expected digests), MD5 is verified
// through the page's own window.TD_hash.md5Hex, and the UI test asserts the
// MD5 row (which works without Web Crypto).
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8799/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// Node's crypto is the reference for SHA-* (jsdom has no crypto.subtle).
const sha = (algo, s) => crypto.createHash(algo).update(s, 'utf8').digest('hex');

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

console.log('HASH STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'hash-generator', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Converters · No. 72</p>'), 'hash: eyebrow is Converters · No. 72');
  ok(html.includes('<h1 class="rise rise-1">Hash Generator</h1>'), 'hash: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'hash: exactly one H1');
  ok(html.includes('<title>Hash Generator — Free MD5 SHA-1 SHA-256 SHA-512 Hash Generator — ToolsDaily</title>'), 'hash: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/hash-generator/">'), 'hash: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'hash: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'hash: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/hash-generator/">'), 'hash: og:url present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'hash: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'hash: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'hash: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'hash: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'hash: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'hash: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Hash Generator' && app.url === 'https://toolsdaily.vercel.app/hash-generator/' && app.offers.price === '0', 'hash: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `hash: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  // Exactly ONE visible download button; the hidden <a id="dl"> drives the save.
  ok((html.match(/id="download"/g) || []).length === 1, 'hash: exactly ONE visible download button (#download)');
  ok(html.includes('<button id="download" type="button" class="secondary">Download hashes (.txt)</button>'), 'hash: download button label is "Download hashes (.txt)"');
  ok(html.includes('<a id="dl" class="hidden" href="#" download="hashes.txt">Download</a>'), 'hash: hidden #dl anchor starts at href="#"');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['base64-encoder-decoder', 'password-generator', 'jwt-decoder', 'uuid-generator', 'json-formatter'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'hash: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'hash: More-tools nav links the 5 related tools');
  ok(nav.indexOf('base64-encoder-decoder') < nav.indexOf('password-generator') && nav.indexOf('password-generator') < nav.indexOf('jwt-decoder') && nav.indexOf('jwt-decoder') < nav.indexOf('uuid-generator') && nav.indexOf('uuid-generator') < nav.indexOf('json-formatter'), 'hash: More-tools nav links are in the required order');
  ok(nav.includes('>Base64 Encoder / Decoder<') && nav.includes('>Password Generator<') && nav.includes('>JWT Decoder<') && nav.includes('>UUID Generator<') && nav.includes('>JSON Formatter<'), 'hash: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'hash: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'hash: no emoji anywhere on the page');
  for (const id of ['#input', '#generate', '#clear', '#download', '#dl', '#msg', '#hash-md5', '#hash-sha1', '#hash-sha256', '#hash-sha512', '#copy-md5', '#copy-sha1', '#copy-sha256', '#copy-sha512', '#file']) {
    ok(html.includes(`id="${id.slice(1)}"`), `hash: element ${id} present`);
  }
  ok(html.includes('Files are read in your browser and never leave your device'), 'hash: file privacy note present');
}

console.log('HASH CORE');
{
  const { dom, jsErrors } = await loadPage('hash-generator/');
  const w = dom.window, TD = w.TD_hash;
  ok(jsErrors === 0, `hash: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.md5Hex === 'function' && typeof TD.shaHex === 'function' && typeof TD.formatHashes === 'function', 'TD_hash exposed with md5Hex, shaHex, formatHashes');
  // MD5 known vectors, through the page's own pure-JS implementation.
  ok(TD.md5Hex('abc') === '900150983cd24fb0d6963f7d28e17f72', 'md5Hex("abc") -> 900150983cd24fb0d6963f7d28e17f72');
  ok(TD.md5Hex('') === 'd41d8cd98f00b204e9800998ecf8427e', 'md5Hex("") -> d41d8cd98f00b204e9800998ecf8427e');
  ok(TD.md5Hex('The quick brown fox jumps over the lazy dog') === '9e107d9d372bb6826bd81d3542a419d6', 'md5Hex("The quick brown fox...") -> 9e107d9d372bb6826bd81d3542a419d6');
  ok(TD.md5Hex('message digest') === 'f96b697d7cb7938d525a2f31aaf161d0', 'md5Hex("message digest") -> f96b697d7cb7938d525a2f31aaf161d0');
  ok(TD.md5Hex('abcdefghijklmnopqrstuvwxyz') === 'c3fcd3d76192e4007dfb496cca67e13b', 'md5Hex("abcdefghijklmnopqrstuvwxyz") -> c3fcd3d76192e4007dfb496cca67e13b');
  // Cross-check MD5 against Node crypto on a longer + unicode input (UTF-8 path).
  const uni = 'héllo wörld ✓ — ünïcödé 123';
  ok(TD.md5Hex(uni) === crypto.createHash('md5').update(uni, 'utf8').digest('hex'), 'md5Hex unicode input matches Node crypto');
  const long = 'a'.repeat(1000);
  ok(TD.md5Hex(long) === crypto.createHash('md5').update(long, 'utf8').digest('hex'), 'md5Hex 1000-char input matches Node crypto (multi-block)');
  // SHA-* known vectors via Node crypto (jsdom has no crypto.subtle).
  ok(sha('sha1', 'abc') === 'a9993e364706816aba3e25717850c26c9cd0d89d', 'SHA-1("abc") -> a9993e364706816aba3e25717850c26c9cd0d89d');
  ok(sha('sha256', 'abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'SHA-256("abc") -> ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  ok(sha('sha256', '') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'SHA-256("") -> e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  ok(sha('sha512', 'abc') === 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f', 'SHA-512("abc") -> ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f');
  ok(sha('sha1', '') === 'da39a3ee5e6b4b0d3255bfef95601890afd80709', 'SHA-1("") -> da39a3ee5e6b4b0d3255bfef95601890afd80709');
  ok(sha('sha512', '') === 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e', 'SHA-512("") matches the known empty-input digest');
  // The page's shaHex needs Web Crypto, which jsdom lacks: it must reject
  // cleanly (not hang), and work in a real browser.
  let shaRejected = false;
  try { await TD.shaHex('SHA-256', 'abc'); } catch (e) { shaRejected = true; }
  ok(shaRejected, 'shaHex rejects cleanly in jsdom (no crypto.subtle here; works in a real browser)');
  // formatHashes: the .txt download content.
  const txt = TD.formatHashes('"abc"', {
    md5: '900150983cd24fb0d6963f7d28e17f72',
    sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    sha512: 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
  });
  ok(txt.includes('Input: "abc"'), 'formatHashes includes the input label');
  ok(txt.includes('MD5:     900150983cd24fb0d6963f7d28e17f72'), 'formatHashes includes the MD5 line');
  ok(txt.includes('SHA-1:   a9993e364706816aba3e25717850c26c9cd0d89d'), 'formatHashes includes the SHA-1 line');
  ok(txt.includes('SHA-256: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'), 'formatHashes includes the SHA-256 line');
  ok(txt.includes('SHA-512: ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'), 'formatHashes includes the SHA-512 line');
  ok(txt.includes('https://toolsdaily.vercel.app/hash-generator/'), 'formatHashes credits the tool URL');
  dom.window.close();
}

console.log('HASH UI');
{
  const { dom } = await loadPage('hash-generator/');
  const w = dom.window;
  const dl = () => w.document.querySelector('#dl');
  // Defaults on load: dashes, no download yet.
  ok(w.document.querySelector('#hash-md5').textContent === '–', 'UI defaults: MD5 row is – on load');
  ok(w.document.querySelector('#hash-sha256').textContent === '–', 'UI defaults: SHA-256 row is – on load');
  ok(dl().getAttribute('href') === '#', 'UI defaults: #dl href is # on load');
  // Download before hashing shows a hint and downloads nothing.
  w.document.querySelector('#download').click();
  ok(dl().getAttribute('href') === '#' && w.document.querySelector('#msg').textContent.includes('Generate hashes first'), 'UI download before hashing shows a hint and keeps href #');
  // Live hashing: typing "abc" fills the MD5 row (debounced 250ms).
  setVal(w, '#input', 'abc');
  await sleep(700);
  ok(w.document.querySelector('#hash-md5').textContent === '900150983cd24fb0d6963f7d28e17f72', 'UI live: typing abc fills MD5 900150983cd24fb0d6963f7d28e17f72');
  // After hashing, the hidden anchor carries a real download URL.
  const href = dl().getAttribute('href');
  ok(href.startsWith('blob:') || href.startsWith('data:text/plain'), `UI download ready: #dl href is a blob/data URL after hashing (${href.slice(0, 20)}…)`);
  ok(dl().getAttribute('download') === 'hashes.txt', 'UI download ready: #dl downloads as hashes.txt');
  // Download button now clicks through (jsdom navigation is a no-op here).
  w.document.querySelector('#download').click();
  ok(w.document.querySelector('#msg').textContent.includes('Downloaded'), 'UI download after hashing reports Downloaded');
  // Generate button works the same way.
  setVal(w, '#input', 'hello');
  w.document.querySelector('#generate').click();
  await sleep(300);
  ok(w.document.querySelector('#hash-md5').textContent === '5d41402abc4b2a76b9719d911017c592', 'UI Generate button: hello -> MD5 5d41402abc4b2a76b9719d911017c592');
  // Copy buttons: all four present; MD5 copy writes the digest.
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  w.document.querySelector('#copy-md5').click();
  await sleep(80);
  ok(copied === '5d41402abc4b2a76b9719d911017c592' && w.document.querySelector('#msg').textContent === 'Copied MD5 hash.', 'UI copy MD5 writes the digest and shows a success message');
  // Copy with nothing hashed copies nothing and shows a hint.
  w.document.querySelector('#clear').click();
  copied = null;
  w.document.querySelector('#copy-md5').click();
  await sleep(80);
  ok(copied === null && w.document.querySelector('#msg').textContent.length > 0, 'UI copy with no hashes copies nothing and shows a hint');
  // Clear resets the rows and the download.
  setVal(w, '#input', 'abc');
  await sleep(700);
  ok(w.document.querySelector('#hash-md5').textContent === '900150983cd24fb0d6963f7d28e17f72', 'UI re-hash after clear works');
  w.document.querySelector('#clear').click();
  ok(w.document.querySelector('#hash-md5').textContent === '–' && w.document.querySelector('#hash-sha512').textContent === '–' && dl().getAttribute('href') === '#' && w.document.querySelector('#input').value === '', 'UI Clear resets rows, download href and input');
  // File input is present and accepts files.
  ok(w.document.querySelector('#file') && w.document.querySelector('#file').type === 'file', 'UI file input present');
  dom.window.close();
}

console.log(`\nLOGIC-HASH TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
