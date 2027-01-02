// Test plek op het veld bij een clip: knop die erom vraagt, paneel, rapporten en pdf.
// node ios/test/plek.test.js <video.webm> [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, shots] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t);
  const shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video);
  await page.waitForSelector('#coder:not(.hidden)'); await wait(600);
  // knop vraagt om de plek
  await ev(() => { const t = C.t, b = t.sheet.buttons; window.T = t.id; S.settings.quick = false; C.m.teams = ['Wij', 'Zij']; t.sheet.buttons.push({ id: 'sc', uuid: uuid(), name: 'Schot Zij', color: '#FF3B30', mode: 'tap', pre: 1, post: 1, spot: true }); saveTl(t); go('home'); go('code', t.id); }); await page.waitForSelector('#coder:not(.hidden)'); await wait(600);
  await ev(() => { vid.currentTime = 3; codeTap('sc'); }); await page.waitForSelector('#quick .pitch'); const box = await page.locator('#quick .pitch').boundingBox(), at = (x, y) => [box.x + (x + 3) / 111 * box.width, box.y + (y + 3) / 74 * box.height]; await page.mouse.click(...at(94, 34)); await wait(150);
  let p = await ev(() => C.t.moments.at(-1).at); assert(Math.abs(p[0] - 94) < .6 && Math.abs(p[1] - 34) < .6, String(p)); await shot('plek-vraag'); assert.match(await page.textContent('#quick'), /Wij valt aan naar rechts/); ok('knop vraagt na de tik om de plek');
  // in het paneel, en annuleren laat de oude plek staan
  await ev(() => { hideQuick(); openMomentPanel(C.t.moments.at(-1)); }); await ev(() => document.querySelector('[data-plek]').click()); await page.waitForSelector('.modal .pitch'); await page.locator('.modal .pitch').click({ position: { x: 60, y: 60 } }); await shot('plek-venster'); await page.click('#spX'); assert.deepEqual(await ev(() => C.t.moments.at(-1).at), p); ok('plek wijzigen en annuleren');
  // rapport, eigen rapport, pdf, gedraaid voor Team 2, en niet naar MyVA
  await ev(() => { const t = C.t, m = C.m, b = t.sheet.buttons[0]; for (const [x, y] of [[20, 10], [50, 60], [80, 30]]) t.moments.push({ uuid: uuid(), b: b.id, s: x / 20, e: x / 20 + 1, c: '', l: [], made: 1, at: [x, y] }); t.moments.push({ uuid: uuid(), b: b.id, s: 1, e: 2, c: '', l: [], made: 1 }); saveTl(t); saveMatch(m); RP.m = m.id; RP.mode = 'match'; window.M = m.id; go('reports'); }); await wait(300);
  assert.equal(await page.locator('.rep .pitch [data-hit]').count(), 4); await page.locator('.rep .pitch').scrollIntoViewIfNeeded(); await shot('plek-rapport'); await page.locator('.rep .pitch [data-hit]').first().click(); await wait(300); assert(await page.locator('.modal').count() > 0); await page.keyboard.press('Escape'); await ev(() => document.querySelectorAll('.modalbg').forEach(x => x.remove()));
  await ev(() => { const m = S.matches[0]; reportsOf().push({ id: 'r', name: 'Veld', blocks: [{ id: 'v', type: 'map', pos: { x: 0, y: 0, w: 7, h: 8 } }] }); RP.mode = 'own:r'; go('reports'); }); await wait(200); assert.equal(await page.locator('[data-or="v"] .pitch [data-hit]').count(), 4); const x1 = await ev(() => [...document.querySelectorAll('[data-or="v"] .pitch [data-hit]')].map(c => +c.getAttribute('cx')).sort((a, b) => a - b)); await shot('plek-eigen');
  await ev(() => { ownRep().club = 'Zij'; render(); }); await wait(150); const x2 = await ev(() => [...document.querySelectorAll('[data-or="v"] .pitch [data-hit]')].map(c => +c.getAttribute('cx')).sort((a, b) => a - b)); assert.deepEqual(x2, [+(105 - p[0]).toFixed(1)]); /* alleen de actie van Zij, een halve slag gedraaid */ await page.click('#orEd'); await page.click('[data-or="v"]'); await wait(150); await shot('plek-bewerken'); assert.equal(await page.locator('#oVal').count(), 0); ok('rapport, eigen rapport en gedraaid voor Team 2');
  const pdf = await ev(async () => { orEdit = false; ownRep().club = ''; const m = S.matches[0], t = mainTl(m), get = async P => [...new Uint8Array(await P.blob().arrayBuffer())]; RP.mode = 'own:r'; const a = await get(await ownPdf(ownRep(), m, orFor(ownRep(), m, t))); RP.mode = 'match'; const b = await get(await makeReport(m, repData(m, t), byDate())); return [a, b]; }); if (shots) pdf.forEach((d, i) => fs.writeFileSync(path.join(shots, 'plek' + i + '.pdf'), Buffer.from(d))); assert(pdf.every(d => d.length > 1500));
  assert.equal(await ev(() => /"at":/.test(JSON.stringify(buildExport(S.tls[T], S.matches[0])))), false); ok('pdf, en niet in het MyVA-bestand');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
