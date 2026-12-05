// Logic + UI tests for Extract Text from PDF (homepage card No. 88).
// Drives the real page code through jsdom; core functions are window.TD_pdftext.
// Extraction uses the REAL vendored pdf.js (pdf.js 3.11, fake-worker path in
// jsdom) against tests/sample-a.pdf (2 text pages) and tests/sample-photo.pdf
// (image-only, no embedded text), plus a hand-rolled fake pdfjsLib.
// Run: TD_BASE=http://127.0.0.1:8809/ node tests/logic-pdftext.test.mjs  (from ~/workspace/tools-site)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/tooltests/package.json');
const { JSDOM, VirtualConsole } = require('jsdom');

const BASE = process.env.TD_BASE || 'http://127.0.0.1:8809/';
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const stripTags = (s) => s.replace(/<[^>]*>/g, '');
async function waitFor(fn, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    try { if (fn()) return true; } catch { /* keep waiting */ }
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(100);
  }
}

async function loadPage(p) {
  const vc = new VirtualConsole();
  let jsErrors = 0;
  const errors = [];
  vc.on('jsdomError', (e) => {
    const m = String((e && e.message) || e);
    // External-resource failures and jsdom's unimplemented navigation are
    // environment limits, not page JS errors.
    if (/Could not load|Not implemented/i.test(m)) return;
    jsErrors++;
    errors.push(m);
  });
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    // jsdom has no URL.createObjectURL: supply the missing browser API so
    // the page takes its real blob-download path (as in a browser) instead
    // of its data-URI fallback. Blobs are kept on __tdBlobs for content checks.
    beforeParse(window) {
      // pdf.js's no-worker path uses structuredClone + streams, which this
      // jsdom version does not provide. Real browsers have them natively.
      if (typeof window.structuredClone !== 'function') window.structuredClone = structuredClone;
      if (typeof window.ReadableStream !== 'function') window.ReadableStream = ReadableStream;
      if (typeof window.WritableStream !== 'function') window.WritableStream = WritableStream;
      if (typeof window.TransformStream !== 'function') window.TransformStream = TransformStream;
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
    setTimeout(res, 8000);
  });
  await sleep(200);
  return { dom, jsErrors, errors };
}

const DESC = 'Extract all the text from a PDF in your browser — free, no sign-up, no uploads. Copy the text or download it as a .txt file.';
const TITLE = 'Extract Text from PDF — Free PDF Text Extractor — ToolsDaily';

