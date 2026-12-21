// The case channel on a TV (issue #1253). Server-only CommonJS, mounted by server.js.
//
// A secret link (a 40-hex token) that any browser on the network opens: a smart TV, an old tablet on the shop wall,
// a second computer. It plays the same channel as the workspace's channel window (channel.html), built by the server
// from the case as it is saved now (CaseChannel.program), so it keeps rolling with new records and nobody has to
// sign in on the TV. The link keeps the choices it was made with (private room, segments, seconds per card); private
// room is on unless the person turned it off. Cards on the TV never carry "Add to the case": that stays on the
// person's own screen. One link per person per case; a new link ends the old one, and it can be turned off. The link
// stops working if the person loses access to the case.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const CaseChannel = require('./case-channel');

const validToken = t => /^[0-9a-f]{40}$/.test(String(t || ''));
// What the TV page loads, served under its own link (it isn't signed in)
const TV_FILES = { 'variables.css': 'styles/variables.css', 'channel.css': 'styles/channel.css', 'case-channel.js': 'modules/case-channel.js', 'channel-screen.js': 'modules/channel-screen.js' };

/** The choices a link keeps, cleaned: { privacy, include, cardSeconds, lang } */
function cleanOptions(o) {
  const src = o && typeof o === 'object' ? o : {};
  const ids = new Set(CaseChannel.SEGMENTS.map(s => s.id));
  const include = Array.isArray(src.include) ? [...new Set(src.include.map(String).filter(id => ids.has(id)))] : null;
  const secs = Number(src.cardSeconds);
  return { privacy: src.privacy !== false, include: include && include.length ? include : null, cardSeconds: Number.isFinite(secs) ? Math.min(60, Math.max(4, Math.round(secs))) : 9,
    lang: CaseChannel.LANGS.includes(src.lang) ? src.lang : 'en' };
}

/** The program a TV plays: the channel built from the saved case, with nothing on it that adds to the case */
function tvProgram(caseData, options, now = new Date()) {
  const o = cleanOptions(options);
  const prog = CaseChannel.program(caseData || {}, { now, privacy: o.privacy, include: o.include || undefined, cardSeconds: o.cardSeconds, lang: o.lang });
  for (const seg of prog.segments) for (const c of seg.cards) delete c.send;
  return { ...prog, tv: true };
}

/**
 * d: { db, dbRun, dbGet, requireAuth, caseTarget, json (a body parser), loadCase(caseKey), canRead(userId, caseKey), feedBase(req),
 *      root (the folder channel.html is in) }
 */
function mount(app, d) {
  const { dbRun, dbGet, requireAuth, caseTarget } = d;
  const json = d.json || ((req, res, next) => next());
  d.db.run(`CREATE TABLE IF NOT EXISTS channel_feeds (user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, options TEXT, created_at TEXT, last_used TEXT, PRIMARY KEY (user_id, case_key))`);

  const describe = (req, row) => {
    if (!row) return { on: false };
    const b = d.feedBase(req);
    let options = {};
    try { options = cleanOptions(JSON.parse(row.options || '{}')); } catch { options = cleanOptions({}); }
    return { on: true, url: `${b.base}/tv/${row.token}`, options, createdAt: row.created_at, lastUsed: row.last_used || null,
      reachable: b.reachable !== false, loopbackOnly: !!b.loopbackOnly, noNetwork: !!b.noNetwork };
  };
  const mine = req => dbGet(`SELECT * FROM channel_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]);

  app.get('/api/channel/tv', requireAuth, caseTarget, async (req, res) => {
    try { res.json(describe(req, await mine(req))); } catch { res.status(500).json({ error: "Couldn't read the TV link" }); }
  });
  // Makes a new link (ending the old one) with these choices
  app.post('/api/channel/tv', requireAuth, caseTarget, json, async (req, res) => {
    try {
      const token = crypto.randomBytes(20).toString('hex');
      const options = JSON.stringify(cleanOptions(req.body && req.body.options));
      await dbRun(`DELETE FROM channel_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]);
      await dbRun(`INSERT INTO channel_feeds (user_id, case_key, token, options, created_at) VALUES (?, ?, ?, ?, ?)`, [req.user.id, req.caseOwnerId, token, options, new Date().toISOString()]);
      res.json(describe(req, await mine(req)));
    } catch { res.status(500).json({ error: "Couldn't make the TV link" }); }
  });
  // Changes the choices of the link there is, keeping its address
  app.put('/api/channel/tv', requireAuth, caseTarget, json, async (req, res) => {
    try {
      const row = await mine(req);
      if (!row) return res.status(404).json({ error: 'There is no TV link to change.' });
      await dbRun(`UPDATE channel_feeds SET options = ? WHERE token = ?`, [JSON.stringify(cleanOptions(req.body && req.body.options)), row.token]);
      res.json(describe(req, await mine(req)));
    } catch { res.status(500).json({ error: "Couldn't change the TV link" }); }
  });
  app.delete('/api/channel/tv', requireAuth, caseTarget, async (req, res) => {
    try { await dbRun(`DELETE FROM channel_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]); res.json({ on: false }); }
    catch { res.status(500).json({ error: "Couldn't turn the TV link off" }); }
  });

  const live = async token => {
    if (!validToken(token)) return null;
    const row = await dbGet(`SELECT * FROM channel_feeds WHERE token = ?`, [token]);
    if (!row || !(await d.canRead(row.user_id, row.case_key))) return null;
    return row;
  };
  const gone = res => res.status(404).type('text').send('This TV link was turned off. Make a new one in SuperSuit (Case channel).');

  // The TV opens the channel page itself; channel-screen.js sees /tv/<token> and fetches the program below. The TV
  // isn't signed in, so the page's own scripts and styles come from under the link, and only those.
  app.get('/tv/:token', async (req, res) => {
    try {
      const token = String(req.params.token || '');
      if (!(await live(token))) return gone(res);
      const html = fs.readFileSync(path.join(d.root, 'channel.html'), 'utf8')
        .replace(/(href|src)="\/(?:styles|modules)\/([\w.-]+)"/g, (m, attr, file) => (TV_FILES[file] ? `${attr}="/tv/${token}/f/${file}"` : m));
      res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' }).type('html').send(html);
    } catch { res.status(500).type('text').send("Couldn't open the channel"); }
  });
  app.get('/tv/:token/f/:file', async (req, res) => {
    try {
      const rel = TV_FILES[String(req.params.file || '')];
      if (!rel || !(await live(String(req.params.token || '')))) return res.status(404).end();
      res.set({ 'Cache-Control': 'no-cache' }).sendFile(path.join(d.root, rel));
    } catch { res.status(500).end(); }
  });
  app.get('/api/tv/:token', async (req, res) => {
    try {
      const token = String(req.params.token || '');
      const row = await live(token);
      if (!row) return res.status(404).json({ error: 'This TV link was turned off.' });
      let options = {};
      try { options = JSON.parse(row.options || '{}'); } catch { options = {}; }
      const caseData = await d.loadCase(row.case_key);
      dbRun(`UPDATE channel_feeds SET last_used = ? WHERE token = ?`, [new Date().toISOString(), token]).catch(() => {});
      res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).json(tvProgram(caseData, options));
    } catch { res.status(500).json({ error: "Couldn't build the channel" }); }
  });
}

module.exports = { mount, cleanOptions, tvProgram, validToken };
