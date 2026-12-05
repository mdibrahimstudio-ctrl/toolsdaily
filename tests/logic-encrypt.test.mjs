// Logic + UI tests for the Text Encryptor (daily tool).
// Drives the real page code through jsdom; core functions are window.TD_encrypt.
// Pure crypto functions accept a subtle implementation as a parameter, so the
// tests inject Node's webcrypto (jsdom does NOT implement crypto.subtle).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');
const nodeCrypto = require('node:crypto');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8800/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Current homepage card count (the coordinator bumps this when the batch lands).
const HOME_CARD_COUNT = 103;
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Errors thrown inside the jsdom window are jsdom-realm Error objects, so
// Node's `instanceof Error` is false for them — check by message instead.
const isErr = (e) => !!e && typeof e.message === 'string';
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

console.log('ENCRYPT STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'text-encryptor', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Text Tools · No. 79</p>'), 'encrypt: eyebrow is Text Tools · No. 79');
  ok(html.includes('<h1 class="rise rise-1">Text Encryptor</h1>'), 'encrypt: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'encrypt: exactly one H1');
  ok(html.includes('<title>Text Encryptor — Free Text Encryptor — ToolsDaily</title>'), 'encrypt: title is the tool name + tagline');
  ok(html.includes('<meta name="description" content="Encrypt and decrypt text with a passphrase using AES-GCM encryption, entirely in your browser.">'), 'encrypt: meta description is verbatim');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/text-encryptor/">'), 'encrypt: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/text-encryptor/">'), 'encrypt: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'encrypt: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'encrypt: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'encrypt: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'encrypt: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'encrypt: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'encrypt: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'encrypt: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'encrypt: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Text Encryptor' && app.url === 'https://toolsdaily.vercel.app/text-encryptor/' && app.offers.price === '0', 'encrypt: WebApplication schema fields correct');
    ok(app && app.description === 'Encrypt and decrypt text with a passphrase using AES-GCM encryption, entirely in your browser.', 'encrypt: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `encrypt: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['hash-generator', 'base64-encoder-decoder', 'password-generator', 'password-strength-checker', 'jwt-decoder'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'encrypt: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'encrypt: More-tools nav links the 5 related tools');
  ok(nav.indexOf('hash-generator') < nav.indexOf('base64-encoder-decoder') && nav.indexOf('base64-encoder-decoder') < nav.indexOf('password-generator') && nav.indexOf('password-generator') < nav.indexOf('password-strength-checker') && nav.indexOf('password-strength-checker') < nav.indexOf('jwt-decoder'), 'encrypt: More-tools nav links are in the required order');
  ok(nav.includes('>Hash Generator<') && nav.includes('>Base64 Encoder / Decoder<') && nav.includes('>Password Generator<') && nav.includes('>Password Strength Checker<') && nav.includes('>JWT Decoder<'), 'encrypt: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'encrypt: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'encrypt: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `encrypt: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download .txt'), 'encrypt: download button is "Download .txt"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="encrypted-text.txt"'), 'encrypt: hidden #dl anchor starts at href="#" with download="encrypted-text.txt"');
  ok(html.includes('Your text and passphrase are encrypted locally in your browser and never sent anywhere.'), 'encrypt: privacy note present');
  for (const id of ['input', 'passphrase', 'mode-encrypt', 'mode-decrypt', 'run', 'output', 'copy', 'clear', 'msg', 'download', 'dl']) {
    ok(html.includes(`id="${id}"`), `encrypt: element #${id} present`);
  }
  ok(html.includes('type="password"'), 'encrypt: passphrase input is a password field');
  ok(html.includes('readonly'), 'encrypt: output textarea is readonly');
  ok(html.includes('salt (16 bytes) || IV (12 bytes)'), 'encrypt: packed format (salt + IV + ciphertext) documented in a code comment');
}

