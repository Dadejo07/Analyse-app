// Test: tekening kopiëren en plakken, sjablonen, en vormen die om de beurt in beeld komen.
// node ios/test/kopie.test.js <video.webm> [map voor schermafbeeldingen]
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

  const at = (x, y) => ev(([x, y]) => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(); return [b.left + r.x + x * r.w, b.top + r.y + y * r.h]; }, [x, y]);
  const drag = async (a, b) => { a = await at(...a); b = await at(...b); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 3); await page.mouse.move(...b); await page.mouse.up(); };
  const tool = n => page.click(`[data-tool="${n}"]`), strokes = () => ev(() => DR.cur.strokes.map(s => ({ tool: s.tool, pts: s.pts, tr: !!s.tr, kind: s.kind })));
  const open = async t => { await ev(t => { vid.pause(); vid.currentTime = t; }, t); await wait(500); await page.click('#drawBtn'); await page.waitForFunction(() => DR.frame, null, { timeout: 8000 }); };
  await open(3); await tool('zone'); await drag([.3, .4], [.5, .6]); await tool('arrow'); await drag([.3, .7], [.6, .5]); await tool('line'); await drag([.2, .3], [.4, .3]);
  await ev(() => { DR.cur.strokes[1].tr = [[[0, 0, 0]]]; DR.sel = null; drawUI(); });
  await page.click('#dTpl'); await shot('sjablonen-leeg'); await page.click('#tpCopy'); await page.click('#dDone'); await wait(200);
  assert.equal(await ev(() => __app.C.t.drawings.length), 1);

  await open(6); const from = (await ev(() => __app.C.t.drawings[0].strokes.map(s => s.pts[0]))); await page.click('#dTpl'); await page.click('#tpPaste');
  let l = await strokes(); assert.equal(l.length, 3); assert(!l.some(s => s.tr), 'volgen hoort bij het andere moment'); assert.deepEqual(l.map(s => s.pts[0]), from); ok('kopiëren en plakken op een ander moment');
  await drag([.4, .5], [.5, .55]); l = await strokes(); l.forEach((s, i) => { assert(Math.abs(s.pts[0][0] - from[i][0] - .1) < .01, 'x ' + i); assert(Math.abs(s.pts[0][1] - from[i][1] - .05) < .012, 'y ' + i); });
  const w0 = l[2].pts[1][0] - l[2].pts[0][0]; await shot('geplakt'); const c = await ev(() => { const b = grpBox(videoRect(DR.surf)), r = DR.surf.box.getBoundingClientRect(); return [r.left + b.x + b.w, r.top + b.y + b.h]; });
  await page.mouse.move(...c); await page.mouse.down(); await page.mouse.move(c[0] - 50, c[1] - 30); await page.mouse.move(c[0] - 100, c[1] - 50); await page.mouse.up(); l = await strokes(); assert(l[2].pts[1][0] - l[2].pts[0][0] < w0 * .9); ok('geplakte vormen samen slepen en kleiner maken');
  await page.click('#dUndo'); await page.click('#dUndo'); l = await strokes(); assert.deepEqual(l.map(s => s.pts[0]), from); await page.click('#dRedo'); ok('ongedaan maken per stap');

  await page.click('#dTpl'); await page.click('#tpKeep'); await page.fill('.modal input', 'Linie met pijl'); await page.keyboard.press('Enter'); await wait(150); assert.equal(await page.locator('[data-tp]').count(), 1); await shot('sjablonen');
  await page.click('[data-tm]'); await wait(100); await shot('sjabloon-menu'); await page.click('#tp-name'); await page.fill('.modal >> nth=-1 >> input', 'Opbouw'); await page.keyboard.press('Enter'); await wait(100); assert.equal(await ev(() => S.settings.drawTpl[0].name), 'Opbouw');
  await page.click('#tpX'); await page.click('#dDel'); await page.click('#dTpl'); await page.click('[data-tp]'); assert.equal((await strokes()).length, 3); ok('sjabloon bewaren, naam wijzigen en neerzetten');

  // om de beurt
  await page.click('#dTurns'); assert(await ev(() => DR.cur.turns)); await ev(() => { DR.cur.hold = 3; drawUI(); }); await shot('om-de-beurt-knop'); await page.click('#dDone'); await wait(200);
  const n = (el, step, since) => ev(([el, step, since]) => turnList(drawingAt(__app.C.t, 6), el, step, since).map(s => s.tool + (s.cut !== undefined ? '~' : '')), [el, step, since]);
  assert.deepEqual(await n(0), ['zone']); assert.deepEqual(await n(1.1), ['zone', 'arrow~']); assert.deepEqual(await n(1.6), ['zone', 'arrow']); assert.deepEqual(await n(2.9), ['zone', 'arrow', 'line']); assert.deepEqual(await n(null), ['zone', 'arrow', 'line']);
  const play = async t => { await ev(t => { vid.pause(); vid.currentTime = t; }, t); await wait(500); await ev(() => vid.play()); await page.waitForFunction(() => mainSurf.hold, null, { timeout: 5000 }); };
  await play(5.5); await wait(200); await shot('beurt-1'); await wait(1300); await shot('beurt-2'); await page.waitForFunction(() => !mainSurf.hold, null, { timeout: 5000 }); ok('tijdens de pauze één voor één');
  await ev(() => { const d = drawingAt(__app.C.t, 6); d.wait = true; d.hold = 1; }); await play(5.5); const step = () => ev(() => mainSurf.hold && (mainSurf.hold.step || 1));
  assert.equal(await step(), 1); await wait(1200); await shot('beurt-tik'); await ev(() => togglePlay()); assert.equal(await step(), 2); await ev(() => togglePlay()); assert.equal(await step(), 3); await wait(300); assert.equal(await step(), 3); await ev(() => togglePlay()); await wait(300); assert.equal(await step(), null); ok('tot tik: elke tik de volgende vorm, daarna verder');
  const my = await ev(() => { const t = __app.C.t, d = drawingAt(t, 6); d.wait = false; d.hold = 3; return myvaDrawings(t, { start: 5, end: 8 }).animatedDrawing.map(r => r[0].start); }); assert.deepEqual(my, [1, 2, 3]); ok('MyVA krijgt de juiste begintijden');
  const back = await ev(async () => { const d = JSON.parse(JSON.stringify(allData())); S.settings.drawTpl = [{ id: 'x', name: 'Ander', strokes: [] }]; const o = window.ask; window.ask = async () => true; await restoreAll(d); window.ask = o; return S.settings.drawTpl.map(t => t.name); }); assert.deepEqual(back, ['Opbouw', 'Ander']); ok('sjablonen zitten in de back-up');
  assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('Alles goed');
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
