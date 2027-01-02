// Test tijdlijnen samenvoegen (en weer terug) en het seintje bij een vergeten knop.
// node ios/test/samenvoegen.test.js <video.webm> [map voor schermafbeeldingen]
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
  await ev(() => { const m = C.m, t = C.t, [a, b] = t.sheet.buttons, mk = (t, b, s, e, c = '', l = [], star) => { const x = { uuid: uuid(), b, s, e, c, l, made: 1, ...(star ? { star } : {}) }; t.moments.push(x); return x; };
    mk(t, a.id, 1, 5, 'Mooi', ['Hoog']); const p = mk(t, b.id, 10, 12); mk(t, '__start', 0, 1); t.drawings = [{ id: 'd1', t: 2, hold: 1, strokes: [{ tool: 'line', color: '#fff', w: 2, pts: [[0, 0], [1, 1]] }] }];
    const u = newTimeline(m, { id: 'los', name: 'Ander blad', buttons: [{ ...JSON.parse(JSON.stringify(a)), id: 'zz' }, { id: 'kk', uuid: uuid(), name: 'Kansen', color: '#123456', mode: 'tap', pre: 3, post: 3 }], labels: ['Laag', 'Ongebruikt'] });
    u.moments = []; mk(u, '__start', .2, 1.2); mk(u, 'zz', 1.4, 5.3, 'Hoger druk zetten', ['Laag'], 2); mk(u, 'zz', 20, 24); const q = mk(u, 'kk', 30, 36); u.drawings = [{ ...JSON.parse(JSON.stringify(t.drawings[0])), id: 'd2' }, { id: 'd3', t: 21, hold: 1, strokes: [{ tool: 'line', color: '#fff', w: 2, pts: [[0, 0], [.5, 1]] }] }]; S.tls[u.id] = u; saveTl(u); saveTl(t);
    const pl = newPlaylist(m.id, 'Bespreking'); addToPlaylist(pl, '', p, b); addToPlaylist(pl, '', q, u.sheet.buttons[1]); savePl(pl); window.M = m.id; window.A = t.id; window.B = u.id; window.Q = [p.uuid, q.uuid]; pickedTl[m.id] = t.id; go('match', m.id); });
  await wait(300); const voor = await ev(() => JSON.stringify([S.tls[A], S.tls[B]].map(({ startUuid, ...t }) => t))); await page.click('#mMore'); await page.click('#mi-merge'); assert.match(await page.textContent('#mgN'), /Samen 4 clips.*1 clip stond er dubbel/); await shot('samenvoegen');
  await page.locator('[data-mg]').last().uncheck(); assert(await page.isDisabled('#mgOk')); await page.locator('[data-mg]').last().check(); await page.click('#mgOk'); await wait(300);
  const n = await ev(() => { const t = tlsOf(M).find(x => x.title === 'Samengevoegd'), nm = id => rowsOf(t).find(b => b.id === id).name; window.N = t.id; return { rows: rowsOf(t).filter(b => t.moments.some(x => x.b === b.id)).length, one: t.moments.find(x => x.s === 1), starts: t.moments.filter(x => x.b === '__start').length, kans: nm(t.moments.find(x => x.s === 30).b), draws: t.drawings.length, labels: [t.sheet.labels.includes('Laag'), t.sheet.labels.includes('Ongebruikt')], pl: allClips(playlistsOf(M)[0]).map(c => clipMoment(c).t.id === t.id), ids: new Set(t.moments.map(x => x.uuid)).size, n: t.moments.length, main: mainTl(S.matches[0]).id === t.id, out: buildExport(t, S.matches[0]).rows.map(r => r.name + r.highlights.length).join() }; });
  assert.equal(await ev(() => JSON.stringify([S.tls[A], S.tls[B]].map(({ startUuid, ...t }) => t))), voor, 'de oude tijdlijnen zijn niet veranderd'); assert.equal(n.one.c, 'Mooi / Hoger druk zetten'); assert.deepEqual(n.one.l, ['Hoog', 'Laag']); assert.equal(n.one.star, 2); assert.deepEqual([n.rows, n.starts, n.kans, n.draws, n.ids, n.n, n.main], [4, 1, 'Kansen', 2, 5, 5, true]); assert.deepEqual(n.labels, [true, false]); assert.deepEqual(n.pl, [true, true]); assert.match(n.out, /Start1.*Kansen1/); assert(!n.out.includes('star')); await shot('samengevoegd'); ok('samenvoegen: rijen, dubbele clips, tekeningen en playlists kloppen, de oude blijven gelijk');
  await page.click('#mMore'); await page.click('#mi-deltl'); await page.click('.modal [data-a="1"]'); await wait(300); assert.deepEqual(await ev(() => [S.tls[N] === undefined, allClips(playlistsOf(M)[0]).map(c => c.m).join() === Q.join()]), [true, true]); ok('samengevoegde tijdlijn weggooien: playlists horen weer bij de oude');

  // seintje
  await ev(() => go('code', A)); await page.waitForSelector('#coder:not(.hidden)'); await wait(600); const nag = () => page.locator('#nag').count();
  assert.equal(await ev(() => longRun(C.t, C.t.sheet.buttons[0])), 180); await ev(() => { const t = C.t, b = t.sheet.buttons[0]; for (let i = 0; i < 6; i++) t.moments.push({ uuid: uuid(), b: b.id, s: 40 + i * 30, e: 60 + i * 30, c: '', l: [], made: 1 }); window.R = b.id; }); assert.equal(await ev(() => longRun(C.t, C.t.sheet.buttons[0])), 60);
  await ev(() => { hideQuick(); C.t.open[R] = -50; vid.muted = true; vid.currentTime = 1; vid.play(); }); await wait(700); assert.equal(await nag(), 0); await ev(() => { C.t.open[R] = -62; }); await wait(600); assert.equal(await nag(), 1); await shot('seintje'); await page.click('#nag [data-n="ok"]'); await wait(500); assert.equal(await nag(), 0);
  await ev(() => { Nag.next = {}; }); await wait(500); await page.click('#nag [data-n="stop"]'); await wait(200); assert.deepEqual(await ev(() => [C.t.open[R] === undefined, !!document.querySelector('#nag')]), [true, false]);
  await ev(() => { hideQuick(); S.settings.nag = false; C.t.open[R] = -99; vid.play(); }); await wait(600); assert.equal(await nag(), 0); await ev(() => { S.settings.nag = true; }); await wait(500); assert.equal(await nag(), 1); await ev(() => go('home')); await wait(200); assert.equal(await nag(), 0); ok('seintje bij een vergeten knop: loopt nog, stop nu, en uit te zetten');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
