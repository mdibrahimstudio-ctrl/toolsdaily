// Logic + UI tests for the Invoice Generator (2026-12-05 daily tool, batch 15).
// Static markup checks (logic-fuelcost style) + pure-logic tests for calc() +
// a jsdom test driving the REAL page over a local server (logic-v2 pattern).
// Run: cd ~/workspace/tools-site && node tests/logic-invoice.test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire('/tmp/tooltests/package.json');
const requireSite = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require('jsdom');
const PDFLibNode = requireSite(path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'assets/vendor/pdf-lib.min.js'));

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8814;
const BASE = `http://127.0.0.1:${PORT}/`;
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const round2 = (n) => Math.round(n * 100) / 100;

// pdf-lib flate-compresses content streams AND writes drawn text as hex
// strings, so a raw-bytes search misses every time. Inflate each stream
// first, then check the plain string, then its hex encoding.
function pdfTextContent(bytes) {
  const raw = Buffer.from(bytes).toString('latin1');
  let out = raw;
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { out += '\n' + zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { /* not a flate stream */ }
  }
  return out;
}
function pdfContains(bytes, str) {
  const content = pdfTextContent(bytes);
  if (content.includes(str)) return 'plain';
  const hex = Buffer.from(str, 'latin1').toString('hex');
  if (content.toLowerCase().includes(hex)) return 'hex';
  return null;
}

const html = fs.readFileSync(path.join(SITE, 'invoice-generator', 'index.html'), 'utf8');

console.log('INVOICE STATIC');
{
  ok(html.includes('<link rel="canonical" href="https://toolsdaily.vercel.app/invoice-generator/">'), 'invoice: canonical present');
  ok(html.includes('<meta property="og:image" content="https://toolsdaily.vercel.app/assets/og-image.png">'), 'invoice: og:image present');
  ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), 'invoice: twitter card present');
  ok(html.includes('<meta property="og:url" content="https://toolsdaily.vercel.app/invoice-generator/">'), 'invoice: og:url present');
  ok([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].every((m) => m[1] === 'https://www.googletagmanager.com/gtag/js?id=G-KX85CZXTR4'), 'invoice: no external resource loads except the GA4 tag');
  ok(html.includes('G-KX85CZXTR4'), 'invoice: GA4 tag present');
  ok(html.includes('<link rel="stylesheet" href="../assets/design.css">') && !html.includes('style.css'), 'invoice: Workbench design.css, no old style.css');
  ok(html.includes('<script src="../assets/site.js"></script>'), 'invoice: site.js loaded at end');
  ok(html.includes('<a class="skip" href="#tool">Skip to tool</a>'), 'invoice: skip link present');
  ok(html.includes('id="theme-toggle"'), 'invoice: theme toggle present');
  ok(html.includes('<script src="../assets/vendor/pdf-lib.min.js"></script>'), 'invoice: vendored pdf-lib loaded (local, no CDN)');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
  ok(Array.isArray(data) && data.length === 2, 'invoice: JSON-LD parses as [WebApplication, FAQPage]');
  if (Array.isArray(data)) {
    const app = data.find((d) => d['@type'] === 'WebApplication');
    const faq = data.find((d) => d['@type'] === 'FAQPage');
    ok(app && app.name === 'Invoice Generator' && app.url === 'https://toolsdaily.vercel.app/invoice-generator/' && app.offers.price === '0', 'invoice: WebApplication schema fields correct');
    const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
      .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
    const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
    ok(JSON.stringify(visible) === JSON.stringify(schema), `invoice: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    ok(visible.length === 3, 'invoice: exactly 3 visible FAQs');
  }
  ok(html.includes('<p class="eyebrow">PDF Tools · No. 102</p>'), 'invoice: eyebrow is PDF Tools · No. 102');
  ok((html.match(/<h1/g) || []).length === 1, 'invoice: exactly ONE h1');
  ok(html.includes('<h1 class="rise rise-1">Invoice Generator</h1>'), 'invoice: h1 present');
  ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/u.test(html), 'invoice: no emoji anywhere in the page');
  ok(html.includes('<p>103 tools · New tools added regularly.</p>'), 'invoice: footer counts 103 tools');
  const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
  const related = ['pdf-merge', 'image-to-pdf', 'salary-pay-calculator', 'vat-tax-calculator', 'pdf-to-word'];
  ok((nav.match(/<li>/g) || []).length === related.length && related.every((s) => nav.includes(`href="../${s}/"`)), 'invoice: More-tools nav links exactly its 5 related tools');
  const dlButtons = [...html.matchAll(/<button[^>]*\bid="download"[^>]*>/g)];
  ok(dlButtons.length === 1, 'invoice: EXACTLY ONE visible download button with id="download"');
  ok(html.includes('<a class="btn hidden" id="dl" href="#" download="invoice.pdf">'), 'invoice: hidden <a id="dl"> present');
  const requiredIds = ['biz-name', 'biz-contact', 'client-name', 'client-contact', 'inv-number', 'issue-date', 'due-date', 'items-body', 'add-item', 'tax', 'tax-label', 'notes', 'r-subtotal', 'r-tax', 'r-total', 'totals', 'download', 'dl', 'msg'];
  for (const id of requiredIds) {
    ok(html.includes(`id="${id}"`), `invoice: element #${id} exists`);
  }
  ok(html.includes('MAX_ITEMS = 12'), 'invoice: 12-item cap documented in the code');
}

