// Logic + UI tests for the JWT Decoder (2026-11-29 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_jwt.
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

const KNOWN_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

console.log('JWT STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'jwt-decoder', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Text Tools · No. 73</p>'), 'jwt: eyebrow is Text Tools · No. 73');
  ok(html.includes('<h1 class="rise rise-1">JWT Decoder</h1>'), 'jwt: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'jwt: exactly one H1');
  ok(html.includes('<title>JWT Decoder — Free JWT Decoder — ToolsDaily</title>'), 'jwt: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/jwt-decoder/">'), 'jwt: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/jwt-decoder/">'), 'jwt: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'jwt: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'jwt: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'jwt: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'jwt: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'jwt: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'jwt: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'jwt: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'jwt: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'JWT Decoder' && app.url === 'https://toolsdaily.vercel.app/jwt-decoder/' && app.offers.price === '0', 'jwt: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `jwt: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['hash-generator', 'base64-encoder-decoder', 'json-formatter', 'password-generator', 'url-encoder-decoder'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'jwt: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'jwt: More-tools nav links the 5 related tools');
  ok(nav.indexOf('hash-generator') < nav.indexOf('base64-encoder-decoder') && nav.indexOf('base64-encoder-decoder') < nav.indexOf('json-formatter') && nav.indexOf('json-formatter') < nav.indexOf('password-generator') && nav.indexOf('password-generator') < nav.indexOf('url-encoder-decoder'), 'jwt: More-tools nav links are in the required order');
  ok(nav.includes('>Hash Generator<') && nav.includes('>Base64 Encoder / Decoder<') && nav.includes('>JSON Formatter<') && nav.includes('>Password Generator<') && nav.includes('>URL Encoder / Decoder<'), 'jwt: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'jwt: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'jwt: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `jwt: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download payload (.json)'), 'jwt: download button is "Download payload (.json)"');
  ok(html.includes('id="dl"') && html.includes('href="#"'), 'jwt: hidden #dl anchor starts at href="#"');
  ok(html.includes('Your token is decoded locally in your browser and never sent anywhere.'), 'jwt: privacy note present');
  ok(html.includes('does NOT verify signatures'), 'jwt: page states it does NOT verify signatures');
  for (const id of ['#input', '#decode', '#clear', '#header-out', '#payload-out', '#sig', '#expiry', '#msg', '#copy-header', '#copy-payload', '#download', '#dl']) {
    ok(html.includes(`id="${id.slice(1)}"`), `jwt: element ${id} present`);
  }
}

