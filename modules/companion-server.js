// Companion apps, the server's side (issue #1134). Server-only CommonJS, mounted by server.js.
//
// Each phone gets its own link (a 40-hex token) for one app and one case; it can be turned off from SuperSuit. What
// the phone sends waits here in an inbox (items and their files, each file with its SHA-256) until the workspace
// collects it for review. Sending is safe to repeat: a file or item the phone sends again (it lost the answer to
// a bad signal) is recognised by its client id and not kept twice.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const CompanionApps = require('./companion-apps');

const L = CompanionApps.LIMITS;

/**
 * d: { express, db, dbRun, dbGet, dbAll, requireAuth, caseTarget, canSave(role), phoneBase(req), phoneCert(), root }
 * phoneCert() gives { httpsPort, fingerprint } when the phone https address is ready, else null.
 */
function mount(app, d) {
  const { express, dbRun, dbGet, dbAll, requireAuth, caseTarget } = d;
  d.db.serialize(() => {
    d.db.run(`CREATE TABLE IF NOT EXISTS companion_links (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, app TEXT NOT NULL, label TEXT, created_at TEXT, last_used TEXT)`);
    d.db.run(`CREATE TABLE IF NOT EXISTS companion_items (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, app TEXT NOT NULL, token TEXT, kind TEXT, title TEXT, text TEXT, at TEXT, meta TEXT, files TEXT, cid TEXT, received_at TEXT)`);
    d.db.run(`CREATE TABLE IF NOT EXISTS companion_files (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, app TEXT NOT NULL, token TEXT, name TEXT, type TEXT, bytes BLOB, sha256 TEXT, cid TEXT, received_at TEXT)`);
    d.db.run(`ALTER TABLE companion_links ADD COLUMN config TEXT`, () => {});   // added for Quick log's buttons; fails harmlessly once it's there
    d.db.run(`ALTER TABLE companion_links ADD COLUMN helper TEXT`, () => {});   // a helper's name (#1141): what their phone sends is marked as theirs
    // Pages sent out to phones (Court day's exhibits, #1138): kept for the case, fetched by any of its links for that app
    d.db.run(`CREATE TABLE IF NOT EXISTS companion_packet (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, app TEXT NOT NULL, type TEXT, bytes BLOB, created_at TEXT)`);
    // An app's shared settings for the case (Quick log's buttons, Court day's packet), so a phone added later gets them
    d.db.run(`CREATE TABLE IF NOT EXISTS companion_config (user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, app TEXT NOT NULL, config TEXT, PRIMARY KEY (user_id, case_key, app))`);
    d.db.run(`CREATE INDEX IF NOT EXISTS companion_packet_case ON companion_packet (user_id, case_key, app)`);
    d.db.run(`CREATE INDEX IF NOT EXISTS companion_items_case ON companion_items (user_id, case_key)`);
    d.db.run(`CREATE INDEX IF NOT EXISTS companion_files_case ON companion_files (user_id, case_key)`);
  });

  // A link past its expiry date (a witness link) works like one turned off
  const expired = row => { try { const e = JSON.parse(row.config || '{}').expires; return !!e && Date.parse(e) < Date.now(); } catch { return false; } };
  const linkOf = async token => {
    const row = CompanionApps.validToken(token) ? await dbGet(`SELECT * FROM companion_links WHERE token = ?`, [String(token)]) : null;
    return row && !expired(row) ? row : null;
  };
  const offMessage = 'This link was turned off or has expired. Ask the person who sent it for a new one.';
  const urlFor = (req, row) => `${d.phoneBase(req).base}${CompanionApps.scope(row.app, row.token)}`;
  const configOf = row => {
    const clean = row.app === 'hub' ? CompanionApps.cleanHub : c => CompanionApps.cleanConfig(row.app, c);
    try { return clean(JSON.parse(row.config || '{}')); } catch { return clean({}); }
  };
  const linkInfo = (req, row) => ({ token: row.token, app: row.app, label: row.label || '', helper: row.helper || '', createdAt: row.created_at, lastUsed: row.last_used, url: urlFor(req, row), config: configOf(row) });
  const baseInfo = req => {
    const b = d.phoneBase(req), secure = /^https:/i.test(b.base), cert = d.phoneCert();
    return { secure, phoneCert: !secure && cert ? cert : null, loopbackOnly: !!b.loopbackOnly, reachable: b.reachable, noNetwork: !!b.noNetwork };
  };

  // ---- The workspace's side (signed in, for the open case) ----
  app.get('/api/companion/apps', requireAuth, caseTarget, async (req, res) => {
    const rows = await dbAll(`SELECT * FROM companion_links WHERE user_id = ? AND case_key = ? ORDER BY created_at`, [req.user.id, req.caseOwnerId]).catch(() => []);
    const tokens = new Set(rows.map(r => r.token));
    const hubs = rows.filter(r => r.app === 'hub').map(r => { const i = linkInfo(req, r); i.config.apps = i.config.apps.filter(a => tokens.has(a.token)); return i; });
    res.json({ apps: CompanionApps.APPS.map(({ id, name, icon, blurb, perLink, noHelper }) => ({ id, name, icon, blurb, ...(perLink ? { perLink: true } : {}), ...(noHelper ? { noHelper: true } : {}) })), links: rows.filter(r => r.app !== 'hub').map(r => ({ ...linkInfo(req, r), ...(expired(r) ? { expired: true } : {}) })), hubs, ...baseInfo(req) });
  });
  /** Makes one app's link for the open case: { row } or { status, error } */
  async function makeLink(req, appId, { helper = '', label = '', config } = {}) {
    const a = CompanionApps.find(appId);
    if (!a) return { status: 400, error: 'No such app.' };
    const { n } = (await dbGet(`SELECT COUNT(*) AS n FROM companion_links WHERE user_id = ? AND case_key = ? AND app = ?`, [req.user.id, req.caseOwnerId, a.id]).catch(() => null)) || { n: 0 };
    if (n >= L.linksPerApp) return { status: 400, error: `${a.name} is on ${n} phones already. Remove one first.` };
    let raw = config;
    if (raw == null && a.config && !a.perLink) {
      const kept = await dbGet(`SELECT config FROM companion_config WHERE user_id = ? AND case_key = ? AND app = ?`, [req.user.id, req.caseOwnerId, a.id]).catch(() => null);
      try { raw = kept ? JSON.parse(kept.config) : null; } catch { raw = null; }
    }
    const cfg = CompanionApps.cleanConfig(a.id, raw);
    if (a.perLink && !cfg.personId) return { status: 400, error: 'Make a witness link from that person\'s statement.' };
    const row = { token: crypto.randomBytes(20).toString('hex'), app: a.id, label: String(label || '').trim().slice(0, 60) || (helper ? `${helper}'s phone` : cfg.name || ''), helper, created_at: new Date().toISOString(), last_used: null,
      config: JSON.stringify(cfg) };
    try { await dbRun(`INSERT INTO companion_links (token, user_id, case_key, app, label, helper, created_at, config) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [row.token, req.user.id, req.caseOwnerId, row.app, row.label, row.helper, row.created_at, row.config]); }
    catch { return { status: 500, error: 'Could not make the link.' }; }
    return { row };
  }
  app.post('/api/companion/links', requireAuth, caseTarget, express.json(), async (req, res) => {
    if (req.isDemo) return res.status(403).json({ error: 'Sign in to use phone apps.' });
    if (!d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add to it.' });
    const b = req.body || {};
    const helperName = CompanionApps.helperName(b.helper);
    const wants = CompanionApps.find(b.app);
    if (helperName && wants && wants.noHelper) return res.status(400).json({ error: `${wants.name} shows your case, so it can't go on a helper's phone.` });
    const out = await makeLink(req, b.app, { helper: helperName, label: b.label, config: b.config });
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.json({ link: linkInfo(req, out.row), ...baseInfo(req) });
  });
  // A Phone apps home (#1162): its apps' links are made and turned off with it; config.apps lists them
  const hubRow = async (req, token) => dbGet(`SELECT * FROM companion_links WHERE token = ? AND user_id = ? AND case_key = ? AND app = 'hub'`, [String(token), req.user.id, req.caseOwnerId]).catch(() => null);
  async function setHubApps(req, row, wanted, configs) {
    const now = configOf(row).apps;
    const want = [...new Set((Array.isArray(wanted) ? wanted : []).map(String))].filter(id => CompanionApps.hubApps().includes(id));
    const keep = [], made = [];
    for (const a of now) {
      if (want.includes(a.app)) keep.push({ app: a.app, token: a.token });
      else await dbRun(`DELETE FROM companion_links WHERE token = ? AND user_id = ? AND case_key = ?`, [a.token, req.user.id, req.caseOwnerId]).catch(() => {});
    }
    for (const id of want.filter(id => !keep.some(k => k.app === id))) {
      const out = await makeLink(req, id, { label: 'Phone apps home', config: configs && typeof configs === 'object' ? configs[id] : undefined });
      if (out.error) return { status: out.status, error: out.error, made };
      keep.push({ app: id, token: out.row.token }); made.push(id);
    }
    row.config = JSON.stringify(CompanionApps.cleanHub({ apps: keep }));
    await dbRun(`UPDATE companion_links SET config = ? WHERE token = ?`, [row.config, row.token]).catch(() => {});
    return { row, made };
  }
  app.post('/api/companion/hub', requireAuth, caseTarget, express.json({ limit: '2mb' }), async (req, res) => {
    if (req.isDemo) return res.status(403).json({ error: 'Sign in to use phone apps.' });
    if (!d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add to it.' });
    const b = req.body || {};
    if (!Array.isArray(b.apps) || !b.apps.length) return res.status(400).json({ error: 'Pick at least one app for the phone.' });
    const { n } = (await dbGet(`SELECT COUNT(*) AS n FROM companion_links WHERE user_id = ? AND case_key = ? AND app = 'hub'`, [req.user.id, req.caseOwnerId]).catch(() => null)) || { n: 0 };
    if (n >= L.linksPerApp) return res.status(400).json({ error: `Phone apps is on ${n} phones already. Remove one first.` });
    const row = { token: crypto.randomBytes(20).toString('hex'), app: 'hub', label: String(b.label || '').trim().slice(0, 60), helper: '', created_at: new Date().toISOString(), last_used: null, config: JSON.stringify({ apps: [] }) };
    try { await dbRun(`INSERT INTO companion_links (token, user_id, case_key, app, label, helper, created_at, config) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [row.token, req.user.id, req.caseOwnerId, 'hub', row.label, '', row.created_at, row.config]); }
    catch { return res.status(500).json({ error: 'Could not make the link.' }); }
    const out = await setHubApps(req, row, b.apps, b.configs);
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.json({ link: linkInfo(req, out.row), ...baseInfo(req) });
  });
  // Which apps are on a home: added ones get a link, removed ones are turned off; the phone picks it up with signal
  app.put('/api/companion/hub/:token', requireAuth, caseTarget, express.json({ limit: '2mb' }), async (req, res) => {
    if (req.isDemo || !d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not change it.' });
    const row = await hubRow(req, req.params.token);
    if (!row) return res.status(404).json({ error: 'That Phone apps link is gone.' });
    const out = await setHubApps(req, row, (req.body || {}).apps, (req.body || {}).configs);
    if (out.error) return res.status(out.status).json({ error: out.error });
    res.json({ link: linkInfo(req, out.row), made: out.made });
  });
  app.delete('/api/companion/links/:token', requireAuth, caseTarget, async (req, res) => {
    const token = String(req.params.token);
    const hub = await hubRow(req, token);
    // Turning off a home turns off its apps' links; turning off one app on a home takes it off the menu
    const kids = hub ? configOf(hub).apps.map(a => a.token) : [];
    for (const t of [token, ...kids]) await dbRun(`DELETE FROM companion_links WHERE token = ? AND user_id = ? AND case_key = ?`, [t, req.user.id, req.caseOwnerId]).catch(() => {});
    if (!hub) {
      const homes = await dbAll(`SELECT * FROM companion_links WHERE user_id = ? AND case_key = ? AND app = 'hub'`, [req.user.id, req.caseOwnerId]).catch(() => []);
      for (const h of homes) {
        const apps = configOf(h).apps;
        if (apps.some(a => a.token === token)) await dbRun(`UPDATE companion_links SET config = ? WHERE token = ?`, [JSON.stringify(CompanionApps.cleanHub({ apps: apps.filter(a => a.token !== token) })), h.token]).catch(() => {});
      }
    }
    res.json({ success: true });
  });
  // New settings for every phone with this app (Quick log's buttons); each phone picks them up when it next has signal
  app.put('/api/companion/config/:app', requireAuth, caseTarget, express.json({ limit: '2mb' }), async (req, res) => {
    if (req.isDemo || !d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not change it.' });
    const a = CompanionApps.find(req.params.app);
    if (!a || !a.config || a.perLink) return res.status(400).json({ error: 'This app has no settings shared by every phone.' });
    const config = CompanionApps.cleanConfig(a.id, req.body);
    if (JSON.stringify(config).length > (a.configBytes || 100000)) return res.status(413).json({ error: 'That is too much to send to a phone at once. Leave out some exhibits or shorten the outline.' });
    await dbRun(`INSERT OR REPLACE INTO companion_config (user_id, case_key, app, config) VALUES (?, ?, ?, ?)`, [req.user.id, req.caseOwnerId, a.id, JSON.stringify(config)]).catch(() => {});
    await dbRun(`UPDATE companion_links SET config = ? WHERE user_id = ? AND case_key = ? AND app = ?`, [JSON.stringify(config), req.user.id, req.caseOwnerId, a.id]).catch(() => {});
    res.json({ config });
  });
  // A packet's pages (Court day): the workspace clears the old ones, then sends each page image; the phone fetches them
  // by id through its link and keeps them
  app.delete('/api/companion/packet/:app', requireAuth, caseTarget, async (req, res) => {
    if (req.isDemo || !d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not change it.' });
    await dbRun(`DELETE FROM companion_packet WHERE user_id = ? AND case_key = ? AND app = ?`, [req.user.id, req.caseOwnerId, String(req.params.app)]).catch(() => {});
    res.json({ success: true });
  });
  app.post('/api/companion/packet/:app/file', requireAuth, caseTarget, express.raw({ type: () => true, limit: L.packetFileBytes }), async (req, res) => {
    if (req.isDemo || !d.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not change it.' });
    const a = CompanionApps.find(req.params.app);
    if (!a || !a.packet) return res.status(400).json({ error: 'This app takes no pages.' });
    const type = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!/^image\/(jpeg|png|webp)$/.test(type) || !bytes.length) return res.status(415).json({ error: 'Pages go to the phone as JPEG, PNG or WebP images.' });
    const { total } = (await dbGet(`SELECT COALESCE(SUM(length(bytes)), 0) AS total FROM companion_packet WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]).catch(() => null)) || { total: 0 };
    if (total + bytes.length > L.packetBytes) return res.status(413).json({ error: 'That is too many pages for the phone. Leave out some exhibits.' });
    d.db.run(`INSERT INTO companion_packet (user_id, case_key, app, type, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)`, [req.user.id, req.caseOwnerId, a.id, type, bytes, new Date().toISOString()], function (err) {
      if (err) return res.status(500).json({ error: 'Could not keep the page.' });
      res.json({ id: this.lastID });
    });
  });
  app.get('/api/companion/inbox', requireAuth, caseTarget, async (req, res) => {
    try {
      const items = await dbAll(`SELECT id, app, kind, title, text, at, meta, files, received_at FROM companion_items WHERE user_id = ? AND case_key = ? ORDER BY id LIMIT 300`, [req.user.id, req.caseOwnerId]);
      const files = await dbAll(`SELECT id, app, name, type, length(bytes) AS size, sha256 FROM companion_files WHERE user_id = ? AND case_key = ? ORDER BY id`, [req.user.id, req.caseOwnerId]);
      res.json({
        items: items.map(i => ({ id: i.id, app: i.app, kind: i.kind, title: i.title || '', text: i.text || '', at: i.at || '', meta: JSON.parse(i.meta || '{}'), files: JSON.parse(i.files || '[]'), receivedAt: i.received_at })),
        files
      });
    } catch { res.status(500).json({ error: 'Could not read what your phones sent.' }); }
  });
  app.get('/api/companion/inbox/files/:id', requireAuth, caseTarget, async (req, res) => {
    const f = await dbGet(`SELECT type, bytes FROM companion_files WHERE id = ? AND user_id = ? AND case_key = ?`, [Number(req.params.id), req.user.id, req.caseOwnerId]).catch(() => null);
    if (!f) return res.status(404).json({ error: 'No such file.' });
    res.set({ 'Content-Type': f.type || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).send(f.bytes);
  });
  // Accepted or dismissed: the item and its files leave the inbox
  app.post('/api/companion/inbox/done', requireAuth, caseTarget, express.json(), async (req, res) => {
    const ids = (Array.isArray(req.body && req.body.items) ? req.body.items : []).map(Number).filter(Number.isInteger).slice(0, 1000);
    if (!ids.length) return res.json({ success: true });
    try {
      const rows = await dbAll(`SELECT files FROM companion_items WHERE user_id = ? AND case_key = ? AND id IN (${ids.map(() => '?').join(',')})`, [req.user.id, req.caseOwnerId, ...ids]);
      const files = rows.flatMap(r => JSON.parse(r.files || '[]')).map(Number).filter(Number.isInteger);
      await dbRun(`DELETE FROM companion_items WHERE user_id = ? AND case_key = ? AND id IN (${ids.map(() => '?').join(',')})`, [req.user.id, req.caseOwnerId, ...ids]);
      if (files.length) await dbRun(`DELETE FROM companion_files WHERE user_id = ? AND case_key = ? AND id IN (${files.map(() => '?').join(',')})`, [req.user.id, req.caseOwnerId, ...files]);
      res.json({ success: true });
    } catch { res.status(500).json({ error: 'Could not clear the inbox.' }); }
  });

  // ---- The phone's side (no account: the token in the address is the key) ----
  const tokenOk = t => String(t || '').replace(/[^0-9a-f]/g, '');
  app.get('/a/hub/:token', async (req, res, next) => {
    const token = tokenOk(req.params.token);
    if (!req.path.endsWith('/')) return res.redirect(301, CompanionApps.scope('hub', token));
    const l = await linkOf(token).catch(() => null);
    if (!l || l.app !== 'hub') return res.status(404).type('text').send(offMessage);
    res.set({ 'Cache-Control': 'no-cache', 'Content-Type': 'text/html; charset=utf-8' }).send(fs.readFileSync(path.join(d.root, 'companion-hub.html'), 'utf8'));
  });
  app.get('/a/:app/:token', async (req, res) => {
    const a = CompanionApps.find(req.params.app);
    const token = tokenOk(req.params.token);
    if (!a) return res.status(404).type('text').send('No such app.');
    if (!req.path.endsWith('/')) return res.redirect(301, CompanionApps.scope(a.id, token));
    const l = await linkOf(token).catch(() => null);
    if (!l || l.app !== a.id) return res.status(404).type('text').send(offMessage);
    const html = CompanionApps.page(fs.readFileSync(path.join(d.root, 'companion.html'), 'utf8'), a.id);
    res.set({ 'Cache-Control': 'no-cache', 'Content-Type': 'text/html; charset=utf-8' }).send(html);
  });
  // A share that reached the server means the app's offline part isn't running yet: say so on the app's page
  app.post('/a/:app/:token/share', (req, res) => {
    const a = CompanionApps.find(req.params.app);
    if (!a || !a.share) return res.status(404).end();
    req.resume();
    res.redirect(303, `${CompanionApps.scope(a.id, tokenOk(req.params.token))}?shared=0`);
  });
  app.get('/a/:app/:token/sw.js', (req, res) => {
    if (!CompanionApps.find(req.params.app) && req.params.app !== 'hub') return res.status(404).end();
    res.set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': CompanionApps.scope(req.params.app, tokenOk(req.params.token)) })
      .type('application/javascript').sendFile(path.join(d.root, 'modules', 'companion-sw.js'));
  });
  app.get('/a/hub/:token/manifest.webmanifest', (req, res) => {
    res.type('application/manifest+json').send(JSON.stringify(CompanionApps.hubManifest(tokenOk(req.params.token))));
  });
  app.get('/a/:app/:token/manifest.webmanifest', (req, res) => {
    if (!CompanionApps.find(req.params.app)) return res.status(404).end();
    res.type('application/manifest+json').send(JSON.stringify(CompanionApps.manifest(req.params.app, tokenOk(req.params.token))));
  });
  app.get('/companion/:file', (req, res) => {
    if (!CompanionApps.scripts().includes(req.params.file)) return res.status(404).end();
    res.set('Cache-Control', 'no-cache').sendFile(path.join(d.root, 'modules', req.params.file));
  });
  // The phone checks its link still works (and which app it is) before it sends
  app.get('/api/a/:token/ping', async (req, res) => {
    const l = await linkOf(req.params.token).catch(() => null);
    res.set('Cache-Control', 'no-store');
    if (!l) return res.status(404).json({ error: offMessage });
    const config = configOf(l);
    if (l.app === 'hub' && config.apps.length) {
      const live = await dbAll(`SELECT token FROM companion_links WHERE token IN (${config.apps.map(() => '?').join(',')})`, config.apps.map(a => a.token)).catch(() => []);
      config.apps = config.apps.filter(a => live.some(r => r.token === a.token));
    }
    res.json({ ok: true, app: l.app, config, ...(l.helper ? { helper: l.helper } : {}) });
  });
  app.get('/api/a/:token/packet/:id', async (req, res) => {
    const l = await linkOf(req.params.token).catch(() => null);
    if (!l) return res.status(404).json({ error: offMessage });
    const f = await dbGet(`SELECT type, bytes FROM companion_packet WHERE id = ? AND user_id = ? AND case_key = ? AND app = ?`, [Number(req.params.id), l.user_id, l.case_key, l.app]).catch(() => null);
    if (!f) return res.status(404).json({ error: 'That page is no longer on this computer. Send the hearing to your phone again.' });
    res.set({ 'Content-Type': f.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }).send(f.bytes);
  });
  app.post('/api/a/:token/file', express.raw({ type: () => true, limit: L.fileBytes }), async (req, res) => {
    const l = await linkOf(req.params.token).catch(() => null);
    if (!l) return res.status(404).json({ error: offMessage });
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const ok = CompanionApps.checkFile(l.app, req.get('content-type'), bytes.length);
    if (ok.error) return res.status(bytes.length ? 415 : 400).json({ error: ok.error });
    const cid = CompanionApps.validCid(req.get('x-cid')) ? `${l.token}:${req.get('x-cid')}` : '';
    if (cid) {
      const again = await dbGet(`SELECT id FROM companion_files WHERE cid = ? AND user_id = ?`, [cid, l.user_id]).catch(() => null);
      if (again) return res.json({ id: again.id, again: true });
    }
    const { total } = (await dbGet(`SELECT COALESCE(SUM(length(bytes)), 0) AS total FROM companion_files WHERE user_id = ? AND case_key = ?`, [l.user_id, l.case_key]).catch(() => null)) || { total: 0 };
    if (total + bytes.length > L.inboxBytes) return res.status(413).json({ error: "Your computer hasn't collected what you sent yet. Open Phone apps in SuperSuit, then try again." });
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const name = CompanionApps.fileName(req.get('x-file-name'), ok.type);
    d.db.run(`INSERT INTO companion_files (user_id, case_key, app, token, name, type, bytes, sha256, cid, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [l.user_id, l.case_key, l.app, l.token, name, ok.type, bytes, sha256, cid, new Date().toISOString()], function (err) {
        if (err) return res.status(500).json({ error: 'Could not keep the file.' });
        res.json({ id: this.lastID, sha256 });
      });
  });
  app.post('/api/a/:token/item', express.json({ limit: '200kb' }), async (req, res) => {
    const l = await linkOf(req.params.token).catch(() => null);
    if (!l) return res.status(404).json({ error: offMessage });
    const out = CompanionApps.cleanItem(l.app, req.body);
    if (out.error) return res.status(400).json({ error: out.error });
    const it = out.item;
    if (l.helper) it.meta.helper = l.helper;   // set by the link, never by the phone
    const cid = it.cid ? `${l.token}:${it.cid}` : '';
    if (cid) {
      const again = await dbGet(`SELECT received_at FROM companion_items WHERE cid = ? AND user_id = ?`, [cid, l.user_id]).catch(() => null);
      if (again) return res.json({ received: true, at: again.received_at, again: true });
    }
    // Only files this link sent may be named
    if (it.files.length) {
      const mine = await dbAll(`SELECT id FROM companion_files WHERE token = ? AND id IN (${it.files.map(() => '?').join(',')})`, [l.token, ...it.files]).catch(() => []);
      if (mine.length !== it.files.length) return res.status(400).json({ error: 'Some photos never arrived. Send them again.', resend: true });
    }
    const { n } = (await dbGet(`SELECT COUNT(*) AS n FROM companion_items WHERE user_id = ? AND case_key = ?`, [l.user_id, l.case_key]).catch(() => null)) || { n: 0 };
    if (n >= L.items) return res.status(413).json({ error: "Your computer hasn't collected what you sent yet. Open Phone apps in SuperSuit, then try again." });
    const now = new Date().toISOString();
    try {
      await dbRun(`INSERT INTO companion_items (user_id, case_key, app, token, kind, title, text, at, meta, files, cid, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [l.user_id, l.case_key, l.app, l.token, it.kind, it.title, it.text, it.at, JSON.stringify(it.meta), JSON.stringify(it.files), cid, now]);
      await dbRun(`UPDATE companion_links SET last_used = ? WHERE token = ?`, [now, l.token]);
    } catch { return res.status(500).json({ error: 'Could not keep it.' }); }
    res.json({ received: true, at: now });
  });

  // Reminders on the phone (#1169), for the person's own links
  if (d.loadCase) require('./phone-reminders-server').mount(app, d, { linkOf, express });
}

module.exports = { mount };
