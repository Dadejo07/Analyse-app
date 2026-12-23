// Test knoppen die samenwerken: regels met een voorwaarde, tegenstrijdige regels, welke clips een event aannemen, de hele keten ongedaan maken, en een selectie uit csv.
// node ios/test/samen.test.js <video.webm> [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), [video, shots] = process.argv.slice(2);
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true })).newPage(), errors = [];
  page.setDefaultTimeout(9000); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://localhost:${srv.address().port}/`);
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  await page.waitForSelector('#newMatch'); const cur = () => ev(() => S.sheets[S.sheets.length - 1]), by = async n => (await cur()).buttons.find(b => b.name === n);

  const tapGrid = async n => { const q = await page.locator(`[data-gb="${(await by(n)).id}"]`).boundingBox(); await page.mouse.click(q.x + 26, q.y + 16); await wait(60); }, name = async n => { await page.fill('#pName', n); await page.press('#pName', 'Tab'); await wait(50); };

  // blad met een doeltrap die twee fases bedient
  const id = async n => (await by(n)).id, sel = (n, tab = 'knop') => tapGrid(n).then(() => page.click(`[data-tab="${tab}"]`));
  await page.click('#toSheets'); await page.click('#newS'); await page.fill('#nsName', 'Samen'); await page.click('[data-k="leeg"]'); await page.waitForSelector('#grid');
  for (const [k, n] of [['#addF', 'Aanvallen'], ['#addF', 'Verdedigen'], ['#addF', 'Voorsprong'], ['#addB', 'Doeltrap Twente'], ['#addB', 'Kans'], ['#addE', 'Goed'], ['#addE', 'Hoog']]) { await page.click(k); await name(n); }
  await sel('Voorsprong'); await page.uncheck('#pEx'); for (const f of ['Aanvallen', 'Verdedigen']) { await sel(f); await page.uncheck('#pEx'); }
  await sel('Doeltrap Twente', 'acties'); await page.click(`[data-tr="on|on|${await id('Aanvallen')}"]`); await page.click(`[data-tr="on|off|${await id('Verdedigen')}"]`);
  assert.deepEqual(await page.locator('.props .rule span').allTextContents(), ['Tik je op Doeltrap Twente, dan gaat Aanvallen aan.', 'Tik je op Doeltrap Twente, dan gaat Verdedigen uit.']); ok('regels als gewone zin');
  await page.click('[data-if="0"]'); await page.selectOption(`.modal [data-c="${await id('Voorsprong')}"]`, '0'); await shot('47-voorwaarde'); await page.click('#ifOk'); await wait(60); assert.match(await page.locator('.props .rule span').first().textContent(), /maar alleen als Voorsprong uit staat\.$/); await shot('47-regels');
  await sel('Aanvallen', 'acties'); await page.click(`[data-tr="on|on|${await id('Verdedigen')}"]`); await sel('Verdedigen', 'acties'); await page.click(`[data-tr="on|off|${await id('Aanvallen')}"]`); await wait(60); assert.match(await page.textContent('#shClash'), /Aanvallen zet via een andere knop zichzelf weer uit/); await shot('47-tegenspraak'); await page.click(`[data-tr="on|off|${await id('Aanvallen')}"]`); await sel('Aanvallen', 'acties'); await page.click(`[data-tr="on|on|${await id('Verdedigen')}"]`); await wait(60); assert.equal(await page.locator('#shClash').count(), 0); ok('tegenstrijdige regels gemeld');
  await sel('Kans'); await page.selectOption('#pLk', '1'); await page.check('#pAcc'); await page.click(`[data-acc="${await id('Hoog')}"]`); await sel('Voorsprong'); await page.selectOption('#pLk', 'no'); assert.deepEqual([(await by('Kans')).lk, (await by('Kans')).acc, (await by('Voorsprong')).lk], [1, [await id('Goed')], 'no']);
  // kopie en verwijderen houden de verwijzingen goed
  const kopie = await ev(() => { const o = S.sheets[S.sheets.length - 1], s = freshIds(JSON.parse(JSON.stringify(o))), n = x => s.buttons.find(b => b.id === x).name; return [s.buttons.find(b => b.name === 'Doeltrap Twente').trig.map(q => [n(q.id), (q.c || []).map(k => n(k.id))]), s.buttons.find(b => b.name === 'Kans').acc.map(n)]; }); assert.deepEqual(kopie, [[['Aanvallen', ['Voorsprong']], ['Verdedigen', []]], ['Goed']]); ok('kopie houdt voorwaarden en events');

  // coderen
  await page.click('#shUse'); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#us-v')]); await fc.setFiles(video); await page.waitForSelector('#coder.own'); await wait(500);
  const tik = async n => { const p = await ev(n => { hideQuick(); const el = [...document.querySelectorAll('#pad .code')].find(x => x.querySelector('.nm').textContent === n), r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, n); await page.mouse.click(...p); await wait(70); }, seek = t => ev(t => { vid.currentTime = t; }, t).then(() => wait(220));
  const st = () => ev(() => { const n = id => rowsOf(C.t).find(b => b.id === id).name; return { aan: Object.keys(C.t.open).map(n), clips: C.t.moments.map(m => [n(m.b), ...m.l]) }; });
  await seek(1); await tik('Verdedigen'); await seek(3); await tik('Doeltrap Twente'); assert.deepEqual(await st(), { aan: ['Aanvallen'], clips: [['Doeltrap Twente'], ['Verdedigen']] }); await shot('47-coderen'); ok('doeltrap zet aanvallen aan en verdedigen uit');
  const t0 = await ev(() => Object.values(C.t.open)[0]); await ev(() => undo()); assert.deepEqual(await st(), { aan: ['Verdedigen'], clips: [] }); assert.notEqual(await ev(() => Object.values(C.t.open)[0]), t0); await ev(() => undo()); assert.deepEqual(await st(), { aan: [], clips: [] }); ok('één keer ongedaan maken draait de hele keten terug');
  await tik('Voorsprong'); await tik('Verdedigen'); await seek(4); await tik('Doeltrap Twente'); assert.deepEqual((await st()).aan, ['Voorsprong']); ok('voorwaarde klopt niet: aanvallen blijft uit');
  await ev(() => undo()); await seek(6); await tik('Kans'); await tik('Goed'); await tik('Hoog'); assert.deepEqual(await ev(() => [C.t.moments[0].l, C.t.openL[C.t.sheet.buttons[0].id] || null, C.t.openL[C.t.sheet.buttons[1].id], C.t.openL[C.t.sheet.buttons[2].id] || []]), [['Goed'], null, ['Goed', 'Hoog'], []]);
  await tik('Doeltrap Twente'); await tik('Goed'); await ev(() => undo()); assert.deepEqual((await st()).clips.find(c => c[0] === 'Doeltrap Twente'), ['Doeltrap Twente']); assert.deepEqual((await st()).clips.find(c => c[0] === 'Kans'), ['Kans', 'Goed']); ok('events alleen op clips die ze aannemen');
  const ex = await ev(() => JSON.stringify(buildExport(C.t, C.m))); assert(!/"(trig|lk|acc|c|mode)"/.test(ex)); ok('export naar MyVA zonder eigen velden'); await page.click('#backBtn');

  // selectie uit csv
  const lees = t => ev(t => playersFromCsv(t).map(playerName), t);
  assert.deepEqual(await lees('Rugnummer;Naam;Positie\r\n1;Lars Unnerstall;Keeper\r\n10;"Vlap; Michel";Middenvelder\r\n'), ['1 Lars Unnerstall', '10 Vlap; Michel']);
  assert.deepEqual(await lees('\uFEFFId,Voornaam,Tussenvoegsel,Achternaam,Shirt number\n991,Bart,van,Rooij,28\n992,Sem,,Steijn,14'), ['28 Bart van Rooij', '14 Sem Steijn']);
  assert.deepEqual(await lees('7\tEen Speler\tRV\n9\tNóg Eén\tSP'), ['7 Een Speler', '9 Nóg Eén']); assert.deepEqual(await lees('Naam\n5 Jansen\nPietersen'), ['5 Jansen', 'Pietersen']);
  fs.writeFileSync('/tmp/FC Test.csv', Buffer.from('Nr;Naam\n1;Keeper Een\n2;Andr\u00e9 Twee\n3;Jan Drie\n', 'latin1'));
  await page.click('#toSheets'); const [f1] = await Promise.all([page.waitForEvent('filechooser'), page.click('#csvQ')]); await f1.setFiles('/tmp/FC Test.csv'); await page.waitForSelector('#cpL'); await page.uncheck('[data-i="2"]'); await shot('47-csv'); await page.click('#cpOk'); await page.keyboard.press('Enter'); await page.waitForSelector('#qT'); assert.deepEqual(await ev(() => S.squads[0].players.map(playerName)), ['1 Keeper Een', '2 André Twee']);
  await page.fill('#qT', '1 Keeper Een\n2 André Twee\n20 Zelf Getypt'); const [f2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#qCsv')]); await f2.setFiles('/tmp/FC Test.csv'); await page.waitForSelector('#cpL'); assert.equal(await page.isChecked('[data-i="2"]'), false); await page.uncheck('[data-i="0"]'); await page.check('[data-i="2"]'); await page.click('#cpOk'); await wait(80); assert.deepEqual(await ev(() => S.squads[0].players.map(playerName)), ['2 André Twee', '3 Jan Drie', '20 Zelf Getypt']); ok('selectie uit csv, met aanvinken');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
