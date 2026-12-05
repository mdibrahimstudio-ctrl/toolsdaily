// Logic + UI tests for the Password Strength Checker (2026-11-30 daily tool).
// Drives the real page code through jsdom; core functions are window.TD_passstrength.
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
const approx = (a, b, tol) => Math.abs(a - b) <= tol;

async function loadPage(p) {
  const vc = new VirtualConsole();
  let jsErrors = 0;
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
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

const WEAK_SAMPLE = 'qwerty123';
const STRONG_SAMPLE = 'K7$mQ2!vX9#pL4&wR8zT';
const ALLFOUR16 = 'Ab3$Ef6&Ij9*Kl2@';

console.log('PASSSTRENGTH STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'password-strength-checker', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">Generators · No. 77</p>'), 'ps: eyebrow is Generators · No. 77');
  ok(html.includes('<h1 class="rise rise-1">Password Strength Checker</h1>'), 'ps: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'ps: exactly one H1');
  ok(html.includes('<title>Password Strength Checker — Check How Strong Your Password Is — ToolsDaily</title>'), 'ps: title is the tool name + tagline');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/password-strength-checker/">'), 'ps: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/password-strength-checker/">'), 'ps: og:url present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'ps: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'ps: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'ps: skip link present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'ps: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'ps: GA4 tag present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'ps: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Password Strength Checker' && app.url === 'https://toolsdaily.vercel.app/password-strength-checker/' && app.offers.price === '0', 'ps: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4 && JSON.stringify(visible) === JSON.stringify(schema), `ps: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['password-generator', 'uuid-generator', 'hash-generator', 'username-generator', 'random-number-generator'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'ps: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'ps: More-tools nav links the 5 related tools');
  ok(nav.indexOf('password-generator') < nav.indexOf('uuid-generator') && nav.indexOf('uuid-generator') < nav.indexOf('hash-generator') && nav.indexOf('hash-generator') < nav.indexOf('username-generator') && nav.indexOf('username-generator') < nav.indexOf('random-number-generator'), 'ps: More-tools nav links are in the required order');
  ok(nav.includes('>Password Generator<') && nav.includes('>UUID Generator<') && nav.includes('>Hash Generator<') && nav.includes('>Username Generator<') && nav.includes('>Random Number Generator<'), 'ps: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'ps: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html.replace(/✓/g, '').replace(/✗/g, '')), 'ps: no emoji anywhere on the page (typographic check/cross marks allowed)');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 0, `ps: NO download button on the page (${downloadButtons.length})`);
  ok(!html.includes('id="download"') && !html.includes('id="dl"'), 'ps: no download/dL element ids at all');
  ok(html.includes('never sent anywhere or stored'), 'ps: privacy note says passwords are never sent anywhere or stored');
  ok(!/zxcvbn/i.test(html), 'ps: does not claim zxcvbn');
  for (const id of ['#password', '#toggle-visibility', '#strength-label', '#score', '#entropy', '#crack-offline', '#sample-weak', '#sample-strong']) {
    ok(html.includes(`id="${id.slice(1)}"`), `ps: element ${id} present`);
  }
}