/* ---------------- LOCAL SERVER + JSDOM ---------------- */
let server = null;
// Server probe via node:http — NOT undici fetch(): fetch() against
// `python3 -m http.server` intermittently crashes the whole process with
// undici's `assert(!this.paused)` in Parser.finish (socket-end race;
// reproduced 1-in-6 runs, no TOTAL line, orphaned server). node:http
// handles the server's `Connection: close` cleanly.
function isUp() {
  return new Promise((resolve) => {
    const req = http.get(BASE, (res) => { res.resume(); res.on('end', () => resolve(true)); });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}
async function startServer() {
  // Reuse a server if one is already listening on 8814 (e.g. a previous
  // run's leftover) — avoids a bind race. Only spawn when nothing responds.
  if (await isUp()) return;
  server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: SITE, stdio: 'ignore' });
  const t0 = Date.now();
  for (;;) {
    if (await isUp()) return;
    if (Date.now() - t0 > 10000) throw new Error('http.server did not start in 10s');
    await sleep(200);
  }
}
async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.__capturedBlob = null;
      window.URL.createObjectURL = (blob) => { window.__capturedBlob = blob; return 'blob:mock-invoice'; };
      window.URL.revokeObjectURL = () => {};
    },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 8000);
  });
  await sleep(300);
  return dom;
}
function setVal(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}
function setRow(win, i, desc, qty, price) {
  const rows = win.document.querySelectorAll('#items-body tr');
  const tr = rows[i];
  const set = (cls, v) => { const el = tr.querySelector(cls); el.value = v; el.dispatchEvent(new win.Event('input', { bubbles: true })); };
  set('.desc', desc); set('.qty', qty); set('.price', price);
}

