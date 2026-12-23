// Test het bord met stappen bij een pauze, delen van het veld, gedraaide tekst, eigen mappen en het delen van een playlist als filmpje.
// node ios/test/film.test.js <video.webm> [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, shots] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.setDefaultTimeout(8000); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); };
  const onField = q => ev(q => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(), n = toBoard(q[0], q[1], DR.surf.field.doc.up); return [b.left + r.x + n[0] * r.w, b.top + r.y + n[1] * r.h]; }, q);

  // het verloop van een animatie: rekenwerk
  const run = await ev(() => { const f = x => ({ pl: [[x, 34, 0, '7']], strokes: [] }), d = { col: [], secs: 1, frames: [f(20), f(30), f(40), f(40)] }, at = (d, t) => { const { i, k } = animAt(d, t); return d.frames[i + 1] ? posAt(d, i, 0, k)[0] : d.frames[i].pl[0][0]; }, max = d => { let m = 0; for (let t = 0; t < animLen(d); t += .02) m = Math.max(m, Math.abs(at(d, t + .02) - at(d, t))); return m; };
    const flow = [animLen(d), at(d, 1.5) - at(d, 1.45), max(d)], stop = { ...d, flow: false }, own = JSON.parse(JSON.stringify(d)); own.frames[1].secs = 3; return { flow, stop: [animLen(stop), at(stop, 1.6) - at(stop, 1.55), max(stop)], own: animLen(own) }; });
  assert(run.flow[1] > .3 && Math.abs(run.stop[1]) < .001 && run.flow[2] < run.stop[2], JSON.stringify(run)); assert.equal(run.flow[0], 4.7); assert.equal(run.own, 6.7); ok('spelers lopen door zonder tussenstop, en een stap heeft zijn eigen tempo');

  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video); await page.waitForSelector('#coder:not(.hidden)'); await wait(400);
  await ev(async () => { const frames = [{ pl: [[20, 34, 0, '6'], [60, 34, 3]], strokes: [{ tool: 'arrow', color: '#FFD60A', w: 2, pts: [[.3, .3], [.5, .3]] }] }, { pl: [[40, 34, 0, '6'], [80, 50, 3]], strokes: [] }]; await newAnim('Hoek kort', frames, { secs: 1 }); __app.C.t.drawings = []; vid.currentTime = 1.2; }); await wait(300);

  // tekst draaien
  await page.click('#mDraw, #drawBtn, [data-draw]').catch(() => ev(() => startDrawing(mainSurf))); if (!await ev(() => DR.on)) await ev(() => startDrawing(mainSurf)); await wait(300);
  await ev(() => { DR.cur.strokes.push({ tool: 'text', color: '#FFD60A', w: 3, text: 'Druk zetten', pts: [[.5, .4]] }); DR.sel = DR.cur.strokes[0]; drawUI(); }); await wait(100);
  const grip = () => ev(() => { const s = DR.surf, R = videoRect(s), b = s.box.getBoundingClientRect(); R.g = s.g; const h = handlesOf(DR.sel, R).find(k => k.i === 'rot'), c = toPx(DR.sel.pts[0], R); return [[b.left + h.p[0], b.top + h.p[1]], [b.left + c[0], b.top + c[1]]]; });
  let [h, c] = await grip(); await drag(h, [c[0] + 120, c[1] - 118]); assert.equal(await ev(() => DR.sel.rot), 45); [h, c] = await grip(); assert(h[0] > c[0] + 20 && h[1] < c[1] - 20); await shot('tekst-gedraaid'); await page.click('#dUndo'); assert(!await ev(() => DR.cur.strokes[0].rot)); await page.click('#dRedo'); ok('tekst draaien, klikt vast op 45 graden');

  // bestaande animatie bij de pauze, daarna een stap erbij
  await page.click('#dBoard'); await shot('bord-keuze'); await page.click('[data-b="anim"]'); await page.click('#paL [data-a]'); await page.waitForSelector('#field'); await wait(150); assert.equal(await page.locator('[data-f]').count(), 2);
  await page.click('[data-f="1"]'); await page.click('#fAdd'); await drag(await onField([40, 34]), await onField([55, 20])); assert.equal(await ev(() => DR.surf.field.doc.frames.length), 3); await wait(100); await shot('bord-stappen');
  await page.click('#field .fbox', { position: { x: 4, y: 4 } }); await page.click('#fLook'); await page.click('[data-fp="own"]'); await shot('veld-deel'); await page.click('#lkOk'); await wait(100); await shot('veld-eigen-helft');
  const seen = await ev(() => { const s = DR.surf, r = videoRect(s), n = toBoard(52.5, 34), e = toBoard(80, 34), x = q => r.x + q[0] * r.w; return [x(n) < r.win.x + r.win.w, x(e) > r.win.x + r.win.w]; }); assert.deepEqual(seen, [true, true]);
  await drag(await onField([20, 34]), await onField([20, 34])); await page.click('[data-f="0"]'); await drag(await onField([20, 34]), await onField([26, 40])); assert(await ev(() => Math.hypot(DR.cur.pl[0][0] - 26, DR.cur.pl[0][1] - 40) < .6)); ok('deel van het veld: tekenen en slepen klopt nog');
  await page.click('#field .fbox', { position: { x: 4, y: 4 } }); await page.click('#fLook'); await page.click('[data-fp="mid"]'); await page.click('[data-up="1"]'); await page.click('#lkOk'); await wait(100); await shot('veld-midden-staand'); await page.click('#fLook'); await page.click('[data-fp=""]'); await page.click('[data-up=""]'); await page.click('#lkOk');
  await page.click('#fPlay'); await wait(700); await shot('lijn-tekent-zich'); await page.waitForFunction(() => !DR.surf.field.play, null, { timeout: 9000 }); await page.click('#fOk');
  const hold = await ev(() => { const d = DR.cur; d.hold = 1; return [holdOf(d), animLen(d.board), pauseOf(d), d.board.show]; }); assert.equal(hold[0], +(1 + hold[1]).toFixed(2)); assert.equal(hold[3], 'full'); assert.equal(await ev(() => S.anims[Object.keys(S.anims)[0]].frames.length), 2); await page.click('#dDone'); ok('animatie in de pauze, eigen stappen, de database blijft gelijk');

  // afspelen: het bord speelt tijdens de pauze
  await ev(() => { const t = __app.C.t, b = t.sheet.buttons[0], pl = newPlaylist(t.matchId, 'Proef'); pl.items.push(newFolder('Map A')); [[.6, 2.2], [3, 4]].forEach(([s, e]) => { const m = { uuid: uuid(), b: b.id, s, e, c: '', l: [], made: Date.now() }; t.moments.push(m); addToPlaylist(pl, pl.items[0].id, m, b); }); const a = Object.values(S.anims)[0]; pl.items[0].children.push({ id: 'x', uuid: uuid(), anim: a.id, name: a.name, color: '30D158', start: 0, end: 1 });
    t.drawings.push({ id: 'v', t: 3.2, hold: 0, strokes: [{ tool: 'ring', kind: 'ring', color: '#FF3B30', w: 2, pts: [[.3, .5], [.33, .5]], tr: [[[0, .3, .5], [.4, .5, .5], [.8, .7, .5]]] }] }); savePl(pl); saveTl(t); go('playlist', pl.id); }); await wait(200); await shot('playlist-delen');
  await page.click('#plAll'); await page.waitForFunction(() => [...surfaces].some(s => s.hold), null, { timeout: 8000 }); await wait(2900); await shot('bord-speelt-in-pauze'); await page.click('#cpClose');

  // filmpje van de hele map
  const want = await ev(() => { const pl = Object.values(S.pls)[0]; return allClips(pl).reduce((n, c) => n + clipLen(c, clipMoment(c).t), 0); });
  await page.click('[data-fm="0"]'); await page.click('#mi-share'); await shot('filmpje-kiezen'); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('[data-q="1"]')]); const out = '/tmp/playlist-test.mp4'; await dl.saveAs(out); assert(/^Proef Map A\.(mp4|webm)$/.test(dl.suggestedFilename()));
  const len = await ev(async b => { const v = document.createElement('video'); v.src = 'data:video/mp4;base64,' + b; await new Promise(r => { v.onloadedmetadata = r; }); if (!isFinite(v.duration)) { v.currentTime = 1e6; await new Promise(r => { v.ondurationchange = () => isFinite(v.duration) && r(); }); } return [v.duration, v.videoWidth, v.videoHeight]; }, fs.readFileSync(out).toString('base64'));
  assert.deepEqual(len.slice(1), [1280, 720]); assert(Math.abs(len[0] - want) < 1.6, `lengte ${len[0]} in plaats van ${want}`); ok(`map als één filmpje: ${len[0].toFixed(1)} s (verwacht ${want.toFixed(1)} s)`);

  // eigen mappen bij de animaties
  await ev(() => go('anims')); await page.click('#anMap'); await page.keyboard.type('Corners'); await page.keyboard.press('Enter'); await wait(150); assert.equal(await page.locator('[data-open]').count(), 0); await page.click('[data-map=""]'); await page.click('[data-am]'); await page.click('#mi-map'); await shot('map-kiezen'); await page.click('[data-m="0"]'); await wait(100); await page.click('[data-map="Corners"]'); assert.equal(await page.locator('[data-open]').count(), 1); await shot('mappen');
  await page.click('#mapName'); await page.keyboard.press('Control+A'); await page.keyboard.type('Hoekschoppen'); await page.keyboard.press('Enter'); await wait(150); assert.equal(await ev(() => Object.values(S.anims)[0].map), 'Hoekschoppen'); await page.click('#mapDel'); await page.click('.modal [data-a="1"]'); await wait(150); assert.deepEqual(await ev(() => [Object.values(S.anims).length, Object.values(S.anims)[0].map, animMaps().length]), [1, '', 0]); ok('mappen maken, hernoemen en verwijderen');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
