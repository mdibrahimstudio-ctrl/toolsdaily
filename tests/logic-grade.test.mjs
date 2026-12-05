// Logic + UI tests for the Grade Calculator tool (2026-12-03).
// Drives the real page code through jsdom; core functions are window.TD_grade.
// Run: TD_BASE=http://127.0.0.1:8791/ node tests/logic-grade.test.mjs  (from the site root,
// with `python3 -m http.server 8791` running in the site root)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8791/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return dom;
}
function setVal(win, el, value) {
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}

console.log('GRADE STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'grade-calculator', 'index.html'), 'utf8');
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/grade-calculator/">'), 'grade: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'grade: og:image present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/grade-calculator/">'), 'grade: og:url present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'grade: twitter card present');
  ok(html.includes('G-KX85CZXTR4'), 'grade: GA4 tag present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'grade: no external resource loads except the GA4 tag');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'grade: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Grade Calculator' && app.url === 'https://toolsdaily.vercel.app/grade-calculator/' && app.offers.price === '0', 'grade: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 4, 'grade: 4 visible FAQs');
    ok(JSON.stringify(visible) === JSON.stringify(schema), 'grade: FAQPage schema exactly matches the visible FAQs');
  }
  ok(html.includes('Calculators · No. 90'), 'grade: eyebrow Calculators No. 89');
  ok(html.includes('103 tools'), 'grade: footer tool count 98');
  ok((html.match(/<h1/g) || []).length === 1, 'grade: exactly one h1');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'grade: no emoji anywhere');
  const ids = ['rows', 'add-row', 'mode-weighted', 'mode-final', 'cur-grade', 'final-weight', 'desired-grade', 'calc-final', 'results', 'r-average', 'r-letter', 'r-needed', 'download', 'msg'];
  for (const id of ids) ok(html.includes('id="' + id + '"'), 'grade: id #' + id + ' present');
  ok((html.match(/id="download"/g) || []).length === 1, 'grade: exactly one download button');
  ok(html.includes('Download summary (.txt)'), 'grade: download button label correct');
  ok(html.includes('download="grade-summary.txt"'), 'grade: hidden anchor downloads grade-summary.txt');
  ok(html.includes("addRow('Homework', 85, 30)"), 'grade: sample row Homework 85/30 pre-loaded');
  ok(html.includes("addRow('Midterm', 92, 30)"), 'grade: sample row Midterm 92/30 pre-loaded');
  ok(html.includes("addRow('Quiz', 78, 40)"), 'grade: sample row Quiz 78/40 pre-loaded');
  ok(html.includes('../assets/design.css'), 'grade: uses shared design.css');
  ok(html.includes('href="../"') && html.includes('ToolsDaily'), 'grade: header logo links home');
}

