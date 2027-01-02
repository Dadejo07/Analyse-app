// Test bijlagen (pdf of foto) bij een wedstrijd.
// node ios/test/bijlagen.test.js <video.webm> [map voor schermafbeeldingen]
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
  const png = Buffer.from(await ev(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const x = c.getContext('2d'); x.fillStyle = '#284'; x.fillRect(0, 0, 800, 500); x.fillStyle = '#fff'; x.fillRect(380, 0, 8, 500); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await ev(() => go('match', S.matches[0].id)); await page.waitForSelector('#attAdd');
  const pick = async files => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#attAdd')]); await fc.setFiles(files); };
  await pick([{ name: 'Wedstrijdplan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 proef') }, { name: 'Bord <b>.png', mimeType: 'image/png', buffer: png }]);
  await page.waitForSelector('.attp img'); assert.equal(await page.locator('.att').count(), 2); assert.equal(await page.locator('.att b b').count(), 0); await page.locator('#atts').scrollIntoViewIfNeeded(); await shot('bijlagen'); ok('pdf en foto toevoegen');
  await page.locator('.att').nth(1).click(); await page.waitForSelector('.modal img'); await wait(200); assert.equal(await ev(() => document.querySelector('.modal img').naturalWidth), 800); await shot('bijlage-open'); await page.click('#atX');
  await ev(() => { window.previewFile = async f => { window.seen = [f.name, f.size]; }; }); await page.locator('.att').nth(0).click(); await wait(150); assert.deepEqual(await ev(() => window.seen), ['Wedstrijdplan.pdf', 14]); ok('foto in beeld, pdf naar de voorvertoning van de iPad');
  await page.locator('[data-am]').nth(0).click(); await page.click('#at-nm'); await page.fill('.modal input', 'Plan A'); await page.keyboard.press('Enter'); await wait(200); assert.equal(await ev(() => S.matches[0].files[0].name), 'Plan A.pdf');
  // back-up heen en terug; de automatische back-up heeft geen inhoud
  const r = await ev(async () => { const m = S.matches[0], id = m.files[0].id; let out = null; const keep = window.shareOrDownload; window.shareOrDownload = async (n, t) => { out = t; return true; }; await backupMatch(m); const one = JSON.parse(out); await backupAll(); const all = JSON.parse(out); window.shareOrDownload = keep; window.BK = all; return [Object.keys(one.attach).length, Object.keys(all.attach).length, 'attach' in allData(), atob(one.attach[id])]; });
  assert.deepEqual(r, [2, 2, false, '%PDF-1.4 proef']);
  const again = await ev(async () => { const m = S.matches[0], id = m.files[0].id; await Att.del(id); const weg = await Att.file(m.files[0]); window.ask = async () => true; await restoreBackupData(BK); const f = await Att.file(S.matches[0].files[0]); return [weg, await f.text(), f.type]; }); assert.deepEqual(again, [null, '%PDF-1.4 proef', 'application/pdf']); ok('mee in de eigen back-up, niet in de automatische');
  // via Bestanden toevoegen, slepen of delen: bij de wedstrijd die open staat, anders kiezen
  await ev(() => { go('match', S.matches[0].id); addFiles([new File(['%PDF x'], 'Notities.pdf', { type: 'application/pdf' })]); }); await page.waitForSelector('#afOk'); await shot('bijlage-toevoegen'); await page.click('#afOk'); await wait(300); assert.equal(await ev(() => S.matches[0].files.length), 3);
  await ev(async () => { await saveMatch({ ...S.matches[0] }); go('sheets'); addFiles([new File(['x'], 'zomaar.jpg', { type: 'image/jpeg' })]); }); await page.waitForSelector('#afOk'); assert.match(await page.textContent('.modal'), /Kies bij welke wedstrijd deze bijlage hoort/); assert.equal(await page.isDisabled('#afOk'), true); await page.click('#afX'); ok('bijlage toevoegen zoals elk ander bestand');
  await ev(async () => { const m = S.matches[0], a = m.files.pop(); await Att.del(a.id); await saveMatch(m); });
  await page.reload(); await wait(700); await ev(() => go('match', S.matches[0].id)); await page.waitForSelector('.attp img'); ok('na opnieuw openen nog aanwezig');
  const big = await ev(async () => { let msg = ''; window.ask = async (t, h) => { msg = h; return true; }; const n = await Att.add(S.matches[0], [{ name: 'groot.mov', size: 9e7 }]); return [n, msg]; }); assert.equal(big[0], 0); assert.match(big[1], /te groot/);
  await page.locator('[data-am]').nth(1).click(); await page.click('#at-rm'); await wait(300); assert.equal(await page.locator('.att').count(), 1);
  const left = await ev(async () => { const m = S.matches[0], id = m.files[0].id; return [id, !!(await Att.get(id))]; }); assert.equal(left[1], true); await page.click('#mMore'); await page.click('#delM'); await wait(500); assert.equal(await ev(id => Att.get(id).then(x => !!x), left[0]), false); ok('verwijderen, ook met de wedstrijd mee');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
