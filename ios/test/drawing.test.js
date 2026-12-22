// Test tekenen, stopmomenten en de clipspeler van de webapp met een echte video.
// node ios/test/drawing.test.js <video.webm> [map voor schermafbeeldingen]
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
  await ev(() => { const t = __app.C.t, [a, b] = t.sheet.buttons, mk = (b, s, e, c) => { const m = { uuid: uuid(), b: b.id, s, e, c, l: [], made: Date.now() }; t.moments.push(m); return m; };
    const m = [mk(a, 2, 5, 'Hoog druk'), mk(b, 8, 10, ''), mk(a, 14, 16, '')]; const pl = newPlaylist(t.matchId, 'Bespreking'); pl.items.push(newFolder('Aanval')); m.slice(0, 2).forEach((x, i) => addToPlaylist(pl, pl.items[0].id, x, [a, b][i])); addToPlaylist(pl, '', m[2], a); savePl(pl); saveTl(t); vid.currentTime = 3; });
  await wait(300);

  // tekenen
  const drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 3); await page.mouse.move(...b); await page.mouse.up(); };
  const tool = n => page.click(`[data-tool="${n}"]`), strokes = () => ev(() => DR.cur.strokes.map(s => s.tool));
  await page.click('#drawBtn');
  await tool('zone'); await drag([420, 330], [650, 430]);
  await tool('arrow'); await drag([300, 480], [560, 380]); await drag([430, 430], [430, 390]);           // buigen aan het midden
  assert(await ev(() => !!DR.cur.strokes[1].mid)); assert.deepEqual(await strokes(), ['zone', 'arrow']); ok('pijl tekenen en buigen');
  await page.click('#dDash'); await tool('arrow'); await drag([700, 500], [900, 420]); await page.click('#dDash');
  await page.click('[data-col="#FF3B30"]'); await tool('ring'); await page.mouse.click(300, 490); await tool('spot'); await page.mouse.click(820, 330);
  await page.click('[data-col="#0A84FF"]'); await tool('chain'); for (const p of [[200, 560], [380, 540], [560, 570], [760, 555]]) await page.mouse.click(...p);
  assert.equal(await ev(() => DR.cur.strokes.at(-1).pts.length), 4);
  await page.click('[data-col="#FFFFFF"]'); await tool('text'); await page.mouse.click(300, 420); await page.keyboard.type('Vrije man'); await page.keyboard.press('Enter'); await wait(100);
  await tool('pen'); await page.mouse.move(900, 540); await page.mouse.down(); for (let i = 0; i < 30; i++) await page.mouse.move(900 + i * 6, 540 + Math.sin(i / 4) * 25); await page.mouse.up();
  const n = (await strokes()).length; await page.click('#dUndo'); assert.equal((await strokes()).length, n - 1); await page.click('#dRedo'); assert.equal((await strokes()).length, n); ok('alle vormen, ongedaan en opnieuw');
  await tool('select'); await drag([300, 420], [340, 400]); assert.equal(await ev(() => DR.sel.tool), 'text'); await page.click('[data-w="3"]'); await wait(100); await shot('tekenen'); ok('kiezen en verslepen');
  await page.click('#dMin'); await page.click('#dMin'); assert.equal(await ev(() => holdOf(DR.cur)), 1); await page.click('#dDone');
  assert.equal(await ev(() => __app.C.t.drawings[0].strokes.length), n);

  // stopmoment bij het coderen
  await ev(() => { vid.currentTime = 2.6; }); await wait(200); await page.click('#playBtn'); await page.waitForFunction(() => mainSurf.hold, null, { timeout: 4000 });
  const t0 = Date.now(); assert.equal(await page.textContent('#playBtn').then(async x => { await wait(60); return page.textContent('#playBtn'); }), '❚❚');
  await page.waitForFunction(() => !mainSurf.hold && !vid.paused, null, { timeout: 4000 }); const held = Date.now() - t0; assert(held > 700 && held < 1500, 'stil: ' + held); await wait(300);
  assert(await ev(() => vid.currentTime > 3.1 && !mainSurf.hold)); await page.click('#playBtn'); ok(`stopmoment van 1 s en daarna verder (${held} ms)`);
  await ev(() => { vid.currentTime = 2.6; }); await wait(200); await page.click('#playBtn'); await page.waitForFunction(() => mainSurf.hold); await page.click('#playBtn'); await wait(1300);
  assert(await ev(() => vid.paused)); ok('pauze tijdens een stopmoment blijft staan');

  // map in de playlist, comment, event en tekenen in de speler
  await page.click('#plBtn'); await page.click('[data-fplay]'); await page.waitForSelector('.player'); await wait(400);
  assert.match(await page.textContent('#cpPos'), /1 \/ 2/); await page.waitForFunction(() => document.querySelector('#cpTime').textContent.startsWith('00:01'), null, { timeout: 5000 }); await wait(200); await shot('speler');
  await page.waitForFunction(() => document.querySelector('#cpPos').textContent.startsWith('2'), null, { timeout: 8000 }); ok('map speelt clips achter elkaar af, met stopmoment');
  await page.click('#cpL [data-l="Database"]'); await page.fill('#cpC', 'Goede restverdediging'); await page.press('#cpC', 'Tab'); await wait(100);
  assert.deepEqual(await ev(() => [__app.C.t.moments[1].l, __app.C.t.moments[1].c]), [['Database'], 'Goede restverdediging']);
  assert(await ev(() => allClips(Object.values(__app.S.pls)[0])[1].name.endsWith('Goede restverdediging'))); ok('comment en event in de speler');
  await page.click('#cpDrawBtn'); await tool('ring'); await page.mouse.click(500, 400); await wait(80); await shot('speler-tekenen'); await page.click('#dDone'); await wait(100);
  assert.equal(await ev(() => __app.C.t.drawings.length), 2); ok('tekenen in de speler');
  await page.click('#cpPl'); await wait(100); await shot('speler-playlist'); await page.click('#apClose'); await page.click('#cpClose'); await wait(100);
  assert(await ev(() => document.querySelector('#coder').contains(drawBar) && !document.body.classList.contains('playing')));
  await page.click('#drawBtn'); await page.click('#dDone');
  await ev(() => go('playlist', Object.keys(__app.S.pls)[0])); await page.click('#plAll'); await wait(300); assert.match(await page.textContent('#cpPos'), /1 \/ 3/); await page.click('#cpGo'); await wait(500);
  assert(await ev(() => !!__app.C && __app.C.selected.s === 2)); ok('hele playlist afspelen en naar de tijdlijn');
  const d = await ev(() => JSON.stringify(__app.buildExport(__app.C.t, __app.C.m))); assert(!d.includes('strokes')); ok('export naar MyVA zonder tekengegevens');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
