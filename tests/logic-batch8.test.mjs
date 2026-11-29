// Cross-file integration tests for the 2026-11-19 five-tool batch (#33-#37).
// Verifies the new tools are wired into the homepage, sitemap, llms.txt,
// feedback datalist and footer counts. Per-tool logic lives in the
// logic-<tool>.test.mjs files; this file only checks the shared surfaces.
// Run: TD_BASE=http://127.0.0.1:8791/ node tests/logic-batch8.test.mjs  (from the site root)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }

const TOOLS = [
  { slug: 'typing-speed-test', name: 'Typing Speed Test', cardNo: '64', cat: 'Text Tools' },
  { slug: 'scientific-calculator', name: 'Scientific Calculator', cardNo: '65', cat: 'Calculators' },
  { slug: 'fraction-calculator', name: 'Fraction Calculator', cardNo: '66', cat: 'Calculators' },
  { slug: 'roman-numeral-converter', name: 'Roman Numeral Converter', cardNo: '67', cat: 'Converters' },
  { slug: 'number-to-words-converter', name: 'Number to Words Converter', cardNo: '68', cat: 'Converters' },
];

console.log('BATCH8 STATIC');
{
  const sitemap = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
  ok((sitemap.match(/<loc>/g) || []).length === 75, 'sitemap.xml has 75 URLs');
  for (const t of TOOLS) ok(sitemap.includes(`https://toolsdaily.vercel.app/${t.slug}/`), `sitemap includes ${t.slug}`);
  for (const t of TOOLS) ok(sitemap.includes(`<lastmod>2026-11-19</lastmod>`), `sitemap ${t.slug} lastmod is 2026-11-19`);

  const home = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok((home.match(/class="tool-card[\s"]/g) || []).length === 73, 'home has exactly 73 tool cards');
  ok(home.includes('73 free tools'), 'home eyebrow says 73 free tools');
  ok(home.includes('Seventy-three handy tools'), 'home lead says Seventy-three tools');
  ok(home.includes('Search 73 tools'), 'home search placeholder says 73 tools');
  ok(home.includes('All <span class="n">73</span>'), 'home All chip says 73');
  ok(home.includes('Calculators <span class="n">22</span>'), 'home Calculators chip says 22');
  ok(home.includes('Text Tools <span class="n">10</span>'), 'home Text Tools chip says 10');
  ok(home.includes('Converters <span class="n">14</span>'), 'home Converters chip says 14');
  const calcSec = home.match(/<section class="cat" id="calculators"[\s\S]*?<\/section>/)[0];
  ok(calcSec.includes('<span class="cat-n">22 tools</span>'), 'home Calculators section says 22 tools');
  const textSec = home.match(/<section class="cat" id="text-tools"[\s\S]*?<\/section>/)[0];
  ok(textSec.includes('<span class="cat-n">10 tools</span>'), 'home Text Tools section says 10 tools');
  const convSec = home.match(/<section class="cat" id="converters"[\s\S]*?<\/section>/)[0];
  ok(convSec.includes('<span class="cat-n">14 tools</span>'), 'home Converters section says 14 tools');
  ok(home.includes('73 tools · New tools added regularly.'), 'home footer says 73 tools');
  for (const t of TOOLS) {
    ok(home.includes(`/${t.slug}/`), `home includes ${t.slug}`);
    ok(home.includes(`<span class="card-no">${t.cardNo}</span>`), `home card number ${t.cardNo} for ${t.slug}`);
    ok(home.includes(`<h3>${t.name.replace(/&/g, '&amp;')}</h3>`), `home card title is ${t.name}`);
  }
  const nums = [...home.matchAll(/<span class="card-no">(\d+)<\/span>/g)].map((m) => m[1]);
  ok(nums.length === 73 && new Set(nums).size === 73, 'home card numbers are 73 unique values');
  ok(JSON.stringify([...nums].sort()) === JSON.stringify(Array.from({ length: 73 }, (_, i) => String(i + 1).padStart(2, '0'))), 'home card numbers run 01..73 with no gaps');

  const llms = fs.readFileSync(path.join(SITE, 'llms.txt'), 'utf8');
  ok(llms.includes('browse all 73 free tools'), 'llms.txt says 73 tools');
  for (const t of TOOLS) ok(llms.includes(`https://toolsdaily.vercel.app/${t.slug}/`), `llms.txt lists ${t.slug}`);

  const fb = fs.readFileSync(path.join(SITE, 'feedback', 'index.html'), 'utf8');
  const datalist = fb.match(/<datalist id="tool-list">([\s\S]*?)<\/datalist>/)[1];
  const options = [...datalist.matchAll(/<option value="([^"]+)"><\/option>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  ok(options.length === 73, 'feedback datalist has exactly 73 tool options');
  for (const t of TOOLS) ok(options.includes(t.name), `feedback datalist includes ${t.name}`);
  ok(new Set(options).size === 73, 'feedback datalist options are unique');
  ok(fb.includes('73 tools'), 'feedback footer says 73 tools');

  // Every tool page footer says 73 tools (73 tool pages + feedback = 74 dirs).
  const dirs = fs.readdirSync(SITE, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'assets' && d.name !== 'tests')
    .map((d) => d.name);
  let footerBad = [];
  for (const d of dirs) {
    const html = fs.readFileSync(path.join(SITE, d, 'index.html'), 'utf8');
    if (!html.includes('73 tools · New tools added regularly.')) footerBad.push(d);
  }
  ok(footerBad.length === 0, `all ${dirs.length} subdir pages footer says 73 tools${footerBad.length ? ' — bad: ' + footerBad.join(', ') : ''}`);

  // Each new page: eyebrow number matches its card number, GA4 + canonical + JSON-LD.
  for (const t of TOOLS) {
    const html = fs.readFileSync(path.join(SITE, t.slug, 'index.html'), 'utf8');
    ok(html.includes(`<p class="eyebrow">${t.cat} · No. ${t.cardNo}</p>`), `${t.slug}: eyebrow is ${t.cat} · No. ${t.cardNo}`);
    ok(html.includes('G-KX85CZXTR4'), `${t.slug}: GA4 present`);
    ok(html.includes(`<link rel="canonical" href="https://toolsdaily.vercel.app/${t.slug}/">`), `${t.slug}: canonical present`);
    ok(html.includes('73 tools · New tools added regularly.'), `${t.slug}: footer says 73 tools`);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    let data = null;
    try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
    ok(Array.isArray(data) && data.length === 2, `${t.slug}: JSON-LD parses as [WebApplication, FAQPage]`);
  }
  // All five are shown-values-only tools: no download button, no #dl anchor.
  for (const t of TOOLS) {
    const html = fs.readFileSync(path.join(SITE, t.slug, 'index.html'), 'utf8');
    const dlButtons = [...html.matchAll(/<button[^>]*id="download"[^>]*>/g)].length;
    ok(dlButtons === 0 && !html.includes('id="dl"'), `${t.slug}: no download button and no #dl (shown-values-only tool)`);
  }
}

console.log(`\nLOGIC-BATCH8 TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
