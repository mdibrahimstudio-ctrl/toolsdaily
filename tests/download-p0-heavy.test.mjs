// Download discoverability tests for the P0 heavy file tools (2026-11-14
// download fix, Group B): audio-transcriber, background-remover, pdf-merge,
// pdf-split, base64-encoder-decoder.
// Every tool follows the lorem pattern: the Download button is visible in the
// main card from page load; clicking it with no output shows a one-line hint
// instead of downloading; once output exists it triggers the tool's existing
// download anchor (#dl-txt/#dl-srt, #dl, #file-dl/#b64-dl) with its existing
// filename. The Whisper and ISNet engines are NOT run here — for those two
// tools the test simulates a finished run's DOM effects (result box shown,
// anchor href/download set), exactly what finishRun/render() produce.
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

async function loadPage(p) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(BASE + p, {
    resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.URL.createObjectURL = () => 'blob:mock-url';
      window.URL.revokeObjectURL = () => {};
    },
  });
  await new Promise((res) => {
    if (dom.window.document.readyState === 'complete') res();
    else dom.window.addEventListener('load', res);
    setTimeout(res, 5000);
  });
  await sleep(150);
  return dom;
}
function setVal(win, sel, value) {
  const el = win.document.querySelector(sel);
  el.value = value;
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
  return el;
}
function setFiles(win, sel, files) {
  const el = win.document.querySelector(sel);
  Object.defineProperty(el, 'files', { value: files, configurable: true });
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
}
// Visible on load means: the element exists, carries no .hidden class itself,
// and has no .hidden ancestor (the site CSS hides .hidden with !important).
function isVisibleOnLoad(win, sel) {
  const el = win.document.querySelector(sel);
  return !!el && !el.closest('.hidden');
}
// Replace an anchor's click with a counter: the page handlers trigger the
// download by calling anchor.click(), so a count of 1 proves the download
// fired and 0 proves it did not (jsdom never actually navigates).
function spyClick(el) {
  let n = 0;
  el.click = () => { n++; };
  return () => n;
}

console.log('DOWNLOAD P0 — AUDIO TRANSCRIBER');
{
  const dom = await loadPage('audio-transcriber/');
  const w = dom.window;
  ok(isVisibleOnLoad(w, '#download-txt'), 'transcriber: Download .txt button is visible on page load');
  ok(isVisibleOnLoad(w, '#download-srt'), 'transcriber: Download .srt button is visible on page load');
  ok(!w.document.querySelector('#download-txt').closest('#result') && !w.document.querySelector('#download-srt').closest('#result'), 'transcriber: download buttons live in the main card, not inside the hidden #result');
  ok(w.document.querySelector('#result').classList.contains('hidden'), 'transcriber: #result is still hidden on load (only the buttons moved out)');
  const lead = w.document.querySelector('.lead').textContent;
  ok(lead.includes('download') && lead.includes('.txt') && lead.includes('.srt'), 'transcriber: lead paragraph states the transcript downloads as .txt or .srt');
  const txtClicks = spyClick(w.document.querySelector('#dl-txt'));
  const srtClicks = spyClick(w.document.querySelector('#dl-srt'));
  w.document.querySelector('#download-txt').click();
  ok(w.document.querySelector('#msg').textContent === 'Nothing to download yet — transcribe an audio file first.' && w.document.querySelector('#msg').className === 'msg err', 'transcriber: early .txt click shows the hint as an error message');
  ok(txtClicks() === 0, 'transcriber: early .txt click does NOT trigger a download');
  w.document.querySelector('#download-srt').click();
  ok(w.document.querySelector('#msg').textContent === 'Nothing to download yet — transcribe an audio file first.', 'transcriber: early .srt click shows the same hint');
  ok(srtClicks() === 0, 'transcriber: early .srt click does NOT trigger a download');
  // Simulate a finished run: finishRun() fills the textarea, reveals #result
  // and sets both anchors to blob URLs with base+'-transcript.txt' /
  // base+'-subtitles.srt' filenames.
  w.document.querySelector('#out-text').value = 'Hello world.';
  w.document.querySelector('#result').classList.remove('hidden');
  const dlTxt = w.document.querySelector('#dl-txt');
  const dlSrt = w.document.querySelector('#dl-srt');
  dlTxt.setAttribute('href', 'blob:mock-url');
  dlTxt.setAttribute('download', 'memo-transcript.txt');
  dlSrt.setAttribute('href', 'blob:mock-url');
  dlSrt.setAttribute('download', 'memo-subtitles.srt');
  ok(dlTxt.classList.contains('hidden') && dlSrt.classList.contains('hidden'), 'transcriber: after output, both #dl anchors stay hidden (the visible buttons are the only affordances)');
  w.document.querySelector('#download-txt').click();
  ok(txtClicks() === 1 && dlTxt.getAttribute('href') === 'blob:mock-url' && dlTxt.getAttribute('download') === 'memo-transcript.txt', 'transcriber: after output, .txt click triggers #dl-txt with the memo-transcript.txt filename');
  ok(w.document.querySelector('#msg').textContent === 'Downloaded memo-transcript.txt.' && w.document.querySelector('#msg').className === 'msg ok', 'transcriber: .txt download shows a visible success message');
  w.document.querySelector('#download-srt').click();
  ok(srtClicks() === 1 && dlSrt.getAttribute('href') === 'blob:mock-url' && dlSrt.getAttribute('download') === 'memo-subtitles.srt', 'transcriber: after output, .srt click triggers #dl-srt with the memo-subtitles.srt filename');
  ok(w.document.querySelector('#msg').textContent === 'Downloaded memo-subtitles.srt.' && w.document.querySelector('#msg').className === 'msg ok', 'transcriber: .srt download shows a visible success message');
  // No timed speech: the transcript exists but finishRun() leaves the .srt
  // anchor at href="#" — the .srt button must say so, not download nothing.
  dlSrt.setAttribute('href', '#');
  w.document.querySelector('#download-srt').click();
  ok(srtClicks() === 1 && w.document.querySelector('#msg').textContent.includes('No subtitles were produced'), 'transcriber: transcript without timed speech shows the no-subtitles hint and does not download');
  // A new file hides the result again, so the buttons go back to hinting.
  w.document.querySelector('#result').classList.add('hidden');
  w.document.querySelector('#download-txt').click();
  ok(txtClicks() === 1 && w.document.querySelector('#msg').textContent === 'Nothing to download yet — transcribe an audio file first.', 'transcriber: with the result hidden again, the .txt button hints instead of downloading the old transcript');
  dom.window.close();
}

