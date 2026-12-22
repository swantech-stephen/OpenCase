// Server only: the cloud copy's page images, kept apart from the case (#1340).
//
// Page images are nearly all of a large case. Saved inside the case they were sent again on every save, kept again
// in every earlier cloud copy, and a case with a few thousand scans was too large to save at all. The browser
// already keeps each image once under a name made from its contents (case-image-store.js, #70); this does the same
// for the cloud copy:
//
//   - the page asks which of the case's images the server lacks, and sends only those;
//   - the saved case holds a reference in place of each image, and the save is refused if one is missing;
//   - each saved copy lists the images it refers to (image_refs), so an image is deleted once no kept copy uses it.
//
// A cloud copy saved the old way (images inside) still loads, and is saved the new way next time.
// Plain CommonJS, mounted by server.js; not imported in modules/index.js.
const express = require('express');
const CaseImageStore = require('./case-image-store');
const CaseHash = require('./case-hash');

const PREFIX = CaseImageStore.REF_PREFIX;
const isRef = (v) => typeof v === 'string' && v.startsWith(PREFIX) && v.length <= 120 && /^[\w:.-]+$/.test(v);
// One answer of images is at most about this much text; the page asks again for the rest
const ANSWER_BYTES = 24 * 1024 * 1024;
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

function create({ db, dbRun: run, dbGet: getRow, dbAll: allRows, seal, open, maxMb = 4000, graceHours = 24 }) {
  // The table is made in the background; nothing reads or writes it until it is there
  let tableMade;
  const ready = new Promise(resolve => { tableMade = resolve; });
  const dbRun = (...a) => ready.then(() => run(...a));
  const dbGet = (...a) => ready.then(() => getRow(...a));
  const dbAll = (...a) => ready.then(() => allRows(...a));
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS case_images (
      owner_id INTEGER NOT NULL,
      ref TEXT NOT NULL,
      data TEXT NOT NULL,
      size INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (owner_id, ref)
    )`);
    // The images each saved copy refers to, as a JSON list; null for a copy saved with its images inside
    db.run(`ALTER TABLE cases ADD COLUMN image_refs TEXT`, () => {});
    db.run(`ALTER TABLE case_versions ADD COLUMN image_refs TEXT`, () => tableMade());
  });

  /** Which of these references the case has no image for */
  async function missing(ownerId, refs) {
    const want = [...new Set((refs || []).filter(isRef))];
    const have = new Set();
    for (const part of chunks(want, 400)) {
      const rows = await dbAll(`SELECT ref FROM case_images WHERE owner_id = ? AND ref IN (${part.map(() => '?').join(',')})`, [ownerId, ...part]);
      rows.forEach(r => have.add(r.ref));
    }
    return want.filter(r => !have.has(r));
  }

  /** How much the case's images come to, in characters of text */
  async function total(ownerId) {
    const row = await dbGet(`SELECT COALESCE(SUM(size), 0) AS n FROM case_images WHERE owner_id = ?`, [ownerId]);
    return Number(row && row.n) || 0;
  }

  /**
   * Keeps images. Each must be named for its own contents, so one image can't be put under another's name.
   * Returns { saved, refused: [ref], full } (full: the case's images reached the limit).
   */
  async function put(ownerId, images) {
    const out = { saved: 0, refused: [], full: false };
    const entries = Object.entries(images && typeof images === 'object' ? images : {});
    let used = await total(ownerId);
    for (const [ref, data] of entries) {
      if (!isRef(ref) || typeof data !== 'string' || !data.startsWith('data:') || ref !== PREFIX + CaseHash.contentId(data)) { out.refused.push(String(ref).slice(0, 120)); continue; }
      if (used + data.length > maxMb * 1024 * 1024) { out.full = true; break; }
      const had = await dbGet(`SELECT 1 AS x FROM case_images WHERE owner_id = ? AND ref = ?`, [ownerId, ref]);
      if (had) continue;
      await dbRun(`INSERT OR IGNORE INTO case_images (owner_id, ref, data, size) VALUES (?, ?, ?, ?)`, [ownerId, ref, seal(ownerId, data), data.length]);
      used += data.length;
      out.saved += 1;
    }
    return out;
  }

  /** The images for these references, up to one answer's worth: { images: { ref: dataUrl }, more: [ref] } */
  async function get(ownerId, refs) {
    const want = [...new Set((refs || []).filter(isRef))];
    const images = {};
    let bytes = 0;
    let i = 0;
    for (; i < want.length; i++) {
      const row = await dbGet(`SELECT data FROM case_images WHERE owner_id = ? AND ref = ?`, [ownerId, want[i]]);
      if (!row) continue;
      const data = open(ownerId, row.data);
      if (bytes && bytes + data.length > ANSWER_BYTES) break;
      images[want[i]] = data;
      bytes += data.length;
    }
    return { images, more: want.slice(i) };
  }

  /** Puts a saved case's images back in place (for the parts of the server that show pages). Returns the case. */
  async function join(ownerId, caseData) {
    const refs = CaseImageStore.refsIn(caseData);
    if (!refs.length) return caseData;
    const found = new Map();
    for (const part of chunks(refs, 200)) {
      const rows = await dbAll(`SELECT ref, data FROM case_images WHERE owner_id = ? AND ref IN (${part.map(() => '?').join(',')})`, [ownerId, ...part]);
      rows.forEach(r => found.set(r.ref, open(ownerId, r.data)));
    }
    CaseImageStore.join(caseData, ref => found.get(ref));
    return caseData;
  }

  /** Takes the references out, for the parts of the server that only read the case's words and dates */
  function drop(caseData) {
    CaseImageStore.join(caseData, () => undefined);
    return caseData;
  }

  /**
   * Deletes the images no kept copy of the case refers to. Images newer than the grace period stay: they may
   * belong to a save that is still on its way.
   */
  async function collect(ownerId) {
    const old = await dbAll(`SELECT ref FROM case_images WHERE owner_id = ? AND created_at <= datetime('now', ?)`, [ownerId, `-${Math.max(0, Number(graceHours) || 0)} hours`]);
    if (!old.length) return 0;
    const used = new Set();
    const rows = [
      ...await dbAll(`SELECT image_refs FROM cases WHERE user_id = ?`, [ownerId]),
      ...await dbAll(`SELECT image_refs FROM case_versions WHERE user_id = ?`, [ownerId])
    ];
    for (const r of rows) {
      if (!r.image_refs) continue;
      try { JSON.parse(r.image_refs).forEach(ref => used.add(ref)); } catch { return 0; }   // unreadable: delete nothing
    }
    const unused = old.map(r => r.ref).filter(ref => !used.has(ref));
    for (const part of chunks(unused, 400)) await dbRun(`DELETE FROM case_images WHERE owner_id = ? AND ref IN (${part.map(() => '?').join(',')})`, [ownerId, ...part]);
    return unused.length;
  }

  const remove = (ownerId) => dbRun(`DELETE FROM case_images WHERE owner_id = ?`, [ownerId]);

  return { missing, put, get, join, drop, collect, remove, total, refsOf: (caseData) => CaseImageStore.refsIn(caseData) };
}

function mount(app, { store, requireAuth, caseTarget, canSave, sharedOwner, maxMb }) {
  const tooLarge = (limit) => (req, res, next) => express.json({ limit })(req, res, (err) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) return res.status(413).json({ error: 'That is more page images than one request takes. Send fewer at a time.' });
    next(err);
  });
  const refsJson = tooLarge('8mb');
  const imagesJson = tooLarge('64mb');
  const list = (body) => (Array.isArray(body && body.refs) ? body.refs.slice(0, 100000) : []);
  const fail = (res, what) => (err) => { console.error(`Case images (${what}):`, err && err.message); res.status(500).json({ error: `Failed to ${what} the page images` }); };

  // Which of the case's images the server doesn't hold yet
  app.post('/api/case/images/missing', requireAuth, caseTarget, refsJson, (req, res) => {
    store.missing(req.caseOwnerId, list(req.body)).then(missing => res.json({ missing })).catch(fail(res, 'check'));
  });

  // Keep these images (anyone who may save the case)
  app.post('/api/case/images', requireAuth, caseTarget, imagesJson, (req, res) => {
    if (!canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not save changes to it.' });
    store.put(req.caseOwnerId, req.body && req.body.images).then(out => {
      if (out.full) return res.status(413).json({ error: `This case's page images have reached the ${maxMb} MB the server keeps for one case.`, limitMb: maxMb, saved: out.saved });
      res.json(out);
    }).catch(fail(res, 'keep'));
  });

  // The images themselves, an answer's worth at a time
  app.post('/api/case/images/get', requireAuth, caseTarget, refsJson, (req, res) => {
    store.get(req.caseOwnerId, list(req.body)).then(out => res.json(out)).catch(fail(res, 'load'));
  });

  // The same for a case opened through its read-only share link
  app.post('/api/shared/:token/images', refsJson, async (req, res) => {
    try {
      const ownerId = await sharedOwner(req.params.token);
      if (ownerId == null) return res.status(404).json({ error: 'Shared case not found or link has expired' });
      res.json(await store.get(ownerId, list(req.body)));
    } catch (err) { fail(res, 'load')(err); }
  });
}

module.exports = { create, mount, isRef };