console.log('PASSSTRENGTH CORE');
{
  const { dom, jsErrors } = await loadPage('password-strength-checker/');
  const w = dom.window, TD = w.TD_passstrength;
  ok(jsErrors === 0, `ps: zero JS errors on load (${jsErrors})`);
  ok(TD && typeof TD.analyzePassword === 'function', 'TD_passstrength exposed with analyzePassword');
  // Empty password: score 0 with a prompt, not a crash.
  const empty = TD.analyzePassword('');
  ok(empty.score === 0 && empty.label === 'Enter a password', 'empty: score 0, label prompts for a password');
  ok(empty.entropyBits === 0 && empty.tips.length >= 1, 'empty: entropy 0, tips prompt the user');
  // Non-string input never throws.
  ok(TD.analyzePassword(null).score === 0 && TD.analyzePassword(123).score === 0, 'non-string input: null/number return score 0 without throwing');
  // Common passwords force the lowest score.
  const c1 = TD.analyzePassword('123456');
  ok(c1.score === 0 && c1.isCommon === true && c1.label === 'Very Weak', '"123456": score 0, isCommon true, Very Weak');
  const c2 = TD.analyzePassword('password');
  ok(c2.score === 0 && c2.isCommon === true, '"password": score 0, isCommon true');
  const c3 = TD.analyzePassword('Password');
  ok(c3.score === 0 && c3.isCommon === true, '"Password" (capitalised): still caught as common');
  // Hand-computed entropy: 8 lowercase-only = 8 x log2(26) = 37.6 bits.
  const low8 = TD.analyzePassword('abcdefgh');
  ok(approx(low8.entropyBits, 37.6, 0.1), `8 lowercase: entropy ~37.6 bits (got ${low8.entropyBits.toFixed(1)})`);
  ok(low8.score === 1 && low8.label === 'Weak', '8 lowercase: score 1, Weak');
  // Digits-only: 8 x log2(10) = 26.6 bits.
  const dig8 = TD.analyzePassword('48291735');
  ok(approx(dig8.entropyBits, 26.6, 0.1), `8 digits: entropy ~26.6 bits (got ${dig8.entropyBits.toFixed(1)})`);
  ok(dig8.score === 0, '8 digits: score 0');
  // 16 chars, all four sets: 16 x log2(94) = 104.9 bits.
  const all16 = TD.analyzePassword(ALLFOUR16);
  ok(approx(all16.entropyBits, 104.9, 0.1), `16 all-four: entropy ~104.9 bits (got ${all16.entropyBits.toFixed(1)})`);
  ok(all16.score === 4 && all16.label === 'Very Strong', '16 all-four: score 4, Very Strong');
  ok(all16.checks.lower && all16.checks.upper && all16.checks.digits && all16.checks.symbols && all16.checks.length12 && all16.checks.length16, '16 all-four: every checklist item true');
  // Strong 20-char sample: 20 x log2(94) = 131.1 bits, top score, no tips.
  const strong = TD.analyzePassword(STRONG_SAMPLE);
  ok(approx(strong.entropyBits, 131.1, 0.1), `strong sample: entropy ~131.1 bits (got ${strong.entropyBits.toFixed(1)})`);
  ok(strong.score === 4 && strong.label === 'Very Strong', 'strong sample: score 4, Very Strong');
  ok(strong.tips.length === 0, `strong sample: no improvement tips (${strong.tips.length})`);
  ok(strong.crackTimeOffline.includes('centuries'), `strong sample: offline crack time is centuries (${strong.crackTimeOffline})`);
  ok(strong.crackTimeOnline.includes('centuries'), `strong sample: online crack time is centuries (${strong.crackTimeOnline})`);
  // Weak sample: qwerty123 — 9 x log2(36) = 46.5 bits, patterns drag it to 0.
  const weak = TD.analyzePassword(WEAK_SAMPLE);
  ok(approx(weak.entropyBits, 46.5, 0.1), `weak sample: entropy ~46.5 bits (got ${weak.entropyBits.toFixed(1)})`);
  ok(weak.score === 0 && weak.label === 'Very Weak', 'weak sample: score 0, Very Weak');
  ok(weak.crackTimeOffline === '2.8 hours', `weak sample: offline crack time is 2.8 hours (got ${weak.crackTimeOffline})`);
  ok(weak.crackTimeOnline === '322 centuries', `weak sample: online crack time is 322 centuries (got ${weak.crackTimeOnline})`);
  ok(weak.isCommon === true, 'weak sample: qwerty123 is itself on the common-password list');
  ok(weak.tips[0].includes('most common passwords'), 'weak sample: first tip is the common-password warning');
  ok(weak.tips.length >= 3, `weak sample: at least 3 tips (${weak.tips.length})`);
  ok(weak.tips.some((t) => /123|qwerty/i.test(t)), 'weak sample: tips warn about the common pattern');
  ok(weak.tips.some((t) => /3 more character/.test(t)), 'weak sample: tips say to add 3 more characters to reach 12');
  ok(weak.tips.some((t) => /uppercase/i.test(t)) && weak.tips.some((t) => /symbol/i.test(t)), 'weak sample: tips ask for an uppercase letter and a symbol');
  // Crack-time ordering: weak cracks sooner than strong, both offline and online.
  ok(weak.crackSecondsOffline < strong.crackSecondsOffline, 'crack time: weak offline seconds < strong offline seconds');
  ok(weak.crackSecondsOnline < strong.crackSecondsOnline, 'crack time: weak online seconds < strong online seconds');
  // Pattern penalties: a mixed password containing "password" loses points.
  const pw1 = TD.analyzePassword('Password1!');
  ok(pw1.score === 2, `Password1!: pattern penalty drops it to score 2 (got ${pw1.score})`);
  // Repeated characters drag a password down.
  ok(TD.analyzePassword('aaaabbbb').score === 0, '"aaaabbbb": repeated chars give score 0');
  // 12-char mixed password lands at Strong.
  const mid = TD.analyzePassword('Tr4$mk9Qw2!z');
  ok(mid.score === 3 && mid.label === 'Strong', '12-char mixed: score 3, Strong');
  ok(mid.tips.some((t) => /16 characters/.test(t)), '12-char mixed: tips suggest reaching 16 characters');
  // Checklist flags for a short lowercase password.
  const abc = TD.analyzePassword('abc');
  ok(abc.checks.lower === true && abc.checks.upper === false && abc.checks.digits === false, '"abc": only the lowercase check passes');
  // formatDuration spot checks.
  dom.window.close();
}