console.log('JWT CORE');
{
  const { dom, jsErrors } = await loadPage('jwt-decoder/');
  const w = dom.window, TD = w.TD_jwt;
  ok(jsErrors === 0, `jwt: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.decodeJwt === 'function' && typeof TD.expiryInfo === 'function', 'TD_jwt exposed with decodeJwt and expiryInfo');
  // Known token: header + payload + signature present, no exp.
  const r = TD.decodeJwt(KNOWN_TOKEN);
  ok(!r.error, 'decodeJwt(known token) has no error');
  ok(r.header && r.header.alg === 'HS256' && r.header.typ === 'JWT', 'decodeJwt known token: header alg HS256, typ JWT');
  ok(r.payload && r.payload.sub === '1234567890' && r.payload.name === 'John Doe' && r.payload.iat === 1516239022, 'decodeJwt known token: payload sub/name/iat correct');
  ok(r.signaturePresent === true, 'decodeJwt known token: signaturePresent is true');
  const noExp = TD.expiryInfo(r.payload);
  ok(noExp.hasExp === false, 'expiryInfo known token: hasExp is false');
  // Token with exp 1893456000 = 2030-01-01 00:00:00 UTC, valid at now=1700000000000.
  const future = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: '1', exp: 1893456000 }) + '.sig';
  const rf = TD.decodeJwt(future);
  ok(!rf.error && rf.payload.exp === 1893456000 && rf.signaturePresent === true, 'decodeJwt future-exp token: exp 1893456000, signature present');
  const ef = TD.expiryInfo(rf.payload, 1700000000000);
  ok(ef.hasExp === true, 'expiryInfo future token: hasExp true');
  ok(new Date(ef.date).getTime() === 1893456000 * 1000, 'expiryInfo future token: date is 2030-01-01 00:00:00 UTC');
  ok(ef.expired === false, 'expiryInfo future token: not expired at now=1700000000000');
  ok(ef.remainingMs === 1893456000 * 1000 - 1700000000000, 'expiryInfo future token: remainingMs is exp minus now');
  // Expired token: exp 1000000000 = 2001-09-09.
  const past = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: '1', exp: 1000000000 }) + '.sig';
  const rp = TD.decodeJwt(past);
  ok(!rp.error && rp.payload.exp === 1000000000, 'decodeJwt expired token: exp 1000000000');
  const ep = TD.expiryInfo(rp.payload, 1700000000000);
  ok(ep.hasExp === true && ep.expired === true && ep.remainingMs < 0, 'expiryInfo expired token: expired true, remainingMs negative');
  ok(new Date(ep.date).getTime() === 1000000000 * 1000, 'expiryInfo expired token: date is 2001-09-09');
  // Malformed tokens return errors, never throw.
  ok(!!TD.decodeJwt('not-a-jwt').error, 'decodeJwt("not-a-jwt") errors');
  ok(!!TD.decodeJwt('a.b').error, 'decodeJwt("a.b", two parts) errors');
  ok(!!TD.decodeJwt('a.b.c').error, 'decodeJwt("a.b.c", bad JSON) errors');
  ok(!!TD.decodeJwt('').error, 'decodeJwt(empty) errors');
  ok(!!TD.decodeJwt('   ').error, 'decodeJwt(whitespace only) errors');
  ok(!!TD.decodeJwt(null).error, 'decodeJwt(null) errors');
  ok(!!TD.decodeJwt(123).error, 'decodeJwt(123, number) errors');
  ok(!!TD.decodeJwt('a.b.c.d').error, 'decodeJwt("a.b.c.d", four parts) errors');
  const badB64 = b64url({ alg: 'HS256' }) + '.!!!.' + 'sig';
  ok(!!TD.decodeJwt(badB64).error, 'decodeJwt(invalid base64url payload) errors');
  const badHeaderJson = Buffer.from('not json').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + b64url({ sub: '1' }) + '.sig';
  ok(!!TD.decodeJwt(badHeaderJson).error, 'decodeJwt(non-JSON header) errors');
  // expiryInfo on payloads without exp.
  ok(TD.expiryInfo({ sub: '1' }).hasExp === false, 'expiryInfo(payload without exp): hasExp false');
  ok(TD.expiryInfo(null).hasExp === false, 'expiryInfo(null): hasExp false');
  ok(TD.expiryInfo({ exp: 'tomorrow' }).hasExp === false, 'expiryInfo(string exp): hasExp false');
  dom.window.close();
}

console.log('JWT UI');
{
  const { dom } = await loadPage('jwt-decoder/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Paste the known token: live decode fills header/payload JSON.
  setVal(w, '#input', KNOWN_TOKEN);
  ok(q('#header-out').textContent.includes('"alg": "HS256"') && q('#header-out').textContent.includes('"typ": "JWT"'), 'UI live: header JSON shows alg HS256 and typ JWT');
  ok(q('#payload-out').textContent.includes('"name": "John Doe"') && q('#payload-out').textContent.includes('"sub": "1234567890"'), 'UI live: payload JSON shows name John Doe and sub 1234567890');
  ok(JSON.parse(q('#header-out').textContent).alg === 'HS256' && JSON.parse(q('#payload-out').textContent).iat === 1516239022, 'UI live: header/payload JSON parses back to the decoded values');
  ok(q('#sig').textContent.includes('Signature part present') && q('#sig').textContent.includes('does NOT verify signatures'), 'UI live: signature section says a signature part is present and verification is not done');
  ok(q('#expiry').textContent.includes('no expiry claim'), 'UI live: expiry readout says the token has no expiry claim');
  ok(q('#msg').textContent === 'Decoded.' && q('#msg').className === 'msg ok', 'UI live: success message shown');
  ok(q('#dl').getAttribute('href') !== '#', 'UI live: hidden #dl href is set once a payload exists');
  ok(q('#dl').getAttribute('download') === 'jwt-payload.json', 'UI live: #dl download filename is jwt-payload.json');
  // Decode button works too.
  setVal(w, '#input', '');
  q('#input').value = KNOWN_TOKEN;
  q('#decode').click();
  ok(q('#payload-out').textContent.includes('"name": "John Doe"'), 'UI Decode button: decodes the pasted token');
  // Future-exp token: expiry readout shows the UTC date and "still valid".
  const future = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: '1', exp: 1893456000 }) + '.sig';
  setVal(w, '#input', future);
  ok(q('#expiry').textContent.includes('2030-01-01') && q('#expiry').textContent.includes('Still valid'), 'UI future-exp token: expiry readout shows 2030-01-01 and Still valid');
  // Expired token: expiry readout says Expired.
  const past = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: '1', exp: 1000000000 }) + '.sig';
  setVal(w, '#input', past);
  ok(q('#expiry').textContent.includes('2001-09-09') && q('#expiry').textContent.includes('Expired'), 'UI expired token: expiry readout shows 2001-09-09 and Expired');
  // Malformed token: clear error, outputs reset, download disabled.
  setVal(w, '#input', 'not-a-jwt');
  ok(q('#msg').textContent.length > 0 && q('#msg').className === 'msg err', 'UI malformed token: error message shown');
  ok(q('#header-out').textContent.includes('appears here') && q('#payload-out').textContent.includes('appears here'), 'UI malformed token: outputs reset to placeholders');
  ok(q('#dl').getAttribute('href') === '#', 'UI malformed token: #dl href reset to #');
  // Download with nothing decoded: hint, no download.
  setVal(w, '#input', '');
  q('#download').click();
  ok(q('#msg').textContent.includes('Decode a token first'), 'UI download with no payload: hint shown instead of downloading');
  ok(q('#dl').getAttribute('href') === '#', 'UI download with no payload: #dl href stays #');
  // Copy buttons with a stubbed clipboard.
  let copied = null;
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied = t; } }, configurable: true });
  setVal(w, '#input', KNOWN_TOKEN);
  q('#copy-header').click();
  await sleep(80);
  ok(copied && JSON.parse(copied).alg === 'HS256', 'UI copy header: clipboard gets the header JSON');
  copied = null;
  q('#copy-payload').click();
  await sleep(80);
  ok(copied && JSON.parse(copied).name === 'John Doe', 'UI copy payload: clipboard gets the payload JSON');
  // Copy with nothing decoded copies nothing and shows a hint.
  setVal(w, '#input', '');
  copied = null;
  q('#copy-payload').click();
  await sleep(80);
  ok(copied === null && q('#msg').textContent.length > 0, 'UI copy with no payload: copies nothing and shows a hint');
  // Clear resets everything.
  setVal(w, '#input', KNOWN_TOKEN);
  q('#clear').click();
  ok(q('#input').value === '' && q('#header-out').textContent.includes('appears here') && q('#dl').getAttribute('href') === '#', 'UI Clear: input, outputs and download reset');
  dom.window.close();
}

console.log(`\nLOGIC-JWT TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