console.log('PDFTEXT STATIC');
{
  const html = fs.readFileSync(path.join(SITE, 'extract-text-from-pdf', 'index.html'), 'utf8');
  ok(html.includes('<p class="eyebrow">PDF Tools · No. 88</p>'), 'pdftext: eyebrow is PDF Tools · No. 88');
  ok(html.includes('<h1 class="rise rise-1">Extract Text from PDF</h1>'), 'pdftext: H1 is the tool name');
  ok((html.match(/<h1/g) || []).length === 1, 'pdftext: exactly one H1');
  ok(html.includes('<title>' + TITLE + '</title>'), 'pdftext: title is the tool name + tagline');
  ok(TITLE.length <= 60, `pdftext: title is ${TITLE.length} chars (<= 60)`);
  ok(html.includes('<meta name="description" content="' + DESC + '">'), 'pdftext: meta description is verbatim');
  ok(DESC.length <= 160, `pdftext: meta description is ${DESC.length} chars (<= 160)`);
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/extract-text-from-pdf/">'), 'pdftext: canonical present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/extract-text-from-pdf/">'), 'pdftext: og:url present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'pdftext: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'pdftext: twitter card present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">'), 'pdftext: design.css stylesheet linked');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'pdftext: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'pdftext: skip link present');
  ok(html.includes("try{var t=localStorage.getItem('td-theme');"), 'pdftext: theme-init script present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'pdftext: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'pdftext: GA4 tag present');
  ok(html.includes('<script src="../assets/vendor/pdf.min.js"></script>'), 'pdftext: vendored pdf.min.js loaded');
  ok(html.includes("pdfjsLib.GlobalWorkerOptions.workerSrc = '../assets/vendor/pdf.worker.min.js'"), 'pdftext: pdf.js worker points at the vendored worker');
  ok(html.includes('pdfjsLib.getDocument'), 'pdftext: getDocument pattern present');
  ok(html.includes('page.getTextContent()'), 'pdftext: getTextContent pattern present');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'pdftext: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Extract Text from PDF' && app.url === 'https://toolsdaily.vercel.app/extract-text-from-pdf/' && app.offers.price === '0', 'pdftext: WebApplication schema fields correct');
    ok(app && app.description === DESC, 'pdftext: WebApplication description is verbatim');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(stripTags(m[2]).trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(visible.length === 3 && JSON.stringify(visible) === JSON.stringify(schema), `pdftext: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    const scannedFaq = (faq ? faq.mainEntity : []).find((q) => /empty or missing/i.test(q.name));
    ok(!!scannedFaq && /scanned/i.test(scannedFaq.acceptedAnswer.text) && /OCR PDF tool/i.test(scannedFaq.acceptedAnswer.text),
      'pdftext: one FAQ honestly notes scanned/image-only PDFs have no embedded text and need the OCR PDF tool');
  }
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['ocr-pdf', 'pdf-to-word', 'pdf-merge', 'pdf-split', 'pdf-to-image'];
  ok((nav.match(/<li>/g) || []).length === related.length, 'pdftext: More-tools nav has exactly 5 links');
  ok(related.every((s) => nav.includes(`href="../${s}/"`)), 'pdftext: More-tools nav links the 5 related tools');
  ok(nav.includes('>OCR PDF<') && nav.includes('>PDF to Word<') && nav.includes('>PDF Merge<') && nav.includes('>PDF Split<') && nav.includes('>PDF to JPG/PNG<'), 'pdftext: More-tools nav uses the tools’ display names');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'pdftext: footer says 103 tools');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), 'pdftext: no emoji anywhere on the page');
  const downloadButtons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)]
    .filter((m) => /Download/i.test(m[1]));
  ok(downloadButtons.length === 1, `pdftext: exactly ONE visible download button (${downloadButtons.length})`);
  ok(html.includes('id="download"') && html.includes('Download .txt'), 'pdftext: download button reads "Download .txt"');
  ok(html.includes('id="dl"') && html.includes('href="#"') && html.includes('download="extracted-text.txt"'), 'pdftext: hidden #dl anchor starts at href="#" with download="extracted-text.txt"');
  ok(html.includes('never leave your device'), 'pdftext: privacy note present');
  ok(html.includes('Extract text from a PDF first'), 'pdftext: early-download hint wording present');
  for (const id of ['file', 'drop', 'file-name', 'extract', 'clear', 'copy', 'download', 'dl', 'output', 'page-break', 'page-headers', 'stats', 'st-pages', 'st-words', 'st-chars', 'progress', 'bar-wrap', 'bar', 'msg']) {
    ok(html.includes(`id="${id}"`), `pdftext: element #${id} present`);
  }
  for (const s of related) {
    ok(fs.existsSync(path.join(SITE, s, 'index.html')), `pdftext: related tool page ${s}/ exists`);
  }
}