console.log('PASSSTRENGTH UI');
{
  const { dom, jsErrors } = await loadPage('password-strength-checker/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  ok(jsErrors === 0, `ps UI: zero JS errors on load (${jsErrors})`);
  ok(q('#password').type === 'password' && q('#strength-label').textContent === 'Enter a password', 'UI initial: password hidden, label prompts for a password');
  ok(q('#score').textContent === '0 / 4', 'UI initial: score 0 / 4');
  // Type a weak password: label, score, entropy, crack time, warning all update.
  setVal(w, '#password', WEAK_SAMPLE);
  ok(q('#strength-label').textContent === 'Very Weak' && q('#score').textContent === '0 / 4', 'UI weak: label Very Weak, score 0 / 4');
  ok(q('#entropy').textContent.includes('46.5 bits'), `UI weak: entropy shows 46.5 bits (got ${q('#entropy').textContent})`);
  ok(q('#crack-offline').textContent === '2.8 hours', `UI weak: offline crack time is 2.8 hours (got ${q('#crack-offline').textContent})`);
  ok(q('#crack-online').textContent === '322 centuries', `UI weak: online crack time is 322 centuries (got ${q('#crack-online').textContent})`);
  ok(q('#common-warning').classList.contains('show') && q('#common-warning').textContent.includes('most commonly used'), 'UI weak: qwerty123 is a common password, so the common-password warning shows');
  // Type a strong password: everything improves.
  setVal(w, '#password', STRONG_SAMPLE);
  ok(q('#strength-label').textContent === 'Very Strong' && q('#score').textContent === '4 / 4', 'UI strong: label Very Strong, score 4 / 4');
  ok(q('#strength-bar').style.transform === 'scaleX(1)', 'UI strong: bar fills to scaleX(1)');
  ok(q('#entropy').textContent.includes('131.1 bits'), `UI strong: entropy shows 131.1 bits (got ${q('#entropy').textContent})`);
  ok(q('#tips').children.length === 0, 'UI strong: tips list is empty');
  ok([...q('#checks').querySelectorAll('li')].every((li) => li.classList.contains('met')), 'UI strong: all 6 checklist items marked met');
  // Checklist reflects a short lowercase password.
  setVal(w, '#password', 'abc');
  const items = [...q('#checks').querySelectorAll('li')];
  ok(items.find((li) => li.getAttribute('data-check') === 'lower').classList.contains('met'), 'UI abc: lowercase check met');
  // Common password shows the warning.
  setVal(w, '#password', '123456');
  ok(q('#common-warning').classList.contains('show') && q('#common-warning').textContent.includes('most commonly used'), 'UI common: warning shown for 123456');
  // Show/hide toggle works.
  setVal(w, '#password', STRONG_SAMPLE);
  q('#toggle-visibility').click();
  ok(q('#password').type === 'text' && q('#toggle-visibility').textContent === 'Hide', 'UI toggle: click shows the password, button says Hide');
  q('#toggle-visibility').click();
  ok(q('#password').type === 'password' && q('#toggle-visibility').textContent === 'Show', 'UI toggle: click again hides it, button says Show');
  // Sample buttons fill their samples.
  q('#sample-weak').click();
  ok(q('#password').value === WEAK_SAMPLE && q('#strength-label').textContent === 'Very Weak', 'UI sample weak: fills qwerty123, label Very Weak');
  q('#sample-strong').click();
  ok(q('#password').value === STRONG_SAMPLE && q('#strength-label').textContent === 'Very Strong', 'UI sample strong: fills the strong sample, label Very Strong');
  // Clear resets everything.
  q('#clear').click();
  ok(q('#password').value === '' && q('#strength-label').textContent === 'Enter a password' && q('#score').textContent === '0 / 4', 'UI clear: input, label and score reset');
  // No download button exists anywhere on the page.
  const dlButtons = [...w.document.querySelectorAll('button')].filter((b) => /Download/i.test(b.textContent));
  ok(dlButtons.length === 0, `UI: zero download buttons in the DOM (${dlButtons.length})`);
  dom.window.close();
}

console.log(`\nLOGIC-PASSSTRENGTH TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
