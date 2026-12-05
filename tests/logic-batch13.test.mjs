// Cross-file integration tests for the 2026-12-03 five-tool batch (#59-#63).
// Verifies the new tools are wired into the homepage, sitemap, llms.txt,
// feedback datalist and footer counts. Per-tool logic lives in the
// logic-<tool>.test.mjs files; this file only checks the shared surfaces.
// Run: node tests/logic-batch13.test.mjs  (from the site root)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }
const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const TOOLS = [
  { slug: 'average-calculator', name: 'Average Calculator', cardNo: '89', cat: 'Calculators' },
  { slug: 'grade-calculator', name: 'Grade Calculator', cardNo: '90', cat: 'Calculators' },
  { slug: 'savings-goal-calculator', name: 'Savings Goal Calculator', cardNo: '91', cat: 'Calculators' },
  { slug: 'sleep-calculator', name: 'Sleep Calculator', cardNo: '92', cat: 'Calculators' },
  { slug: 'working-days-calculator', name: 'Working Days Calculator', cardNo: '93', cat: 'Calculators' },
];
// Average Calculator is shown-values-only: no download button by design.
const WITH_ONE_DOWNLOAD = ['grade-calculator', 'savings-goal-calculator', 'sleep-calculator', 'working-days-calculator'];

console.log('BATCH13 STATIC');
{
  const sitemap = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
  ok((sitemap.match(/<loc>/g) || []).length === 105, 'sitemap.xml has 105 URLs');
  for (const t of TOOLS) ok(sitemap.includes(`https://toolsdaily.vercel.app/${t.slug}/`), `sitemap includes ${t.slug}`);
  for (const t of TOOLS) ok(sitemap.includes(`<lastmod>2026-12-03</lastmod>`), `sitemap ${t.slug} lastmod is 2026-12-03`);

  const home = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok((home.match(/class="tool-card[\s"]/g) || []).length === 103, 'home has exactly 103 tool cards');
  ok(home.includes('103 free tools'), 'home eyebrow says 103 free tools');
  ok(home.includes('One hundred three handy tools'), 'home lead says One hundred three tools');
  ok(home.includes('Search 103 tools'), 'home search placeholder says 103 tools');
  ok(home.includes('All <span class="n">103</span>'), 'home All chip says 103');
  ok(home.includes('Image Tools <span class="n">10</span>'), 'home Image Tools chip says 10');
  ok(home.includes('PDF Tools <span class="n">15</span>'), 'home PDF Tools chip says 15');
  ok(home.includes('Text Tools <span class="n">14</span>'), 'home Text Tools chip says 14');
  ok(home.includes('Generators <span class="n">12</span>'), 'home Generators chip says 12');
  ok(home.includes('Calculators <span class="n">32</span>'), 'home Calculators chip says 27');
  ok(home.includes('Converters <span class="n">18</span>'), 'home Converters chip says 18');
  const calcSec = home.match(/<section class="cat" id="calculators"[\s\S]*?<\/section>/)[0];
  ok(calcSec.includes('<span class="cat-n">32 tools</span>'), 'home Calculators section says 27 tools');
  ok(home.includes('103 tools · New tools added regularly.'), 'home footer says 103 tools');
  for (const t of TOOLS) {
    ok(home.includes(`/${t.slug}/`), `home includes ${t.slug}`);
    ok(home.includes(`<span class="card-no">${t.cardNo}</span>`), `home card number ${t.cardNo} for ${t.slug}`);
    ok(home.includes(`<h3>${t.name.replace(/&/g, '&amp;')}</h3>`), `home card title is ${t.name}`);
  }
  const nums = [...home.matchAll(/<span class="card-no">(\d+)<\/span>/g)].map((m) => Number(m[1]));
  ok(nums.length === 103 && new Set(nums).size === 103, 'home card numbers are 103 unique values');
  ok(JSON.stringify([...nums].sort((a, b) => a - b)) === JSON.stringify(Array.from({ length: 103 }, (_, i) => i + 1)), 'home card numbers run 01..103 with no gaps');

  const llms = fs.readFileSync(path.join(SITE, 'llms.txt'), 'utf8');
  ok(llms.includes('browse all 103 free tools'), 'llms.txt says 103 tools');
  for (const t of TOOLS) ok(llms.includes(`https://toolsdaily.vercel.app/${t.slug}/`), `llms.txt lists ${t.slug}`);

  const fb = fs.readFileSync(path.join(SITE, 'feedback', 'index.html'), 'utf8');
  const datalist = fb.match(/<datalist id="tool-list">([\s\S]*?)<\/datalist>/)[1];
  const options = [...datalist.matchAll(/<option value="([^"]+)"><\/option>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  ok(options.length === 103, 'feedback datalist has exactly 98 tool options');
  for (const t of TOOLS) ok(options.includes(t.name), `feedback datalist includes ${t.name}`);
  ok(new Set(options).size === 103, 'feedback datalist options are unique');
  ok(fb.includes('103 tools'), 'feedback footer says 103 tools');

  // Every tool page footer says 103 tools (103 tool pages + feedback = 104 dirs).
  const dirs = fs.readdirSync(SITE, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'assets' && d.name !== 'tests')
    .map((d) => d.name);
  let footerBad = [];
  for (const d of dirs) {
    const html = fs.readFileSync(path.join(SITE, d, 'index.html'), 'utf8');
    if (!html.includes('103 tools · New tools added regularly.')) footerBad.push(d);
  }
  ok(footerBad.length === 0, `all ${dirs.length} subdir pages footer says 103 tools${footerBad.length ? ' — bad: ' + footerBad.join(', ') : ''}`);

  // Each new page: eyebrow number matches its card number, GA4 + canonical + JSON-LD + FAQ match + 5-link nav.more.
  for (const t of TOOLS) {
    const html = fs.readFileSync(path.join(SITE, t.slug, 'index.html'), 'utf8');
    ok(html.includes(`<p class="eyebrow">${t.cat} · No. ${t.cardNo}</p>`), `${t.slug}: eyebrow is ${t.cat} · No. ${t.cardNo}`);
    ok(html.includes('G-KX85CZXTR4'), `${t.slug}: GA4 present`);
    ok(html.includes(`<link rel="canonical" href="https://toolsdaily.vercel.app/${t.slug}/">`), `${t.slug}: canonical present`);
    ok(html.includes('103 tools · New tools added regularly.'), `${t.slug}: footer says 103 tools`);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    let data = null;
    try { data = JSON.parse(blocks[0]); } catch { /* handled below */ }
    ok(Array.isArray(data) && data.length === 2, `${t.slug}: JSON-LD parses as [WebApplication, FAQPage]`);
    if (Array.isArray(data)) {
      const faq = data.find((d) => d['@type'] === 'FAQPage');
      const visible = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
        .map((m) => ({ name: unescapeHtml(m[1].trim()), text: unescapeHtml(m[2].trim()) }));
      const schema = (faq ? faq.mainEntity : []).map((q) => ({ name: q.name, text: q.acceptedAnswer.text }));
      ok(JSON.stringify(visible) === JSON.stringify(schema), `${t.slug}: FAQPage schema exactly matches the ${visible.length} visible FAQs`);
    }
    const nav = html.match(/<nav class="more">[\s\S]*?<\/nav>/)[0];
    ok((nav.match(/<li>/g) || []).length === 5, `${t.slug}: nav.more has exactly 5 related links`);
    ok((html.match(/<h1/g) || []).length === 1, `${t.slug}: exactly one H1`);
    ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), `${t.slug}: no emoji`);
  }
  // Download buttons: one per format, visible from page load.
  for (const slug of WITH_ONE_DOWNLOAD) {
    const html = fs.readFileSync(path.join(SITE, slug, 'index.html'), 'utf8');
    const dlButtons = [...html.matchAll(/<button[^>]*id="download"[^>]*>/g)].length;
    ok(dlButtons === 1 && html.includes('id="dl"'), `${slug}: exactly one download button + #dl anchor`);
  }
  {
    const html = fs.readFileSync(path.join(SITE, 'average-calculator', 'index.html'), 'utf8');
    ok(!/<button[^>]*id="download"[^>]*>/.test(html), 'average-calculator: no download button (shown-values-only tool)');
  }
}

console.log(`\nLOGIC-BATCH13 TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
