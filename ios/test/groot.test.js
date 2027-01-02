// Test: een tijdlijn met data, 120 knoppen, 1000 soorten events en 3600 clips. Het rapport moet meteen opengaan.
// node ios/test/groot.test.js <video.webm> [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, shots] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.setDefaultTimeout(9000); page.on('pageerror', e => errors.push(String(e))); await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video); await page.waitForSelector('#coder:not(.hidden)'); await wait(300);
  await ev(async () => { vid.pause(); const m = S.matches[0], t = mainTl(m), b0 = t.sheet.buttons[0]; t.sheet.buttons = Array.from({ length: 120 }, (x, i) => ({ ...b0, id: 'k' + i, uuid: uuid(), name: 'Knop ' + i }));
    t.moments = Array.from({ length: 3600 }, (x, i) => ({ uuid: 'm' + i, b: 'k' + i % 120, s: i * 1.5, e: i * 1.5 + 4, c: '', l: [...Array.from({ length: 10 }, (y, j) => 'Event ' + (i * 7 + j * 101) % 1000), ...(i % 2 ? ['Vaak'] : [])] })); await saveTl(t); go('home'); });
  const ms = await ev(async () => { const t = performance.now(); go('reports'); document.body.offsetHeight; return performance.now() - t; }), n = () => ev(() => [document.querySelectorAll('#app *').length, document.querySelectorAll('.heat th').length - 1, document.querySelectorAll('.heat tr').length - 1]);
  let c = await n(); if (process.env.T) console.log(await ev(() => [...document.querySelectorAll('#rpBody section')].map(x => [x.querySelector('h3') && x.querySelector('h3').textContent.slice(0, 40), x.querySelectorAll('*').length]))); assert(c[0] < 6000 && c[1] === 20 && c[2] === 30, c.join()); assert(ms < 1500, String(ms)); assert(await page.locator('[data-hl="Vaak"]').count()); await ev(() => document.querySelector('.heatw').scrollIntoView()); await shot('groot-rapport'); ok(`rapport open in ${Math.round(ms)} ms met ${c[0]} onderdelen`);
  await page.click('[data-hm="ev-c"]'); await page.click('[data-hm="ev-r"]'); assert.deepEqual((await n()).slice(1), [40, 60]);
  await page.fill('[data-hq]', 'event 99'); await page.press('[data-hq]', 'Enter'); await wait(100); c = await n(); assert.equal(c[1], 11); const cell = page.locator('.heat button').first(), k = await cell.textContent(); await cell.click(); assert.match(await page.textContent('.modal h3'), new RegExp('Event 99.* ' + k + ' clip')); await page.click('.modal [data-x]');
  await page.fill('[data-hq]', 'bestaat niet'); await page.press('[data-hq]', 'Enter'); assert.match(await page.textContent('#rpBody'), /Geen event gevonden/); ok('meer tonen, zoeken en een getal openen');
  const t0 = Date.now(), pdf = await ev(async () => { const m = S.matches[0], P = await makeReport(m, repData(m, mainTl(m)), byDate()); return !!P; }); assert(pdf); assert(Date.now() - t0 < 8000, 'pdf ' + (Date.now() - t0)); ok(`pdf in ${Date.now() - t0} ms`);
  assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('Alles goed');
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
