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
      pendingSeek: 0, duration: NaN, ready: 0, w: 0, h: 0, frame: null };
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
    s.time = t; s.pendingSeek = ++s.seq; s.frame = null;
    send({ cmd: 'seek', id: s.id, seq: s.seq, t });
  });
  prop(M, 'duration', s => s.duration);
  prop(M, 'paused', s => s.paused);
  prop(M, 'seeking', s => !!s.pendingSeek);
  prop(M, 'readyState', s => s.ready);
  prop(M, 'currentSrc', s => s.url);
  prop(V, 'videoWidth', s => s.w);
  prop(V, 'videoHeight', s => s.h);
  prop(M, 'playbackRate', s => s.want, (s, r) => {
    if (r === s.want) return;
    s.time = timeOf(s); s.at = Date.now(); s.want = r; if (s.rate) s.rate = r;
    send({ cmd: 'rate', id: s.id, seq: ++s.seq, rate: r }); later(s, 'ratechange');
  });
  const src = Object.getOwnPropertyDescriptor(M, 'src');
  Object.defineProperty(M, 'src', { configurable: true, enumerable: true,
    get() { const s = byEl.get(this); return s ? s.url : src.get.call(this); },
    set(v) { v = String(v); if (v.startsWith(PREFIX)) open(this, v); else { release(this); src.set.call(this, v); } } });
  const wrap = (name, fn) => { const o = M[name]; M[name] = function (...a) { const s = byEl.get(this); return s ? fn(s) : o.apply(this, a); }; };
  wrap('play', s => {
    if (s.paused) { s.paused = false; s.frame = null; send({ cmd: 'play', id: s.id, seq: ++s.seq, rate: s.want }); later(s, 'play'); }
    return Promise.resolve();
  });
  wrap('pause', s => {
    if (s.paused) return;
    s.time = timeOf(s); s.rate = 0; s.paused = true; send({ cmd: 'pause', id: s.id, seq: ++s.seq }); later(s, 'pause');
  });
  wrap('load', () => {});
  const ra = Element.prototype.removeAttribute;
  V.removeAttribute = function (n) { if (n === 'src') release(this); return ra.call(this, n); };

  // beeld voor "Bewaar als foto"
  const di = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (img, ...a) {
    const s = byEl.get(img); if (!s) return di.call(this, img, ...a);
    if (!s.frame) throw new Error('nog geen beeld');
    return di.call(this, s.frame, ...a);
  };

  /* ---------- meldingen van de speler ---------- */
  function on(m) {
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
    const out = { cmd: 'layout', under: null, over: null };
    const modals = document.querySelectorAll('.modalbg');
    for (const s of els.values()) {
      if (!s.el.isConnected) continue;
      const r = s.el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (s.el.id === 'vid') out.under = { id: s.id, clip: box(s.el.parentNode.getBoundingClientRect()), rect: box(r) };
      // de clipspeler ligt bovenop; verberg hem als er een venster overheen komt
      else if (modals.length && modals[modals.length - 1].contains(s.el)) out.over = { id: s.id, clip: box(r), rect: box(r) };
    }
    const key = JSON.stringify(out);
    if (key !== lastLayout) { lastLayout = key; send(out); }
    requestAnimationFrame(layout);
  }

  /* ---------- video kiezen ---------- */
  function fileFor(d) {
    const f = { name: d.name, size: d.size, type: 'video/mp4', token: d.token }; files.set(d.token, f); return f;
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
    VStore.get = async id => { const d = await call({ cmd: 'resolve', key: id }).catch(() => null); return d ? fileFor(d) : null; };
    VStore.del = async id => { await call({ cmd: 'unbind', key: id }); };
    window.storeVideo = async (m, file) => {
      if (m.stored) return;
      try { await VStore.put(m.id, file); m.stored = true; m.storedSize = file.size; m.storeFailed = false; }
      catch (e) { m.storeFailed = true; toast(e.message); }
      m.storing = false; await saveMatch(m); refreshStoreInfo();
    };
    window.storeInfoHtml = m => m.stored
      ? `De app onthoudt waar de video in Bestanden staat (${gb(m.storedSize || 0)}, geen kopie). <button class="small danger" id="vDel">Vergeten</button>`
      : `De app weet nog niet waar de video staat. <button class="small" id="vKeep">Video kiezen</button>`;
    const save = window.saveDrawingImage;
    $('#dSave').onclick = async () => {
      const s = byEl.get(vid); if (!s) return;
      try {
        const img = new Image(); img.src = 'data:image/jpeg;base64,' + await call({ cmd: 'frame', id: s.id, t: timeOf(s) });
        await img.decode(); s.frame = img;
      } catch (e) { return toast('Het beeld kan niet worden opgeslagen'); }
      return save();
    };
    const st = document.createElement('style');
    st.textContent = 'html,body,#coder,#vwrap{background:transparent!important}#app{background:var(--bg)}';
    document.head.appendChild(st);
    requestAnimationFrame(layout);
  }

  window.__ana = { on, patchApp, els };
})();