console.log('PDFTEXT CORE');
{
  const { dom, jsErrors, errors } = await loadPage('extract-text-from-pdf/');
  const w = dom.window, TD = w.TD_pdftext;
  ok(jsErrors === 0, `pdftext: zero JS errors on load (${jsErrors})${errors.length ? ' — ' + errors.join(' | ') : ''}`);
  ok(TD && typeof TD.joinPageTexts === 'function' && typeof TD.countStats === 'function' && typeof TD.extractAllText === 'function',
    'TD_pdftext exposed with joinPageTexts, countStats and extractAllText');
  ok(typeof w.pdfjsLib === 'object' && typeof w.pdfjsLib.getDocument === 'function', 'pdf.js (pdfjsLib) loaded from the vendored script tag');
  // Exact join outputs (blank separator is the default).
  ok(TD.joinPageTexts(['Hello world', 'Second page'], { pageBreak: 'blank', pageHeaders: false }) === 'Hello world\n\nSecond page',
    'joinPageTexts blank separator: exact output');
  ok(TD.joinPageTexts(['Hello world', 'Second page'], { pageBreak: 'single', pageHeaders: false }) === 'Hello world\nSecond page',
    'joinPageTexts single separator: exact output');
  ok(TD.joinPageTexts(['Hello world', 'Second page'], { pageBreak: 'blank', pageHeaders: true }) === '— Page 1 —\nHello world\n\n— Page 2 —\nSecond page',
    'joinPageTexts blank + headers: exact output');
  ok(TD.joinPageTexts(['Hello world', 'Second page'], { pageBreak: 'single', pageHeaders: true }) === '— Page 1 —\nHello world\n— Page 2 —\nSecond page',
    'joinPageTexts single + headers: exact output');
  ok(TD.joinPageTexts([], { pageBreak: 'blank', pageHeaders: false }) === '', 'joinPageTexts empty pages array returns ""');
  ok(TD.joinPageTexts(['Only page']) === 'Only page', 'joinPageTexts single page, no opts: exact output');
  // countStats: chars counts every character including the newline, so
  // "Hello world\nSecond page" is 11 + 1 + 11 = 23 chars (not 22).
  const st = TD.countStats('Hello world\nSecond page');
  ok(st.words === 4 && st.chars === 23 && st.lines === 2, `countStats "Hello world\\nSecond page" is {words: 4, chars: 23, lines: 2} (got ${JSON.stringify(st)})`);
  const stEmpty = TD.countStats('');
  ok(stEmpty.words === 0 && stEmpty.chars === 0 && stEmpty.lines === 0, 'countStats empty string is all zeros');
  const stWs = TD.countStats('  one   two\n\nthree  ');
  ok(stWs.words === 3 && stWs.chars === 20 && stWs.lines === 3, `countStats whitespace-heavy text counts words/lines correctly (got ${JSON.stringify(stWs)})`);
  dom.window.close();
}

console.log('PDFTEXT EXTRACTION (real pdf.js in jsdom)');
{
  const { dom } = await loadPage('extract-text-from-pdf/');
  const w = dom.window, TD = w.TD_pdftext;
  const bytesA = new Uint8Array(fs.readFileSync(path.join(SITE, 'tests/sample-a.pdf')));
  const seen = [];
  const rA = await TD.extractAllText(w.pdfjsLib, bytesA, (p) => seen.push(p.page + '/' + p.total));
  ok(rA.pages === 2, 'sample-a.pdf: extractAllText returns pages === 2');
  ok(rA.text === 'Sample A page 1\n\nSample A page 2', `sample-a.pdf: exact joined text (got ${JSON.stringify(rA.text)})`);
  ok(rA.text.includes('Sample A page 1') && rA.text.includes('Sample A page 2'), 'sample-a.pdf: text contains both pages’ known text');
  ok(Array.isArray(rA.pageTexts) && rA.pageTexts.length === 2 && rA.pageTexts[0] === 'Sample A page 1' && rA.pageTexts[1] === 'Sample A page 2',
    'sample-a.pdf: pageTexts holds the two per-page strings');
  ok(seen.join(',') === '1/2,2/2', `sample-a.pdf: onProgress reports page 1/2 then 2/2 (got ${seen.join(',')})`);
  // Single-newline + headers opts flow through extractAllText.
  const rA2 = await TD.extractAllText(w.pdfjsLib, bytesA, null, { pageBreak: 'single', pageHeaders: true });
  ok(rA2.text === '— Page 1 —\nSample A page 1\n— Page 2 —\nSample A page 2', 'sample-a.pdf with single+headers opts: exact joined text');
  // Image-only PDF: no embedded text, empty pages, no crash.
  const bytesPhoto = new Uint8Array(fs.readFileSync(path.join(SITE, 'tests/sample-photo.pdf')));
  const rP = await TD.extractAllText(w.pdfjsLib, bytesPhoto);
  ok(rP.pages === 2 && rP.text.trim() === '', `sample-photo.pdf (image-only): 2 pages, empty text (got ${JSON.stringify(rP.text)})`);
  // Errors: corrupt data and password-protected PDF throw before any text.
  let threwCorrupt = false;
  try { await TD.extractAllText(w.pdfjsLib, new Uint8Array([1, 2, 3, 4, 5])); } catch { threwCorrupt = true; }
  ok(threwCorrupt, 'corrupt buffer throws (page turns this into a friendly error)');
  let threwPass = false;
  try {
    const prot = new Uint8Array(fs.readFileSync(path.join(SITE, 'tests/sample-protected.pdf')));
    await TD.extractAllText(w.pdfjsLib, prot);
  } catch (e) { threwPass = e && e.name === 'PasswordException'; }
  ok(threwPass, 'password-protected PDF throws PasswordException (page shows the password message)');
  dom.window.close();
}