let exitCode = 0;
try {
  await startServer();
  const dom = await loadPage('invoice-generator/');
  const w = dom.window;
  const TD = w.TD_invoice;
  ok(TD && typeof TD.calc === 'function' && typeof TD.buildInvoicePdf === 'function', 'TD_invoice exposed with calc and buildInvoicePdf');
  ok(typeof w.PDFLib === 'object' && typeof w.PDFLib.PDFDocument === 'function', 'vendored PDFLib global is available on the page');
  ok(TD.MAX_ITEMS === 12, 'TD_invoice.MAX_ITEMS is 12');

  console.log('INVOICE CALC (pure logic, real page function)');
  {
    // Hand-verified sample: Design work 2 x $150 = $300, Hosting 1 x $50 = $50
    // subtotal $350.00; tax 10% = $35.00; total $385.00.
    const items = [{ description: 'Design work', qty: 2, unitPrice: 150 }, { description: 'Hosting', qty: 1, unitPrice: 50 }];
    let r = TD.calc(items, 10);
    ok(r.lines.length === 2, 'sample: 2 lines');
    ok(r.lines[0].amount === 300 && r.lines[1].amount === 50, 'sample: line amounts 300.00 and 50.00 (2x150, 1x50)');
    ok(r.subtotal === 350.00, 'sample: subtotal = $350.00 (300 + 50)');
    ok(r.tax === 35.00, 'sample: tax = $35.00 (10% of 350)');
    ok(r.total === 385.00, 'sample: total = $385.00 (350 + 35)');

    // Tax 0% -> total = subtotal.
    r = TD.calc(items, 0);
    ok(r.tax === 0 && r.total === 350.00, 'tax 0%: tax $0.00, total = subtotal $350.00');

    // Rounding: 3 x $33.33 = $99.99.
    r = TD.calc([{ description: 'Widget', qty: 3, unitPrice: 33.33 }], 0);
    ok(r.lines[0].amount === 99.99 && r.subtotal === 99.99 && r.total === 99.99, 'rounding: 3 x $33.33 = $99.99');

    // Tax rounding: 7.5% of $99.99 = $7.49925 -> $7.50; total $107.49.
    r = TD.calc([{ description: 'Widget', qty: 3, unitPrice: 33.33 }], 7.5);
    ok(r.tax === 7.50 && r.total === 107.49, 'tax rounding: 7.5% of 99.99 = $7.50, total $107.49');

    // Qty 0 / negative qty / negative price rows are excluded.
    r = TD.calc([
      { description: 'Zero qty', qty: 0, unitPrice: 100 },
      { description: 'Negative qty', qty: -2, unitPrice: 100 },
      { description: 'Negative price', qty: 1, unitPrice: -5 },
      { description: 'Good', qty: 1, unitPrice: 10 },
    ], 0);
    ok(r.lines.length === 1 && r.lines[0].description === 'Good' && r.subtotal === 10, 'qty 0, negative qty and negative price rows are excluded');

    // A $0.00 unit price stays in as a free item.
    r = TD.calc([{ description: 'Free setup', qty: 1, unitPrice: 0 }], 0);
    ok(r.lines.length === 1 && r.lines[0].amount === 0 && r.subtotal === 0, '$0.00 price kept as a free item (amount $0.00)');

    // Empty / blank inputs.
    r = TD.calc([], 10);
    ok(r.lines.length === 0 && r.subtotal === 0 && r.tax === 0 && r.total === 0, 'empty items -> all zeros');
    r = TD.calc([{ description: 'Blank qty', qty: NaN, unitPrice: 10 }], 10);
    ok(r.lines.length === 0, 'NaN qty row excluded');
    r = TD.calc([{ description: 'x', qty: 2, unitPrice: 19.99 }], -5);
    ok(r.tax === 0 && r.total === 39.98, 'negative tax % treated as 0 (2 x 19.99 = 39.98)');

    // Fractional quantities and unit-price cent rounding.
    r = TD.calc([{ description: 'Hours', qty: 1.5, unitPrice: 40 }], 0);
    ok(r.lines[0].amount === 60, 'fractional qty: 1.5 x $40 = $60.00');
    r = TD.calc([{ description: 'Odd cents', qty: 2, unitPrice: 10.005 }], 0);
    ok(r.lines[0].unitPrice === 10.01 && r.lines[0].amount === 20.02, 'unit price rounds to cents first: $10.005 -> $10.01, 2 x = $20.02');
  }

  console.log('INVOICE PDF (buildInvoicePdf, real page function)');
  const sampleData = {
    businessName: 'Acme Studio',
    businessContact: '12 Market Street · hello@acme.example',
    clientName: 'Jane Cooper',
    clientContact: '8 River Road · jane@example.com',
    invoiceNumber: 'INV-20261205-001',
    issueDate: '2026-12-05',
    dueDate: '2026-12-19',
    items: [{ description: 'Design work', qty: 2, unitPrice: 150 }, { description: 'Hosting', qty: 1, unitPrice: 50 }],
    taxPct: 10,
    notes: 'Payment due within 14 days.',
  };
  let pdfBytes = null;
  {
    pdfBytes = await TD.buildInvoicePdf(sampleData);
    ok(pdfBytes instanceof w.Uint8Array || pdfBytes instanceof Uint8Array, 'buildInvoicePdf returns a Uint8Array');
    ok(Buffer.from(pdfBytes).toString('latin1', 0, 4) === '%PDF', 'PDF bytes start with %PDF');
    ok(pdfBytes.length > 1000, `PDF is a real document (${pdfBytes.length} bytes)`);
    // NOTE: page-produced bytes are jsdom-realm Uint8Arrays; Node pdf-lib's
    // type check rejects them, so convert with Uint8Array.from() first
    // (same cross-realm quirk logic-v2 documents for the other direction).
    const doc = await PDFLibNode.PDFDocument.load(Uint8Array.from(pdfBytes));
    ok(doc.getPageCount() === 1, 'sample invoice renders on exactly 1 page');
    const pg = doc.getPage(0);
    ok(Math.round(pg.getWidth()) === 595 && Math.round(pg.getHeight()) === 842, 'page is A4 (595 x 842 pt)');
    const foundInv = pdfContains(pdfBytes, 'INV-20261205-001');
    ok(foundInv !== null, `raw PDF text stream contains the invoice number (found as ${foundInv || 'NOT FOUND'})`);
    const foundTotal = pdfContains(pdfBytes, '385.00');
    ok(foundTotal !== null, `raw PDF text stream contains the total 385.00 (found as ${foundTotal || 'NOT FOUND'})`);
    ok(pdfContains(pdfBytes, 'Thank you for your business.') !== null, 'raw PDF contains the thank-you line');
    ok(pdfContains(pdfBytes, 'Acme Studio') !== null, 'raw PDF contains the business name');
    ok(pdfContains(pdfBytes, 'Jane Cooper') !== null, 'raw PDF contains the client name');

    // 12 items still fit on one page.
    const many = Array.from({ length: 12 }, (_, i) => ({ description: 'Item ' + (i + 1), qty: 1, unitPrice: 10 }));
    const twelve = await TD.buildInvoicePdf({ ...sampleData, items: many, taxPct: 0 });
    ok((await PDFLibNode.PDFDocument.load(Uint8Array.from(twelve))).getPageCount() === 1, '12 items still fit on exactly 1 page');

    // Validation: buildInvoicePdf throws on missing data.
    const throws = async (patch, label) => {
      let threw = false;
      try { await TD.buildInvoicePdf({ ...sampleData, ...patch }); } catch (e) { threw = true; }
      ok(threw, `buildInvoicePdf throws: ${label}`);
    };
    await throws({ businessName: '' }, 'missing business name');
    await throws({ businessName: '   ' }, 'blank business name');
    await throws({ clientName: '' }, 'missing client name');
    await throws({ invoiceNumber: '' }, 'missing invoice number');
    await throws({ items: [] }, 'no line items');
    await throws({ items: [{ description: 'Free', qty: 1, unitPrice: 0 }] }, 'only $0.00 items (no amount > 0)');
    await throws({ items: [{ description: 'Zero', qty: 0, unitPrice: 100 }] }, 'only qty-0 rows');
    await throws({ items: Array.from({ length: 13 }, () => ({ description: 'x', qty: 1, unitPrice: 1 })) }, '13 items exceeds the 12-item cap');
    // Dates default when omitted.
    const noDates = await TD.buildInvoicePdf({ ...sampleData, issueDate: '', dueDate: '' });
    ok((await PDFLibNode.PDFDocument.load(Uint8Array.from(noDates))).getPageCount() === 1, 'missing dates default to today / +14 days and still build');
  }

  console.log('INVOICE UI (jsdom, real page)');
  {
    // Defaults from today's date.
    const now = new Date();
    const stamp = String(now.getFullYear()) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    ok(w.document.querySelector('#inv-number').value === 'INV-' + stamp + '-001', `default invoice number is INV-${stamp}-001`);
    ok(w.document.querySelector('#issue-date').value === iso(now), 'default issue date is today');
    ok(w.document.querySelector('#due-date').value === iso(new Date(now.getTime() + 14 * 86400000)), 'default due date is today + 14 days');
    ok(w.document.querySelectorAll('#items-body tr').length === 2, 'page starts with 2 blank item rows');
    ok(w.document.querySelector('#r-subtotal').textContent === '$0.00', 'totals start at $0.00');

    // Fill the hand-verified sample through the DOM; totals update live.
    setVal(w, '#biz-name', 'Acme Studio');
    setVal(w, '#biz-contact', '12 Market Street · hello@acme.example');
    setVal(w, '#client-name', 'Jane Cooper');
    setVal(w, '#client-contact', '8 River Road · jane@example.com');
    setVal(w, '#inv-number', 'INV-20261205-001');
    setVal(w, '#issue-date', '2026-12-05');
    setVal(w, '#due-date', '2026-12-19');
    setRow(w, 0, 'Design work', '2', '150');
    setRow(w, 1, 'Hosting', '1', '50');
    setVal(w, '#tax', '10');
    ok(w.document.querySelector('#r-subtotal').textContent === '$350.00', 'UI live subtotal shows $350.00');
    ok(w.document.querySelector('#r-tax').textContent === '$35.00', 'UI live tax shows $35.00');
    ok(w.document.querySelector('#r-total').textContent === '$385.00', 'UI live total shows $385.00');
    ok(w.document.querySelector('#tax-label').textContent === 'Tax (10%)', 'UI tax label shows 10%');
    const amts = [...w.document.querySelectorAll('#items-body .amt')].map((e) => e.textContent);
    ok(amts[0] === '$300.00' && amts[1] === '$50.00', 'UI per-row amounts show $300.00 and $50.00');

    // Tax 0% through the UI.
    setVal(w, '#tax', '0');
    ok(w.document.querySelector('#r-tax').textContent === '$0.00' && w.document.querySelector('#r-total').textContent === '$350.00', 'UI tax 0%: total = subtotal $350.00');
    setVal(w, '#tax', '10');

    // Qty 0 row drops out of the totals live.
    setRow(w, 0, 'Design work', '0', '150');
    ok(w.document.querySelector('#r-subtotal').textContent === '$50.00', 'UI qty 0: subtotal drops to $50.00 (Hosting only)');
    setRow(w, 0, 'Design work', '2', '150');
    ok(w.document.querySelector('#r-subtotal').textContent === '$350.00', 'UI qty restored: subtotal back to $350.00');

    // Download: generates the PDF, sets the hidden link, downloads nothing on error.
    w.document.querySelector('#download').click();
    await sleep(800);
    ok(w.document.querySelector('#msg').textContent.includes('INV-20261205-001') && w.document.querySelector('#msg').textContent.includes('$385.00'), 'UI download success message names the invoice and the $385.00 total');
    ok(w.document.querySelector('#msg').className.includes('ok'), 'UI download success message uses the ok style');
    ok(w.document.querySelector('#dl').getAttribute('href') === 'blob:mock-invoice', 'UI download sets #dl href to the created blob URL');
    ok(w.document.querySelector('#dl').getAttribute('download') === 'INV-20261205-001.pdf', 'UI download filename is the invoice number + .pdf');
    ok(w.document.querySelector('#download').textContent === 'Download invoice PDF', 'UI download button label is restored after generating');
    const captured = w.__capturedBlob;
    if (captured && typeof captured.arrayBuffer === 'function') {
      const buf = new Uint8Array(await captured.arrayBuffer());
      ok(Buffer.from(buf).toString('latin1', 0, 4) === '%PDF', 'captured download blob starts with %PDF');
      ok((await PDFLibNode.PDFDocument.load(Uint8Array.from(buf))).getPageCount() === 1, 'captured download blob parses as a 1-page PDF');
      ok(pdfContains(buf, 'INV-20261205-001') !== null, 'captured download blob contains the invoice number');
    } else {
      ok(false, 'captured download blob readable via arrayBuffer (jsdom Blob)');
    }

    // Error path: missing business name -> clear error, no download.
    w.__capturedBlob = null;
    w.document.querySelector('#dl').setAttribute('href', '#');
    setVal(w, '#biz-name', '');
    w.document.querySelector('#download').click();
    await sleep(400);
    ok(w.document.querySelector('#msg').textContent.includes('business name'), 'UI error names the missing business name');
    ok(w.document.querySelector('#msg').className.includes('err'), 'UI error uses the err style');
    ok(w.document.querySelector('#dl').getAttribute('href') === '#', 'UI error path downloads nothing (#dl href stays #)');
    ok(w.__capturedBlob === null, 'UI error path creates no blob');
    setVal(w, '#biz-name', 'Acme Studio');

    // Error path: no items with amount > 0.
    setRow(w, 0, 'Design work', '0', '150');
    setRow(w, 1, 'Hosting', '0', '50');
    w.document.querySelector('#download').click();
    await sleep(400);
    ok(w.document.querySelector('#msg').textContent.includes('$0.00'), 'UI error when no item has an amount above $0.00');
    ok(w.document.querySelector('#dl').getAttribute('href') === '#', 'UI no-items error downloads nothing');
    setRow(w, 0, 'Design work', '2', '150');
    setRow(w, 1, 'Hosting', '1', '50');

    // Add-item cap: 2 rows -> add 10 -> 12 rows, button disables.
    for (let i = 0; i < 10; i++) w.document.querySelector('#add-item').click();
    ok(w.document.querySelectorAll('#items-body tr').length === 12, 'Add item grows the table to 12 rows');
    ok(w.document.querySelector('#add-item').disabled === true, 'Add item disables at 12 rows');
    w.document.querySelector('#add-item').click();
    ok(w.document.querySelectorAll('#items-body tr').length === 12, 'Add item at the cap adds no 13th row');
    // Remove one row -> button re-enables.
    w.document.querySelector('#items-body tr:last-child .remove-item').click();
    ok(w.document.querySelectorAll('#items-body tr').length === 11, 'Remove deletes a row (11 left)');
    ok(w.document.querySelector('#add-item').disabled === false, 'Add item re-enables after removing a row');
    // Removing all rows leaves one blank row.
    for (let i = 0; i < 11; i++) {
      const btn = w.document.querySelector('#items-body tr .remove-item');
      if (btn) btn.click();
    }
    ok(w.document.querySelectorAll('#items-body tr').length === 1, 'removing every row leaves one blank row');
    ok(w.document.querySelector('#r-subtotal').textContent === '$0.00', 'totals reset to $0.00 with no items');
  }
  dom.window.close();
} catch (e) {
  fail++;
  console.log('  FAIL test harness error:', e && e.message ? e.message : e);
  exitCode = 1;
} finally {
  if (server) server.kill();
}

console.log(`\nLOGIC-INVOICE TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail || exitCode ? 1 : 0);
