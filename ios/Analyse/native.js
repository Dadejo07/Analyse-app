// Koppelt de bestaande webapp aan de iPad: video-elementen met een "ana-video:"-adres worden door de
// videospeler van Apple afgespeeld, video's blijven op hun eigen plek in Bestanden, en delen gaat via het deelmenu.
// Wordt geladen vóór de webapp (window.__ana) en vult daarna een paar functies aan (__ana.patchApp).
(() => {
  'use strict';
  const PREFIX = 'ana-video:';
  const call = msg => window.webkit.messageHandlers.native.postMessage(msg);
  const send = msg => { Promise.resolve(call(msg)).catch(e => console.error('native', msg.cmd, e)); };
  const files = new Map();   // token -> bestand
  const els = new Map();     // id -> staat van een video-element
  const byEl = new WeakMap();
  let nextId = 1;

  /* ---------- video-elementen ---------- */
  // Tijd: de speler meldt af en toe (tijd, snelheid, klokmoment); daartussen rekenen we door, zodat elke
  // tik op een codeknop de tijd van dat moment krijgt.
  function timeOf(s) {
    if (s.pendingSeek || !s.rate) return s.time;
    return Math.min(s.duration || Infinity, Math.max(0, s.time + (Date.now() - s.at) / 1000 * s.rate));
  }
  const fire = (s, type) => { if (els.get(s.id) === s) s.el.dispatchEvent(new Event(type)); };
  const later = (s, type) => queueMicrotask(() => fire(s, type));

  function release(el) {
    const s = byEl.get(el); if (!s) return;
    byEl.delete(el); els.delete(s.id); send({ cmd: 'release', id: s.id });
  }
  function open(el, url) {
    release(el);
    const s = { id: nextId++, el, url, seq: 0, time: 0, at: 0, rate: 0, want: 1, paused: true,
      pendingSeek: 0, duration: NaN, ready: 0, w: 0, h: 0 };
    byEl.set(el, s); els.set(s.id, s);
    send({ cmd: 'load', id: s.id, token: url.slice(PREFIX.length) });
  }

  const M = HTMLMediaElement.prototype, V = HTMLVideoElement.prototype;
  function prop(proto, name, get, set) {
    const o = Object.getOwnPropertyDescriptor(proto, name);
    Object.defineProperty(proto, name, { configurable: true, enumerable: true,
      get() { const s = byEl.get(this); return s ? get(s) : o.get.call(this); },
      set: o.set && function (v) { const s = byEl.get(this); if (s && set) set(s, v); else if (!s) o.set.call(this, v); } });
  }
  prop(M, 'currentTime', timeOf, (s, t) => {
    t = Math.max(0, Math.min(+t || 0, s.duration || Infinity));
    s.time = t; s.pendingSeek = ++s.seq;
    send({ cmd: 'seek', id: s.id, seq: s.seq, t });
  });
  prop(M, 'duration', s => s.duration);
  prop(M, 'paused', s => s.paused);
  prop(M, 'seeking', s => !!s.pendingSeek);
  prop(M, 'readyState', s => s.ready);
  prop(M, 'currentSrc', s => s.url);
  prop(V, 'videoWidth', s => s.w);
  prop(V, 'videoHeight', s => s.h);
  // Wisselt de snelheid twee keer binnen ongeveer 50 ms (heel kort op 2x drukken), dan blijft de speler van Apple soms een oude
  // tijd melden. Tijdens het afspelen zit er daarom minstens 150 ms tussen; de laatste wens telt.
  const RATE_GAP = 150;
  prop(M, 'playbackRate', s => s.want, function setRate(s, r) {
    clearTimeout(s.rateTimer);
    if (r === s.want || els.get(s.id) !== s) return;
    const wait = s.paused ? 0 : RATE_GAP - (Date.now() - (s.rateAt || 0));
    if (wait > 0) { s.rateTimer = setTimeout(() => setRate(s, r), wait); return; }
    s.rateAt = Date.now();
    s.time = timeOf(s); s.at = Date.now(); s.want = r; if (s.rate) s.rate = r;
    send({ cmd: 'rate', id: s.id, seq: ++s.seq, rate: r }); later(s, 'ratechange');
  });
  const src = Object.getOwnPropertyDescriptor(M, 'src');
  Object.defineProperty(M, 'src', { configurable: true, enumerable: true,
    get() { const s = byEl.get(this); return s ? s.url : src.get.call(this); },
    set(v) { v = String(v); if (v.startsWith(PREFIX)) open(this, v); else { release(this); src.set.call(this, v); } } });
  const wrap = (name, fn) => { const o = M[name]; M[name] = function (...a) { const s = byEl.get(this); return s ? fn(s) : o.apply(this, a); }; };
  wrap('play', s => {
    if (s.paused) { s.paused = false; send({ cmd: 'play', id: s.id, seq: ++s.seq, rate: s.want }); later(s, 'play'); }
    return Promise.resolve();
  });
  wrap('pause', s => {
    if (s.paused) return;
    s.time = timeOf(s); s.rate = 0; s.paused = true; send({ cmd: 'pause', id: s.id, seq: ++s.seq }); later(s, 'pause');
  });
  wrap('load', () => {});
  const ra = Element.prototype.removeAttribute;
  V.removeAttribute = function (n) { if (n === 'src') release(this); return ra.call(this, n); };

  /* ---------- meldingen van de speler ---------- */
  // standalone playlists van MyVA: de iPad zet de filmpjes in de app, de webapp leest playlist.json
  let importing = null, ready = false;        // importing toont hoe ver het overzetten is
  const bring = cmd => async say => { importing = say; try { return await call({ cmd }) || []; } finally { importing = null; } };
  const incoming = bring('takeIncoming');     // geopend vanuit Bestanden of AirDrop
  // gewone bestanden (tijdlijn, codeblad, playlist, csv): tekst komt als base64 binnen, een video als plek in Bestanden
  const asProject = d => d && { ...d, plist: JSON.parse(d.plist) };
  const asFile = d => d.project ? { name: d.name, project: asProject(d.project) } : d.token ? fileFor(d) : d.error ? { name: d.name, error: d.error } : new File([Uint8Array.from(atob(d.data), c => c.charCodeAt(0))], d.name);
  // een MyVA-project lezen kan even duren: dan komt er een melding in beeld
  async function bringFiles(cmd) {
    let w = null; importing = () => { w = w || waitBox('Project bekijken…'); };
    try { return await call({ cmd }); } finally { importing = null; if (w) w.remove(); }
  }
  async function takeIn() {
    const list = await bringFiles('takeFiles').catch(e => { console.error('openen', e); return null; });
    return list && list.length ? addFiles(list.map(asFile)) : takeSolo(incoming);
  }
  function on(m) {
    if (m.type === 'import') return importing && importing(m.part);
    if (m.type === 'screen') return Beam.linked(m.on);
    if (m.type === 'airplay') {               // de speler bij het coderen of die van de clip
      const own = byEl.get(document.getElementById('vid'));
      if (own && own.id === m.id) { if (codeAir !== m.on) coderAir(m.on); return; }
      const s = byEl.get(document.getElementById('cpVid'));
      if (!s || s.id !== m.id || Beam.air === m.on) return;
      Beam.air = m.on; if (Beam.change) Beam.change(); return;
    }
    if (m.type === 'incoming') return ready && takeIn();
    const s = els.get(m.id); if (!s) return;
    if (m.type === 'loaded') {
      s.duration = m.duration; s.w = m.w; s.h = m.h; s.ready = 4;
      fire(s, 'loadedmetadata'); fire(s, 'canplay');
    } else if (m.type === 'error') {
      console.error('video', m.message); fire(s, 'error');
    } else if (m.type === 'state') {
      if (m.seq < s.seq) return;            // verouderd: er is al een nieuwere opdracht onderweg
      if (s.pendingSeek && m.seeking) return;
      const sought = s.pendingSeek; s.pendingSeek = 0;
      s.time = m.time; s.at = m.at; s.rate = m.rate;
      if (m.paused !== s.paused) { s.paused = m.paused; fire(s, m.paused ? 'pause' : 'play'); }
      if (sought) fire(s, 'seeked');
    }
  }

  /* ---------- plek van het beeld doorgeven ---------- */
  let lastLayout = '';
  const box = r => [r.left, r.top, r.width, r.height].map(x => Math.round(x * 100) / 100);
  function layout() {
    const out = { cmd: 'layout', video: null };
    // de clipspeler gaat voor het beeld van de codeerweergave
    const el = document.getElementById('cpVid') || document.getElementById('vid'), s = byEl.get(el), r = s && el.getBoundingClientRect();
    if (r && r.width && r.height) out.video = { id: s.id, clip: box(el.parentNode.getBoundingClientRect()), rect: box(r) };
    const key = JSON.stringify(out);
    if (key !== lastLayout) { lastLayout = key; send(out); }
    requestAnimationFrame(layout);
  }

  /* ---------- video kiezen ---------- */
  function fileFor(d) {
    const f = { name: d.name, size: d.size, type: 'video/mp4', token: d.token, copy: !!d.copy }; files.set(d.token, f); return f;
  }
  const click = HTMLElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.id !== 'fileVideo') return click.call(this);
    call({ cmd: 'pickVideo' }).then(d => {
      if (!d) return;
      Object.defineProperty(this, 'files', { configurable: true, value: [fileFor(d)] });
      this.dispatchEvent(new Event('change'));
    }).catch(e => { if (typeof toast === 'function') toast('Video openen is niet gelukt: ' + (e.message || e)); });
  };
  const cou = URL.createObjectURL, rou = URL.revokeObjectURL;
  URL.createObjectURL = o => o && o.token && files.has(o.token) ? PREFIX + o.token : cou.call(URL, o);
  URL.revokeObjectURL = u => { if (!String(u).startsWith(PREFIX)) rou.call(URL, u); };

  /* ---------- delen ---------- */
  const b64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async d => {
    const list = []; for (const f of d.files || []) list.push({ name: f.name, data: await b64(f) });
    if (!await call({ cmd: 'share', files: list })) throw new DOMException('Geannuleerd', 'AbortError');
  } });

  /* ---------- aanvullingen op de webapp ---------- */
  function patchApp() {
    // "bewaren" is hier onthouden waar de video staat, zonder kopie
    VStore.put = async (id, file) => { if (!await call({ cmd: 'bind', key: id, token: file.token })) throw new Error('de plek van de video kon niet worden onthouden'); };
    VStore.get = async id => { if (id.startsWith('sa~')) return await call({ cmd: 'hasFile', key: id }) ? fileFor({ token: id, name: id.split('~').pop(), size: 0 }) : null; const d = await call({ cmd: 'resolve', key: id }).catch(() => null); return d ? fileFor(d) : null; };
    VStore.del = async id => { await call({ cmd: 'unbind', key: id }); };
    // automatische back-up: de iPad onthoudt de map en schrijft het bestand
    Auto.io = {
      state: () => call({ cmd: 'backupState' }), pick: () => call({ cmd: 'pickBackup' }),
      write: (name, text) => call({ cmd: 'backup', name, text }), clear: () => call({ cmd: 'clearBackup' })
    };
    window.keepAwake = on => send({ cmd: 'awake', on });
    // presenteren: de video gaat door de speler van Apple naar het grote scherm, de rest als bericht
    let film = false;
    Beam.open = () => send({ cmd: 'screen', on: true });
    Beam.close = () => send({ cmd: 'screen', on: false });
    window.airplay = (on, r) => send({ cmd: 'airplay', on, rect: r ? [r.left, r.top, r.width, r.height] : null });
    Beam.post = msg => {
      const s = byEl.get(document.getElementById('cpVid')), out = { cmd: 'beam', msg: JSON.stringify(msg) };
      if (msg.k === 'clip') { film = !!msg.film; out.size = [msg.vw, msg.vh]; } else out.zoom = msg.zoom;
      if (s && !film) out.id = s.id;
      send(out);
    };
    window.pickSolo = bring('pickPlaylist');
    // een heel MyVA-project: de iPad leest de map, de webapp zet alles op één klok. Bij het koppelen zet de iPad de stukken video
    // van een camerahoek op hun plek; van de hoek waar je mee begint gaat de video meteen open.
    window.projectIO = {
      pick: async say => { importing = say; try { return asProject(await call({ cmd: 'pickProject' })); } finally { importing = null; } },
      save: async (project, say) => { importing = say; try { return await call({ cmd: 'saveProject', project }); } finally { importing = null; } },
      bind: async (key, token, parts, now) => { const d = await call({ cmd: 'bindParts', key, project: token, parts, now: !!now }); return d && d.token ? fileFor(d) : d; }
    };
    // een bijlage openen in de voorvertoning van de iPad
    window.previewFile = async f => call({ cmd: 'preview', name: f.name, data: await b64(f) });
    window.pickMany = async () => (await bringFiles('pickFiles') || []).map(asFile);
    window.dropSoloFiles = pl => call({ cmd: 'dropPlaylist', key: pl.solo });
    window.appReady = () => { ready = true; takeIn(); };
    window.storeVideo = async (m, file) => {
      if (m.stored) return;
      try { await VStore.put(m.id, file); m.stored = true; m.storedSize = file.size; m.copy = !!file.copy; m.storeFailed = false; }
      catch (e) { m.storeFailed = true; toast(e.message); }
      m.storing = false; await saveMatch(m); refreshStoreInfo();
    };
    window.storeInfoHtml = m => m.stored
      ? m.proj ? `De app onthoudt waar het MyVA-project in Bestanden staat (geen kopie). <button class="small danger" id="vDel">Vergeten</button>` : m.copy ? `Van deze video staat een kopie in de app (${gb(m.storedSize || 0)}). <button class="small danger" id="vDel">Uit app verwijderen</button>` : `De app onthoudt waar de video in Bestanden staat (${gb(m.storedSize || 0)}, geen kopie). <button class="small danger" id="vDel">Vergeten</button>`
      : `De app weet nog niet waar de video staat. <button class="small" id="vKeep">${m.proj ? 'Project' : 'Video'} kiezen</button>`;
    window.grabFrame = async v => {
      const s = byEl.get(v), img = new Image();
      img.src = 'data:image/jpeg;base64,' + await call({ cmd: 'frame', id: s.id, t: timeOf(s) });
      await img.decode(); return img;
    };
    // beelden om een speler te volgen: op een lagere grootte, zonder de speler zelf te verspringen
    window.frameAt = async (v, t, w) => {
      const s = byEl.get(v), img = new Image();
      img.src = 'data:image/jpeg;base64,' + await call({ cmd: 'frame', id: s.id, t, w });
      await img.decode(); return img;
    };
    // een clip, map of playlist als één mp4: de iPad schrijft het bestand, de webapp tekent wat eroverheen komt
    const pic = (c, type, q) => { const u = c.toDataURL(type, q); return u.slice(u.indexOf(',') + 1); };
    window.nativeFilm = {
      ok: () => true,
      start: o => call({ cmd: 'filmStart', name: o.name, w: o.w, h: o.h, rate: Math.round(o.rate) }),
      video: (v, from, to, over) => {
        const overlays = [];
        if (over) for (let t = from; t < to - 0.001; t += 0.08) { const c = over(t + 0.04); overlays.push(c ? { t, png: pic(c, 'image/png') } : { t }); }
        return call({ cmd: 'filmVideo', token: byEl.get(v).url.slice(PREFIX.length), from, to, overlays });
      },
      still: (c, dur) => call({ cmd: 'filmStill', jpg: pic(c, 'image/jpeg', 0.92), dur }),
      end: () => call({ cmd: 'filmEnd' }),
      cancel: () => call({ cmd: 'filmStop' })
    };
    const st = document.createElement('style');
    st.textContent = 'html,body,#coder,#vwrap,.playerbg,.modal.player,.player .stage{background:transparent!important}#app{background:var(--bg)}';
    document.head.appendChild(st);
    requestAnimationFrame(layout);
  }

  window.__ana = { on, patchApp, els };
})();