console.log('PDFTEXT EXTRACTION (hand-rolled fake pdfjsLib)');
{
  const { dom } = await loadPage('extract-text-from-pdf/');
  const w = dom.window, TD = w.TD_pdftext;
  const fakePdfjs = {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 2,
        getPage: async (n) => ({
          getTextContent: async () => ({ items: [{ str: 'Fake page ' + n, hasEOL: false }] }),
        }),
      }),
    }),
  };
  const seen = [];
  const r = await TD.extractAllText(fakePdfjs, new Uint8Array([0]), (p) => seen.push(p.page));
  ok(r.pages === 2 && r.text === 'Fake page 1\n\nFake page 2', 'fake pdfjsLib: exact joined text with default opts');
  ok(seen.join(',') === '1,2', 'fake pdfjsLib: onProgress called once per page');
  const r2 = await TD.extractAllText(fakePdfjs, new Uint8Array([0]), null, { pageBreak: 'single', pageHeaders: true });
  ok(r2.text === '— Page 1 —\nFake page 1\n— Page 2 —\nFake page 2', 'fake pdfjsLib: headers + single separator exact output');
  const emptyPdfjs = {
    getDocument: () => ({ promise: Promise.resolve({ numPages: 0, getPage: async () => { throw new Error('no pages'); } }) }),
  };
  let threwNoPages = false;
  try { await TD.extractAllText(emptyPdfjs, new Uint8Array([0])); } catch (e) { threwNoPages = e && e.message === 'NO_PAGES'; }
  ok(threwNoPages, 'fake pdfjsLib with 0 pages throws NO_PAGES');
  dom.window.close();
}