console.log('GRADE LOGIC');
{
  const dom = await loadPage('grade-calculator/');
  const win = dom.window;
  const TD = win.TD_grade;
  ok(TD && typeof TD.calcWeighted === 'function' && typeof TD.finalNeeded === 'function' && typeof TD.letterGrade === 'function' && typeof TD.buildSummary === 'function', 'grade: window.TD_grade exposes all pure functions');

  // Exact brief values: weighted sample
  const sample = [
    { name: 'Homework', score: 85, weight: 30 },
    { name: 'Midterm', score: 92, weight: 30 },
    { name: 'Quiz', score: 78, weight: 40 },
  ];
  const w = TD.calcWeighted(sample);
  ok(!w.error, 'grade: weighted sample has no error');
  ok(w.average === 84.3, 'grade: weighted sample average is 84.30');
  ok(w.letter === 'B', 'grade: weighted sample letter is B');
  ok(w.totalWeight === 100, 'grade: weighted sample total weight is 100');
  ok(w.warning === null, 'grade: weighted sample has no weight warning');
  ok(w.count === 3, 'grade: weighted sample counts 3 assignments');

  // Letter-grade boundaries
  ok(TD.letterGrade(90) === 'A', 'grade: letter 90 -> A');
  ok(TD.letterGrade(100) === 'A', 'grade: letter 100 -> A');
  ok(TD.letterGrade(89.99) === 'B', 'grade: letter 89.99 -> B');
  ok(TD.letterGrade(80) === 'B', 'grade: letter 80 -> B');
  ok(TD.letterGrade(79.99) === 'C', 'grade: letter 79.99 -> C');
  ok(TD.letterGrade(70) === 'C', 'grade: letter 70 -> C');
  ok(TD.letterGrade(69.99) === 'D', 'grade: letter 69.99 -> D');
  ok(TD.letterGrade(60) === 'D', 'grade: letter 60 -> D');
  ok(TD.letterGrade(59.99) === 'F', 'grade: letter 59.99 -> F');
  ok(TD.letterGrade(0) === 'F', 'grade: letter 0 -> F');
  ok(TD.letterGrade(NaN) === null, 'grade: letter NaN -> null');

  // Weight-total warnings
  const w90 = TD.calcWeighted([
    { name: 'A', score: 90, weight: 30 },
    { name: 'B', score: 80, weight: 30 },
    { name: 'C', score: 70, weight: 30 },
  ]);
  ok(w90.totalWeight === 90, 'grade: weights 30+30+30 total 90');
  ok(w90.average === 80, 'grade: weights totalling 90 normalise to average 80');
  ok(typeof w90.warning === 'string' && w90.warning.includes('90%'), 'grade: 90% total weight warns with 90%');
  ok(w90.warning.includes('100%'), 'grade: 90% warning mentions 100%');
  const w110 = TD.calcWeighted([
    { name: 'A', score: 100, weight: 50 },
    { name: 'B', score: 100, weight: 60 },
  ]);
  ok(w110.totalWeight === 110, 'grade: weights 50+60 total 110');
  ok(w110.average === 100, 'grade: weights totalling 110 normalise to average 100');
  ok(typeof w110.warning === 'string' && w110.warning.includes('110%'), 'grade: 110% total weight warns with 110%');

  // Weighted edge cases
  ok(TD.calcWeighted([]).error, 'grade: empty rows -> error');
  ok(TD.calcWeighted(null).error, 'grade: null rows -> error');
  ok(TD.calcWeighted([{ name: 'A', score: 101, weight: 50 }]).error, 'grade: score 101 -> error');
  ok(TD.calcWeighted([{ name: 'A', score: -5, weight: 50 }]).error, 'grade: score -5 -> error');
  ok(TD.calcWeighted([{ name: 'A', score: 'abc', weight: 50 }]).error, 'grade: non-numeric score -> error');
  ok(TD.calcWeighted([{ name: 'A', score: 80, weight: 101 }]).error, 'grade: weight 101 -> error');
  ok(TD.calcWeighted([{ name: 'A', score: 80, weight: -1 }]).error, 'grade: weight -1 -> error');
  ok(TD.calcWeighted([{ name: 'A', score: 50, weight: 0 }, { name: 'B', score: 60, weight: 0 }]).error, 'grade: total weight 0 -> error');
  const wZero = TD.calcWeighted([
    { name: 'A', score: 100, weight: 0 },
    { name: 'B', score: 80, weight: 100 },
  ]);
  ok(wZero.average === 80 && wZero.letter === 'B' && wZero.totalWeight === 100, 'grade: zero-weight row contributes nothing');
  const wStr = TD.calcWeighted([{ name: 'A', score: '85', weight: '30' }, { name: 'B', score: '92', weight: '70' }]);
  ok(wStr.average === 89.9, 'grade: string scores/weights accepted (85/30 + 92/70 = 89.90)');
  ok(TD.calcWeighted([{ name: 'Solo', score: 100, weight: 100 }]).average === 100, 'grade: single row 100/100 -> 100');
  ok(TD.round2(10.126) === 10.13, 'grade: round2(10.126) = 10.13');
  ok(TD.round2(0.125) === 0.13, 'grade: round2(0.125) = 0.13');
  ok(TD.MAX_ROWS === 20, 'grade: MAX_ROWS is 20');

  // Exact brief values: final exam needed
  const f = TD.finalNeeded(82, 25, 85);
  ok(!f.error, 'grade: final 82/25/85 has no error');
  ok(f.needed === 94, 'grade: final 82/25/85 needs 94.00%');
  ok(f.impossible !== true, 'grade: final 82/25/85 is reachable');
  ok(f.maxPossible === 86.5, 'grade: final 82/25/85 max possible is 86.50%');
  const fImp = TD.finalNeeded(70, 20, 90);
  ok(fImp.needed === 170, 'grade: final 70/20/90 needs 170%');
  ok(fImp.impossible === true, 'grade: final 70/20/90 is impossible');
  ok(fImp.maxPossible === 76, 'grade: final 70/20/90 max possible is 76%');

  // Final-exam edge cases
  ok(TD.finalNeeded(80, 30, 80).needed === 80, 'grade: desired == current needs exactly current (80)');
  ok(TD.finalNeeded(85, 25, 85).needed === 85, 'grade: desired == current (85) needs 85');
  ok(TD.finalNeeded(82, 0, 85).error, 'grade: final weight 0 -> error');
  ok(TD.finalNeeded(82, 0, 85).error.includes('more than 0'), 'grade: final weight 0 error explains weight must be more than 0');
  const f100 = TD.finalNeeded(82, 100, 85);
  ok(f100.needed === 85, 'grade: final weight 100 needs exactly the desired grade (85)');
  ok(TD.finalNeeded(50, 100, 90).needed === 90, 'grade: final weight 100, desired 90 needs 90');
  const fAlready = TD.finalNeeded(95, 20, 70);
  ok(fAlready.needed === -30 && fAlready.already === true, 'grade: already above target flags already (needed -30)');
  const fEdge = TD.finalNeeded(0, 50, 50);
  ok(fEdge.needed === 100 && fEdge.impossible !== true, 'grade: needing exactly 100% is reachable, not impossible');
  ok(TD.finalNeeded(0, 50, 51).impossible === true, 'grade: needing 102% is impossible');
  ok(TD.finalNeeded(100, 50, 90).needed === 80, 'grade: current 100, weight 50, desired 90 needs 80');
  ok(TD.finalNeeded(101, 25, 85).error, 'grade: current 101 -> error');
  ok(TD.finalNeeded(82, 150, 85).error, 'grade: final weight 150 -> error');
  ok(TD.finalNeeded(82, 25, -1).error, 'grade: desired -1 -> error');
  ok(TD.finalNeeded('abc', 25, 85).error, 'grade: non-numeric current -> error');
  ok(TD.finalNeeded(82, 25, 101).error, 'grade: desired 101 -> error');

  // Summary builder
  const s = TD.buildSummary(sample, w, null);
  ok(s.includes('Homework') && s.includes('Midterm') && s.includes('Quiz'), 'grade: summary lists all assignments');
  ok(s.includes('84.30%'), 'grade: summary shows 84.30% average');
  ok(s.includes('Letter grade: B'), 'grade: summary shows letter B');
  ok(s.includes('Total weight: 100%'), 'grade: summary shows total weight 100%');
  const sImp = TD.buildSummary(sample, w, fImp);
  ok(sImp.includes('Impossible') && sImp.includes('76.00%'), 'grade: impossible summary states impossible + 76.00% max');
  const sNeed = TD.buildSummary(sample, w, f);
  ok(sNeed.includes('94.00%'), 'grade: needed summary shows 94.00%');
  const sWarn = TD.buildSummary(
    [{ name: 'A', score: 90, weight: 30 }, { name: 'B', score: 80, weight: 30 }, { name: 'C', score: 70, weight: 30 }],
    w90, null);
  ok(sWarn.includes('90%'), 'grade: warning summary notes the 90% total weight');
}

