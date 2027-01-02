// Test oefenen met een codeblad, gebruik per knop en codebladen vergelijken.
// node ios/test/oefenen.test.js <video.webm> [map voor schermafbeeldingen]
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
  const db = () => ev(async () => { const a = await DB.all(); return JSON.stringify(Object.keys(a).filter(k => /^(tl|pl|match):/.test(k)).sort().map(k => a[k])); });
  await ev(async () => { const t = C.t, b = t.sheet.buttons; window.T = t.id; window.M = C.m.id; for (let i = 0; i < 3; i++) t.moments.push({ uuid: uuid(), b: b[0].id, s: i, e: i + 1, c: '', l: i ? ['Hoog'] : [], made: 1 }); t.moments.push({ uuid: uuid(), b: '__start', s: 0, e: 1, c: '', l: [] }); await saveTl(t);
    const s = S.sheets[0]; window.SH = s.id; s.buttons.push({ id: 'ho', uuid: uuid(), name: 'Hoog', color: '#71F44A', mode: 'event' }, { id: 'sw', uuid: uuid(), name: 'Balbezit', color: '#FDFA53', mode: 'switch' }, { id: 'hk', uuid: uuid(), name: 'Hoekschop', color: '#FF0000', mode: 'tap', pre: 4, post: 4, pl: { n: 'Auto' }, acc: ['ho'] });
    const c = freshIds(JSON.parse(JSON.stringify(s)), true); c.id = 'kopie'; c.name = 'Nieuw blad'; c.buttons = c.buttons.filter(x => x.name !== 'Hoog'); c.buttons.find(x => x.name === 'Hoekschop').pre = 9; c.buttons.push({ id: 'vt', uuid: uuid(), name: 'Vrije trap', color: '#00F', mode: 'tap', pre: 2, post: 2, trig: [{ id: c.buttons.find(x => x.name === 'Balbezit').id }] }); S.sheets.push(c); await saveSheets(); go('sheets'); });
  await wait(400); await shot('codebladen-lijst');

  // oefenen
  const voor = await db(), mem = await ev(() => JSON.stringify([S.matches, S.pls, Object.keys(S.tls)])); await page.click(`[data-sm="${await ev(() => SH)}"]`); await page.click('#sm-try'); await shot('oefenen-kies'); await page.click('[data-tm]'); await page.waitForSelector('#trial'); await wait(700);
  await ev(() => { vid.currentTime = 4; codeTap('hk'); codeTap(C.t.sheet.buttons[0].id); hideQuick(); }); await wait(300); assert.deepEqual(await ev(() => [C.t.moments.length, Object.values(S.pls).length, C.t.sheet.buttons.length]), [2, 1, await ev(() => S.sheets[0].buttons.length)]); await shot('oefenen');
  await page.click('#trial button'); await wait(300); assert.equal(await page.locator('#trial').count(), 0); assert.equal(await ev(() => view.name), 'sheets'); assert.equal(await db(), voor); assert.equal(await ev(() => JSON.stringify([S.matches, S.pls, Object.keys(S.tls)])), mem); await ev(async () => { await saveMatch(S.matches[0]); S.matches[0].lastPos = 1.25; await saveMatch(S.matches[0]); }); assert((await db()).includes('1.25')); ok('oefenen: coderen werkt, niets bewaard, daarna bewaart hij weer gewoon');
  await ev(() => Trial.start(S.matches[0], S.sheets[0])); await wait(500); await ev(() => editPad(C.t)); await wait(300); assert.deepEqual(await ev(() => [view.name, view.arg === SH, !!Trial.id]), ['sheet', true, false]); await ev(() => go('sheets')); ok('codeblad aanpassen vanuit het oefenen opent het echte blad');

  // gebruik
  const u = await ev(() => Object.fromEntries(useOf(S.sheets[0]).map(x => [x.b.name, [x.n, x.m]]))); assert.deepEqual([u.Hoog, u.Balbezit, u.Hoekschop, u.Verdedigen], [[2, 1], [null, 0], [0, 0], [3, 1]]);
  await page.click(`[data-sm="${await ev(() => SH)}"]`); await page.click('#sm-use'); await shot('gebruik'); const n0 = await ev(() => S.sheets[0].buttons.length); await page.click('[data-su="ho"]'); await page.click('#suOk'); await page.click('.modal [data-a="1"]'); await wait(200); assert.deepEqual(await ev(() => [S.sheets[0].buttons.length, S.sheets[0].buttons.find(x => x.id === 'hk').acc.length, S.sheets.length]), [n0 - 1, 0, 3]); ok('gebruik per knop, en weghalen met een kopie als vangnet');

  // vergelijken
  await ev(() => sheetCompare(S.sheets[0], S.sheets[1])); await wait(100); const tx = await page.textContent('#scB'); assert.match(tx, /Alleen op Nieuw blad.*Vrije trap.*Anders ingesteld.*Hoekschop.*Seconden ervoor: 4 wordt 9/s); await shot('vergelijken'); await page.click('[data-sc="vt"]'); await page.locator('[data-sc]').nth(1).click(); await page.click('#scOk'); await wait(200);
  assert.deepEqual(await ev(() => { const a = S.sheets[0].buttons, v = a.find(x => x.name === 'Vrije trap'), h = a.find(x => x.name === 'Hoekschop'); return [v.trig[0].id, h.id, h.pre, v.id !== 'vt']; }), ['sw', 'hk', 9, true]); assert.match(await page.textContent('#scB'), /De knoppen zijn gelijk/); await page.click('#scX'); ok('vergelijken en knoppen overnemen');
  await page.setViewportSize({ width: 820, height: 1180 }); await wait(200); await shot('codebladen-staand');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
