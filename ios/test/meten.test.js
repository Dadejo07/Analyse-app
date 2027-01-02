// Test: afstand, buitenspellijn, ruimte tussen spelers, loep, looplijn en eigen stijlen.
// node ios/test/meten.test.js "/tmp/f/Test wedstrijd.webm" /tmp/f/track.json [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, truth, shots] = process.argv.slice(2), where = JSON.parse(fs.readFileSync(truth));
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.setDefaultTimeout(9000); page.on('pageerror', e => errors.push(String(e))); await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video); await page.waitForSelector('#coder:not(.hidden)'); await wait(500);
  await ev(() => { const t = __app.C.t, b = t.sheet.buttons[0], m = { uuid: uuid(), b: b.id, s: .5, e: 7, c: '', l: [], made: 1 }; t.moments.push(m); const pl = newPlaylist(t.matchId, 'Proef'); addToPlaylist(pl, '', m, b); savePl(pl); vid.currentTime = 1; }); await wait(300);
  const F = 25, men = where[F], at = n => ev(n => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(); return [b.left + r.x + n[0] * r.w, b.top + r.y + n[1] * r.h]; }, n), tap = async n => page.mouse.click(...await at(n));
  const drag = async (a, b) => { await page.mouse.move(...await at(a)); await page.mouse.down(); await page.mouse.move(...await at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...await at(b)); await page.mouse.up(); };
  const range = (id, v) => ev(([id, v]) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change')); }, [id, v]), tool = n => page.click(`[data-tool="${n}"]`), sel = () => ev(() => JSON.parse(JSON.stringify(DR.sel)));
  const draw = async () => { await page.click('#drawBtn'); await page.waitForFunction(() => DR.frame && DR.frame.players); }; await draw();

  // afstand: het veld wordt één keer gezocht
  await tool('line'); await page.click('[data-lk="dist"]'); await page.waitForSelector('#calOk', { state: 'visible', timeout: 20000 }); assert.equal(await page.textContent('#calOk'), 'Klaar'); await page.click('#calOk');
  const ends = await ev(() => { const p = (x, y) => proj(DR.cur.fm, x, y).slice(0, 2), ok = n => n.every(v => v > .1 && v < .9) && n[1] < .8 && !snapPlayer(n); for (let x = 30; x < 75; x++) for (let y = 15; y < 55; y++) if (ok(p(x, y)) && ok(p(x + 12, y + 5))) return [p(x, y), p(x + 12, y + 5)]; }); await drag(...ends); let q = await sel(); assert(Math.abs(q.m - 13) < .4, 'afstand is ' + q.m + ', hoort 13'); assert.equal(q.lk, 'dist'); await shot('afstand');
  await tool('line'); await drag([men[2][0], men[2][1]], [men[3][0], men[3][1]]); q = await sel(); assert(q.m > 1 && Math.hypot(q.pts[0][0] - men[2][0], q.pts[0][1] - men[2][1]) < .012); ok(`afstand op het veld: klopt, en vast op de spelers`);
  // buitenspel: evenwijdig aan de doellijn
  await tool('line'); await page.click('[data-lk="off"]'); await tap(men[2]); q = await sel(); const same = a => ev(a => a.map(n => onField().to(n)[0]), a); let xs = await same([...q.pts, q.at]); assert(Math.abs(xs[0] - xs[1]) < .3 && Math.abs(xs[0] - xs[2]) < .3, xs.join()); const [hx, hy] = q.at; await drag([hx, hy], [hx + .06, hy]); q = await sel(); xs = await same([...q.pts, q.at]); assert(q.at[0] > hx + .05 && Math.abs(xs[0] - xs[1]) < .3); await shot('buitenspel'); ok('buitenspellijn loopt evenwijdig aan de doellijn en is te verslepen');
  assert(await page.isVisible('#dCal')); await page.click('#dCal'); await page.click('#calX'); assert(await page.isVisible('#drawBar'));
  // een bolletje van het veld verslepen: de volgende tik mag dat niet terugzetten
  { const fm = await ev(() => JSON.stringify(DR.cur.fm)); await page.click('#dCal'); await wait(100); await shot('veld-bolletje'); assert.equal(await ev(() => { const q = calBar.getBoundingClientRect(), R = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(); return DR.cal.dst.filter(p => { const x = b.left + R.x + p[0] * R.w, y = b.top + R.y + p[1] * R.h; return x > q.left && x < q.right && y > q.top && y < q.bottom; }).length; }), 0, 'bolletje onder de balk'); const g = await ev(() => [...DR.cal.dst].sort((a, b) => Math.hypot(a[0] - .5, a[1] - .5) - Math.hypot(b[0] - .5, b[1] - .5))[0].slice()); await drag(g, [g[0] + .02, g[1] + .02]); assert.equal(await ev(() => !!DR.drag), false); await page.click('#calOk'); const na = await ev(() => JSON.stringify(DR.cur.fm)); assert.notEqual(na, fm);
    await tool('line'); await tap([.5, .6]); assert.equal(await ev(() => JSON.stringify(DR.cur.fm)), na); await ev(x => { DR.cur.fm = JSON.parse(x); }, fm); ok('veld opnieuw gelegd blijft staan na de volgende tik'); }
  await ev(() => { DR.cur.strokes = []; DR.sel = null; });

  // ruimte tussen spelers
  const free = men.map((_, i) => i).filter(i => men[i][0] > .1 && men[i][0] < .9 && men[i][1] > .25 && men[i][1] < .75 && men.every((p, j) => j === i || Math.hypot((p[0] - men[i][0]) * 1.8, p[1] - men[i][1]) > .09)).slice(0, 4);
  await tool('zone'); await page.click('[data-shape="men"]'); for (const i of free) await tap([men[i][0], men[i][1] - .02]); q = await sel(); assert.deepEqual([q.tool, q.af, q.pts.length], ['chain', .28, free.length]); await page.click('[data-part="fill"]'); await page.click('[data-col="#0A84FF"]'); await range('#dFill', .5); q = await sel(); assert.deepEqual([q.af, q.fc, q.color], [.5, '#0A84FF', '#FFD60A']);
  await range('#dTrS', 3); await page.click('#dTrack'); await page.waitForFunction(() => !DR.busy && DR.sel.tr, null, { timeout: 60000 }); await shot('ruimte-spelers'); ok('ruimte tussen spelers, met eigen kleur en meelopend');
  // looplijn
  assert(!await ev(() => DR.sel.trail)); await page.click('#dTrail'); q = await sel(); assert(q.trail && q.cam.length > 20); const back = await ev(() => { const st = DR.sel, r = strokeAt(st, 2); return [r.paths.filter(Boolean).length, r.paths[0].length]; }); assert(back[0] >= 3 && back[1] > 15, back.join()); await wait(100); await shot('looplijn'); ok('looplijn achter elke speler');
  await tool('chain'); assert.equal(await ev(() => DR.af), 0); await ev(() => { DR.cur.strokes = []; });

  // loep
  await tool('spot'); await page.click('[data-spot="lens"]'); const g = free[1]; await tap([men[g][0], men[g][1] - .03]); q = await sel(); assert.equal(q.tool, 'lens'); assert(Math.abs(q.pts[0][0] - men[g][0]) < .02); await range('#dW', 4); assert.equal(await ev(() => DR.sel.z), 3.5); await drag(q.pts[1], [q.pts[1][0], q.pts[1][1] + .1]); assert(Math.abs((await sel()).pts[1][1] - q.pts[1][1] - .1) < .01); await wait(100); await shot('loep');
  // stijlen
  await tool('arrow'); await drag([.3, .6], [.5, .7]); await page.click('#dSty'); await page.click('[data-sy="0"]'); assert.equal((await sel()).color, '#FF3B30'); await range('#dW', 5); await page.click('#dDash'); await page.click('#dSty'); await page.click('#syNew'); await page.keyboard.type('Loopactie'); await page.keyboard.press('Enter'); await page.waitForSelector('[data-sy="2"]'); await shot('stijlen'); await page.click('#syX'); await tool('ring'); await page.click('#dSty'); await page.click('[data-sy="1"]'); assert.equal(await ev(() => DR.color), '#FFFFFF'); await tool('line'); await page.click('[data-lk=""]'); await page.click('#dSty'); await page.click('[data-sy="2"]'); assert.deepEqual(await ev(() => [DR.color, DR.w, DR.dash]), ['#FF3B30', 5, true]); ok('eigen stijlen');
  await page.click('#dDone'); await wait(200); q = await ev(() => drawingsOf(C.t)[0].strokes); const le = q.find(s => s.tool === 'lens'); assert(le.img.length > 800 && le.img.length < 60000 && le.sq.length === 4, 'loep ' + le.img.length); await wait(200); await shot('loep-klaar'); ok('loep bewaart alleen het stukje beeld');

  // kopie naar een ander moment: een afstand zonder veld wordt een gewone lijn
  const cp = await ev(() => { const l = bareStrokes([{ tool: 'line', lk: 'dist', m: 9, color: '#fff', w: 2, pts: [[.2, .2], [.4, .4]] }, drawingsOf(C.t)[0].strokes.find(s => s.tool === 'lens')]); return l; }); assert(!cp[1].img); await ev(() => { vid.currentTime = 3; }); await wait(300); await draw(); await ev(l => putStrokes(l), cp); assert.deepEqual(await ev(() => [DR.cur.strokes[0].lk, DR.cur.strokes[0].m, DR.cur.strokes.length]), [undefined, undefined, 2].map(v => v === undefined ? null : v).map((v, i) => i < 2 ? undefined : v)); await page.click('#dDone'); ok('plakken op een ander beeld');

  // MyVA: afstand krijgt zijn getal, de ruimte wordt gesloten, de loep blijft weg
  const ex = await ev(() => { const t = C.t, c = allClips(playlistsOf(t.matchId).find(p => p.name === 'Proef'))[0], B = { color: '#FF3B30', w: 2 }; t.drawings = [{ id: 'x', t: 2, hold: 2, turns: true, strokes: [{ ...B, tool: 'line', lk: 'dist', m: 12.34, pts: [[.2, .5], [.4, .5]] }, { ...B, tool: 'chain', node: 'ring', af: .3, pts: [[.2, .6, .1], [.4, .6, .1], [.3, .8, .1]] }, { ...B, tool: 'lens', r: .1, z: 2, pts: [[.2, .2], [.5, .5]] }] }]; return myvaDrawings(t, c, S.matches[0]).animatedDrawing; });
  const txt = ex.flat().find(x => x.type === 1), marks = ex.filter(r => r[0].type === 7); assert.equal(txt.text, '12 m'); assert.equal(txt.start, ex.flat().find(x => x.type === 2).start); assert(marks.every(r => r[0].connectorEndPointUUIDs.length === 1)); assert.equal(ex.length, 5); ok('export naar MyVA');
  // op het 2D-veld zijn de meters al bekend
  await page.click('#backBtn'); await ev(async () => openAnim(await newAnim('Meten', [{ pl: [[20, 34, 0], [30, 34, 1]], strokes: [] }], {}))); await page.waitForSelector('#field'); await wait(200); const fat = q => ev(q => toBoard(...q), q);
  await tool('line'); await page.click('[data-lk="dist"]'); await drag(await fat([20.3, 34.4]), await fat([30.5, 33.6])); q = await sel(); assert.equal(q.m, 10); await wait(100); await shot('afstand-veld'); ok('afstand op het 2D-veld, zonder zoeken');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
