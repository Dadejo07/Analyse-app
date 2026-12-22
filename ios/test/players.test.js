// Test spelermarkeringen, volgen, linie, balk, 2D-bord en export naar MyVA, met nagemaakte wedstrijdbeelden.
// python3 ios/test/scene.py "/tmp/f/Test wedstrijd.webm"   (schrijft ook /tmp/f/track.json met de echte plekken)
// node ios/test/players.test.js "/tmp/f/Test wedstrijd.webm" /tmp/f/track.json [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, truth, shots] = process.argv.slice(2), where = JSON.parse(fs.readFileSync(truth));
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#newMatch')]); await fc.setFiles(video);
  await page.waitForSelector('#coder:not(.hidden)'); await wait(500);
  await ev(() => { const t = __app.C.t, b = t.sheet.buttons[0], m = { uuid: uuid(), b: b.id, s: .5, e: 7, c: '', l: [], made: Date.now() }; t.moments.push(m); const pl = newPlaylist(t.matchId, 'Proef'); addToPlaylist(pl, '', m, b); savePl(pl); saveTl(t); vid.currentTime = 1; });
  await wait(300); const F = 25, men = where[F], inView = i => men[i][0] > .05 && men[i][0] < .95 && men[i][1] > .2 && men[i][1] < .8;
  const at = n => ev(n => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(); return [b.left + r.x + n[0] * r.w, b.top + r.y + n[1] * r.h]; }, n), tap = async n => page.mouse.click(...await at(n));
  const tool = n => page.click(`[data-tool="${n}"]`), range = (id, v) => ev(([id, v]) => { const e = document.querySelector(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change')); }, [id, v]);
  await page.click('#drawBtn'); await page.waitForFunction(() => DR.frame, null, { timeout: 8000 });

  // vastklikken op de speler, ook als je een stukje ernaast tikt
  await tool('ring'); await tap([men[0][0] + .006, men[0][1] - .03]); let p = await ev(() => DR.sel.pts[0]);
  assert(Math.hypot((p[0] - men[0][0]) * 1920, (p[1] - men[0][1]) * 1080) < 14, 'klikt niet vast: ' + p + ' / ' + men[0]); ok('markering klikt vast op de voeten');
  const free = men.map((_, i) => i).filter(i => i > 1 && inView(i) && men.every((q, j) => j === i || Math.hypot((q[0] - men[i][0]) * 1.8, q[1] - men[i][1]) > .09));
  const kinds = ['disc', 'double', 'segment', 'radar', 'beam', 'pointer', 'glow', 'name'];
  await page.click('[data-kind="segment"]');
  for (const [i, k] of kinds.entries()) { if (free[i] === undefined) break; await tool('ring'); await page.click(`[data-col="${['#FFD60A', '#FFFFFF', '#FF3B30', '#0A84FF', '#30D158'][i % 5]}"]`); await page.click(`[data-kind="${k}"]`); await tap([men[free[i]][0], men[free[i]][1] - .03]);
    if (k === 'name') { await page.keyboard.type('10 Vlap'); await page.keyboard.press('Enter'); } await wait(60); assert.equal(await ev(() => DR.sel.kind), k, k); }
  await ev(() => { DR.sel = null; }); await wait(120); await shot('markeringen'); ok('markeringen: ' + Math.min(free.length, kinds.length) + ' van ' + kinds.length + ' soorten geplaatst');

  // volgen
  await tool('select'); await tap(men[0]); await range('#dTrS', 5); assert(await ev(() => DR.sel.pts[0]).then(q => Math.hypot(q[0] - men[0][0], q[1] - men[0][1]) < .02)); let t0 = Date.now(); await page.click('#dTrack'); await page.waitForFunction(() => !DR.busy, null, { timeout: 90000 });
  const err = (tr, i) => { let worst = 0, sum = 0; tr.forEach(([dt, x, y]) => { const w = where[Math.min(where.length - 1, Math.round(F + dt * 25))][i], e = Math.hypot((x - w[0]) * 1920, (y - w[1]) * 1080); worst = Math.max(worst, e); sum += e; }); return [tr[tr.length - 1][0], sum / tr.length, worst]; };
  let tr = await ev(() => DR.sel.tr), e = err(tr[0], 0); console.log(`  gevolgd ${e[0]} s, gemiddeld ${e[1].toFixed(1)} px ernaast, hoogstens ${e[2].toFixed(1)} px, in ${Date.now() - t0} ms`); assert(e[0] > 4.8 && e[2] < 30); ok('speler gevolgd bij een bewegende camera');

  // linie: rondjes en lijnen apart
  await tool('chain'); const line = free.slice(0, 4).sort((a, b) => men[a][0] - men[b][0]); for (const i of line) await tap([men[i][0], men[i][1] - .02]);
  await page.click('[data-part="node"]'); await page.click('[data-col="#0A84FF"]'); await page.click('#dKinds [data-kind="disc"]'); await range('#dW', 3); await range('#dFill', .5); await page.click('[data-part="line"]'); await page.click('[data-col="#FFFFFF"]'); await range('#dW', 4);
  assert.deepEqual(await ev(() => [DR.sel.nc, DR.sel.color, DR.sel.nw, DR.sel.w, DR.sel.node, DR.sel.fill]), ['#0A84FF', '#FFFFFF', 3, 4, 'disc', .5]); ok('linie: rondjes en lijnen apart in te stellen');
  await range('#dTrS', 2); await page.click('#dTrack'); await page.waitForFunction(() => !DR.busy, null, { timeout: 90000 }); tr = await ev(() => DR.sel.tr); console.log('  linie gevolgd:', tr.map((a, k) => a ? err(a, line[k]).map(v => v.toFixed(1)).join('/') : 'kwijt').join('  ')); assert(tr.filter(Boolean).length >= 3);
  await tool('zone'); await range('#dFill', 0); await page.mouse.move(...await at([.4, .7])); await page.mouse.down(); await page.mouse.move(...await at([.6, .85])); await page.mouse.up(); assert.equal(await ev(() => DR.sel.fill), 0); ok('vulling helemaal doorzichtig');

  // balk aan elke kant
  for (const d of ['right', 'top', 'left']) { await page.click('#dSwap'); assert(await ev(d => drawBar.classList.contains('d-' + d), d)); await tool('ring'); await wait(150); const r = await ev(() => { const b = drawBar.getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }); assert(r, d); await shot('balk-' + d); }
  await page.click('#dSwap'); await tool('chain'); await wait(100); await shot('balk-bottom'); ok('balk onder, rechts, boven en links');

  // 2D-bord
  t0 = Date.now(); await page.click('#dBoard'); await page.waitForFunction(() => DR.cal, null, { timeout: 30000 }); console.log('  veld gezocht in', Date.now() - t0, 'ms:', await page.textContent('#calSay')); await wait(100); await shot('veld');
  assert.match(await page.textContent('#calSay'), /Veld gevonden/); const m0 = await ev(() => DR.cal.M.slice()); const grip = await ev(() => DR.cal.dst[0].slice()), g = await at(grip); await page.mouse.move(...g); await page.mouse.down(); await page.mouse.move(g[0] + 14, g[1] + 9, { steps: 3 }); await page.mouse.up(); await page.click('#calSnap');
  const off = await ev(m0 => Math.max(...[[45, 30], [60, 40], [50, 15]].map(q => { const a = proj(m0, ...q), b = proj(DR.cal.M, ...q); return Math.hypot((a[0] - b[0]) * 1920, (a[1] - b[1]) * 1080); })), m0); assert(off < 12, 'klik vast: ' + off); ok('veld gevonden en vastgeklikt');
  await page.click('#calOk'); await page.waitForSelector('#field'); await wait(150); const seen = men.filter(q => q[0] > .01 && q[0] < .99 && q[1] < .99).length, got = await ev(() => DR.cur.pl.length); console.log(`  ${got} spelers gevonden, ${seen} in beeld`); assert(Math.abs(got - seen) <= 2); await shot('bord'); ok('2D-bord met spelers');
  const fat = q => ev(q => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(), n = toBoard(...q); return [b.left + r.x + n[0] * r.w, b.top + r.y + n[1] * r.h]; }, q), drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); };
  if (await page.$('[data-do="rest"]')) { await page.click('[data-do="rest"]'); assert.equal(await ev(() => DR.cur.pl.filter(p => p[2] === 2).length), 0); ok('overige spelers in één keer weg'); }
  const one = await ev(() => DR.cur.pl[0].slice(0, 2)); await drag(await fat(one), await fat([one[0] + 4, one[1] + 3])); const to = await ev(() => DR.cur.pl[0]); assert(Math.abs(to[0] - one[0] - 4) < .3 && Math.abs(to[1] - one[1] - 3) < .3, 'speler op bord: ' + to);
  await page.click('[data-tool="arrow"]'); await drag(await fat([40, 10]), await fat([60, 14])); await page.click('[data-tool="zone"]'); await page.click('[data-shape="oval"]'); await page.click('[data-part="line"]'); await page.click('[data-col="#FF3B30"]'); await page.click('[data-part="fill"]'); await page.click('[data-col="#FFFFFF"]'); await range('#dFill', .5); await drag(await fat([20, 20]), await fat([34, 34]));
  assert.deepEqual(await ev(() => [DR.cur.strokes.length, DR.sel.color, DR.sel.fc, DR.sel.fill]), [2, '#FF3B30', '#FFFFFF', .5]); await shot('bord-tekenen'); ok('tekenen op het 2D-veld, lijn en vulling met eigen kleur');
  await page.click('[data-show="box"]'); await page.click('#fOk'); await wait(150); assert.equal(await ev(() => DR.cur.board.strokes.length), 2);
  const mini = () => ev(() => { const R = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(), q = miniRect(DR.cur.board, R, true); return [b.left + q.x, b.top + q.y, q.w, q.h]; }); let q0 = await mini(); await drag([q0[0] + q0[2] / 2, q0[1] + q0[3] / 2], [q0[0] + q0[2] / 2 - 300, q0[1] + q0[3] / 2 - 200]); let q1 = await mini(); assert(Math.abs(q0[0] - q1[0] - 300) < 3 && Math.abs(q0[1] - q1[1] - 200) < 3);
  await drag([q1[0] + q1[2], q1[1] + q1[3]], [q1[0] + q1[2] + 60, q1[1] + q1[3] + 40]); const q2 = await mini(); assert(q2[2] > q1[2] + 40); await shot('bord-in-beeld'); ok('bord in beeld te verslepen en groter te maken');
  await page.mouse.click(q2[0] + 60, q2[1] + 60); await page.waitForSelector('#field'); await page.click('[data-show="full"]'); await page.click('#fOk'); await wait(100);
  // speler verplaatsen met pijl, volgtijd korter
  await tool('move'); if (!await ev(() => document.querySelector('#dArr').classList.contains('on'))) await page.click('#dArr'); const mv = free[4]; if (mv !== undefined) { const a = await at([men[mv][0], men[mv][1] - .03]); await drag(a, [a[0] + 90, a[1] + 30]); assert(await ev(() => DR.sel && DR.sel.tool === 'move' && DR.sel.arr)); await wait(100); await shot('verplaats-pijl'); ok('speler verplaatst met pijl'); }
  await ev(() => { DR.sel = DR.cur.strokes.find(s => s.tool === 'chain' && s.tr); drawUI(); }); await range('#dTrS', 1); assert.equal(await ev(() => trackEnd(DR.sel)), 1); await range('#dTrS', 1.5); assert.equal(await ev(() => trackEnd(DR.sel)), 1.5); await range('#dTrS', 3); await page.waitForFunction(() => !DR.busy, null, { timeout: 60000 }); assert(await ev(() => trackEnd(DR.sel)) > 2.5); ok('volgtijd achteraf korter en langer');

  // bewaren, afspelen met volgen, exporteren
  const n = await ev(() => DR.cur.strokes.length); await page.click('#dDone'); await ev(() => { __app.C.t.drawings[0].hold = 1; vid.currentTime = .6; }); await wait(200); await page.click('#playBtn'); await page.waitForFunction(() => mainSurf.hold); await wait(250); assert(await ev(() => document.querySelector('#coder').classList.contains('atstop'))); await shot('stop'); await page.waitForFunction(() => mainSurf.hold && boardAlpha(mainSurf, mainSurf.hold.d, false) === 1); await shot('stop-bord'); await page.waitForFunction(() => vid.currentTime > 2.2, null, { timeout: 9000 }); await page.click('#playBtn'); await wait(120); await shot('volgen');
  const f = await ev(() => ({ T: vid.currentTime, p: followersAt(__app.C.t, vid.currentTime).find(s => s.tool === 'ring').pts[0] })), w = where[Math.round(f.T * 25)][0]; assert(Math.hypot((f.p[0] - w[0]) * 1920, (f.p[1] - w[1]) * 1080) < 35); ok('markering loopt mee bij het afspelen');
  const x = await ev(() => buildPlaylistExport(Object.values(__app.S.pls)[0], true).highlights[0]), plain = await ev(() => buildPlaylistExport(Object.values(__app.S.pls)[0]).highlights[0]);
  assert(!('stillFrames' in plain)); assert.deepEqual(x.stillFrames.map(s => [s.start, s.duration]), [[.5, 1]]); const T7 = x.animatedDrawing.filter(a => a[0].type === 7), long = T7.find(a => a.length > 20);
  assert(long && long.every(s => s.uniqueID === long[0].uniqueID) && Math.abs(long[0].start - .5) < .001 && Math.abs(long[1].start - 1.5) < .001 && Math.abs(long[0].rect.y + long[0].rect.height / 2 - (1 - men[0][1])) < .02); const ids = new Set(T7.map(a => a[0].uniqueID)); assert(T7.some(a => a[0].connectorEndPointUUIDs.length && ids.has(a[0].connectorEndPointUUIDs[0]))); assert(!JSON.stringify(x).includes('null'));
  fs.writeFileSync(path.join(shots || '/tmp', 'proef.MyVAplaylist'), JSON.stringify(await ev(() => buildPlaylistExport(Object.values(__app.S.pls)[0], true)))); ok(`export: ${x.animatedDrawing.length} vormen, stopmoment en volgen`);
  // codeblad aan en uit
  await page.click('#padBtn'); assert(!await page.isVisible('#pad .code')); await shot('codeblad-uit'); await page.click('#padBtn'); assert(await page.isVisible('#pad .code')); ok('codeblad aan en uit');
  // MyVA-tijdlijn zonder codeblad: rijen niet op het codeblad, export gelijk
  const io = await ev(() => { const m = S.matches[0], d = { uuid: 'X', name: 'T', state: 0, version: {}, sortingMode: 's', rows: ['Aanval', 'Druk'].map((n, i) => ({ uuid: 'R' + i, name: n, color: 'FF000' + i, highlights: [{ uuid: 'H' + i, start: 1 + i, end: 3 + i, events: [{ name: 'Hoog' }] }] })) }, t = timelineFromMyVA(d, m, null), rows = () => buildExport(t, m).rows, a = rows(), k = t.sheet.buttons.length; setSheet(t, 'all'); const all = t.sheet.buttons.length, b = rows(); setSheet(t, S.sheets[0]); const c = rows(); setSheet(t, null); return { k, all, same: [a, b, c, rows()].map(r => JSON.stringify(r.sort((x, y) => x.name < y.name ? -1 : 1))), src: d.rows }; });
  assert.equal(io.k, 0); assert.equal(io.all, 2); assert(io.same.every(x => x === io.same[0])); assert.deepEqual(JSON.parse(io.same[0]).map(r => [r.uuid, r.highlights.length]), [['R0', 1], ['R1', 1]]); ok('MyVA-rijen niet meer als knoppen; wisselen van codeblad houdt de export gelijk');
  // 2D-animatie
  await ev(() => go('home')); await page.click('#toAnims'); await page.click('[data-new="11"]'); await page.keyboard.press('Enter'); await page.waitForSelector('#field'); await wait(200); assert.equal(await ev(() => DR.cur.pl.length), 23);
  await page.click('[data-tool="chain"]'); for (const p of [[22, 10], [18, 26], [18, 42], [22, 58]]) await page.mouse.click(...await fat(p)); assert.deepEqual(await ev(() => DR.sel.pts.map(p => p[3])), [1, 2, 3, 4]);
  await page.click('#fAdd'); await page.click('[data-tool="select"]'); await drag(await fat([18, 26]), await fat([30, 24])); await drag(await fat([48, 12]), await fat([70, 12])); assert(await ev(() => Math.abs(fromBoard(DR.cur.strokes[0].pts[1])[0] - 30) < .5)); await page.click('[data-tool="arrow"]'); await drag(await fat([60, 40]), await fat([80, 44])); await wait(100); await shot('animatie');
  assert.deepEqual(await ev(() => [DR.surf.field.doc.frames.length, DR.surf.field.doc.frames[0].pl[2][0]]), [2, 18]); await page.click('#fPlay'); await wait(1250); await shot('animatie-speelt'); await page.waitForFunction(() => !DR.surf.field.play, null, { timeout: 8000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#fFilm')]); await dl.saveAs('/tmp/animatie-test.webm'); assert(fs.statSync('/tmp/animatie-test.webm').size > 20000); await page.click('#fOk'); await wait(200); await shot('animaties'); assert.equal(await ev(async () => Object.values(await DB.all()).filter(a => a && a.frames).length), 1); assert(await ev(() => !DR.on && drawBar.classList.contains('hidden'))); ok('2D-animatie: stappen, linie loopt mee, afspelen, filmpje, bewaard');
  assert.deepEqual(errors, []); console.log('Alles goed', n); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
