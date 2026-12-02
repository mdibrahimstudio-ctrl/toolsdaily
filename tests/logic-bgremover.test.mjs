// AI Background Remover: model integrity + page structure + site integration.
// Run from the site root: node tests/logic-bgremover.test.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name); } }

// --- 1. Model parts reassemble into the exact validated model ---
const manifest = JSON.parse(readFileSync('assets/models/manifest.json', 'utf8'));
const hash = createHash('sha256');
let total = 0;
for (const part of manifest.parts) {
  const buf = readFileSync('assets/models/' + part);
  total += buf.length;
  hash.update(buf);
}
ok(total === manifest.totalBytes, `model parts total ${total} bytes == manifest ${manifest.totalBytes}`);
ok(hash.digest('hex') === manifest.sha256, 'model parts sha256 matches the locally validated fp16 model');

// --- 2. Vendored ONNX Runtime files exist ---
for (const f of ['ort.all.min.js', 'ort.wasm.min.js', 'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs',
                 'ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.mjs']) {
  ok(existsSync('assets/vendor/ort/' + f), 'vendored ORT file present: ' + f);
}

// --- 3. Page structure ---
const html = readFileSync('background-remover/index.html', 'utf8');
ok(html.includes('<title>AI Background Remover'), 'title mentions AI Background Remover');
ok(html.includes('rel="canonical" href="https://toolsdaily.vercel.app/background-remover/"'), 'canonical URL correct');
ok(html.includes('G-KX85CZXTR4'), 'GA4 tag present');
const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
let ldOk = false, faqCount = 0;
try { const j = JSON.parse(ld[1]); ldOk = Array.isArray(j) && j[0]['@type'] === 'WebApplication'; faqCount = j[1].mainEntity.length; } catch (e) {}
ok(ldOk, 'JSON-LD parses (WebApplication)');
ok(faqCount >= 4, `FAQ JSON-LD has ${faqCount} questions (>=4)`);
// v5 architecture (live failures 2026-11-05): the engine lives in a Web Worker;
// the page only supervises it. The old in-page ladder — WebGPU attempt, then a
// WASM retry in the same runtime — hung on a real desktop and then died with
// "multiple calls to initWasm()". These assertions pin the fix in place.
ok(!html.includes('ort.all.min.js'), 'page does NOT load ORT on the main thread anymore');
ok(!/webgpu/i.test(html), 'page has no WebGPU path (the GPU/JSEP start hung on real hardware)');
ok(html.includes("new Worker('bg-worker.js')"), 'page runs the engine in bg-worker.js');
ok(html.includes('worker.terminate()'), 'page recovers by terminating the worker (a fresh worker is the only clean reset)');
ok(html.includes('light mode'), 'page has exactly one supervised retry: light mode in a fresh worker');

// --- 3b. The worker itself ---
const workerSrc = readFileSync('background-remover/bg-worker.js', 'utf8');
// Code assertions run on comment-stripped source: the header comment documents
// the WebGPU/initWasm history by name and must not trip the code checks.
const workerCode = workerSrc.replace(/\/\*[\s\S]*?\*\//g, '');
let workerSyntaxOk = true;
try { new vm.Script(workerSrc); } catch (e) { workerSyntaxOk = false; console.log('    worker syntax error:', e.message); }
ok(workerSyntaxOk, 'bg-worker.js parses without syntax errors');
ok(workerSrc.includes("importScripts('/assets/vendor/ort/ort.wasm.min.js')"), 'worker loads the WASM-only ORT bundle');
ok(workerSrc.includes("wasmPaths = '/assets/vendor/ort/'"), 'worker sets the absolute wasmPaths (relative paths double up — live bug 2026-11-05)');
ok((workerCode.match(/InferenceSession\.create/g) || []).length === 1, 'worker creates the session exactly ONCE (a second create risks the initWasm poison)');
ok(!/webgpu/i.test(workerCode), 'worker has no WebGPU path');
ok(workerSrc.includes("executionProviders: ['wasm']"), 'worker uses the WASM execution provider only');
ok(workerSrc.includes('crossOriginIsolated'), 'worker adapts thread count to cross-origin isolation');
ok(workerSrc.includes('inputNames[0]') && workerSrc.includes('outputNames[0]'), 'worker feeds/reads the model by its declared input/output names');
ok(workerSrc.includes('sha256') || workerSrc.includes('SHA-256'), 'worker verifies the downloaded model hash before use');

// every id the inline JS looks up must exist in the HTML
const scriptBlocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.includes('getElementById'));
ok(scriptBlocks.length >= 1, 'inline tool script found');
const code = scriptBlocks.join('\n');
let syntaxOk = true;
try { new vm.Script(code); } catch (e) { syntaxOk = false; console.log('    syntax error:', e.message); }
ok(syntaxOk, 'inline tool script parses without syntax errors');
const ids = [...new Set([...code.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]))];
for (const id of ids) ok(html.includes(`id="${id}"`), 'element id present: #' + id);

// FAQ section mirrors the JSON-LD questions
for (const q of ['Are my photos uploaded to a server?', 'Why does the first use download about 91 MB?']) {
  ok(html.includes(q), 'FAQ visible on page: ' + q);
}

// --- 4. Site integration ---
const home = readFileSync('index.html', 'utf8');
ok(home.includes('/background-remover/'), 'home links to the tool');
ok(home.includes('AI Background Remover</h3>'), 'home has the tool card');
const sitemap = readFileSync('sitemap.xml', 'utf8');
ok(sitemap.includes('https://toolsdaily.vercel.app/background-remover/'), 'sitemap lists the tool');
// Related-tools internal linking (2026-11-15): only the same-category / most-related
// pages link here now, not every page on the site.
const linkedPages = [];
for (const dir of readdirSync('.', { withFileTypes: true })) {
  if (!dir.isDirectory() || dir.name === 'assets' || dir.name === 'tests') continue;
  const p = dir.name + '/index.html';
  if (!existsSync(p)) continue;
  if (readFileSync(p, 'utf8').includes('background-remover')) linkedPages.push(dir.name);
}
ok(JSON.stringify(linkedPages.sort()) === JSON.stringify(['audio-transcriber', 'background-remover', 'favicon-generator', 'image-compressor', 'image-cropper', 'image-resizer', 'image-synthid-remover', 'meme-generator']), `tool cross-linked from ${linkedPages.length} related pages (${linkedPages.join(', ')})`);

// --- 5. vercel.json headers ---
const vj = JSON.parse(readFileSync('vercel.json', 'utf8'));
const all = JSON.stringify(vj);
ok(all.includes('Cross-Origin-Embedder-Policy') && all.includes('credentialless'), 'vercel.json sets COEP credentialless for the tool');
ok(all.includes('/background-remover/(.*)'), 'vercel.json COOP/COEP covers the tool subpaths, incl. bg-worker.js (a worker needs its own isolation for shared-memory threads)');
ok(all.includes('/assets/vendor/ort/(.*)'), 'vercel.json COOP/COEP covers the ORT runtime files (nested thread workers)');
ok(all.includes('/assets/models/') && all.includes('immutable'), 'vercel.json long-caches the model parts');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