console.log('ENCRYPT CORE');
{
  const { dom, jsErrors } = await loadPage('text-encryptor/');
  const w = dom.window, TD = w.TD_encrypt;
  ok(jsErrors === 0, `encrypt: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.encryptText === 'function' && typeof TD.decryptText === 'function' && typeof TD.packPayload === 'function' && typeof TD.unpackPayload === 'function' && typeof TD.bytesToBase64 === 'function' && typeof TD.base64ToBytes === 'function', 'TD_encrypt exposed with encryptText, decryptText, pack/unpack and base64 helpers');
  const subtle = nodeCrypto.webcrypto.subtle;
  ok(TD.getSubtle() === null || TD.getSubtle() === undefined, 'encrypt: getSubtle() is null in jsdom (no crypto.subtle)');
  // Round-trips with the injected Node webcrypto.
  for (const [label, text] of [['Hello, World!', 'Hello, World!'], ['empty string', ''], ['Unicode', 'café ☕'], ['long text', 'Lorem ipsum dolor sit amet. '.repeat(200)]]) {
    const enc = await TD.encryptText(text, 'correct horse battery staple', subtle);
    ok(typeof enc === 'string' && enc.length > 0, `round-trip ${label}: encrypt returns a non-empty Base64 string`);
    const dec = await TD.decryptText(enc, 'correct horse battery staple', subtle);
    ok(dec === text, `round-trip ${label}: decrypt returns the original text`);
  }
  // Same plaintext + passphrase encrypts to different ciphertexts (random salt/IV).
  const encA = await TD.encryptText('same text', 'same-pass', subtle);
  const encB = await TD.encryptText('same text', 'same-pass', subtle);
  ok(encA !== encB, 'encrypt: same plaintext + passphrase gives different ciphertexts (random salt/IV)');
  ok(await TD.decryptText(encA, 'same-pass', subtle) === 'same text' && await TD.decryptText(encB, 'same-pass', subtle) === 'same text', 'encrypt: both different ciphertexts decrypt back to the same text');
  // Wrong passphrase fails cleanly.
  let wrongErr = null;
  try { await TD.decryptText(encA, 'wrong-pass', subtle); } catch (e) { wrongErr = e; }
  ok(isErr(wrongErr) && /wrong passphrase/i.test(wrongErr.message), 'encrypt: wrong passphrase fails with a clear error');
  // Malformed Base64 fails cleanly.
  let badB64Err = null;
  try { await TD.decryptText('!!!not-base64!!!', 'pass', subtle); } catch (e) { badB64Err = e; }
  ok(isErr(badB64Err), 'encrypt: malformed Base64 fails cleanly');
  // Truncated payload fails cleanly.
  const packed = TD.base64ToBytes(encA);
  const truncated = TD.bytesToBase64(packed.slice(0, 20));
  let truncErr = null;
  try { await TD.decryptText(truncated, 'same-pass', subtle); } catch (e) { truncErr = e; }
  ok(isErr(truncErr), 'encrypt: truncated payload fails cleanly');
  // Empty packed input fails cleanly.
  let emptyErr = null;
  try { await TD.decryptText('', 'pass', subtle); } catch (e) { emptyErr = e; }
  ok(isErr(emptyErr), 'encrypt: empty encrypted input fails cleanly');
  // pack/unpack is lossless.
  const salt = new Uint8Array(16).map((_, i) => i);
  const iv = new Uint8Array(12).map((_, i) => 100 + i);
  const ct = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 11, 22, 33, 44, 55, 66]);
  const packedStr = TD.packPayload(salt, iv, ct);
  const parts = TD.unpackPayload(packedStr);
  ok(parts.salt.length === 16 && parts.iv.length === 12 && parts.ciphertext.length === 16
    && [...parts.salt].every((v, i) => v === i)
    && [...parts.iv].every((v, i) => v === 100 + i)
    && [...parts.ciphertext].every((v, i) => v === ct[i]),
    'pack/unpack: salt, IV and ciphertext survive the round-trip byte-for-byte');
  // Base64 helpers round-trip arbitrary bytes.
  const raw = new Uint8Array([0, 1, 127, 128, 200, 255]);
  const back = TD.base64ToBytes(TD.bytesToBase64(raw));
  ok([...back].every((v, i) => v === raw[i]), 'base64 helpers: arbitrary bytes survive the round-trip');
  // No subtle injected and none in jsdom: clean "not available" error, never a crash.
  let noSubtleErr = null;
  try { await TD.encryptText('hi', 'pass'); } catch (e) { noSubtleErr = e; }
  ok(isErr(noSubtleErr) && /not available/i.test(noSubtleErr.message), 'encrypt: without crypto.subtle, encryptText throws a clean "not available" error');
  let noSubtleDecErr = null;
  try { await TD.decryptText(encA, 'pass'); } catch (e) { noSubtleDecErr = e; }
  ok(isErr(noSubtleDecErr) && /not available/i.test(noSubtleDecErr.message), 'encrypt: without crypto.subtle, decryptText throws a clean "not available" error');
  dom.window.close();
}

console.log('ENCRYPT UI');
{
  const { dom } = await loadPage('text-encryptor/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Download button is visible from page load; nothing to download yet.
  ok(q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: download button is visible from page load');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: hidden #dl href is # before any run');
  ok(q('#run').textContent === 'Encrypt text', 'UI load: action button says "Encrypt text" in encrypt mode');
  ok(q('#mode-encrypt').getAttribute('aria-pressed') === 'true' && q('#mode-decrypt').getAttribute('aria-pressed') === 'false', 'UI load: Encrypt mode is pressed');
  // Download with no output: hint, no download.
  q('#download').click();
  ok(q('#msg').textContent.includes('Encrypt or decrypt some text first') && q('#msg').className === 'msg err', 'UI download with no output: hint shown, no download');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no output: #dl href stays #');
  // Mode toggle flips the action button label.
  q('#mode-decrypt').click();
  ok(q('#run').textContent === 'Decrypt text' && q('#mode-decrypt').getAttribute('aria-pressed') === 'true', 'UI mode toggle: Decrypt pressed, action button says "Decrypt text"');
  q('#mode-encrypt').click();
  ok(q('#run').textContent === 'Encrypt text', 'UI mode toggle: back to Encrypt, action button says "Encrypt text"');
  // Encrypt click in jsdom (no crypto.subtle): clean "not available" error, no crash.
  setVal(w, '#input', 'Hello, World!');
  setVal(w, '#passphrase', 'my-secret-pass');
  q('#run').click();
  await sleep(400);
  ok(/not available/i.test(q('#msg').textContent) && q('#msg').className === 'msg err', 'UI encrypt in jsdom: clean "not available" error shown with class "msg err"');
  ok(q('#dl').getAttribute('href') === '#', 'UI encrypt in jsdom: #dl href stays # after the failed run');
  ok(q('#output').value === '', 'UI encrypt in jsdom: output stays empty after the failed run');
  // Empty input: clear error, no crash.
  setVal(w, '#input', '');
  q('#run').click();
  await sleep(200);
  ok(q('#msg').textContent.includes('Type or paste some text first') && q('#msg').className === 'msg err', 'UI empty input: clear error message shown');
  // Missing passphrase: clear error.
  setVal(w, '#input', 'some text');
  setVal(w, '#passphrase', '');
  q('#run').click();
  await sleep(200);
  ok(q('#msg').textContent.includes('Enter a passphrase first') && q('#msg').className === 'msg err', 'UI missing passphrase: clear error message shown');
  // Clear resets everything.
  setVal(w, '#input', 'some text');
  setVal(w, '#passphrase', 'pass');
  q('#clear').click();
  ok(q('#input').value === '' && q('#passphrase').value === '' && q('#output').value === '' && q('#dl').getAttribute('href') === '#' && q('#msg').textContent === '', 'UI Clear: input, passphrase, output, download and message reset');
  dom.window.close();
}

console.log('HOME CARDS');
{
  const { dom } = await loadPage('');
  const w = dom.window;
  ok(w.document.querySelectorAll('.tool-card').length === HOME_CARD_COUNT, `home: exactly ${HOME_CARD_COUNT} tool cards (current count, coordinator bumps later)`);
  dom.window.close();
}

console.log(`\nLOGIC-ENCRYPT TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
