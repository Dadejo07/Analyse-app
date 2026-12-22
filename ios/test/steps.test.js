// Test 2D-animaties met een eigen velddeel per stap, filmpjes in vaste maten (880 × 1080) en pijlen die overal even dik zijn.
// node ios/test/steps.test.js [map voor schermafbeeldingen]    (heeft ffmpeg nodig)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..'), shots = process.argv[2];
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(), errors = [];
  page.setDefaultTimeout(8000); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`http://localhost:${srv.address().port}/`); await page.waitForSelector('#toAnims');
  const ev = (f, a) => page.evaluate(f, a), wait = ms => page.waitForTimeout(ms), ok = t => console.log('✓', t), shot = n => shots && page.screenshot({ path: path.join(shots, n + '.png') });
  const look = async () => { await page.click('#field .fbox', { position: { x: 4, y: 4 } }); await page.click('#fLook'); };
  const drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); };
  const onField = q => ev(q => { const r = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(), n = toBoard(q[0], q[1], DR.surf.field.doc.up); return [b.left + r.x + n[0] * r.w, b.top + r.y + n[1] * r.h]; }, q);

  await ev(async () => { const d = { frames: [{ pl: [], strokes: [] }] }; setLineup(d, 0, { a: '4-3-3', b: '4-4-2', nums: true }); d.frames[0].pl.push([22, 14, 3]); d.frames[0].strokes.push({ tool: 'arrow', color: '#FFD60A', w: 2, pts: [[.22, .75], [.45, .6]] }); openAnim(await newAnim('Opbouw rechts', d.frames, { secs: 1 })); }); await page.waitForSelector('#field');
  await look(); await page.click('[data-fp="own"]'); await page.click('#lkOk'); await page.click('#fAdd'); await look(); assert.match(await page.textContent('.modal'), /bij stap 2/); await page.click('[data-fp="mid"]'); await shot('stap-velddeel'); await page.click('#lkOk');
  await page.click('#fAdd'); await look(); await page.click('[data-fp="opp"]'); await page.click('#lkOk'); await wait(100);
  assert.deepEqual(await ev(() => { const d = DR.surf.field.doc; return d.frames.map((_, i) => partAt(d, i)); }), ['own', 'mid', 'opp']);
  await drag(await onField([90, 60]), await onField([90, 60])); const k = await ev(() => DR.cur.pl.findIndex(p => Math.hypot(p[0] - 71, p[1] - 34) < 30 && p[2] === 1)), was = await ev(k => DR.cur.pl[k].slice(0, 2), k); await drag(await onField(was), await onField([80, 40])); assert(await ev(k => Math.hypot(DR.cur.pl[k][0] - 80, DR.cur.pl[k][1] - 40) < .6, k)); await shot('stap-3'); ok('elke stap een eigen deel van het veld, slepen klopt');

  // het beeld schuift vloeiend van deel naar deel en rekt nooit uit
  const cam = await ev(() => { const d = DR.surf.field.doc, out = []; for (const r of [undefined, 880 / 1080, 16 / 9, 1, 9 / 16]) for (const up of [false, true]) { const q = { ...d, up }, l = []; let step = 0; for (let t = 0; t < animLen(q); t += .04) { const w = camAt(q, t, r); l.push(w); if (l.length > 1) step = Math.max(step, Math.abs(w[0] - l[l.length - 2][0]), Math.abs(w[1] - l[l.length - 2][1])); }
    const bad = l.filter(w => Math.abs(asp({ up, win: w }) - (r || animAsp(q))) > .001).length, holds = l.length && ['own', 'mid', 'opp'].every((p, i) => { const a = winOf({ up, part: p }), b = winFor(q, i, r); return b[0] <= a[0] + .001 && b[1] <= a[1] + .001 && b[2] >= a[2] - .001 && b[3] >= a[3] - .001; }); out.push([bad, holds, step < .05, up ? l[0][1] - l[l.length - 1][1] : l[l.length - 1][0] - l[0][0]]); } return out; });
  cam.forEach((c, i) => assert(c[0] === 0 && c[1] && c[2], i + ' ' + c)); assert(cam[0][3] > .3 && cam[2][3] > .3 && cam[3][3] > .1, JSON.stringify(cam)); ok('beeld schuift vloeiend mee, in elke maat zonder uitrekken');
  assert.deepEqual(await ev(() => { const d = { frames: [{}], part: 'own' }, w = winFor(d, 0), o = winOf(d); return w.every((v, i) => Math.abs(v - o[i]) < 1e-9); }), true);
  await page.click('#dUndo').catch(() => {}); await page.click('#fPlay'); await wait(1900); await shot('velddeel-loopt-mee'); await page.waitForFunction(() => !DR.surf.field.play, null, { timeout: 9000 });

  // filmpje op 880 x 1080 en een eigen maat
  const film = async (n, act) => { await page.click('#fFilm'); await wait(150); if (n === 'a') await shot('maat-kiezen'); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), act()]); const f = `/tmp/steps-${n}.mp4`; await dl.saveAs(f); return [dl.suggestedFilename(), execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim(), f]; };
  const a = await film('a', () => page.click('[data-size="0"]')); assert(/^Opbouw rechts 880x1080\./.test(a[0])); assert.equal(a[1], '880,1080');
  const b = await film('b', async () => { await page.fill('#szW', '1201'); await page.fill('#szH', '700'); await page.click('#szOk'); }); assert.equal(b[1], await ev(() => even(1201) + ',700')); ok('filmpje in 880 × 1080 en in een eigen maat');
  if (shots) for (const [n, f] of [['a', a[2]], ['b', b[2]]]) for (const t of [.4, 2, 3.2]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-ss', String(t), '-frames:v', '1', path.join(shots, `maat-${n}-${t}.png`)]);

  // op beide achterlijnen een doel, liggend en staand
  const goals = await ev(() => [false, true].map(up => { const c = document.createElement('canvas'), q = asp({ up }); c.width = 1200; c.height = Math.round(1200 / q); const g = c.getContext('2d'); paintBoard(g, 0, 0, 1200, { pl: [], col: [], up }); return [[0, 32], [105, 36], [0, 28], [105, 40]].map(([x, y]) => { const n = toBoard(x, y, up), d = g.getImageData(Math.floor(n[0] * c.width), Math.floor(n[1] * c.height), 1, 1).data; return d[0] > 245; }); }));
  assert.deepEqual(goals, [[true, true, false, false], [true, true, false, false]]); ok('doel op beide achterlijnen, liggend en staand');
  if (shots) for (const up of [false, true]) { const u = await ev(up => { const c = document.createElement('canvas'), a = Object.values(S.anims)[0]; c.width = 880; c.height = 1080; paintAnim(c.getContext('2d'), 0, 0, 880, { ...a, up, frames: [{ pl: a.frames[0].pl, strokes: [], part: 'own' }] }, 0, { ratio: 880 / 1080 }); return c.toDataURL().split(',')[1]; }, up); fs.writeFileSync(path.join(shots, 'doel-' + (up ? 'staand' : 'liggend') + '.png'), Buffer.from(u, 'base64')); }

  // los doel: neerzetten, slepen, draaien, klein maken, bij elke stap hetzelfde, ongedaan en omdraaien
  const goal = () => ev(() => (DR.surf.field.doc.goals || []).map(q => q.slice())), blank = () => page.click('#field .fbox', { position: { x: 4, y: 4 } }), knob = () => ev(() => { const F = DR.surf.field, R = videoRect(DR.surf), b = DR.surf.box.getBoundingClientRect(), p = toPx(toBoard(...goalKnob(F.doc.goals[F.goal], R.u / (PW + 2 * MG)), F.doc.up), R); return [b.left + p[0], b.top + p[1]]; });
  await page.click('[data-f="1"]'); await blank(); await page.click('#gAdd'); await wait(100); let [q] = await goal(); assert.equal(q[2], 180);
  const y0 = q[1] + 3; await drag(await onField([q[0] + 1, y0]), await onField([61, 58])); [q] = await goal(); assert(Math.abs(q[0] - 60) < .8 && Math.abs(q[1] - 55) < .8, 'doel ' + q); await shot('los-doel');
  await drag(await knob(), await onField([60, 40])); [q] = await goal(); assert.equal(q[2], 270); await page.click('[data-gs="1"]'); assert.equal((await goal())[0][3], 1); await page.click('#gTurn'); assert.equal((await goal())[0][2], 315); await page.click('#dUndo'); assert.equal((await goal())[0][2], 270); await wait(100); await shot('los-doel-klein');
  await blank(); await page.click('#gAdd'); assert.equal((await goal()).length, 2); await page.click('#gRm'); assert.equal((await goal()).length, 1); await page.click('[data-f="0"]'); await wait(100);
  const spot = [q[0], q[1]]; await drag(await onField(spot), await onField([spot[0] - 20, spot[1] + 3])); [q] = await goal(); assert(Math.abs(q[0] - spot[0] + 20) < .8 && q[3] === 1); await ev(() => change(() => flipField(DR.surf.field.doc))); assert.deepEqual((await goal())[0].map(Math.round), [105 - q[0], 68 - q[1], 90, 1].map(Math.round)); await page.click('#dUndo');
  await look(); await page.click('[data-up="1"]'); await page.click('#lkOk'); await drag(await onField(q), await onField([30, 20])); [q] = await goal(); assert(Math.abs(q[0] - 30) < .8 && Math.abs(q[1] - 20) < .8); await wait(100); await shot('los-doel-staand'); await look(); await page.click('[data-up=""]'); await page.click('#lkOk');
  assert.equal(await ev(() => copyDoc(DR.surf.field.doc).goals.length), 1); await page.click('#fPlay'); await wait(500); await shot('los-doel-speelt'); await page.click('#fPlay'); ok('los doel: slepen, draaien, groot en klein, bij alle stappen');

  // pijl: overal even dik en dezelfde kleur, ook terwijl hij zich tekent
  const arrow = await ev(() => { const at = cut => { const c = document.createElement('canvas'); c.width = 1000; c.height = 300; const g = c.getContext('2d'), R = { x: 0, y: 0, w: 1000, h: 300, u: 900, g }; g.fillStyle = '#FFD60A'; paintArrow(g, { tool: 'arrow', color: '#FFD60A', w: 2, pts: [[.1, .5], [.9, .5]], cut }, R, 12); const col = x => { const d = g.getImageData(x, 0, 1, 300).data; let n = 0, m = 0; for (let y = 0; y < 300; y++) { n += d[y * 4 + 3] > 128; m = Math.max(m, d[y * 4 + 3]); } return [n, m]; }; let head = 0; for (let x = 0; x < 1000; x++) head = Math.max(head, col(x)[0]); return { a: col(108), m: col(300), head }; }; return [at(), at(.6), at(.03)]; });
  assert.deepEqual(arrow[0].a, arrow[0].m); assert.equal(arrow[0].a[1], 255); assert.equal(arrow[0].head, arrow[1].head); assert(Math.abs(arrow[0].head - arrow[2].head) <= 2, JSON.stringify(arrow)); ok('pijl is van begin tot eind gelijk');
  await page.click('#fOk'); await page.reload(); await page.waitForSelector('#toAnims'); assert.deepEqual(await ev(() => { const d = Object.values(S.anims)[0]; return d.frames.map((_, i) => partAt(d, i)); }), ['own', 'mid', 'opp']); assert.equal(await ev(() => Object.values(S.anims)[0].goals.length), 1); ok('blijft bewaard na herstart');
  assert.deepEqual(errors, []); console.log('Alles goed'); await browser.close(); srv.close();
})().catch(e => { console.error('MISLUKT', e); process.exit(1); });
