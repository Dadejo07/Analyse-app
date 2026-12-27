// Test verder coderen na een koude start: de video begint waar je gebleven was, ook als hij traag laadt.  node ios/test/verder.test.js <video.webm>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), video = process.argv[2];
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await browser.newPage(), errors = []; page.setDefaultTimeout(9000); page.on('pageerror', e => errors.push(String(e)));
  const ev = f => page.evaluate(f), wait = ms => page.waitForTimeout(ms); await page.goto(`http://localhost:${srv.address().port}/`); await page.waitForSelector('#newMatch');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video); await page.waitForSelector('#coder:not(.hidden)'); await page.waitForFunction(() => vid.readyState >= 1);
  await ev(() => { vid.pause(); vid.currentTime = 5; }); await page.waitForFunction(() => /Video bewaard/.test(document.body.textContent)); await ev(() => savePos(true)); await wait(800);
  for (let i = 0; i < 2; i++) {
    await page.reload(); await page.waitForSelector('[data-code]'); await ev(() => { const on = vid.addEventListener.bind(vid); vid.addEventListener = (n, f, o) => on(n, n === 'loadedmetadata' ? () => setTimeout(f, 700) : f, o); }); // traag laden
    await page.click('[data-code]'); await page.waitForSelector('#coder:not(.hidden)'); if (i) { await wait(150); await ev(() => stopCoder()); await wait(200); assert(Math.abs(await ev(() => S.matches[0].lastPos) - 5) < .3, 'meteen terug: plek blijft bewaard'); break; }
    await wait(1400); assert(Math.abs(await ev(() => vid.currentTime) - 5) < .3, 'begint op ' + await ev(() => vid.currentTime)); await ev(() => stopCoder()); await wait(400); }
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
