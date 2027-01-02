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
  // een standalone playlist zoals StandaloneLibrary.swift hem teruggeeft; de tweede clip mist zijn filmpje
  const solo = (id, name) => { binds[id] = 1; localStorage.binds = JSON.stringify(binds); const clip = (n, f, s) => ({ type: 0, uuid: id + f, name: n, color: 'FF2600', start: s, end: s + 6, standaloneFile: f, standaloneAngles: [{ title: 'Angle 1', videos: [{ filename: f, duration: 6 }] }] });
    return [{ id, name, files: ['part 1.mov'], json: JSON.stringify({ name, highlights: [clip('Kans', 'part 1.mov', 600), clip('Zonder', 'weg.mov', 700)] }) }]; };
  // een heel MyVA-project zoals ProjectLibrary.swift het teruggeeft: tekst uit de map, en twee hoeken waarvan één in twee stukken
  const sync = { syncAnchors: [['global', '', 0], ['angle', 'A1', 0], ['angle', 'A2', 20], ['timeline', 'T1', 0]].map(([type, id, time]) => ({ domain: { type, id }, time, syncPointId: 'P' })) }, vid = (filename, start, duration) => ({ filename, start, duration, trimStart: 0, trimEnd: 0, fakeVideo: false });
  const proj = { token: 'pr1', name: 'Ajax vs FC Twente.MyVAproject', plist: JSON.stringify({ uuid: 'U', lastLoadedTimeline: 'T1', creationDate: '2026-11-07T10:00:00Z', angles: [{ uuid: 'A1', title: 'Overview', videos: [vid('h1.mp4', 0, 100), vid('h2.mp4', 150, 150)] }, { uuid: 'A2', title: 'TV', videos: [vid('tv.mp4', 0, 320)] }] }), sync: JSON.stringify(sync), match: '',
    timelines: [{ id: 'T1', info: '', json: JSON.stringify({ uuid: 'T1', name: 'Algemeen', rows: [{ uuid: 'R', name: 'Kans', color: 'FF0000', highlights: [{ uuid: 'P1', start: 160, end: 170 }] }] }) }], playlists: [], videos: [{ name: 'h1.mp4', size: 1e9 }, { name: 'h2.mp4', size: 1e9 }, { name: 'tv.mp4', size: 3e9 }] }, hoek = key => ({ token: 'hoek:' + key, name: binds[key][0].f, size: 2e9 });
  const h = {
    pickProject: async () => { emit({ type: 'import', part: 0 }); await new Promise(r => setTimeout(r, 250)); return proj; },
    bindParts: m => { binds[m.key] = m.parts; localStorage.binds = JSON.stringify(binds); return m.now ? hoek(m.key) : true; },
    pickVideo: () => video,
    pickPlaylist: async m => { emit({ type: 'import', part: .5 }); await new Promise(r => setTimeout(r, 250)); return solo('sol1', 'Bespreking'); },
    pickFiles: () => [video, { name: 'Test wedstrijd.json', data: btoa(JSON.stringify({ name: 'Algemeen', rows: [{ uuid: 'R', name: 'Kans', color: 'FF0000', highlights: [{ uuid: 'H', start: 5, end: 9 }] }] })) }, { name: 'kapot.json', error: 'geen toegang' }],
    takeFiles: () => { const x = localStorage.inFiles; delete localStorage.inFiles; if (x === 'project') { emit({ type: 'import', part: 0 }); return new Promise(r => setTimeout(r, 250, [{ name: proj.name, project: proj }])); } return x ? JSON.parse(x) : null; },
    takeIncoming: () => { const n = localStorage.incoming; delete localStorage.incoming; return n ? solo('sol2', n) : null; },
    dropPlaylist: m => { delete binds[m.key]; localStorage.binds = JSON.stringify(binds); return true; }, hasFile: m => !!binds[m.key.split('~')[1]] && !m.key.endsWith('weg.mov'),
    load: m => { P[m.id] = { id: m.id, t: 0, at: 0, rate: 1, seq: 0 }; setTimeout(() => emit({ type: 'loaded', id: m.id, duration: 300, w: 1920, h: 1080 }), 20); },
    release: m => { delete P[m.id]; },
    play: (m, p) => { p.t = now(p); p.at = Date.now(); p.playing = true; p.rate = m.rate; p.seq = m.seq; report(p); },
    pause: (m, p) => { p.t = now(p); p.playing = false; p.seq = m.seq; report(p); },
    rate: (m, p) => { p.t = now(p); p.at = Date.now(); p.rate = m.rate; p.seq = m.seq; report(p); },
    seek: (m, p) => { p.seq = m.seq; p.goal = m.t; p.seeking = (p.seeking || 0) + 1; setTimeout(() => { p.seeking--; p.t = p.goal; p.at = Date.now(); report(p); }, 40); },
    backupState: () => null, layout: () => {}, screen: () => {}, beam: () => {}, awake: () => {}, airplay: () => {},
    bind: m => { binds[m.key] = m.token; localStorage.binds = JSON.stringify(binds); return true; },
    resolve: m => Array.isArray(binds[m.key]) ? hoek(m.key) : binds[m.key] ? video : null,
    unbind: m => { delete binds[m.key]; return true; },
    filmStart: m => { window.__film = [m]; return true; }, filmVideo: m => { __film.push(m); return true; }, filmStill: m => { __film.push(m); return true; }, filmEnd: () => { __film.push({ cmd: 'filmEnd' }); return true; }, filmStop: () => true,
    share: m => { window.__shared = m.files; return true; }, preview: m => { window.__prev = [m.name, atob(m.data)]; return true; },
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

  await page.click('#newMatch'); assert.deepEqual(await page.locator('[data-nw]').evaluateAll(l => l.map(b => b.dataset.nw)), ['v', 'p', '']); await page.click('[data-nw="v"]'); await page.waitForSelector('#coder:not(.hidden)'); await wait(300);
  assert.equal(await ev(() => __app.vid.duration), 300);
  // AirPlay bij het coderen: native.js meldt aan en uit
  assert(await page.isVisible('#airBtn')); await page.click('#airBtn'); await page.click('#ap-on'); assert.equal(await ev(() => __log.filter(m => m.cmd === 'airplay').pop().on), true);
  const air = on => ev(on => __ana.on({ type: 'airplay', id: __log.filter(m => m.cmd === 'layout' && m.video).pop().video.id, on }), on); await air(true); assert(await ev(() => codeAir && document.querySelector('#airBtn').classList.contains('primary'))); await air(false); assert(!await ev(() => codeAir)); ok('AirPlay-knop bij het coderen');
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

  // presenteren: het scherm wordt aangeboden, en krijgt pas berichten als het er is
  await ev(() => openClipList(clipsOfMoments(__app.C.t, __app.C.t.moments), 0, { present: true })); await wait(200);
  assert.equal(await ev(() => __log.filter(m => m.cmd === 'screen').pop().on), true); assert.equal(await ev(() => __log.filter(m => m.cmd === 'beam').length), 0);
  await ev(() => __ana.on({ type: 'screen', on: true })); await page.click('#cpPlay'); await wait(300);
  const beam = await ev(() => { const l = __log.filter(m => m.cmd === 'beam'), v = document.querySelector('#cpVid'); return { l, id: [...__ana.els.values()].find(s => s.el === v).id }; }), kinds = beam.l.map(m => JSON.parse(m.msg));
  assert(beam.l.every(m => m.id === beam.id)); assert.equal(kinds[0].k, 'clip'); assert.equal(beam.l[0].size.length, 2); assert(kinds.some(m => m.k === 'now' && m.rate === 1)); assert(beam.l.length < 12, 'te veel berichten: ' + beam.l.length); assert.match(await page.textContent('#cpLink'), /verbonden/);
  await page.click('#cpClose'); await wait(100); assert.equal(await ev(() => __log.filter(m => m.cmd === 'screen').pop().on), false); ok('presenteren op een groot scherm');

  // filmpje: stukken video, een stopmoment als beeld, een meelopende markering en een animatie, samen precies zo lang als de clips
  const want = await ev(async () => { const t = __app.C.t, m0 = t.moments[0], old = [m0.s, m0.e]; m0.s = 10; m0.e = 16; const tr = [[]]; for (let i = 0; i <= 25; i++) tr[0].push([i * .08, .3 + i * .01, .5]);
    t.drawings = [{ id: 'f', t: 12, hold: 1.5, strokes: [{ tool: 'ring', kind: 'ring', color: '#FFD60A', w: 2, pts: [[.3, .5], [.33, .5]], tr }] }]; const a = await newAnim('Loop', [{ pl: [[20, 34, 0]], strokes: [] }, { pl: [[40, 34, 0]], strokes: [] }], {}), pl = newPlaylist(t.matchId, 'Film'); addToPlaylist(pl, '', m0, null); pl.items.push({ id: 'z', uuid: uuid(), anim: a.id, name: 'Loop', color: '30D158', start: 0, end: 1 });
    const want = allClips(pl).reduce((n, c) => n + clipLen(c, clipMoment(c).t), 0), src = vid.src; shareFilm('Film', allClips(pl), S.matches[0]); await new Promise(r => setTimeout(r, 200)); document.querySelector('[data-q="0"]').click(); window.__undo = () => { [m0.s, m0.e] = old; t.drawings = []; delete S.pls[pl.id]; delete S.anims[a.id]; }; return want; });
  await page.waitForFunction(() => window.__film && __film.some(m => m.cmd === 'filmEnd'), null, { timeout: 40000 }); await wait(100);
  const film = await ev(() => __film.map(m => ({ ...m, jpg: m.jpg && m.jpg.length, overlays: m.overlays && [m.overlays.length, m.overlays.filter(o => o.png).length] }))), parts = film.filter(m => m.cmd === 'filmVideo');
  assert.deepEqual([film[0].w, film[0].h, film[0].name], [1920, 1080, 'Film']); assert.equal(parts[0].token, 'tok'); assert.deepEqual([parts[0].from, parts[parts.length - 1].to], [10, 16]); assert(parts.every((p, i) => !i || Math.abs(p.from - parts[i - 1].to) < 1e-6)); assert(parts.some(p => p.overlays[1] > 20) && parts[0].overlays[0] === 0, JSON.stringify(parts));
  const got = parts.reduce((n, p) => n + p.to - p.from, 0) + film.filter(m => m.cmd === 'filmStill').reduce((n, m) => n + m.dur, 0); assert(Math.abs(got - want) < .05, got + ' / ' + want); assert(film.filter(m => m.cmd === 'filmStill').every(m => m.jpg > 1000)); await ev(() => __undo()); ok(`filmpje van clip en animatie: ${got.toFixed(2)} s in ${film.length - 2} stukken`);

  await ev(() => exportTl(__app.C.t)); await wait(200);
  const out = (await ev(() => __shared))[0], d = JSON.parse(Buffer.from(out.data, 'base64'));
  assert(/\.MyVAProject\.json$/.test(out.name)); assert.equal(d.rows.flatMap(r => r.highlights).length, 1); ok('export: ' + out.name);

  // heel kort op 2x: de speler krijgt de tweede wissel pas na 150 ms, en de laatste wens telt
  { const r = await ev(async () => { const v = __app.vid, rates = () => __log.filter(x => x.cmd === 'rate').map(x => x.rate), zz = ms => new Promise(q => setTimeout(q, ms)); if (v.paused) v.play(); v.playbackRate = 1; await zz(400); __app.C.rate = 1; v.playbackRate = 1; await zz(400); const n = rates().length, t0 = performance.now(), c0 = v.currentTime; __app.C.rate = 2; v.playbackRate = 2; await zz(20); __app.C.rate = 1; v.playbackRate = 1; const vlak = rates().slice(n); await zz(300); const na = rates().slice(n); const loop = v.currentTime - c0, echt = (performance.now() - t0) / 1000; v.pause(); return { vlak, na, nu: v.playbackRate, mis: loop - echt }; });
    assert.deepEqual([r.vlak, r.na, r.nu], [[2], [2, 1], 1]); assert(r.mis > .05 && r.mis < .35, 'tijd ' + r.mis); ok('heel kort op 2x houdt de tijd goed'); }
  await page.click('#backBtn'); await wait(200); await page.reload(); await wait(300);
  const tl = await ev(() => Object.keys(__app.S.tls)[0]); await ev(id => go('code', id), tl); await wait(400);
  assert.equal(await ev(() => __app.vid.duration), 300); ok('na herstart opent de video vanzelf');

  // standalone playlist: kiezen, afspelen, van buiten openen (app dicht en app open), verwijderen
  await ev(() => go('lists')); page.setDefaultTimeout(6000); await page.click('#openSolo'); await page.waitForSelector('.dbusy.film', { timeout: 5000 }); await page.waitForSelector('#plAll'); assert.equal(await page.$('.dbusy.film'), null);
  assert.match(await page.textContent('.toast, #toast'), /1 clip ontbreekt/); await page.click('#plAll'); await wait(500);
  assert.equal(await ev(() => __log.filter(m => m.cmd === 'load').pop().token), 'sa~sol1~part 1.mov'); assert(await ev(() => document.querySelector('#cpVid').currentTime) > .1); ok('standalone playlist gekozen en speelt uit de app');
  await ev(() => { localStorage.incoming = 'Uit AirDrop'; __ana.on({ type: 'incoming' }); }); await wait(300); assert(await page.isVisible('#cpVid')); assert.equal(await ev(() => __app.S && Object.values(__app.S.pls).filter(p => p.solo).length), 2); await page.click('#cpClose'); ok('van buiten geopend tijdens het kijken: je blijft waar je was');
  await ev(() => { localStorage.inFiles = JSON.stringify([{ name: 'spelers.csv', data: btoa('Nr;Naam\n9;Jan Spits\n10;Piet Tien') }]); __ana.on({ type: 'incoming' }); }); await page.waitForSelector('#afOk'); assert.match(await page.textContent('.modal'), /2 spelers: 9 Jan Spits/); await page.click('#afOk'); await wait(200); assert.equal(await ev(() => __app.S.squads.pop().players.length), 2); ok('csv van buiten geopend, met controle vooraf');
  await ev(() => { localStorage.incoming = 'Koude start'; }); await page.reload(); await page.waitForSelector('#plAll'); assert.match(await page.textContent('#app'), /Koude start/); ok('van buiten geopend terwijl de app dicht was');
  await page.click('#plMore'); await page.click('#del'); await page.click('.modal [data-a="1"]'); await wait(200); assert.equal(await ev(() => __log.filter(m => m.cmd === 'dropPlaylist').pop().key), 'sol2'); ok('verwijderen ruimt ook de filmpjes op');

  // een heel MyVA-project: kiezen, van hoek wisselen, na een herstart, en nog eens vanuit Bestanden
  await ev(() => go('home')); await page.click('#homeMore'); await page.click('#openProj'); await page.waitForSelector('.dbusy.film'); await page.waitForSelector('#pjOk'); assert.equal(await page.$('.dbusy.film'), null); await page.click('#pjOk'); await page.waitForSelector('#mMore'); await wait(200);
  const mp = await ev(() => { const m = __app.S.matches.find(m => m.proj); return { id: m.id, d: m.duration, stored: m.stored, tl: tlsOf(m.id)[0].id, s: tlsOf(m.id)[0].moments[0].s, b: __log.filter(x => x.cmd === 'bindParts').map(x => [x.key.replace(m.id, 'M'), x.project, x.now, x.parts]) }; });
  assert.deepEqual([mp.d, mp.stored, mp.s, mp.b], [300, true, 160, [['M', 'pr1', true, [{ f: 'h1.mp4', from: 0, len: 100, at: 0 }, { f: 'h2.mp4', from: 0, len: 150, at: 150 }]], ['M~A2', 'pr1', false, [{ f: 'tv.mp4', from: 20, len: 300, at: 0 }]]]]);
  const loaded = () => ev(() => __log.filter(m => m.cmd === 'load').pop().token); await ev(id => go('code', id), mp.tl); await wait(300); assert.equal(await loaded(), 'hoek:' + mp.id);
  await ev(() => { __app.vid.currentTime = 42; }); await wait(100); await page.click('#angBtn'); await page.click('#cam-1'); await wait(400); assert.equal(await loaded(), `hoek:${mp.id}~A2`); assert.equal(await ev(() => __app.vid.currentTime), 42); await page.click('#backBtn'); await wait(200); ok('MyVA-project gekozen: twee helften achter elkaar en wisselen van hoek');
  await page.reload(); await wait(300); await ev(id => go('code', id), mp.tl); await wait(400); assert.equal(await ev(() => __app.vid.duration), 300); await page.click('#backBtn'); await wait(200);
  await ev(() => { localStorage.inFiles = 'project'; __ana.on({ type: 'incoming' }); }); await page.waitForSelector('.dbusy.film'); await page.waitForSelector('#pjOk'); assert.match(await page.textContent('.modal'), /Staat al in de app/); await page.click('#pjX'); assert.equal(await ev(() => __app.S.matches.filter(m => m.proj).length), 1); ok('MyVA-project na een herstart, en nog eens geopend vanuit Bestanden');
  await ev(id => go('match', id), mp.id); assert.match(await page.textContent('#app'), /onthoudt waar het MyVA-project/); await page.click('#mMore'); await page.click('#delM'); await page.click('.modal [data-a="1"]'); await wait(200); assert.deepEqual(await ev(() => __log.filter(m => m.cmd === 'unbind').map(m => m.key).sort()), [mp.id, mp.id + '~A2'].sort()); ok('verwijderen vergeet de plek van elke hoek');

  await ev(() => window.previewFile(new File(['abc'], 'plan.pdf'))); assert.deepEqual(await ev(() => window.__prev), ['plan.pdf', 'abc']);
  // een video die uit Foto's is gesleept staat als kopie in de app, en dat zegt de app ook
  const kopie = await ev(async () => { const m = { id: 'kp', name: 'Kopie', angles: [] }, f = { name: 'x.mov', size: 5e7, token: 'tk', copy: true }; await storeVideo(m, f); const h = storeInfoHtml(m); S.matches = S.matches.filter(x => x !== m); await DB.del('match:kp'); return [m.stored, m.copy, h]; }); assert.deepEqual(kopie.slice(0, 2), [true, true]); assert.match(kopie[2], /staat een kopie in de app/);
  assert.deepEqual(errors, []); console.log('Alles goed');
  await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
