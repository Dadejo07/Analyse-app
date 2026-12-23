// Test de back-up van alles: maken, app leeg, terugzetten, en daarna nog eens over een gewijzigde app heen.
// node ios/test/backup.test.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), errors = [], ok = t => console.log('✓', t);
  const fresh = async () => { const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, acceptDownloads: true })).newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(String(e))); await page.goto(`http://localhost:${srv.address().port}/`); await page.waitForSelector('#newMatch'); return page; };
  const restore = async page => { await page.evaluate(() => go('settings')); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#restore')]); await fc.setFiles('/tmp/alles.json'); await page.waitForSelector('.modal'); const text = await page.textContent('.modal'); await page.click('.modal [data-a="1"]'); await page.waitForSelector('#newMatch'); return text; };
  const all = page => page.evaluate(async () => { const o = await DB.all(); for (const k in o) { if (k.startsWith('match:')) ['backupAt', 'stored', 'storedSize', 'storing', 'storeFailed'].forEach(x => delete o[k][x]); if (k === 'settings') delete o[k].backupAt; } return o; });

  const a = await fresh();
  await a.evaluate(async () => {
    const m = { id: 'w1', name: 'Wedstrijd 1', videoName: 'w1.mp4', videoSize: 5, duration: 100, created: 5, lastPos: 3, stored: true, storedSize: 5 }; S.matches.push(m); await saveMatch(m);
    const sh = defaultSheet(); sh.name = 'Eigen blad'; S.sheets.push(sh); await saveSheets();
    const t = newTimeline(m, sh); t.moments.push({ uuid: 'u1', b: sh.buttons[0].id, s: 1, e: 4 }); t.drawings = [{ id: 'd', t: 2, hold: 2, strokes: [] }]; await saveTl(t);
    const pl = newPlaylist('w1', 'Bespreking'); addToPlaylist(pl, '', t.moments[0], sh.buttons[0]); await savePl(pl);
    const solo = newPlaylist(null, 'Los uit MyVA'); solo.solo = 'x'; await savePl(solo);
    await newAnim('Corner kort', [{ pl: [[50, 30, 0]], strokes: [] }], { map: 'Corners' }); S.settings.animMaps = ['Corners', 'Leeg']; S.settings.hand = 'left'; await saveSettings(); go('settings'); });
  const [dl] = await Promise.all([a.waitForEvent('download'), a.click('#bkAll')]); assert.match(dl.suggestedFilename(), /^Analyse back-up \d{4}-\d\d-\d\d\.json$/); await dl.saveAs('/tmp/alles.json');
  await a.waitForFunction(() => /Laatste back-up van alles/.test(document.querySelector('#app').textContent)); assert.equal(await a.evaluate(() => needsBackup(S.matches[0])), false); ok('back-up van alles gemaakt');

  const b = await fresh(), text = await restore(b); assert.match(text, /1 wedstrijd, 2 playlists, 1 animatie en 2 codebladen/); assert(!/vervangen/.test(text));
  const want = await all(a), got = await all(b); for (const k in want) if (k !== 'sheets' && k !== 'settings') assert.deepEqual(got[k], want[k], k);
  assert(want.sheets.every(s => got.sheets.some(x => x.id === s.id))); assert.deepEqual([got.settings.hand, got.settings.animMaps], ['left', ['Corners', 'Leeg']]); assert.equal(await b.evaluate(() => S.matches[0].stored), false);
  await b.reload(); await b.waitForSelector('#newMatch'); assert.equal(await b.evaluate(() => [S.matches.length, Object.keys(S.tls).length, Object.keys(S.pls).length, Object.keys(S.anims).length].join()), '1,1,2,1'); ok('teruggezet in een lege app');

  await a.evaluate(async () => { S.matches[0].name = 'Andere naam'; await saveMatch(S.matches[0]); const m = { id: 'w2', name: 'Nieuwer', videoName: 'w2.mp4', duration: 9, created: 9 }; S.matches.unshift(m); await saveMatch(m); await saveTl(newTimeline(S.matches.find(x => x.id === 'w1'), S.sheets[0])); });
  assert.match(await restore(a), /vervangen/); assert.deepEqual(await a.evaluate(() => [S.matches.map(m => m.name), S.matches[1].stored, tlsOf('w1').length, Object.keys(S.pls).length]), [['Nieuwer', 'Wedstrijd 1'], true, 2, 2]); ok('teruggezet over een gewijzigde app: nieuwer werk blijft, plek van de video blijft bekend');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
