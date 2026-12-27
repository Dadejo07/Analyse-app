// Test het menu links: inklappen tot symbolen en weer uitklappen.  node ios/test/menu.test.js [map voor schermafbeeldingen]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), shots = process.argv[2];
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [], ok = t => console.log('✓', t);
  page.setDefaultTimeout(8000); page.on('pageerror', e => errors.push(String(e))); const url = `http://localhost:${srv.address().port}/`;
  const ev = (f, a) => page.evaluate(f, a), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') }), maat = () => ev(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { menu: r('#side').width, app: r('#app').left, knoppen: [...document.querySelectorAll('#side button')].map(b => { const q = b.getBoundingClientRect(); return [q.width, q.height, b.scrollWidth <= b.clientWidth + 1, b.getAttribute('aria-label')]; }) }; });
  await page.goto(url); await page.waitForSelector('#newMatch'); let m = await maat(); assert.equal(m.menu, 204); assert.ok(m.knoppen.every(k => k[2])); await shot('menu-open');
  await ev(() => go('sheet', S.sheets[0].id)); await page.click('#sideT'); m = await maat(); assert.deepEqual([m.menu, m.app], [72, 72]); assert.ok(m.knoppen.every(k => k[0] >= 44 && k[1] >= 44 && k[3])); assert.equal(await ev(() => view.name), 'sheet'); assert.equal(await page.locator('#side .tx:visible').count(), 0); await shot('menu-dicht-codeblad'); ok('ingeklapt: alleen symbolen, meer ruimte, zelfde scherm');
  for (const [id, naam] of await ev(() => TABS.filter(Boolean).map(t => [t[2], t[0]]))) { await page.click('#' + id); assert.equal(await ev(() => view.name), naam); assert.equal(await page.locator('#side button.on').count(), 1); } ok('elk symbool opent zijn scherm');
  await page.reload(); await page.waitForSelector('#newMatch'); assert.equal((await maat()).menu, 72); await page.setViewportSize({ width: 820, height: 1180 }); await shot('menu-dicht-staand'); assert.equal((await maat()).app, 72); await page.click('#sideT'); m = await maat(); assert.equal(m.menu, 168); assert.ok(m.knoppen.every(k => k[2]), JSON.stringify(m.knoppen)); await shot('menu-open-staand'); ok('blijft ingeklapt na opnieuw openen, en klapt staand weer uit');
  assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('Alles goed'); })().catch(e => { console.error('MISLUKT', e); process.exit(1); });