console.log('PDFTEXT UI');
{
  const { dom } = await loadPage('extract-text-from-pdf/');
  const w = dom.window;
  const q = (s) => w.document.querySelector(s);
  // Buttons visible from page load; Extract starts disabled.
  ok(!!q('#copy') && !q('#copy').classList.contains('hidden') && q('#copy').closest('.hidden') === null, 'UI load: Copy button is visible from page load');
  ok(!!q('#download') && !q('#download').classList.contains('hidden') && q('#download').closest('.hidden') === null, 'UI load: Download button is visible from page load');
  ok(q('#extract').disabled, 'UI load: Extract button starts disabled (no file chosen yet)');
  ok(q('#dl').getAttribute('href') === '#', 'UI load: hidden #dl starts at "#"');
  ok(q('#output').hasAttribute('readonly'), 'UI load: output textarea is readonly');
  // Early download click hints instead of downloading.
  q('#download').click();
  await sleep(50);
  ok(q('#msg').textContent === 'Extract text from a PDF first' && q('#msg').className === 'msg err', 'UI early download: hint shown, class "msg err", downloads nothing');
  // Early copy click hints too.
  q('#copy').click();
  await sleep(50);
  ok(q('#msg').textContent.includes('Nothing to copy yet'), 'UI early copy: hint shown');
  // Non-PDF rejection: feeding a .txt file shows a friendly error, no crash.
  const fi = q('#file');
  const txt = new w.File(['hello'], 'notes.txt', { type: 'text/plain' });
  Object.defineProperty(fi, 'files', { value: [txt], configurable: true });
  fi.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(50);
  ok(q('#msg').textContent.includes('not a PDF'), 'UI non-PDF: friendly "not a PDF" error shown');
  ok(q('#extract').disabled, 'UI non-PDF: Extract stays disabled after a non-PDF file');
  // Drive the real UI with the real sample PDF (real vendored pdf.js).
  const bytes = new Uint8Array(fs.readFileSync(path.join(SITE, 'tests/sample-a.pdf')));
  const f = new w.File([bytes], 'sample-a.pdf', { type: 'application/pdf' });
  Object.defineProperty(fi, 'files', { value: [f], configurable: true });
  fi.dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(50);
  ok(!q('#extract').disabled, 'UI file: Extract enables after choosing a PDF');
  ok(q('#msg').className === 'msg ok', 'UI file: ready message shown with class "msg ok"');
  q('#extract').click();
  const done = await waitFor(() => q('#progress').textContent.startsWith('Done'), 15000);
  ok(done, 'UI extract: progress reaches "Done"');
  ok(q('#output').value === 'Sample A page 1\n\nSample A page 2', `UI extract: output textarea holds the exact text (got ${JSON.stringify(q('#output').value)})`);
  ok(q('#progress').textContent === 'Done — extracted 2 pages.', 'UI extract: progress line reads "Done — extracted 2 pages."');
  ok(q('#st-pages').textContent === '2' && q('#st-words').textContent === '8' && q('#st-chars').textContent === '32',
    `UI extract: stats show 2 pages / 8 words / 32 chars (got ${q('#st-pages').textContent}/${q('#st-words').textContent}/${q('#st-chars').textContent})`);
  ok(!q('#stats').classList.contains('hidden'), 'UI extract: stats row is shown');
  ok(q('#msg').className === 'msg ok', 'UI extract: success message shown with class "msg ok"');
  ok(q('#dl').getAttribute('href').startsWith('blob:'), 'UI extract: hidden #dl href is a blob: URL after extraction');
  ok(q('#dl').getAttribute('download') === 'extracted-text.txt', 'UI extract: #dl download filename is extracted-text.txt');
  const blobText = await w.__tdBlobs[q('#dl').getAttribute('href')].text();
  ok(blobText === q('#output').value, 'UI extract: blob content exactly equals the textarea text');
  // Changing the page separator re-joins the stored pages live.
  q('#page-break').value = 'single';
  q('#page-break').dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(50);
  ok(q('#output').value === 'Sample A page 1\nSample A page 2', 'UI options: switching to single newline re-joins the text live');
  // Turning headers on re-joins with "— Page N —" headers.
  q('#page-headers').checked = true;
  q('#page-headers').dispatchEvent(new w.Event('change', { bubbles: true }));
  await sleep(50);
  ok(q('#output').value === '— Page 1 —\nSample A page 1\n— Page 2 —\nSample A page 2', 'UI options: headers checkbox re-joins with page headers');
  const blobText2 = await w.__tdBlobs[q('#dl').getAttribute('href')].text();
  ok(blobText2 === q('#output').value, 'UI options: blob content follows the option change');
  // Copy and Download after extraction show success messages.
  q('#copy').click();
  await sleep(50);
  ok(q('#msg').textContent === 'Extracted text copied to clipboard.' && q('#msg').className === 'msg ok', 'UI copy: success message shown with class "msg ok"');
  q('#download').click();
  await sleep(50);
  ok(q('#msg').textContent === 'Downloaded extracted-text.txt.' && q('#msg').className === 'msg ok', 'UI download: success message shown with class "msg ok"');
  // Clear resets everything, including the download link.
  q('#clear').click();
  await sleep(50);
  ok(q('#output').value === '' && q('#dl').getAttribute('href') === '#' && q('#extract').disabled && q('#stats').classList.contains('hidden'),
    'UI clear: output, download link, Extract state and stats all reset');
  dom.window.close();
}

console.log(`\nLOGIC-PDFTEXT TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
