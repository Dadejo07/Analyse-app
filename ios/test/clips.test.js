// Test: clips samen wijzigen, splitsen, samenvoegen en nakijken.
// node ios/test/clips.test.js <video.webm> [map voor schermafbeeldingen]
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
  await ev(() => { const t = __app.C.t, [a, b] = t.sheet.buttons; S.squads = [{ id: 'q', name: 'Wij', players: [{ nr: 9, name: 'Spits' }, { nr: 10, name: 'Tien' }] }]; C.m.info = { squads: ['q'] };
    const mk = (b, s, e, l = [], c = '') => { const m = { uuid: uuid(), b: b.id, s, e, c, l, made: Date.now() + s }; t.moments.push(m); return m; };
    for (let k = 0; k < 8; k++) mk(a, k, k + .8, k < 6 ? ['Hoog'] : [], k ? '' : 'Begin'); mk(b, 1, 2); mk(b, 100, 103); mk(b, 101, 103); mk(b, 300, 304); t.moments.push({ uuid: uuid(), b: '__start', s: 200, e: 201, l: [] });
    const pl = newPlaylist(t.matchId, 'Bespreking'); addToPlaylist(pl, '', t.moments[0], a); addToPlaylist(pl, '', t.moments[1], a); savePl(pl); saveTl(t); window.T = t.id; go('clips', t.id); });
  await page.waitForSelector('#fpick'); await wait(200); const T = f => ev(`(()=>{ const t=S.tls[T], [a,b]=t.sheet.buttons, pl=playlistsOf(t.matchId)[0]; return ${f}; })()`), tiles = () => page.locator('#clist [data-mo]').count();

  // nakijken
  const f = await T('(c=>Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v.size??v])))(checkClips(t,S.matches[0]))'); assert.equal(f.event, 2); assert.equal(f.dubbel, 2); assert.deepEqual(f.gat, [[7.8, 100]]); assert.equal(f.kort, 8);
  await page.click('[data-fc="dubbel"]'); assert.equal(await tiles(), 2); await page.click('[data-fc="dubbel"]'); await shot('nakijken'); await page.click('#fGaps'); assert.equal(await page.locator('[data-gp]').count(), 1); await shot('gaten'); await page.click('#gpX'); ok('nakijken: zonder event, dubbel, heel kort en niets gecodeerd');

  // samen wijzigen
  await page.click('#fpick'); const pick = async i => page.locator('#clist [data-mo]').nth(i).click(); await pick(0); await pick(2); assert(await page.locator('#pickBar b').innerText() === '2 clips'); assert.equal(await page.locator('#pkJoin').count(), 0);
  await pick(2); await pick(1); const ids = await ev(() => [...PICK.ids]); await shot('kiezen');
  await page.click('#pkEv'); await page.click('[data-be="9 Spits"]'); await page.click('[data-be="Hoog"]'); await shot('events-samen'); await page.click('#beOk'); await wait(150);
  assert.deepEqual(await ev(u => S.tls[T].moments.filter(x => u.includes(x.uuid)).map(x => x.l), ids), [['9 Spits'], ['9 Spits']]); ok('speler erbij en event eraf op twee clips');
  await page.click('#pkBack'); await wait(150); assert.deepEqual(await ev(u => S.tls[T].moments.filter(x => u.includes(x.uuid)).map(x => x.l), ids), [['Hoog'], ['Hoog']]); ok('ongedaan maken');
  await page.click('#pkEdge'); await page.click('[data-k="b"][data-d="1"]'); await page.click('#bgOk'); await wait(150); assert.deepEqual(await T('[t.moments[0].e, pl.items[0].end, pl.items[1].end]'), [1.8, 1.8, 2.8]); ok('begin en einde, ook in de playlist');
  await page.click('#pkRow'); await page.click(`[data-br="${await T('b.id')}"]`); await wait(150); assert(await T('t.moments[0].b===b.id&&pl.items[0].color===b.color.slice(1).toUpperCase()&&pl.items[0].name===clipName(t.moments[0],b)')); ok('andere rij, ook kleur en naam in de playlist');
  // wat er na de wijziging bij komt, blijft staan als je hem terugdraait
  const voor = await T('[t.moments.length, pl.items.length]'); await ev(() => { const t = S.tls[T], pl = playlistsOf(t.matchId)[0]; t.moments.push({ uuid: 'nieuw', b: t.sheet.buttons[0].id, s: 6, e: 7, c: '', l: [] }); pl.items.push({ type: 0, uuid: 'nieuw-pl', m: 'nieuw', start: 6, end: 7, name: 'Nieuw', color: 'FFFFFF' }); });
  await page.click('#pkBack'); await wait(150); assert.deepEqual(await T('[t.moments.length, pl.items.length, t.moments.some(x=>x.uuid==="nieuw"), pl.items[2].uuid, t.moments[0].b===a.id, pl.items[0].color===a.color.slice(1).toUpperCase(), pl.items[0].name===clipName(t.moments[0],a)]'), [voor[0] + 1, voor[1] + 1, true, 'nieuw-pl', true, true, true]); ok('terugdraaien laat nieuw werk staan');
  await ev(() => { const t = S.tls[T], pl = playlistsOf(t.matchId)[0]; t.moments = t.moments.filter(x => x.uuid !== 'nieuw'); pl.items = pl.items.filter(x => x.uuid !== 'nieuw-pl'); }); await page.click('#pkRow'); await page.click(`[data-br="${await T('b.id')}"]`); await wait(150);
  await page.click('#pkJoin'); await page.click('.modal [data-a="1"]'); await wait(150); assert.deepEqual(await T('[t.moments.length, pl.items.length, pl.items[0].end, t.moments[0].c]'), [12, 1, 2.8, 'Begin']); await page.click('#pkBack'); await wait(150); assert.deepEqual(await T('[t.moments.length, playlistsOf(t.matchId)[0].items.length]'), [13, 2]); ok('samenvoegen en terug');
  await page.click('#pkPl'); await page.click('#pk-pl0'); await wait(100); assert.equal(await T('pl.items.length'), 4);
  await page.click('#pkDel'); await page.click('.modal [data-a="1"]'); await wait(150); assert.equal(await T('t.moments.length'), 11); assert.equal(await T('pl.items.length'), 0); await page.click('#pkBack'); await wait(100); await page.click('#pkAll'); assert.equal(await ev(() => PICK.ids.size), 12); ok('naar playlist, verwijderen en alles kiezen, zonder de aftrap');
  await page.setViewportSize({ width: 820, height: 1180 }); await wait(200); await shot('kiezen-staand'); await page.setViewportSize({ width: 1180, height: 820 }); await page.click('#fpick');

  // sterren: via het menu, samen, in de speler, als filter, en niet in het MyVA-bestand
  await page.locator('#clist [data-mom]').first().click(); await page.click('#mi-star'); await page.click('#st-3'); await wait(150); assert.equal(await T('t.moments.find(x=>x.uuid===document.querySelector("#clist [data-mo]").dataset.mo).star'), 3);
  await page.click('#fpick'); await pick(1); await pick(2); await page.click('#pkStar'); await shot('sterren-samen'); await page.click('#st-1'); await wait(150); assert.equal(await T('t.moments.filter(x=>x.star===1).length'), 2); await page.click('#pkBack'); await wait(100); assert.equal(await T('t.moments.filter(x=>x.star).length'), 1); await page.click('#fpick');
  await page.locator('#clist [data-mo]').nth(1).click(); await page.waitForSelector('#cpL [data-star="2"]'); await wait(300); await page.click('#cpL [data-star="2"]'); await shot('sterren-speler'); await page.click('#cpClose'); await wait(400);
  await page.click('[data-fs="2"]'); assert.equal(await tiles(), 2); await shot('sterren-filter'); await page.click('[data-fs="3"]'); assert.equal(await tiles(), 1); await page.click('[data-fs="3"]'); assert.equal(await tiles(), 12 + 1);
  await ev(() => go('all')); await page.click('#acS'); await page.click('#st-3'); assert.equal(await page.locator('#acL [data-mo]').count(), 1); await page.click('#acS'); await page.click('#st-0'); await ev(() => go('clips', T)); await wait(200); ok('sterren geven en erop filteren');

  // nakijkronde: goed, aanpassen, weg, en terug voor je sluit
  await ev(() => { window.KEEP = JSON.stringify([S.tls[T].moments, playlistsOf(S.tls[T].matchId)[0].items]); S.tls[T].moments = S.tls[T].moments.filter(x => x.e <= 8).slice(0, 3); render(); }); await page.click('#frev'); await page.waitForSelector('#cpRev'); await wait(500); await shot('nakijkronde');
  const e0 = await T('t.moments.slice().sort((a,b)=>a.s-b.s)[0].e'); await page.click('[data-rv="e"][data-d="1"]'); await wait(200); assert.equal(+(await T('t.moments.slice().sort((a,b)=>a.s-b.s)[0].e') - e0).toFixed(3), 1); await page.click('#rvOk'); await wait(300); assert.equal(await page.textContent('#rvN'), '1 van 3 nagekeken');
  await page.click('#rvBad'); await wait(300); assert.equal(await T('t.moments.length'), 3); await page.click('#cpPrev'); await wait(200); assert.equal(await page.textContent('#rvBad'), 'Gaat weg'); await page.click('#cpNext'); await wait(200); await page.click('#rvOk'); await page.click('.modal [data-a="1"]'); await wait(300); assert.deepEqual(await T('[t.moments.length, t.moments.every(x=>x.ok)]'), [2, true]); await page.click('#frev'); await page.click('.modal [data-a="0"]');
  await ev(() => { const [a, b] = JSON.parse(KEEP); S.tls[T].moments = a; playlistsOf(S.tls[T].matchId)[0].items = b; render(); }); await wait(200); ok('nakijkronde: goed, aanpassen en weg');

  // splitsen en samenvoegen in de tijdlijn
  await page.click('#toCode'); await page.waitForSelector('#coder:not(.hidden)'); await wait(700); await ev(() => { const t = C.t, m = t.moments.find(x => x.s === 1 && x.e === 2); m.e = 5; openMomentPanel(m); vid.currentTime = 3; }); await wait(400); await page.getByRole('button', { name: 'Tijdlijn', exact: true }).click(); await wait(400); await ev(() => openMomentPanel(C.t.moments.find(x => x.s === 1 && x.e === 5))); await ev(() => { vid.currentTime = 3; mp.scrollTop = 999; }); await wait(300); await shot('paneel');
  await page.click('#mpSplit'); await wait(100); assert.deepEqual(await ev(() => [C.selected.s, C.selected.e, C.t.moments.filter(x => x.b === C.selected.b && x.e === 3).length]), [3, 5, 1]); const n = await ev(() => C.t.moments.length);
  await ev(() => openMomentPanel(C.t.moments.find(x => x.b === C.selected.b && x.e === 3))); await page.click('#mpJoin'); await wait(100); assert.deepEqual(await ev(() => [C.selected.s, C.selected.e, C.t.moments.length]), [1, 5, n - 1]); ok('splitsen en weer samenvoegen');
  assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('Alles goed');
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
