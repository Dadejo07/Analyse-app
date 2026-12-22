// Test native.js + de webapp in Chromium, met een nagebootste iPad-kant.  node ios/test/bridge.test.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const bridge = fs.readFileSync(path.join(__dirname, '..', 'Analyse', 'native.js'), 'utf8');

function fakeNative() {
  const P = {}, log = (window.__log = []);
  const binds = JSON.parse(localStorage.binds || '{}');
  const now = p => p.playing && !p.seeking ? Math.min(300, p.t + (Date.now() - p.at) / 1000 * p.rate) : p.t;
  const emit = m => setTimeout(() => window.__ana.on(m), 8);
  const report = p => emit({ type: 'state', id: p.id, seq: p.seq, time: now(p), at: Date.now(), rate: p.playing && !p.seeking ? p.rate : 0, paused: !p.playing, seeking: !!p.seeking });
  window.__players = P; window.__now = id => now(P[id]);
  const video = { token: 'tok', name: 'Test wedstrijd.mp4', size: 5e9 };
  const h = {
    pickVideo: () => video,
    load: m => { P[m.id] = { id: m.id, t: 0, at: 0, rate: 1, seq: 0 }; setTimeout(() => emit({ type: 'loaded', id: m.id, duration: 300, w: 1920, h: 1080 }), 20); },
    release: m => { delete P[m.id]; },
    play: (m, p) => { p.t = now(p); p.at = Date.now(); p.playing = true; p.rate = m.rate; p.seq = m.seq; report(p); },
    pause: (m, p) => { p.t = now(p); p.playing = false; p.seq = m.seq; report(p); },
    rate: (m, p) => { p.t = now(p); p.at = Date.now(); p.rate = m.rate; p.seq = m.seq; report(p); },
    seek: (m, p) => { p.seq = m.seq; p.goal = m.t; p.seeking = (p.seeking || 0) + 1; setTimeout(() => { p.seeking--; p.t = p.goal; p.at = Date.now(); report(p); }, 40); },
    layout: () => {},
    bind: m => { binds[m.key] = m.token; localStorage.binds = JSON.stringify(binds); return true; },
    resolve: m => binds[m.key] ? video : null,
    unbind: m => { delete binds[m.key]; return true; },
    share: m => { window.__shared = m.files; return true; },
    frame: () => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; return c.toDataURL('image/jpeg').split(',')[1]; }
  };
  setInterval(() => Object.values(P).forEach(p => p.playing && report(p)), 250);
  window.webkit = { messageHandlers: { native: { postMessage: async m => { log.push(m); return h[m.cmd](m, P[m.id]); } } } };
}

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(d); });
  }).listen(0);
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(fakeNative); await page.addInitScript(bridge);
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => window.__ana.patchApp()));
  await page.goto(`http://localhost:${srv.address().port}/`);
  const wait = ms => page.waitForTimeout(ms), ev = (f, a) => page.evaluate(f, a);
  const ok = t => console.log('✓', t);

  await page.click('#newMatch'); await page.waitForSelector('#coder:not(.hidden)'); await wait(300);
  assert.equal(await ev(() => __app.vid.duration), 300);
  assert.equal(await ev(() => __app.S.matches[0].stored), true);
  ok('video gekozen, geopend en plek onthouden');

  const lay = await ev(() => __log.filter(m => m.cmd === 'layout').pop());
  assert.deepEqual(lay.video.clip, [0, 0, 1194, 834]); const mainId = lay.video.id;
  assert.equal(await ev(() => getComputedStyle(document.querySelector('#vwrap')).backgroundColor), 'rgba(0, 0, 0, 0)');
  ok('beeld ligt onder de knoppen');

  await ev(() => { __app.vid.currentTime = 60; });
  assert.equal(await ev(() => __app.vid.currentTime), 60); await wait(120);
  assert.equal(await ev(() => __app.vid.seeking), false); ok('spoelen');

  await page.click('#playBtn'); await wait(700);
  const drift = await ev(() => { const v = __app.vid, id = [...__ana.els.values()].find(s => s.el === v).id; return Math.abs(v.currentTime - __now(id)); });
  assert(drift < 0.02, 'afwijking ' + drift); ok(`tijd loopt gelijk met de speler (${Math.round(drift * 1000)} ms verschil)`);
  const t0 = await ev(() => { const b = __app.C.t.sheet.buttons[0].id, t = __app.vid.currentTime; __app.codeTap(b); return t; });
  await wait(500); await ev(() => __app.codeTap(__app.C.t.sheet.buttons[0].id));
  await page.selectOption('#rateSel', '2'); await wait(100); assert.equal(await ev(() => __app.vid.playbackRate), 2);
  await page.click('#playBtn'); await wait(100); assert.equal(await ev(() => __app.vid.paused), true); ok('afspelen, snelheid en pauze');
  const mo = await ev(() => __app.C.t.moments[0]); assert(mo && mo.s <= t0 && mo.s >= t0 - 3.05, JSON.stringify(mo)); ok('codeknop maakt een moment op de juiste tijd');

  await page.click('[data-frame="1"]'); await wait(150);
  const f = await ev(() => __app.vid.currentTime * 25 % 1); assert(Math.abs(f - 0.5) < 0.01); ok('beeld voor beeld');

  await ev(() => (startDrawing(mainSurf), saveDrawingImage())); await wait(200);
  assert(/\.jpg$/.test((await ev(() => __shared))[0].name)); await page.click('#dDone'); ok('beeld als foto delen');

  await ev(() => openClipList(clipsOfMoments(__app.C.t, __app.C.t.moments), 0, {})); await wait(300);
  const l2 = await ev(() => __log.filter(m => m.cmd === 'layout').pop()); assert(l2.video.id !== mainId && l2.video.rect[2] > 300);
  const st = await ev(() => { const v = document.querySelector('#cpVid'); return [v.paused, v.currentTime]; });
  assert(!st[0] && st[1] >= mo.s, st); await page.click('#cpClose'); await wait(100);
  assert.equal(await ev(() => __log.filter(m => m.cmd === 'layout').pop().video.id), mainId);
  assert(await ev(() => __log.some(m => m.cmd === 'release'))); ok('clipspeler');

  await ev(() => exportTl(__app.C.t)); await wait(200);
  const out = (await ev(() => __shared))[0], d = JSON.parse(Buffer.from(out.data, 'base64'));
  assert(/\.MyVAProject\.json$/.test(out.name)); assert.equal(d.rows.flatMap(r => r.highlights).length, 1); ok('export: ' + out.name);

  await page.click('#backBtn'); await wait(200); await page.reload(); await wait(300);
  const tl = await ev(() => Object.keys(__app.S.tls)[0]); await ev(id => go('code', id), tl); await wait(400);
  assert.equal(await ev(() => __app.vid.duration), 300); ok('na herstart opent de video vanzelf');

  assert.deepEqual(errors, []); console.log('Alles goed');
  await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
