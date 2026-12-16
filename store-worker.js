// Kopieert een video in stukjes naar de opslag van de app (OPFS), zodat het geheugen niet volloopt.
self.onmessage = async e => {
  const { id, file } = e.data;
  let ah = null;
  try {
    const root = await navigator.storage.getDirectory();
    const fh = await root.getFileHandle('v-' + id, { create: true });
    ah = await fh.createSyncAccessHandle();
    await ah.truncate(0);
    const CHUNK = 8 * 1024 * 1024;
    let off = 0, last = 0;
    while (off < file.size) {
      const buf = new Uint8Array(await file.slice(off, off + CHUNK).arrayBuffer());
      let w = 0;
      while (w < buf.length) { const n = await ah.write(buf.subarray(w), { at: off + w }); if (!n) throw new Error('schrijven mislukt'); w += n; }
      off += buf.length;
      const p = off / file.size; if (p - last > 0.002 || off >= file.size) { last = p; self.postMessage({ p }); }
    }
    await ah.flush(); await ah.close(); ah = null;
    self.postMessage({ done: true });
  } catch (err) {
    try { if (ah) await ah.close(); } catch (_) {}
    self.postMessage({ error: String((err && err.message) || err) });
  }
};
