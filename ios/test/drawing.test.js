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

  // tekenen; X/Y = plek in het beeld van 1920x1080
  const at = (x, y) => ev(([x, y]) => { const r = videoRect(DR.surf || mainSurf), b = (DR.surf || mainSurf).box.getBoundingClientRect(); return [b.left + r.x + x / 1920 * r.w, b.top + r.y + y / 1080 * r.h]; }, [x, y]);
  const drag = async (a, b) => { a = await at(...a); b = await at(...b); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 3); await page.mouse.move(...b); await page.mouse.up(); };
  const tap = async (x, y) => page.mouse.click(...await at(x, y));
  const tool = n => page.click(`[data-tool="${n}"]`), strokes = () => ev(() => DR.cur.strokes.map(s => s.tool)), sel = f => ev(f => DR.sel[f], f);
  const range = (id, v) => ev(([id, v]) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, [id, v]);
  await page.click('#drawBtn'); await page.waitForFunction(() => DR.frame, null, { timeout: 8000 });
  assert(await ev(() => !!DR.frame.players)); console.log('  gras bekijken:', await ev(() => { const t = performance.now(); makeMask(DR.cur, DR.frame); return Math.round(performance.now() - t); }), 'ms');
  const grass = (x, y) => ev(([x, y]) => { const f = DR.frame, W = f.W; return f.players[Math.round(y / 1080 * f.H) * W + Math.round(x / 1920 * W)] === 0; }, [x, y]);
  assert(await grass(1400, 900)); assert(await grass(200, 900), 'schaduw is gras'); assert(await grass(960, 900), 'veldlijn is gras'); assert(!await grass(1240, 640), 'speler is geen gras'); ok('gras, schaduw en veldlijnen herkend, spelers niet');

  await tool('zone'); await drag([980, 480], [1420, 720]); await range('#dFill', .5);
  await tool('arrow'); await drag([560, 700], [1180, 420]); await drag([870, 560], [820, 680]);
  assert.equal(await ev(() => DR.sel.pts.length), 3); const m = await ev(() => { const R = videoRect(DR.surf), h = handlesOf(DR.sel, R).filter(k => k.bend)[1].p; return [(h[0] - R.x) / R.w * 1920, (h[1] - R.y) / R.h * 1080]; });
  await drag(m, [m[0] + 60, m[1] + 80]); assert.equal(await ev(() => DR.sel.pts.length), 4); ok('pijl met meerdere bochten');
  await tool('zone'); await page.click('[data-shape="oval"]'); await page.click('[data-col="#30D158"]'); await drag([1380, 740], [1640, 860]);
  await page.click('[data-shape="free"]').catch(() => {}); await tool('zone'); await page.click('[data-shape="free"]'); await page.click('[data-col="#0A84FF"]');
  for (const p of [[180, 700], [380, 660], [470, 860], [200, 900]]) await tap(...p); assert.equal(await ev(() => DR.sel.pts.length), 4); await range('#dW', 5);
  await tool('zone'); const a = await at(1500, 300); await page.mouse.move(...a); await page.mouse.down(); for (let k = 0; k <= 24; k++) await page.mouse.move(a[0] + 60 * Math.sin(k / 4), a[1] + 30 - 30 * Math.cos(k / 4)); await page.mouse.up(); assert(await sel('smooth')); ok('ruimte: vierkant, rond, hoeken en uit de vrije hand');
  await range('#dPick', '#ff9500'); assert.equal(await sel('color'), '#FF9500'); ok('eigen kleur');
  await tool('ring'); await page.click('[data-col="#FF3B30"]'); await tap(1330, 558); await tool('chain'); await page.click('[data-col="#FFFFFF"]'); for (const p of [[300, 400], [610, 470], [760, 560]]) await tap(...p);
  await tool('text'); await tap(420, 300); await page.keyboard.type('Vrije man'); await page.keyboard.press('Enter'); await wait(100);
  const w0 = await sel('w'); const h = await ev(() => { const R = videoRect(DR.surf); R.g = DR.surf.g; const k = handlesOf(DR.sel, R)[0].p; return [(k[0] - R.x) / R.w * 1920, (k[1] - R.y) / R.h * 1080]; });
  await drag(h, [h[0] + 60, h[1]]); assert(await sel('w') > w0 + .5); ok('tekst groter slepen');

  await tool('move'); await drag([1500, 770], [1420, 990]); assert.equal(await sel('tool'), 'move'); const [bw, bh] = await sel('box'); assert(bw * 1920 > 25 && bw * 1920 < 110 && bh * 1080 > 80 && bh * 1080 < 170, 'uitsnede ' + bw * 1920 + 'x' + bh * 1080);
  await wait(200); await shot('tekenen'); ok('speler opgepakt en verplaatst');
  await tap(1700, 950); assert.equal((await strokes()).filter(x => x === 'move').length, 1);
  const n = (await strokes()).length; await page.click('#dUndo'); await page.click('#dRedo'); assert.equal((await strokes()).length, n); ok('ongedaan en opnieuw');

  // inzoomen met twee vingers, zonder per ongeluk te tekenen
  await tool('pen'); const touch = (type, id, x, y) => ev(([type, id, x, y]) => document.querySelector('#vwrap').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), [type, id, x, y]);
  await touch('pointerdown', 11, 500, 400); await touch('pointermove', 11, 505, 402); await touch('pointerdown', 12, 600, 400); await touch('pointermove', 12, 700, 400); await touch('pointermove', 12, 800, 400); await touch('pointerup', 12, 800, 400); await touch('pointerup', 11, 505, 402);
  assert(await ev(() => mainSurf.zoom().s > 1.8)); assert.equal((await strokes()).length, n); await wait(100); await shot('ingezoomd'); ok('inzoomen tijdens het tekenen');
  await ev(() => { Object.assign(mainSurf.zoom(), { s: 1, x: 0, y: 0 }); applyZoom(); });
  await page.click('#dMin'); await page.click('#dMin'); assert.equal(await ev(() => holdOf(DR.cur)), 1); await page.click('#dDone');
  assert.equal(await ev(() => __app.C.t.drawings[0].strokes.length), n); console.log('  opslag tekening:', await ev(() => Math.round(JSON.stringify(__app.C.t.drawings).length / 1024)), 'KB');

  // stopmoment bij het coderen
  await ev(() => { vid.currentTime = 2.6; }); await wait(200); await page.click('#playBtn'); await page.waitForFunction(() => mainSurf.hold, null, { timeout: 4000 });
  const t0 = Date.now(); assert.equal(await page.textContent('#playBtn').then(async x => { await wait(60); return page.textContent('#playBtn'); }), '❚❚');
  await page.waitForFunction(() => !mainSurf.hold && !vid.paused, null, { timeout: 4000 }); const held = Date.now() - t0; assert(held > 700 && held < 1500, 'stil: ' + held); await wait(300);
  assert(await ev(() => vid.currentTime > 3.1 && !mainSurf.hold)); await page.click('#playBtn'); ok(`stopmoment van 1 s en daarna verder (${held} ms)`);
  await ev(() => { vid.currentTime = 2.6; }); await wait(200); await page.click('#playBtn'); await page.waitForFunction(() => mainSurf.hold); await page.click('#playBtn'); await wait(1300);
  assert(await ev(() => vid.paused)); ok('pauze tijdens een stopmoment blijft staan');

  // doorspoelen
  await ev(() => { vid.currentTime = 10; }); await wait(200); await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(340, 300); await page.mouse.move(540, 302); await page.mouse.up(); await wait(200);
  const sc = await ev(() => vid.currentTime); assert(sc > 13 && sc < 17, 'veeg ' + sc); await ev(() => { scrubEl.value = 5; scrubEl.dispatchEvent(new Event('input')); scrubEl.dispatchEvent(new Event('change')); }); await wait(200); assert(Math.abs(await ev(() => vid.currentTime) - 5) < .1); await shot('coderen'); ok('spoelen met een veeg en met de balk');

  // map in de playlist, comment, event en tekenen in de speler
  await page.click('#plBtn'); await page.click('[data-fplay]'); await page.waitForSelector('.player'); await wait(400);
  assert.match(await page.textContent('#cpPos'), /1 \/ 2/); await page.waitForFunction(() => document.querySelector('#cpTime').textContent.startsWith('00:01'), null, { timeout: 5000 }); await wait(200); await shot('speler'); assert.equal((await page.textContent('#cpTime')).split(' / ')[1], '00:04'); ok('pauze telt mee in de lengte: 3 s clip + 1 s');
  await page.waitForFunction(() => document.querySelector('#cpPos').textContent.startsWith('2'), null, { timeout: 8000 }); ok('map speelt clips achter elkaar af, met stopmoment');
  await page.click('#cpL [data-l="Database"]'); await page.fill('#cpC', 'Goede restverdediging'); await page.press('#cpC', 'Tab'); await wait(100);
  assert.deepEqual(await ev(() => [__app.C.t.moments[1].l, __app.C.t.moments[1].c]), [['Database'], 'Goede restverdediging']);
  assert(await ev(() => allClips(Object.values(__app.S.pls)[0])[1].name.endsWith('Goede restverdediging'))); ok('comment en event in de speler');
  await page.click('#cpDrawBtn'); await tool('ring'); await tap(850, 800); await wait(80); await shot('speler-tekenen'); await page.click('#dDone'); await wait(100);
  assert.equal(await ev(() => __app.C.t.drawings.length), 2); ok('tekenen in de speler');
  await page.click('#cpPl'); await wait(100); await shot('speler-playlist'); await page.click('#apClose'); await page.click('#cpClose'); await wait(100);
  assert(await ev(() => document.querySelector('#coder').contains(drawBar) && !document.body.classList.contains('playing')));
  await page.click('#drawBtn'); await page.click('#dDone');
  await ev(() => go('playlist', Object.keys(__app.S.pls)[0])); await page.click('#plAll'); await wait(300); assert.match(await page.textContent('#cpPos'), /1 \/ 3/); await page.click('#cpGo'); await wait(500);
  assert(await ev(() => !!__app.C && __app.C.selected.s === 2)); ok('hele playlist afspelen en naar de tijdlijn');
  const d = await ev(() => JSON.stringify(__app.buildExport(__app.C.t, __app.C.m))); assert(!d.includes('strokes')); ok('export naar MyVA zonder tekengegevens');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