console.log('DOWNLOAD P0 — BACKGROUND REMOVER');
{
  const dom = await loadPage('background-remover/');
  const w = dom.window;
  ok(isVisibleOnLoad(w, '#download'), 'bg-remover: Download result button is visible on page load');
  ok(!w.document.querySelector('#download').closest('#result'), 'bg-remover: download button lives in the main card, not inside the hidden #result');
  ok(w.document.querySelector('#result').classList.contains('hidden'), 'bg-remover: #result is still hidden on load (only the button moved out)');
  const dlClicks = spyClick(w.document.querySelector('#dl'));
  w.document.querySelector('#download').click();
  ok(w.document.querySelector('#msg').textContent === 'Nothing to download yet — remove a background first.' && w.document.querySelector('#msg').className === 'msg err', 'bg-remover: early click shows the hint as an error message');
  ok(dlClicks() === 0, 'bg-remover: early click does NOT trigger a download');
  // Simulate a finished run: finishRun()/render() reveal #result and set #dl
  // to a blob URL with the base+'-no-background.png' filename.
  w.document.querySelector('#result').classList.remove('hidden');
  const dl = w.document.querySelector('#dl');
  dl.setAttribute('href', 'blob:mock-url');
  dl.setAttribute('download', 'photo-no-background.png');
  ok(dl.classList.contains('hidden'), 'bg-remover: after output, the #dl anchor stays hidden (the visible button is the only affordance)');
  w.document.querySelector('#download').click();
  ok(dlClicks() === 1 && dl.getAttribute('href') === 'blob:mock-url' && dl.getAttribute('download') === 'photo-no-background.png', 'bg-remover: after output, the button triggers #dl with the photo-no-background.png filename');
  ok(w.document.querySelector('#msg').textContent === 'Downloaded photo-no-background.png.' && w.document.querySelector('#msg').className === 'msg ok', 'bg-remover: download shows a visible success message');
  dom.window.close();
}

const bytesA = fs.readFileSync(path.join(SITE, 'tests/sample-a.pdf'));
const bytesB = fs.readFileSync(path.join(SITE, 'tests/sample-b.pdf'));