console.log('GRADE UI');
{
  const dom = await loadPage('grade-calculator/');
  const win = dom.window;
  const doc = win.document;
  ok(doc.querySelectorAll('.grade-row').length === 3, 'grade ui: 3 sample rows on load');
  ok(doc.getElementById('r-average').textContent === '84.30%', 'grade ui: sample average shows 84.30%');
  ok(doc.getElementById('r-letter').textContent === 'B', 'grade ui: sample letter shows B');
  ok(doc.getElementById('r-weight').textContent === '100%', 'grade ui: sample total weight shows 100%');
  ok(doc.getElementById('msg').textContent.includes('updated'), 'grade ui: load shows updated message');

  // Edit a score live: Quiz 78 -> 88 gives (25.5 + 27.6 + 35.2) = 88.30
  const rows = doc.querySelectorAll('.grade-row');
  setVal(win, rows[2].querySelector('.g-score'), '88');
  ok(doc.getElementById('r-average').textContent === '88.30%', 'grade ui: editing Quiz to 88 updates average to 88.30%');
  setVal(win, rows[2].querySelector('.g-score'), '78');
  ok(doc.getElementById('r-average').textContent === '84.30%', 'grade ui: restoring Quiz to 78 restores 84.30%');

  // Weight warning in the UI: change weights to 30/30/30 = 90%
  setVal(win, rows[2].querySelector('.g-weight'), '30');
  ok(doc.getElementById('msg').textContent.includes('90%'), 'grade ui: total weight 90% shows warning with 90%');
  ok(doc.getElementById('r-weight').textContent === '90%', 'grade ui: total weight stat shows 90%');
  setVal(win, rows[2].querySelector('.g-weight'), '40');
  ok(doc.getElementById('msg').textContent.includes('updated'), 'grade ui: restoring weights clears the warning');

  // Add then remove a row
  doc.getElementById('add-row').click();
  ok(doc.querySelectorAll('.grade-row').length === 4, 'grade ui: Add assignment creates a 4th row');
  const newRow = doc.querySelectorAll('.grade-row')[3];
  newRow.querySelector('.rm').click();
  ok(doc.querySelectorAll('.grade-row').length === 3, 'grade ui: Remove deletes the added row');
  ok(doc.getElementById('r-average').textContent === '84.30%', 'grade ui: average back to 84.30% after removing row');

  // Mode switch to final exam (defaults 82 / 25 / 85)
  doc.getElementById('mode-final').click();
  ok(doc.getElementById('mode-final').getAttribute('aria-pressed') === 'true', 'grade ui: final tab aria-pressed true');
  ok(!doc.getElementById('panel-final').classList.contains('hidden'), 'grade ui: final panel visible after switch');
  ok(doc.getElementById('panel-weighted').classList.contains('hidden'), 'grade ui: weighted panel hidden after switch');
  ok(doc.getElementById('r-needed').textContent === '94.00%', 'grade ui: final tab auto-shows 94.00% needed');
  ok(!doc.getElementById('final-result-line').classList.contains('hidden'), 'grade ui: final result line visible');

  // Impossible case in the UI: desired 90 with current 70 / weight 20
  setVal(win, doc.getElementById('cur-grade'), '70');
  setVal(win, doc.getElementById('final-weight'), '20');
  setVal(win, doc.getElementById('desired-grade'), '90');
  doc.getElementById('calc-final').click();
  ok(doc.getElementById('r-needed').textContent === '170.00%', 'grade ui: impossible case shows 170.00% needed');
  ok(doc.getElementById('final-msg').textContent.includes('Impossible'), 'grade ui: impossible case shows impossible message');
  ok(doc.getElementById('final-msg').textContent.includes('76.00%'), 'grade ui: impossible message gives 76.00% max');

  // Back to reachable, then back to weighted mode
  setVal(win, doc.getElementById('cur-grade'), '82');
  setVal(win, doc.getElementById('final-weight'), '25');
  setVal(win, doc.getElementById('desired-grade'), '85');
  ok(doc.getElementById('r-needed').textContent === '94.00%', 'grade ui: restoring final inputs shows 94.00% again');
  doc.getElementById('mode-weighted').click();
  ok(!doc.getElementById('panel-weighted').classList.contains('hidden'), 'grade ui: weighted panel visible after switching back');
  ok(doc.getElementById('mode-weighted').getAttribute('aria-pressed') === 'true', 'grade ui: weighted tab aria-pressed true');

  // Download button (jsdom has no URL.createObjectURL — stub it like the GPA test).
  win.URL.createObjectURL = () => 'blob:fake';
  doc.getElementById('download').click();
  ok(doc.getElementById('dl').getAttribute('href') === 'blob:fake', 'grade ui: download link points at blob URL');
  ok(doc.getElementById('msg').textContent.includes('Downloaded grade-summary.txt'), 'grade ui: download reports grade-summary.txt');
  ok(doc.getElementById('dl').getAttribute('download') === 'grade-summary.txt', 'grade ui: hidden anchor filename is grade-summary.txt');
}

console.log(`\nGRADE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
