// Test: meerdere bestanden tegelijk toevoegen, met controle vooraf.
// node ios/test/bestanden.test.js <video.webm> [map voor schermafbeeldingen]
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
  const js = (name, d) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof d === 'string' ? d : JSON.stringify(d)) }), vid1 = { name: 'Ajax - Twente.webm', mimeType: 'video/webm', buffer: fs.readFileSync(video) };
  const A = '00000001-0001-0000-0000-000000000001', hl = (u, a, b, x = {}) => ({ uuid: u, start: a, end: b, ...x });
  const tl = (name, k, end = 6) => ({ name, rows: [{ uuid: k + 'r1', name: 'Aanvallen', color: '68F041', highlights: [hl(k + '1', 1, 3, { events: [{ name: 'Hoog' }] }), hl(k + '2', 4, end)] }, { uuid: k + 'r2', name: 'Eigen rij', color: '112233', highlights: [hl(k + '3', 2, 5)] }] });
  const pl = { name: 'Bespreking', uuid: 'PL1', highlights: [{ type: 1, uuid: 'f', name: 'Map 1', color: 'FF0000', children: [hl('c1', 1, 3, { type: 0, name: 'Aanvallen 00:01', color: '68F041', stillFrames: [{ start: 1, duration: 3 }], animatedDrawing: [[{ type: 2, start: 1, end: 4, color: 'FF0000', lineWidth: .004, startPoint: { x: .2, y: .2 }, endPoint: { x: .6, y: .6 }, arrowHeadEnd: 1, lineType: 0 }]] })] }, hl('c2', 7, 7.5, { type: 0, name: 'Los', color: '000000' })] };
  const choose = async (btn, files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(btn)]); await fc.setFiles(files); await page.waitForSelector('#afOk'); await wait(150); };
  const add = async files => { await page.click('#homeMore'); await choose('#addFiles', files); };
  const S = f => ev(`(()=>{ const ms=S.matches, tls=Object.values(S.tls).filter(t => !t.loose), pls=Object.values(S.pls); return ${f}; })()`);

  // alles in één keer
  const pad = await ev(() => JSON.stringify({ type: 'analyse-codeblad', sheet: { ...JSON.parse(JSON.stringify(S.sheets[0])), name: 'Nieuw blad' } }));
  await add([vid1, js('20261210 Ajax - Twente V1.MyVAProject.json', tl('Algemeen', 'a')), js('Bespreking Ajax.MyVAplaylist', pl), js('blad.json', pad), { name: 'selectie.csv', mimeType: 'text/csv', buffer: Buffer.from('Nr;Naam\n9;Jan Spits\n10;Piet Tien') }, js('raar.json', '{"x":1}'), { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3]) }]);
  const txt = await page.textContent('.modal'); for (const q of ['7 bestanden', '2 rijen, 3 clips', '2 clips in 1 map', '4 knoppen', '2 spelers: 9 Jan Spits', 'kent de app niet']) assert(txt.includes(q), q + ' in ' + txt);
  await shot('controle'); assert.equal(await S('ms.length'), 0); assert.equal(await page.locator('#afPad').inputValue(), 'b:3'); ok('controle vooraf, nog niets bewaard');
  await page.click('#afOk'); await page.waitForSelector('#mMore'); await wait(500);
  assert.deepEqual(await S('[ms.length, ms[0].name, !!ms[0].dataOnly, tls.length, tls[0].moments.length, tls[0].sheet.name, S.squads.at(-1).name, S.sheets.at(-1).name]'), [1, 'Ajax - Twente', false, 1, 3, 'Nieuw blad', 'selectie', 'Nieuw blad']);
  const p = await S("(x=>[x.items[0].children[0].m, looseOf(ms[0].id)[0].moments.length===1&&looseOf(ms[0].id)[0].moments[0].uuid===x.items[1].m, tls[0].drawings.length, tls[0].drawings[0].t, tls[0].drawings[0].strokes[0].tool])(pls.find(x=>x.name==='Bespreking'))"); assert.deepEqual(p, ['a1', true, 1, 2, 'arrow']); await shot('toegevoegd'); ok('video, tijdlijn, playlist met tekening, codeblad en selectie horen bij elkaar');

  // nog eens: dubbel herkend
  await page.click('#back'); await add([js('20261210 Ajax - Twente V1.MyVAProject.json', tl('Algemeen', 'a')), js('Bespreking Ajax.MyVAplaylist', pl)]); assert.match(await page.textContent('.modal'), /Deze clips staan al in Ajax - Twente/); assert.match(await page.textContent('.modal'), /Deze playlist staat al in de app/); assert(await page.isDisabled('#afOk')); await shot('dubbel'); await page.click('#afX'); ok('dubbele bestanden staan standaard uit');

  // te lange tijdlijn, en zonder video
  await add([js('Ajax Twente 2.json', tl('Tweede', 'b', 900)), js('PSV - Twente.json', tl('PSV', 'c', 900))]); assert.match(await page.textContent('.modal'), /na het einde van de video/); assert.equal(await page.locator('[data-to="1"]').inputValue(), 'new'); await page.locator('[data-to="0"]').selectOption('new'); assert.doesNotMatch(await page.textContent('.modal'), /na het einde van de video/);
  await page.locator('[data-af="0"]').uncheck(); await page.click('#afOk'); await wait(300); assert.deepEqual(await S('[ms.length, ms[0].name, ms[0].dataOnly, ms[0].duration]'), [2, 'PSV - Twente', true, 900]); ok('waarschuwing bij verkeerde video, en een tijdlijn zonder video');
  // later de video erbij
  await page.click('#back'); await add([{ ...vid1, name: 'PSV - Twente.webm' }]); assert.match(await page.locator('[data-to="0"]').inputValue(), /^m:/); await page.click('#afOk'); await page.waitForSelector('.modal [data-a="1"]'); await page.click('.modal [data-a="1"]'); await wait(300); assert.deepEqual(await S('[ms.length, !!ms[0].dataOnly, ms[0].videoName]'), [2, false, 'PSV - Twente.webm']); ok('video komt vanzelf bij de wedstrijd zonder video');
  // vanuit een wedstrijd
  await ev(() => go('match', S.matches[1].id)); await page.click('#mMore'); await choose('#mi-files', [js('Vreemde naam.json', tl('Extra', 'd'))]); assert.equal(await page.locator('[data-to="0"]').inputValue(), 'm:' + await S('ms[1].id')); await page.setViewportSize({ width: 820, height: 1180 }); await wait(100); await shot('controle-staand'); await page.click('#afOk'); await wait(200); assert.equal(await S('tlsOf(ms[1].id).length'), 2); ok('vanuit een wedstrijd');
  await page.click('#back'); await add([js('back-up.json', await ev(() => JSON.stringify(allData())))]); await page.click('#afOk'); await page.waitForSelector('.modal [data-a="1"]'); assert.match(await page.textContent('.modal'), /Volledige back-up terugzetten/); await page.click('.modal [data-a="0"]'); ok('back-up vraagt nog eens');
  assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('Alles goed');
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