console.log('DOWNLOAD P0 — PDF MERGE');
{
  const dom = await loadPage('pdf-merge/');
  const w = dom.window;
  ok(isVisibleOnLoad(w, '#download'), 'pdf-merge: Download merged PDF button is visible on page load');
  ok(w.document.querySelector('#dl').classList.contains('hidden'), 'pdf-merge: the #dl anchor is hidden on load (it stays hidden — the visible button is the only affordance)');
  const dlClicks = spyClick(w.document.querySelector('#dl'));
  w.document.querySelector('#download').click();
  ok(w.document.querySelector('#msg').textContent === 'Nothing to download yet — merge at least two PDFs first.' && w.document.querySelector('#msg').className === 'msg err', 'pdf-merge: early click shows the hint as an error message');
  ok(dlClicks() === 0, 'pdf-merge: early click does NOT trigger a download');
  // Drive the real merge (same fixtures as tests/logic-v2.test.mjs).
  const fA = new w.File([new w.Uint8Array(bytesA)], 'sample-a.pdf', { type: 'application/pdf' });
  const fB = new w.File([new w.Uint8Array(bytesB)], 'sample-b.pdf', { type: 'application/pdf' });
  setFiles(w, '#file', [fA, fB]);
  w.document.querySelector('#merge').click();
  await sleep(700);
  const dl = w.document.querySelector('#dl');
  ok(dl.classList.contains('hidden'), 'pdf-merge: after Merge, the #dl anchor stays hidden (the visible button is the only affordance)');
  ok(dl.getAttribute('href') === 'blob:mock-url' && dl.getAttribute('download') === 'merged.pdf', 'pdf-merge: #dl points at the stubbed blob URL with the merged.pdf filename');
  w.document.querySelector('#download').click();
  ok(dlClicks() === 1, 'pdf-merge: after output, the button triggers #dl');
  ok(w.document.querySelector('#msg').textContent === 'Downloaded merged.pdf.' && w.document.querySelector('#msg').className === 'msg ok', 'pdf-merge: download shows a visible success message');
  // Clearing the list hides #dl again, so the button goes back to hinting.
  w.document.querySelector('#clear').click();
  w.document.querySelector('#download').click();
  ok(dlClicks() === 1 && w.document.querySelector('#msg').textContent === 'Nothing to download yet — merge at least two PDFs first.', 'pdf-merge: after Clear, the button hints again instead of downloading the old merge');
  dom.window.close();
}

console.log('DOWNLOAD P0 — PDF SPLIT');
{
  const dom = await loadPage('pdf-split/');
  const w = dom.window;
  ok(isVisibleOnLoad(w, '#download'), 'pdf-split: Download extracted PDF button is visible on page load');
  ok(w.document.querySelector('#dl').classList.contains('hidden'), 'pdf-split: the #dl anchor is hidden on load (it stays hidden — the visible button is the only affordance)');
  const dlClicks = spyClick(w.document.querySelector('#dl'));
  w.document.querySelector('#download').click();
  ok(w.document.querySelector('#msg').textContent === 'Nothing to download yet — extract pages from a PDF first.' && w.document.querySelector('#msg').className === 'msg err', 'pdf-split: early click shows the hint as an error message');
  ok(dlClicks() === 0, 'pdf-split: early click does NOT trigger a download');
  // Drive the real extraction (same fixture as tests/logic-v2.test.mjs).
  const fA = new w.File([new w.Uint8Array(bytesA)], 'sample-a.pdf', { type: 'application/pdf' });
  setFiles(w, '#file', [fA]);
  await sleep(500);
  setVal(w, '#range', '2');
  w.document.querySelector('#split').click();
  await sleep(500);
  const dl = w.document.querySelector('#dl');
  ok(dl.classList.contains('hidden'), 'pdf-split: after Extract, the #dl anchor stays hidden (the visible button is the only affordance)');
  ok(dl.getAttribute('href') === 'blob:mock-url' && dl.getAttribute('download') === 'split.pdf', 'pdf-split: #dl points at the stubbed blob URL with the split.pdf filename');
  w.document.querySelector('#download').click();
  ok(dlClicks() === 1, 'pdf-split: after output, the button triggers #dl');
  ok(w.document.querySelector('#msg').textContent === 'Downloaded split.pdf.' && w.document.querySelector('#msg').className === 'msg ok', 'pdf-split: download shows a visible success message');
  // Picking a new file hides #dl again, so the button goes back to hinting.
  const fTxt = new w.File(['hello'], 'notes.txt', { type: 'text/plain' });
  setFiles(w, '#file', [fTxt]);
  await sleep(200);
  w.document.querySelector('#download').click();
  ok(dlClicks() === 1 && w.document.querySelector('#msg').textContent === 'Nothing to download yet — extract pages from a PDF first.', 'pdf-split: after a new file selection, the button hints again instead of downloading the old extraction');
  dom.window.close();
}

