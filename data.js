/* Proovly standalone data layer.
 *
 * Two modes, one API:
 *  - cloud: Supabase PostgREST + Storage, using the publishable key.
 *  - local: IndexedDB on this device (used automatically until the cloud
 *    schema answers, and clearly badged in the UI).
 *
 * Captures ALWAYS land in the local store + sync queue first, in both
 * modes, so shooting photos offline never loses work: the queue drains
 * to Supabase Storage + media_items when the device is online and the
 * cloud schema is live. This mirrors the artifact's offline capture.
 */
(function () {
  const CFG = window.PROOVLY_CONFIG || {};
  const SB = CFG.SUPABASE_URL || "";
  const SK = CFG.SUPABASE_KEY || "";
  let mode = "local";
  let idb = null;

  const uuid = () =>
    (crypto.randomUUID ? crypto.randomUUID() :
      "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0, v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      }));

  /* ---------------- IndexedDB ---------------- */
  function openIDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("proovly", 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore("tables");           // key: table:id -> record
        d.createObjectStore("blobs");            // key: mediaId -> Blob
        d.createObjectStore("queue", { autoIncrement: true });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  function idbTx(store, mode2, fn) {
    return new Promise((res, rej) => {
      const tx = idb.transaction(store, mode2);
      const st = tx.objectStore(store);
      const out = fn(st);
      tx.oncomplete = () => res(out && out._v);
      tx.onerror = () => rej(tx.error);
    });
  }
  function reqP(req) {
    return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  }
  async function lPut(table, rec) {
    return idbTx("tables", "readwrite", st => { st.put(rec, table + ":" + rec.id); });
  }
  async function lGet(table, id) {
    return reqP(idb.transaction("tables").objectStore("tables").get(table + ":" + id));
  }
  async function lAll(table) {
    const all = await reqP(idb.transaction("tables").objectStore("tables").getAll());
    const keys = await reqP(idb.transaction("tables").objectStore("tables").getAllKeys());
    return keys.map((k, i) => [k, all[i]]).filter(([k]) => String(k).startsWith(table + ":")).map(([, v]) => v);
  }
  async function lDel(table, id) {
    return idbTx("tables", "readwrite", st => { st.delete(table + ":" + id); });
  }
  async function blobPut(id, blob) { return idbTx("blobs", "readwrite", st => { st.put(blob, id); }); }
  async function blobGet(id) { return reqP(idb.transaction("blobs").objectStore("blobs").get(id)); }
  async function blobDel(id) { return idbTx("blobs", "readwrite", st => { st.delete(id); }); }
  async function queueAdd(item) { return idbTx("queue", "readwrite", st => { st.add(item); }); }
  async function queueAll() {
    const vals = await reqP(idb.transaction("queue").objectStore("queue").getAll());
    const keys = await reqP(idb.transaction("queue").objectStore("queue").getAllKeys());
    return keys.map((k, i) => ({ qid: k, ...vals[i] }));
  }
  async function queueDel(qid) { return idbTx("queue", "readwrite", st => { st.delete(qid); }); }

  /* ---------------- Supabase REST ---------------- */
  function sbHeaders(extra) {
    return Object.assign({
      apikey: SK,
      Authorization: "Bearer " + SK,
      "Content-Type": "application/json",
    }, extra || {});
  }
  async function sbReq(path, opts) {
    const r = await fetch(SB + path, opts);
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      const e = new Error("Supabase " + r.status + ": " + t.slice(0, 200));
      e.status = r.status;
      throw e;
    }
    return r;
  }
  async function sbList(table, filter) {
    const q = new URLSearchParams();
    q.set("select", "*");
    if (filter) for (const [k, v] of Object.entries(filter)) {
      if (v === null || v === undefined) continue;
      q.set(k, "eq." + v);
    }
    q.set("order", "created_at.asc");
    const r = await sbReq("/rest/v1/" + table + "?" + q.toString(), { headers: sbHeaders() });
    return r.json();
  }
  async function sbInsert(table, rec) {
    const r = await sbReq("/rest/v1/" + table, {
      method: "POST",
      headers: sbHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(rec),
    });
    const j = await r.json();
    return Array.isArray(j) ? j[0] : j;
  }
  async function sbUpdate(table, id, patch) {
    const r = await sbReq("/rest/v1/" + table + "?id=eq." + id, {
      method: "PATCH",
      headers: sbHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(patch),
    });
    const j = await r.json();
    return Array.isArray(j) ? j[0] : j;
  }
  async function sbDelete(table, id) {
    await sbReq("/rest/v1/" + table + "?id=eq." + id, { method: "DELETE", headers: sbHeaders() });
  }
  async function sbUpload(bucket, path, blob, contentType) {
    const r = await fetch(SB + "/storage/v1/object/" + bucket + "/" + path, {
      method: "POST",
      headers: { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": contentType || blob.type || "application/octet-stream", "x-upsert": "true" },
      body: blob,
    });
    if (!r.ok) throw new Error("Storage upload " + r.status + ": " + (await r.text().catch(() => "")).slice(0, 200));
    return path;
  }
  async function sbRemove(bucket, paths) {
    await fetch(SB + "/storage/v1/object/" + bucket, {
      method: "DELETE",
      headers: sbHeaders(),
      body: JSON.stringify({ prefixes: paths }),
    }).catch(() => {});
  }
  const signedCache = new Map();
  async function sbSignedUrl(bucket, path, expiresIn) {
    const key = bucket + "/" + path;
    const hit = signedCache.get(key);
    if (hit && hit.exp > Date.now()) return hit.url;
    const r = await sbReq("/storage/v1/object/sign/" + bucket + "/" + path, {
      method: "POST", headers: sbHeaders(), body: JSON.stringify({ expiresIn: expiresIn || 3600 }),
    });
    const j = await r.json();
    const url = SB + "/storage/v1" + j.signedURL;
    signedCache.set(key, { url, exp: Date.now() + 50 * 60 * 1000 });
    return url;
  }

  /* ---------------- unified table API ---------------- */
  async function list(table, filter) {
    if (mode === "cloud") {
      try { return await sbList(table, filter); }
      catch (e) { console.warn("cloud list failed, reading local mirror", table, e.message); }
    }
    let rows = await lAll(table);
    if (filter) rows = rows.filter(r => Object.entries(filter).every(([k, v]) => v === undefined || v === null || r[k] === v));
    rows.sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
    return rows;
  }
  async function get(table, id) {
    if (mode === "cloud") {
      const rows = await sbList(table, { id });
      if (rows.length) return rows[0];
    }
    return lGet(table, id);
  }
  async function insert(table, rec) {
    rec.id = rec.id || uuid();
    rec.created_at = rec.created_at || new Date().toISOString();
    if (mode === "cloud") {
      const saved = await sbInsert(table, rec);
      await lPut(table, saved || rec);           // local mirror for offline reads
      return saved || rec;
    }
    await lPut(table, rec);
    return rec;
  }
  async function update(table, id, patch) {
    if (mode === "cloud") {
      const saved = await sbUpdate(table, id, patch);
      if (saved) await lPut(table, saved);
      return saved;
    }
    const cur = await lGet(table, id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    await lPut(table, next);
    return next;
  }
  async function remove(table, id) {
    if (mode === "cloud") { try { await sbDelete(table, id); } catch (e) { /* still drop local */ } }
    await lDel(table, id);
  }
  async function removeWhere(table, filter) {
    const rows = await list(table, filter);
    for (const r of rows) await remove(table, r.id);
    return rows.length;
  }

  /* ---------------- media pipeline (offline-first) ---------------- */
  async function captureMedia({ projectId, companyId, memberId, blob, kind, tag, caption, lat, lng, capturedAt, annotatedOf }) {
    const id = uuid();
    const ext = kind === "video" ? "mp4" : (blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg");
    const rec = {
      id, company_id: companyId, project_id: projectId, member_id: memberId || null,
      kind: kind || "photo", storage_path: "local:" + id, tag: tag || "", caption: caption || "",
      lat: lat ?? null, lng: lng ?? null, captured_at: capturedAt || new Date().toISOString(),
      size_bytes: blob.size || 0, annotated_of: annotatedOf || null, created_at: new Date().toISOString(),
      _pending: true,
    };
    await blobPut(id, blob);
    await lPut("media_items", rec);
    await queueAdd({ type: "media", mediaId: id, ext });
    drainQueue();
    return rec;
  }
  async function mediaURL(item) {
    if (!item) return "";
    if (mode === "cloud" && item.storage_path && !item.storage_path.startsWith("local:")) {
      try { return await sbSignedUrl("media", item.storage_path); } catch (e) { /* fall through to local blob */ }
    }
    const blob = await blobGet(item.id);
    if (blob) return URL.createObjectURL(blob);
    return "";
  }
  async function putFile(bucket, companyId, projectId, name, blob) {
    // documents / exports: cloud -> storage path; local -> blob store with a doc: key
    const id = uuid();
    const safe = name.replace(/[^\w.\-]+/g, "_");
    if (mode === "cloud") {
      const path = companyId + "/" + projectId + "/" + id + "-" + safe;
      await sbUpload(bucket, path, blob);
      return { path, blobId: null };
    }
    await blobPut("file:" + id, blob);
    return { path: "local:file:" + id, blobId: "file:" + id };
  }
  async function fileURL(path) {
    if (!path) return "";
    if (mode === "cloud" && !path.startsWith("local:")) {
      const bucket = path.includes("/docs/") ? "documents" : "documents";
      try { return await sbSignedUrl(bucket, path); } catch (e) { return ""; }
    }
    const id = path.replace("local:", "");
    const blob = await blobGet(id);
    return blob ? URL.createObjectURL(blob) : "";
  }
  async function deleteMedia(item) {
    if (mode === "cloud" && item.storage_path && !item.storage_path.startsWith("local:")) {
      await sbRemove("media", [item.storage_path]);
    }
    await blobDel(item.id);
    await remove("media_items", item.id);
  }

  let draining = false;
  async function drainQueue() {
    if (draining || mode !== "cloud" || !navigator.onLine) return;
    draining = true;
    try {
      const items = await queueAll();
      for (const q of items) {
        if (q.type !== "media") { await queueDel(q.qid); continue; }
        const rec = await lGet("media_items", q.mediaId);
        const blob = await blobGet(q.mediaId);
        if (!rec || !blob) { await queueDel(q.qid); continue; }
        try {
          const path = rec.company_id + "/" + rec.project_id + "/" + rec.id + "." + (q.ext || "jpg");
          await sbUpload("media", path, blob);
          const { _pending, ...clean } = rec;
          clean.storage_path = path;
          await sbInsert("media_items", clean);
          await lPut("media_items", clean);
          await queueDel(q.qid);
          window.dispatchEvent(new CustomEvent("proovly-sync"));
        } catch (e) {
          console.warn("sync of media failed, will retry", e.message);
          break; // stop at first failure, keep the rest queued
        }
      }
    } finally {
      draining = false;
      updatePendingBadge();
    }
  }
  async function pendingCount() {
    const q = await queueAll();
    return q.length;
  }
  function updatePendingBadge() {
    pendingCount().then(n => {
      const el = document.getElementById("syncBadge");
      if (el) el.textContent = n > 0 ? String(n) : "";
      const el2 = document.getElementById("syncState");
      if (el2) el2.textContent = mode === "cloud"
        ? (n > 0 ? "Online · " + n + " pending sync" : "Online · synced")
        : "Local mode on this device · cloud pending setup";
    });
  }

  /* ---------------- boot ---------------- */
  async function init() {
    idb = await openIDB();
    if (SB && SK) {
      try {
        const rows = await sbList("companies", null);
        void rows;
        mode = "cloud";
      } catch (e) {
        mode = "local";
        console.info("Proovly: cloud schema not reachable (" + e.message + ") — running in local mode.");
      }
    }
    window.addEventListener("online", drainQueue);
    drainQueue();
    updatePendingBadge();
    return mode;
  }

  window.DB = {
    init, uuid,
    get mode() { return mode; },
    list, get, insert, update, remove, removeWhere,
    captureMedia, mediaURL, deleteMedia, putFile, fileURL,
    drainQueue, pendingCount, updatePendingBadge,
    sbSignedUrl, sbUpload,
  };
})();
