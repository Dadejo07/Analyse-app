// Test eigen rapporten: maken, onderdelen vullen met highlights en events, plaatsen, delen en openen, pdf, en meetellen tijdens het coderen (video en live).
// node ios/test/eigen-rapport.test.js <video.webm> [map voor schermafbeeldingen]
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
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.waitForSelector('#newMatch').then(() => page.click('#newMatch'))]); await fc.setFiles(video); await page.waitForSelector('#coder:not(.hidden)'); await wait(400); await ev(() => vid.pause());
  // aftrap op 100 s, tweede helft op 3900 s; per highlight bekende aantallen
  await ev(async () => { const m = S.matches[0], t = mainTl(m), b = t.sheet.buttons, add = (i, s, len, l) => t.moments.push({ uuid: uuid(), b: b[i].id, s, e: s + len, c: '', l });
    m.name = 'FC Twente - Aarhus'; m.info = { date: '2026-12-20', opp: 'Aarhus', score: '2-1' }; m.duration = 6800; await saveMatch(m); t.moments = [];
    for (const s of [99, 3899]) t.moments.push({ uuid: uuid(), b: '__start', s, e: s + 2, c: '', l: [] });
    for (let i = 0; i < 10; i++) add(0, 200 + i * 600, 60, i < 4 ? ['Goed'] : i < 6 ? ['Kan beter', 'Links'] : ['Links']);
    for (let i = 0; i < 6; i++) add(1, 300 + i * 900, 30, i < 3 ? ['Goed', 'Links'] : []); add(2, 500, 15, ['Goed']); await saveTl(t); RP.m = m.id; go('reports'); });
  await page.click('#rpNew'); await shot('50-nieuw'); await page.click('[data-n="ex"]'); await wait(200);
  const types = () => ev(() => ownRep().blocks.map(b => b.type)); assert.deepEqual(await types(), ['num', 'num', 'num', 'bar', 'pie', 'line', 'table']); await shot('50-bewerken');
  await page.click('#orEd'); await wait(200); await shot('50-rapport'); const names = await ev(() => mainTl(S.matches[0]).sheet.buttons.slice(0, 3).map(b => b.name));
  assert.equal((await page.textContent('.t-num .orN')).trim(), '10 min'); assert.equal(await page.textContent('.orB [data-hit] >> nth=0 >> b'), '10');
  await page.locator('.orTb td[data-hit]').nth(1).click(); assert.match(await page.textContent('.modal h3'), new RegExp(names[0] + ', Links')); await page.click('.modal [data-x]'); ok('voorbeeld is gevuld en elk getal opent de clips');

  // zelf een getal maken: Aanvallen met Goed, als percentage
  await page.click('#orEd'); await page.click('[data-oadd="num"]'); await page.click(`[data-orow="${names[0]}"]`); await page.click('[data-oev="Goed"]'); await page.selectOption('#oVal', 'pct');
  const num = () => wait(120).then(() => page.textContent('.orC.sel .orN')).then(x => x.trim()); assert.equal(await num(), '40%'); await page.selectOption('#oDec', '1'); assert.equal(await num(), '40,0%');
  await page.selectOption('#oPer', 'h0'); assert.equal(await num(), '57,1%'); await page.selectOption('#oPer', ''); await page.click('[data-oev="Goed"]'); assert.equal(await num(), '60,0%'); await page.click('[data-oev="Links"]'); await page.selectOption('#oVal', 'count'); assert.equal(await num(), '6');
  await page.click('[data-oev="Goed"]'); await page.click('[data-oev="Kan beter"]'); assert.equal(await num(), '6'); await page.selectOption('#oAll', '1'); assert.equal(await num(), '2'); await page.fill('#oTitle', 'Links en kan beter'); await page.press('#oTitle', 'Tab'); await wait(150); await shot('50-getal'); ok('highlights, events, niet, alle samen, periode en percentages kloppen');

  // plaatsen: slepen, groter maken, niets ligt over elkaar
  const pos = () => ev(() => ownRep().blocks.find(b => b.id === orSel).pos), over = () => ev(() => { const l = ownRep().blocks; return l.some((a, i) => l.some((b, j) => j > i && hits(a.pos, b.pos))); });
  await page.locator('.orC.sel').scrollIntoViewIfNeeded(); let b = await page.locator('.orC.sel').boundingBox(); await page.mouse.move(b.x + 30, b.y + 30); await page.mouse.down(); await page.mouse.move(b.x - 200, b.y - 60, { steps: 5 }); await page.mouse.up(); await wait(150); const p1 = await pos(); assert.equal(await over(), false);
  await page.locator('.orC.sel').scrollIntoViewIfNeeded(); b = await page.locator('.orC.sel').boundingBox(); await page.mouse.move(b.x + b.width - 8, b.y + b.height - 8); await page.mouse.down(); await page.mouse.move(b.x + b.width + 60, b.y + b.height + 60, { steps: 5 }); await page.mouse.up(); await wait(150); const p2 = await pos(); assert(p2.w > p1.w && p2.h > p1.h); assert.equal(await over(), false); ok('slepen en groter maken');
  for (const k of ['bar', 'pie']) { await page.click(`[data-oadd="${k}"]`); await page.selectOption('#oSplit', k === 'bar' ? 'q' : 'ev'); } await page.click('[data-oadd="text"]'); await page.fill('#oText', 'Wat viel op\nVeel over links'); await page.press('#oText', 'Tab'); await wait(100); await page.click('#oDup'); await page.click('#oRm'); await page.fill('#orName', 'Aanvalsrapport'); await page.press('#orName', 'Tab'); await wait(100); await page.click('#orEd'); await wait(150); await ev(() => document.querySelector('#app').scrollTo(0, 9999)); await wait(100); await shot('50-onder');

  // delen, openen, back-up en pdf
  await ev(() => { navigator.canShare = undefined; }); const dir = shots || require('os').tmpdir(), save = async (go, f) => { const [d] = await Promise.all([page.waitForEvent('download'), go()]); await d.saveAs(path.join(dir, f)); return d.suggestedFilename(); };
  assert.equal(await save(async () => { await page.click('#orMore'); await page.click('#or-share'); }, 'rapport.json'), 'Rapport Aanvalsrapport.json'); const n = (await types()).length;
  await page.click('#rpNew'); const [f2] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-n="open"]')]); await f2.setFiles(path.join(dir, 'rapport.json')); await wait(300); assert.equal((await types()).length, n); assert.equal(await ev(() => reportsOf().length), 2);
  assert.equal(await ev(() => orRead('{"type":"x"}')), null); assert.equal(await ev(() => orRead('{"type":"analyse-rapport","report":{"blocks":[{"type":"num","color":"red;x","pos":{"x":99,"w":99}}]}}').blocks[0].color), '');
  await page.click('#orMore'); await page.click('#or-del'); await page.click('.modal .danger'); await wait(200); assert.equal(await ev(() => reportsOf().length), 1); assert.equal(await ev(() => allData().settings.reports.length), 1);
  await page.click('[data-rm^="own:"]'); await wait(100); assert.equal(await save(() => page.click('#rpPdf'), '50-eigen.pdf'), 'Aanvalsrapport - FC Twente - Aarhus.pdf'); assert(fs.readFileSync(path.join(dir, '50-eigen.pdf'), 'latin1').endsWith('%%EOF')); await page.setViewportSize({ width: 820, height: 1180 }); await wait(200); await page.click('#orEd'); await wait(150); await shot('50-staand'); await page.click('#orEd'); await page.setViewportSize({ width: 1180, height: 820 }); ok('delen, openen, verwijderen, back-up en pdf');

  // naast het beeld tijdens het coderen
  await ev(() => go('code', mainTl(S.matches[0]).id)); await page.waitForSelector('#coder:not(.hidden)'); await wait(500); await page.click('#rpBtn'); await wait(400); await shot('50-coderen'); const cnt = () => page.textContent('#rpPanel .orB [data-hit] >> nth=0 >> b'); assert.equal(await cnt(), '10');
  await ev(() => { vid.currentTime = 1; const b = C.t.sheet.buttons[0]; codeTap(b.id); }); await wait(700); assert.equal(await cnt(), '11'); await ev(() => { vid.currentTime = 3; }); await wait(200); await ev(() => codeTap(C.t.sheet.buttons[0].id)); await wait(700); assert.equal(await cnt(), '11');
  await page.click('#plBtn'); await wait(300); assert.equal(await page.locator('#rpPanel.open').count(), 0); await page.click('#plClose'); await wait(300); await page.click('#rpBtn'); await wait(300); await page.click('#rpPanel [data-red]'); await wait(200); assert.match(await page.textContent('#orEd'), /terug naar coderen/); await page.click('#orEd'); await page.waitForSelector('#coder:not(.hidden)'); ok('telt mee naast het beeld');

  // live zonder beeld
  await ev(async () => { const m = { id: shortId(), name: 'Live test', videoName: '', videoSize: 0, duration: 0, created: Date.now(), lastPos: 0, live: { halves: [] } }; S.matches.unshift(m); await saveMatch(m); const t = newTimeline(m, S.sheets[0]); await saveTl(t); go('live', t.id); }); await page.waitForSelector('#lvGo'); await page.click('[data-side="rep"]'); await page.click('#lvGo'); await wait(300);
  await ev(() => codeTap(C.t.sheet.buttons[0].id)); await wait(500); assert.equal(await page.textContent('#lvRep .orB [data-hit] >> nth=0 >> b').catch(() => page.textContent('#lvRep .orB b >> nth=0')), '1'); await shot('50-live'); await page.setViewportSize({ width: 820, height: 1180 }); await wait(300); await shot('50-live-staand'); ok('telt mee tijdens live');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