console.log('DOWNLOAD P0 — BASE64 ENCODER / DECODER');
{
  const dom = await loadPage('base64-encoder-decoder/');
  const w = dom.window;
  ok(isVisibleOnLoad(w, '#btn-file-download'), 'base64: Download Base64 as .txt button is visible on page load');
  ok(isVisibleOnLoad(w, '#btn-b64-download'), 'base64: Download decoded file button is visible on page load');
  ok(w.document.querySelector('#file-dl').classList.contains('hidden') && w.document.querySelector('#b64-dl').classList.contains('hidden'), 'base64: the #file-dl/#b64-dl anchors are hidden on load (they stay hidden — the visible buttons are the only affordances)');
  const fileClicks = spyClick(w.document.querySelector('#file-dl'));
  const b64Clicks = spyClick(w.document.querySelector('#b64-dl'));
  w.document.querySelector('#btn-file-download').click();
  ok(w.document.querySelector('#file-msg').textContent === 'Nothing to download yet — encode a file first.' && w.document.querySelector('#file-msg').className === 'msg err', 'base64: early encode-side click shows the hint as an error message');
  ok(fileClicks() === 0, 'base64: early encode-side click does NOT trigger a download');
  w.document.querySelector('#btn-b64-download').click();
  ok(w.document.querySelector('#b64-msg').textContent === 'Nothing to download yet — decode some Base64 first.' && w.document.querySelector('#b64-msg').className === 'msg err', 'base64: early decode-side click shows the hint as an error message');
  ok(b64Clicks() === 0, 'base64: early decode-side click does NOT trigger a download');
  // Drive the real file encode (same as tests/logic-base64.test.mjs).
  const f = new w.File(['hello'], 'hello.txt', { type: 'text/plain' });
  setFiles(w, '#file-in', [f]);
  w.document.querySelector('#btn-file-encode').click();
  await sleep(400);
  const fileDl = w.document.querySelector('#file-dl');
  ok(fileDl.classList.contains('hidden') && fileDl.getAttribute('href') === 'blob:mock-url' && fileDl.getAttribute('download') === 'hello.txt.base64.txt', 'base64: after encode, #file-dl stays hidden with the stubbed blob URL and hello.txt.base64.txt filename');
  w.document.querySelector('#btn-file-download').click();
  ok(fileClicks() === 1, 'base64: after encode, the button triggers #file-dl');
  ok(w.document.querySelector('#file-msg').textContent === 'Downloaded hello.txt.base64.txt.' && w.document.querySelector('#file-msg').className === 'msg ok', 'base64: encode-side download shows a visible success message');
  // Drive the real Base64 -> file decode.
  setVal(w, '#b64-in', 'aGVsbG8=');
  setVal(w, '#dl-name', 'hello.txt');
  w.document.querySelector('#btn-b64-decode').click();
  await sleep(200);
  const b64Dl = w.document.querySelector('#b64-dl');
  ok(b64Dl.classList.contains('hidden') && b64Dl.getAttribute('href') === 'blob:mock-url' && b64Dl.getAttribute('download') === 'hello.txt', 'base64: after decode, #b64-dl stays hidden with the stubbed blob URL and the typed hello.txt filename');
  w.document.querySelector('#btn-b64-download').click();
  ok(b64Clicks() === 1, 'base64: after decode, the button triggers #b64-dl');
  ok(w.document.querySelector('#b64-msg').textContent === 'Downloaded hello.txt.' && w.document.querySelector('#b64-msg').className === 'msg ok', 'base64: decode-side download shows a visible success message');
  dom.window.close();
}

console.log(`\nDOWNLOAD-P0-HEAVY TOTAL: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
