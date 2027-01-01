// Test een MyVA-tijdlijn openen zonder video (alleen de cijfers), het rapport daarop, later de video koppelen, en een getal aan een keuzelijst koppelen vanaf het getal zelf.
// node ios/test/tijdlijn.test.js <video.webm> [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, shots] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage(), errors = []; page.setDefaultTimeout(9000); page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`http://localhost:${srv.address().port}/`); const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const kies = async (doe, bestand) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), doe()]); await fc.setFiles(bestand); };
  const h = (start, end, ...l) => ({ uuid: 'h' + start, start, end, events: l.map(name => ({ name })) });
  const tijdlijn = { name: 'Tijdlijn 1', rows: [{ uuid: 'r0', name: 'Start', color: '000000', highlights: [h(0, 1)] }, { uuid: 'r1', name: 'Aanvallen', color: 'FF0000', highlights: [h(1, 2), h(2, 3), h(3, 4)] }, { uuid: 'r2', name: 'Verdedigen', color: '0000FF', highlights: [h(1.5, 2.5)] }] };
  const json = { name: 'Ploeg A - Ploeg B.MyVAProject.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tijdlijn)) };
  const open = async () => { await page.click('#homeMore'); await kies(() => page.click('#openMyVA'), json); await wait(200); await page.click('text=Geen codeblad (alleen bewerken)'); await page.waitForSelector('#ovNo'); };

  // annuleren maakt niets aan
  await page.waitForSelector('#homeMore'); await open(); await shot('70-zonder-video'); await page.click('.modal [data-x]'); await wait(100); assert.equal(await ev(() => S.matches.length), 0);

  // zonder video: de wedstrijd is er, met de naam van het bestand
  await open(); await page.click('#ovNo'); await page.waitForSelector('.modal input'); assert.equal(await page.inputValue('.modal input'), 'Ploeg A - Ploeg B'); await page.click('.modal .primary'); await page.waitForSelector('#toRep');
  assert.deepEqual(await ev(() => [S.matches.length, S.matches[0].dataOnly, S.matches[0].duration, mainTl(S.matches[0]).moments.length]), [1, true, 4, 5]); assert.match(await page.textContent('#app'), /Alleen de tijdlijn, zonder video/); assert.equal(await page.$('#storeInfo'), null); await shot('71-wedstrijd'); ok('tijdlijn geopend zonder video');
  await page.reload(); await page.waitForSelector('#homeMore'); assert.equal(await ev(() => S.matches[0].dataOnly), true); await shot('72-begin');

  // rapport telt, en het getal volgt een keuzelijst
  await ev(() => { RP.m = S.matches[0].id; reportsOf().push({ id: 'r', name: 'Cijfers', blocks: ['a', 'b'].map((id, i) => ({ id, type: 'num', rows: [], pos: { x: i * 3, y: 0, w: 3, h: 3 } })) }); RP.mode = 'own:r'; orEdit = true; orSel = 'a'; orTab = ''; go('reports'); });
  const val = id => page.textContent(`[data-or="${id}"] .orN`).then(x => x.trim()); assert.equal(await val('a'), '4');
  await page.click('#oSelNew'); await wait(80); const sel = await ev(() => ownRep().blocks.find(b => b.type === 'sel')); assert.deepEqual(sel.off, ['b']); await page.click('#oPick'); await page.click('#pkL >> text="Aanvallen"'); await wait(80); assert.deepEqual([await val('a'), await val('b')], ['3', '4']);
  await ev(() => { orSel = 'b'; render(); }); await page.click('[data-follow]'); await wait(80); assert.deepEqual([await val('a'), await val('b')], ['3', '3']); await shot('73-volgt'); await page.click('[data-follow]'); await wait(80); assert.equal(await val('b'), '4'); assert.equal(await page.getAttribute('[data-follow]', 'aria-pressed'), 'false'); ok('getal gekoppeld aan een keuzelijst vanaf het getal');

  // later alsnog de video
  await ev(() => { orEdit = false; go('match', S.matches[0].id); }); await page.click('.hero [data-code]'); await page.waitForSelector('#pick'); assert.doesNotMatch(await page.textContent('#app'), /undefined|· 0:04/); await shot('74-video'); await kies(() => page.click('#pick'), video); await page.waitForSelector('#coder:not(.hidden)'); await wait(300);
  const m = await ev(() => { const m = S.matches[0]; return [m.dataOnly, m.videoName, m.duration > 1, mainTl(m).moments.length]; }); assert.deepEqual(m, [undefined, path.basename(video), true, 5]); await ev(() => go('match', S.matches[0].id)); await page.waitForSelector('#storeInfo'); ok('video later gekoppeld, clips staan er nog');

  // met video gaat zoals het ging
  await ev(() => go('home')); await open(); await kies(() => page.click('#ovYes'), video); await wait(500); if (await page.$('.modal .danger')) await page.click('.modal .danger'); await page.waitForSelector('#storeInfo'); assert.deepEqual(await ev(() => [S.matches.length, S.matches[0].dataOnly]), [2, undefined]); ok('met video werkt nog');
  // het rapport raadt welke rijen doorlopen: veel clips van wisselende lengte wel, vaste lengte of een enkele clip niet
  await ev(async () => { const t = mainTl(S.matches[0]), row = (id, name) => t.extraRows.push({ id, uuid: uuid(), name, color: '#FF0000', mode: 'tap', pre: 5, post: 5, key: '', fromMyVA: true }), clip = (b, s, len, l) => t.moments.push({ uuid: uuid(), b, s, e: s + len, c: '', l: l || [], ev: {}, made: 0 });
    t.extraRows = []; t.moments = []; row('a', 'Balbezit eigen ploeg in de opbouw van achteruit'); row('b', 'Hoekschop'); row('c', 'Doelpunt'); row('d', 'Loopt volgens codeblad'); row('e', 'Druk Ajax (hoog)'); row('f', 'Hoekschop Ajax'); S.sheets.push({ id: 'zz', name: 'Proef', labels: [], buttons: [{ id: 'y', uuid: 'y', name: 'loopt volgens Codeblad', color: '#00FF00', mode: 'toggle', pre: 0, post: 0, key: '' }, { id: 'x', uuid: 'x', name: 'Druk [Tegenstander] (hoog)', color: '#00FF00', mode: 'toggle', pre: 0, post: 0, key: '' }] });
    for (let i = 0; i < 200; i++) clip('a', i * 30, 4 + (i * 37 % 23) + (i % 5) / 5, ['Goed', 'Fout', 'Lange naam van een event', 'Nog een event', 'Vijf', 'Zes', 'Zeven'].filter((x, k) => i % (k + 2) === 0)); for (let i = 0; i < 9; i++) clip('b', i * 600, 13 + (i % 3) / 4); clip('c', 900, 21); clip('d', 1000, 8); clip('e', 1100, 9); [7, 10, 20].forEach((x, i) => clip('f', 1200 + i * 50, x));
    RP.m = S.matches[0].id; RP.mode = 'match'; go('reports'); });
  assert.deepEqual(await ev(() => { const m = S.matches[0]; return repData(m, mainTl(m)).rows.map(r => r.phase); }), [true, false, false, true, true, false]); await wait(200);
  for (const [w, h, n] of [[1180, 820, '75-tabel'], [820, 1180, '76-tabel-staand']]) { await page.setViewportSize({ width: w, height: h }); await wait(200); await page.locator('.heat').scrollIntoViewIfNeeded(); const [name, cell, box, right] = await ev(() => { const t = document.querySelector('.heat'), r = x => x.getBoundingClientRect(), b = t.parentElement; b.scrollLeft = 0; const d = r(t.rows[1].cells[0]), c = r(t.rows[1].cells[1]), o = [d.width, c.right, r(b).right]; b.scrollLeft = 9999; o.push(Math.abs(r(t.rows[1].cells[0]).left - r(b).left)); return o; });
    assert(name <= 165 && cell < box && right <= 4, [name, cell, box, right].join()); await shot(n); } ok('rapport: soort rij en leesbare tabel');
  // de pdf laat bij veel rijen niets weg: elke naam staat erop en niets valt buiten het blad
  await ev(async () => { const t = mainTl(S.matches[0]); t.extraRows = []; t.moments = []; let n = 0; const row = (id, name) => t.extraRows.push({ id, uuid: uuid(), name, color: '#2F6FE4', mode: 'tap', pre: 5, post: 5, key: '', fromMyVA: true });
    for (let r = 0; r < 14; r++) { row('p' + r, 'Doorlopend ' + r + '.'); for (let i = 0; i < 20; i++) t.moments.push({ uuid: uuid(), b: 'p' + r, s: i * 250 + r * 9, e: i * 250 + r * 9 + 5 + i * 1.7, c: '', l: r < 3 ? ['Lange naam van event ' + i % 13] : [], ev: {}, made: 0 }); }
    for (let r = 0; r < 36; r++) { row('k' + r, 'Knop voor de tegenstander ' + r + '.'); for (let i = 0; i <= r % 9; i++) t.moments.push({ uuid: uuid(), b: 'k' + r, s: n++ * 20, e: n * 20 - 8, c: '', l: r % 4 ? [] : ['Database', '9 Speler'], ev: {}, made: 0 }); } });
  const pdf = mode => ev(async mode => { const m = S.matches[0], d = repData(m, mainTl(m), mode === 'player' ? '9 Speler' : ''); RP.mode = mode; RP.player = mode === 'player' ? '9 Speler' : ''; const P = await makeReport(m, d, [m]), b = P.blob(), s = new TextDecoder('latin1').decode(await b.arrayBuffer()); RP.player = ''; return s; }, mode);
  for (const mode of ['match', 'player']) { const s = await pdf(mode); if (shots) fs.writeFileSync(path.join(shots, `77-${mode}.pdf`), s, 'latin1'); const l = [...s.matchAll(/([\d.-]+) ([\d.-]+) Td \((.*?)\) Tj/g)].map(x => [+x[1], +x[2], x[3]]); assert(l.every(([x, y]) => x >= 0 && x < 842 && y > 10 && y < 590), 'buiten het blad');
    const count = n => l.filter(x => x[2] === n).length; if (mode === 'match') for (let r = 0; r < 14; r++) assert(count(`Doorlopend ${r}.`) >= 2, 'rij ' + r); for (let r = 0; r < 36; r++) if (mode === 'match' || r % 4 === 0) assert(count(`Knop voor de tegenstander ${r}.`) >= 1, mode + ' knop ' + r); }
  ok('pdf met 50 rijen is compleet');
  // laatste 5: staven recht boven de naam, ook bij een lange rijnaam; twee keer dezelfde tegenstander krijgt een datum
  await ev(() => { const [a, b] = S.matches; a.info = { date: '2026-12-20', opp: 'Ajax' }; b.info = { date: '2026-11-03', opp: 'Ajax' }; const t = mainTl(b); t.extraRows = JSON.parse(JSON.stringify(mainTl(a).extraRows)); t.extraRows[0].name = mainTl(a).extraRows[0].name = 'Doorlopende rij met een hele lange naam over twee regels'; t.moments = JSON.parse(JSON.stringify(mainTl(a).moments)); RP.mode = 'last'; go('reports'); }); await wait(200); await shot('78-laatste-5-staand');
  const five = await ev(() => { const g = document.querySelector('.qs>div'), r = l => [...l].map(x => { const q = x.getBoundingClientRect(); return q.left + q.width / 2; }); return [r(g.querySelectorAll('.mb>div')), r(g.querySelectorAll('.ax5 span')), [...g.querySelectorAll('.ax5 span')].map(x => x.textContent)]; });
  assert.equal(five[0].length, five[1].length); five[0].forEach((x, i) => assert(Math.abs(x - five[1][i]) < 2, 'staaf ' + x + ' boven ' + five[1][i])); assert.deepEqual(five[2].slice().sort(), ['20-12 Ajax', '3-11 Ajax']); ok('laatste 5: staven boven de juiste naam');
  // verder coderen: een wisselnaam die al als rij uit MyVA in de tijdlijn staat, krijgt geen tweede rij
  assert.deepEqual(await ev(() => { const t = { extraRows: [{ id: 'm', uuid: 'U', name: 'Druk hoog', color: '#AA0000', mode: 'tap', fromMyVA: true, x: { eigen: 1 } }], moments: [] }, b = { id: 'k', name: 'Druk', color: '#00FF00', mode: 'toggle', pre: 0, post: 0, lk: 'no' }, r = altRow(t, b, { n: 'Druk hoog', c: '#aa0000' }), nog = altRow(t, b, { n: 'Druk hoog', c: '#aa0000' }), ander = altRow(t, { ...b, id: 'k2' }, { n: 'Druk hoog', c: '#AA0000' }), nieuw = altRow(t, b, { n: 'Druk laag', c: '#AA0000' }); dropAltRows(t);
    return [r.id, nog.id, ander.id, r.of, r.mode, r.lk, r.uuid, r.x.eigen, nieuw.id !== 'm', t.extraRows.map(x => x.id)]; }), ['m', 'm', 'm', 'k', 'toggle', 'no', 'U', 1, true, ['m']]); ok('wisselnaam gebruikt de rij uit MyVA');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
