// PDF fixture + node-level pdf-lib tests for the V2 tools (pdf-merge, pdf-split, image-to-pdf).
// Uses the site's own vendored pdf-lib (assets/vendor/pdf-lib.min.js) — the exact file the pages load.
// Generates the deploy-test fixtures tests/sample-a.pdf (2 pages) and tests/sample-b.pdf (1 page),
// each page labelled with drawn text so a human can verify a merge visually after deploy.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { PDFDocument, StandardFonts, rgb } = require(path.join(SITE, 'assets/vendor/pdf-lib.min.js'));

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const approx = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---------- fixtures ---------- */
console.log('FIXTURES');
const fixA = path.join(SITE, 'tests/sample-a.pdf');
const fixB = path.join(SITE, 'tests/sample-b.pdf');
async function makeFixture(file, label, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`${label} page ${i}`, { x: 72, y: 700, size: 24, font, color: rgb(0, 0, 0) });
  }
  fs.writeFileSync(file, await doc.save());
}
if (!fs.existsSync(fixA)) await makeFixture(fixA, 'Sample A', 2);
if (!fs.existsSync(fixB)) await makeFixture(fixB, 'Sample B', 1);
// NOTE: copy fs Buffers into clean Uint8Arrays — pdf-lib's JPEG parser trips on Node
// Buffer pool offsets ("SOI not found in JPEG"). Browsers are unaffected: File.arrayBuffer()
// returns an exact ArrayBuffer.
const u8 = (b) => new Uint8Array(b);
const bytesA = u8(fs.readFileSync(fixA));
const bytesB = u8(fs.readFileSync(fixB));
const docA = await PDFDocument.load(bytesA);
const docB = await PDFDocument.load(bytesB);
ok(docA.getPageCount() === 2, 'sample-a.pdf exists and has 2 pages');
ok(docB.getPageCount() === 1, 'sample-b.pdf exists and has 1 page');

/* ---------- merge (same copyPages path the pdf-merge page runs) ---------- */
console.log('MERGE (node, vendored pdf-lib)');
{
  const merged = await PDFDocument.create();
  for (const bytes of [bytesA, bytesB]) {
    const src = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(src, src.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  const out = await merged.save();
  const check = await PDFDocument.load(out);
  ok(check.getPageCount() === 3, 'merge sample-a (2p) + sample-b (1p) = 3 pages');
  let threw = false;
  try { await PDFDocument.load(new Uint8Array([1, 2, 3, 4, 5])); } catch { threw = true; }
  ok(threw, 'loading a corrupt buffer throws (pages turn this into a friendly error)');
}

/* ---------- split (extract pages 2-3 of a 4-page PDF) ---------- */
console.log('SPLIT (node, vendored pdf-lib)');
{
  const src = await PDFDocument.create();
  [300, 400, 500, 600].forEach((w) => src.addPage([w, 700]));
  const srcBytes = await src.save();
  const loaded = await PDFDocument.load(srcBytes);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(loaded, [1, 2]); // 0-based indices for "2-3"
  pages.forEach((p) => out.addPage(p));
  const check = await PDFDocument.load(await out.save());
  ok(check.getPageCount() === 2, 'split range 2-3 of a 4-page PDF = 2 pages');
  const widths = check.getPages().map((p) => p.getWidth());
  ok(widths[0] === 400 && widths[1] === 500, 'extracted pages are the original pages 2 and 3 (widths 400, 500)');
}

/* ---------- image-to-pdf (same embed + margin path the page runs) ---------- */
console.log('IMAGE-TO-PDF (node, vendored pdf-lib)');
{
  const png = u8(fs.readFileSync(path.join(SITE, 'tests/test-image.png')));
  const jpg = u8(fs.readFileSync(path.join(SITE, 'tests/test-image.jpg')));
  const MARGIN = 36;
  const doc = await PDFDocument.create();
  const pngImg = await doc.embedPng(png);
  let page = doc.addPage([pngImg.width + MARGIN * 2, pngImg.height + MARGIN * 2]);
  page.drawImage(pngImg, { x: MARGIN, y: MARGIN, width: pngImg.width, height: pngImg.height });
  const jpgImg = await doc.embedJpg(jpg);
  page = doc.addPage([jpgImg.width + MARGIN * 2, jpgImg.height + MARGIN * 2]);
  page.drawImage(jpgImg, { x: MARGIN, y: MARGIN, width: jpgImg.width, height: jpgImg.height });
  const check = await PDFDocument.load(await doc.save());
  ok(check.getPageCount() === 2, 'one PNG + one JPG = a 2-page PDF (1 page per image)');
  const p0 = check.getPage(0);
  ok(p0.getWidth() === pngImg.width + 72 && p0.getHeight() === pngImg.height + 72, 'page size = image size + 36pt margin each side');
  ok(pngImg.width === 800 && pngImg.height === 600, 'test-image.png embeds at its real 800x600 size');
}

console.log(`\nPDF TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
