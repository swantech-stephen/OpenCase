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
const PublicChannels = require('./public-channels');
const ChannelBoard = require('./channel-board');

const validToken = t => /^[0-9a-f]{40}$/.test(String(t || ''));
// What the TV page loads, served under its own link (it isn't signed in)
const TV_FILES = { 'variables.css': 'styles/variables.css', 'channel.css': 'styles/channel.css', 'channel-program.js': 'modules/channel-program.js', 'case-channel.js': 'modules/case-channel.js', 'channel-screen.js': 'modules/channel-screen.js', 'channel-remote.js': 'modules/channel-remote.js', 'channel-record.js': 'modules/channel-record.js' };

// The phone as a remote (#1263): a page under the same secret link with Pause, Previous and Next. Commands wait here
// (in memory, the last few per link) until the TV asks for them; the TV says what it's playing, so the remote shows it.
const REMOTE_CMDS = ['toggle', 'next', 'prev', 'mark'];
const remotes = new Map();   // token -> { seq, cmds: [{ seq, cmd, at }], now: { seg, heading, source, paused, at } }
const remoteOf = token => {
  let r = remotes.get(token);
  if (!r) {
    if (remotes.size >= 200) remotes.delete(remotes.keys().next().value);   // links that ended long ago go first
    r = { seq: 0, cmds: [], now: null };
    remotes.set(token, r);
  }
  return r;
};
/** Queues a remote's command for the TV: returns the new seq, or 0 for a command that isn't one */
function remotePush(token, cmd, now = Date.now()) {
  if (!REMOTE_CMDS.includes(cmd)) return 0;
  const r = remoteOf(token);
  r.seq += 1;
  r.cmds = [...r.cmds.filter(c => now - c.at < 60000), { seq: r.seq, cmd, at: now }].slice(-10);
  return r.seq;
}
/** The commands after seq (a TV that just started asks with after=-1 and gets only where the count is) */
function remoteSince(token, after, now = Date.now()) {
  const r = remoteOf(token);
  const n = Number(after);
  if (!Number.isFinite(n) || n < 0) return { seq: r.seq, cmds: [] };
  return { seq: r.seq, cmds: r.cmds.filter(c => c.seq > n && now - c.at < 60000).map(c => c.cmd) };
}
const clipText = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
function remoteNow(token, body, now = Date.now()) {
  const b = body && typeof body === 'object' ? body : {};
  remoteOf(token).now = { seg: clipText(b.seg, 80), heading: clipText(b.heading, 160), source: clipText(b.source, 120), paused: !!b.paused, markable: !!b.markable, marked: !!b.marked, at: now };
}
/**
 * A note typed on the remote (#1301) about the card on the TV: { at, text, card: { seg, heading, source } | null },
 * or null when there's nothing to keep. The card is what the TV said it was showing in the last 3 minutes.
 */
const NOTE_MAX = 1000;
function noteOf(body, nowCard, now = Date.now()) {
  const text = String((body && body.text) == null ? '' : body.text).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, NOTE_MAX);
  if (!text) return null;
  const fresh = nowCard && nowCard.heading && now - nowCard.at <= 3 * 60 * 1000;
  return { at: new Date(now).toISOString(), text, card: fresh ? { seg: clipText(nowCard.seg, 80), heading: clipText(nowCard.heading, 160), source: clipText(nowCard.source, 120) } : null };
}
/** The remote's page: big buttons, what's on screen, nothing else. Its script and styles come from under the link. */
function remotePage(token, plain = false) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Channel remote</title>
  <link rel="stylesheet" href="/tv/${token}/f/variables.css">
  <link rel="stylesheet" href="/tv/${token}/f/channel.css">
</head>
<body class="channel-remote">
  <h1>Channel remote</h1>
  <section class="chr-now" aria-live="polite"><p class="chr-seg" id="chrSeg">Waiting for the TV…</p><p class="chr-heading" id="chrHeading"></p><p class="chr-source" id="chrSource"></p></section>
  <div class="chr-keys">
    <button type="button" data-cmd="prev" aria-label="Previous">‹</button>
    <button type="button" data-cmd="toggle" id="chrPlay">Pause</button>
    <button type="button" data-cmd="next" aria-label="Next">›</button>
  </div>
${plain ? `  <p class="chr-note">This remote moves the channel on the screen.</p>
` : `  <button type="button" class="chr-mark" data-cmd="mark" id="chrMark" disabled>Mark this card</button>
  <form class="chr-write" id="chrWrite">
    <label for="chrText">A note about this card</label>
    <textarea id="chrText" rows="3" maxlength="${NOTE_MAX}" placeholder="What it makes you think of, what's missing, who to ask…"></textarea>
    <button type="submit" id="chrSave">Save the note</button>
    <p class="chr-said" id="chrSaid" role="status"></p>
  </form>
  <p class="chr-note">This remote moves the channel on the TV. Nothing here changes the case: a marked card or a note waits for you in SuperSuit's Case channel window, and a note goes to Testify from there.</p>
`}  <script src="/tv/${token}/f/channel-remote.js"></script>
</body>
</html>`;
}

/** The choices a link keeps, cleaned: { privacy, include, cardSeconds, lang } */
function cleanOptions(o) {
  const src = o && typeof o === 'object' ? o : {};
  const ids = new Set(CaseChannel.SEGMENTS.map(s => s.id));
  const include = Array.isArray(src.include) ? [...new Set(src.include.map(String).filter(id => ids.has(id)))] : null;
  const secs = Number(src.cardSeconds);
  return { privacy: src.privacy !== false, include: include && include.length ? include : null, cardSeconds: Number.isFinite(secs) ? Math.min(60, Math.max(4, Math.round(secs))) : 9,
    lang: CaseChannel.LANGS.includes(src.lang) ? src.lang : 'en', schedule: src.schedule === true, corner: src.corner !== false, reviewDay: Number.isInteger(src.reviewDay) && src.reviewDay >= 0 && src.reviewDay <= 6 ? src.reviewDay : 0 };
}

/** All my matters (#1273): the same choices, and the cases left out (their ids) */
function cleanMatterOptions(o) {
  const src = o && typeof o === 'object' ? o : {};
  const skip = Array.isArray(src.skip) ? [...new Set(src.skip.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500) : [];
  return { ...cleanOptions(src), skip };
}

/**
 * All my matters on one TV: each case the person owns, not archived and not left out, built as its own TV program and
 * joined (CaseChannel.combine). cases: [{ id, name, archived, caseData }]
 */
function mattersProgram(cases, options, now = new Date(), dayStart = () => null) {
  const o = cleanMatterOptions(options);
  const skip = new Set(o.skip);
  const list = (cases || []).filter(c => c && !c.archived && !skip.has(Number(c.id)) && c.caseData)
    .map(c => ({ name: c.name, program: tvProgram(c.caseData, o, now, dayStart(c)) }));
  const out = { ...CaseChannel.combine(list, { privacy: o.privacy, lang: o.lang, now }), tv: true };
  const block = list.map(m => m.program.block).find(Boolean);
  if (block) out.block = block;
  return out;
}

/**
 * Today in the case on a TV (#1271): the case as it was the first time a TV link asked for it today, kept in memory
 * per link (a restart starts the day over; the recap then shows records dated today).
 */
const dayStarts = new Map();
function dayStartFor(token, caseData, now = new Date()) {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const had = dayStarts.get(token);
  if (had && had.day === day) return had.keys;
  if (dayStarts.size >= 200) dayStarts.delete(dayStarts.keys().next().value);
  const keys = CaseChannel.dayKeys(caseData || {}, now);
  dayStarts.set(token, { day, keys });
  return keys;
}

/** The program a TV plays: the channel built from the saved case, with nothing on it that adds to the case */
function tvProgram(caseData, options, now = new Date(), dayStart = null) {
  const o = cleanOptions(options);
  const prog = CaseChannel.program(caseData || {}, { now, privacy: o.privacy, include: o.include || undefined, cardSeconds: o.cardSeconds, lang: o.lang, dayStart, schedule: !!o.schedule, corner: o.corner !== false, reviewDay: o.reviewDay });
  for (const seg of prog.segments) for (const c of seg.cards) { delete c.send; delete c.open; }
  return { ...prog, tv: true };
}

/**
 * The card a TV marked, found again in the program the link plays now (with what opens it, which the TV doesn't get):
 * the same segment, heading and source, and the same first line when one was sent. Returns { seg, card } or null.
 */
function findCard(caseData, options, now, dayStart, want) {
  const o = cleanOptions(options);
  const w = want || {};
  const prog = CaseChannel.program(caseData || {}, { now, privacy: o.privacy, include: o.include || undefined, cardSeconds: o.cardSeconds, lang: o.lang, dayStart, schedule: !!o.schedule, corner: o.corner !== false, reviewDay: o.reviewDay });
  for (const seg of prog.segments) {
    if (seg.id !== String(w.seg || '')) continue;
    const card = seg.cards.find(c => c.heading === String(w.heading || '') && (c.source || '') === String(w.source || '')
      && (!w.line || ((c.lines || [])[0] || c.text || '') === String(w.line)));
    if (card) return { seg, card };
  }
  return null;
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
      remoteUrl: `${b.base}/tv/${row.token}/remote`, reachable: b.reachable !== false, loopbackOnly: !!b.loopbackOnly, noNetwork: !!b.noNetwork };
  };
  const hasMatters = typeof d.ownCases === 'function';
  if (hasMatters) d.db.run(`CREATE TABLE IF NOT EXISTS channel_matters (user_id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, options TEXT, created_at TEXT, last_used TEXT)`);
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

  // All my matters (#1273): one link per person that rotates every case they own
  if (hasMatters) {
    const myMatters = req => dbGet(`SELECT * FROM channel_matters WHERE user_id = ?`, [req.user.id]);
    const describeMatters = async (req, row) => {
      const cases = (await d.ownCases(req.user.id)).map(c => ({ id: c.id, name: c.name, archived: !!c.archived }));
      if (!row) return { on: false, cases };
      const b = d.feedBase(req);
      let options = {};
      try { options = cleanMatterOptions(JSON.parse(row.options || '{}')); } catch { options = cleanMatterOptions({}); }
      return { on: true, url: `${b.base}/tv/${row.token}`, remoteUrl: `${b.base}/tv/${row.token}/remote`, options, cases, createdAt: row.created_at,
        lastUsed: row.last_used || null, reachable: b.reachable !== false };
    };
    app.get('/api/channel/matters', requireAuth, async (req, res) => {
      try { res.json(await describeMatters(req, await myMatters(req))); } catch { res.status(500).json({ error: "Couldn't read the TV link" }); }
    });
    app.post('/api/channel/matters', requireAuth, json, async (req, res) => {
      try {
        const token = crypto.randomBytes(20).toString('hex');
        await dbRun(`DELETE FROM channel_matters WHERE user_id = ?`, [req.user.id]);
        await dbRun(`INSERT INTO channel_matters (user_id, token, options, created_at) VALUES (?, ?, ?, ?)`, [req.user.id, token, JSON.stringify(cleanMatterOptions(req.body && req.body.options)), new Date().toISOString()]);
        res.json(await describeMatters(req, await myMatters(req)));
      } catch { res.status(500).json({ error: "Couldn't make the TV link" }); }
    });
    app.put('/api/channel/matters', requireAuth, json, async (req, res) => {
      try {
        const row = await myMatters(req);
        if (!row) return res.status(404).json({ error: 'There is no TV link to change.' });
        await dbRun(`UPDATE channel_matters SET options = ? WHERE token = ?`, [JSON.stringify(cleanMatterOptions(req.body && req.body.options)), row.token]);
        res.json(await describeMatters(req, await myMatters(req)));
      } catch { res.status(500).json({ error: "Couldn't change the TV link" }); }
    });
    app.delete('/api/channel/matters', requireAuth, async (req, res) => {
      try { await dbRun(`DELETE FROM channel_matters WHERE user_id = ?`, [req.user.id]); res.json({ on: false, cases: (await d.ownCases(req.user.id)).map(c => ({ id: c.id, name: c.name, archived: !!c.archived })) }); }
      catch { res.status(500).json({ error: "Couldn't turn the TV link off" }); }
    });
  }

  // Public channels (#1306): a link per matter per genre (the farm stand's counter screen). Its program is built
  // from the matter's channel board alone (PublicChannels.program), never from the rest of the records.
  d.db.run(`CREATE TABLE IF NOT EXISTS channel_public (user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, genre TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT, last_used TEXT, PRIMARY KEY (user_id, case_key, genre))`);
  const genreOf = req => { const g = String(req.params.genre || ''); return PublicChannels.GENRES.some(x => x.id === g) ? g : ''; };
  const myPublic = (req, genre) => dbGet(`SELECT * FROM channel_public WHERE user_id = ? AND case_key = ? AND genre = ?`, [req.user.id, req.caseOwnerId, genre]);
  const describePublic = (req, row) => {
    if (!row) return { on: false };
    const b = d.feedBase(req);
    return { on: true, url: `${b.base}/tv/${row.token}`, remoteUrl: `${b.base}/tv/${row.token}/remote`, createdAt: row.created_at, lastUsed: row.last_used || null,
      reachable: b.reachable !== false, loopbackOnly: !!b.loopbackOnly, noNetwork: !!b.noNetwork };
  };
  app.get('/api/channel/public/:genre', requireAuth, caseTarget, async (req, res) => {
    try { const g = genreOf(req); if (!g) return res.status(404).json({ error: 'No such channel.' }); res.json(describePublic(req, await myPublic(req, g))); }
    catch { res.status(500).json({ error: "Couldn't read the link" }); }
  });
  app.post('/api/channel/public/:genre', requireAuth, caseTarget, json, async (req, res) => {
    try {
      const g = genreOf(req);
      if (!g) return res.status(404).json({ error: 'No such channel.' });
      const token = crypto.randomBytes(20).toString('hex');
      await dbRun(`DELETE FROM channel_public WHERE user_id = ? AND case_key = ? AND genre = ?`, [req.user.id, req.caseOwnerId, g]);
      await dbRun(`INSERT INTO channel_public (user_id, case_key, genre, token, created_at) VALUES (?, ?, ?, ?, ?)`, [req.user.id, req.caseOwnerId, g, token, new Date().toISOString()]);
      res.json(describePublic(req, await myPublic(req, g)));
    } catch { res.status(500).json({ error: "Couldn't make the link" }); }
  });
  app.delete('/api/channel/public/:genre', requireAuth, caseTarget, async (req, res) => {
    try { const g = genreOf(req); if (!g) return res.status(404).json({ error: 'No such channel.' }); await dbRun(`DELETE FROM channel_public WHERE user_id = ? AND case_key = ? AND genre = ?`, [req.user.id, req.caseOwnerId, g]); res.json({ on: false }); }
    catch { res.status(500).json({ error: "Couldn't turn the link off" }); }
  });

  const live = async token => {
    if (!validToken(token)) return null;
    const pub = await dbGet(`SELECT * FROM channel_public WHERE token = ?`, [token]);
    if (pub) return (await d.canRead(pub.user_id, pub.case_key)) ? { ...pub, public: pub.genre } : null;
    const row = await dbGet(`SELECT * FROM channel_feeds WHERE token = ?`, [token]);
    if (row) return (await d.canRead(row.user_id, row.case_key)) ? row : null;
    if (!hasMatters) return null;
    const all = await dbGet(`SELECT * FROM channel_matters WHERE token = ?`, [token]);
    return all ? { ...all, all: true } : null;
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
  app.get('/tv/:token/remote', async (req, res) => {
    try {
      const token = String(req.params.token || '');
      const row = await live(token);
      if (!row) return gone(res);
      res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' }).type('html').send(remotePage(token, !!row.public));
    } catch { res.status(500).type('text').send("Couldn't open the remote"); }
  });
  // The remote sends a command; the TV picks it up
  app.post('/api/tv/:token/remote', json, async (req, res) => {
    try {
      const token = String(req.params.token || '');
      if (!(await live(token))) return res.status(404).json({ error: 'This TV link was turned off.' });
      const seq = remotePush(token, String((req.body && req.body.cmd) || ''));
      if (!seq) return res.status(400).json({ error: 'Not a remote button.' });
      res.json({ ok: true, seq });
    } catch { res.status(500).json({ error: "Couldn't reach the TV" }); }
  });
  app.get('/api/tv/:token/remote', async (req, res) => {
    try {
      const token = String(req.params.token || '');
      if (!(await live(token))) return res.status(404).json({ error: 'This TV link was turned off.' });
      res.set({ 'Cache-Control': 'no-store' }).json(remoteSince(token, req.query.after));
    } catch { res.status(500).json({ error: "Couldn't read the remote" }); }
  });
  // The TV says what's on screen; the remote reads it
  app.post('/api/tv/:token/now', json, async (req, res) => {
    try {
      const token = String(req.params.token || '');
      if (!(await live(token))) return res.status(404).json({ error: 'This TV link was turned off.' });
      remoteNow(token, req.body);
      res.json({ ok: true });
    } catch { res.status(500).json({ error: "Couldn't keep what's on screen" }); }
  });
  // Marks (#1287): a card marked on the TV is checked against the channel the link plays now, then held for the
  // workspace, which takes it into the case (the TV never writes the case itself)
  d.db.run(`CREATE TABLE IF NOT EXISTS channel_marks (id INTEGER PRIMARY KEY AUTOINCREMENT, case_key INTEGER NOT NULL, data TEXT NOT NULL, created_at TEXT)`);
  app.post('/api/tv/:token/mark', json, async (req, res) => {
    try {
      const token = String(req.params.token || '');
      const row = await live(token);
      if (!row) return res.status(404).json({ error: 'This TV link was turned off.' });
      if (row.all || row.public) return res.status(400).json({ error: 'Marks work on one case\'s TV link.' });
      const b = req.body || {};
      let options = {};
      try { options = JSON.parse(row.options || '{}'); } catch { options = {}; }
      const caseData = await d.loadCase(row.case_key);
      const card = findCard(caseData, options, new Date(), dayStartFor(token, caseData), b);
      if (!card) return res.status(404).json({ error: "That card isn't on the channel now." });
      const have = await dbGet(`SELECT COUNT(*) AS n FROM channel_marks WHERE case_key = ?`, [row.case_key]);
      if (have && have.n >= CaseChannel.MARK_LIMIT) return res.status(429).json({ error: 'Too many marks are waiting. Open the Case channel window in SuperSuit to take them in.' });
      const mark = CaseChannel.markOf(card.card, card.seg, { from: 'tv' });
      await dbRun(`INSERT INTO channel_marks (case_key, data, created_at) VALUES (?, ?, ?)`, [row.case_key, JSON.stringify(mark), mark.at]);
      res.json({ ok: true });
    } catch { res.status(500).json({ error: "Couldn't mark it." }); }
  });
  // Notes from the remote (#1301): held like marks until the workspace takes them into Testify
  d.db.run(`CREATE TABLE IF NOT EXISTS channel_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, case_key INTEGER NOT NULL, data TEXT NOT NULL, created_at TEXT)`);
  app.post('/api/tv/:token/note', json, async (req, res) => {
    try {
      const token = String(req.params.token || '');
      const row = await live(token);
      if (!row) return res.status(404).json({ error: 'This TV link was turned off.' });
      if (row.all || row.public) return res.status(400).json({ error: 'Notes work on one case\'s TV link.' });
      const note = noteOf(req.body, remoteOf(token).now);
      if (!note) return res.status(400).json({ error: 'Write something first.' });
      const have = await dbGet(`SELECT COUNT(*) AS n FROM channel_notes WHERE case_key = ?`, [row.case_key]);
      if (have && have.n >= 200) return res.status(429).json({ error: 'Too many notes are waiting. Open SuperSuit to take them in.' });
      await dbRun(`INSERT INTO channel_notes (case_key, data, created_at) VALUES (?, ?, ?)`, [row.case_key, JSON.stringify(note), note.at]);
      res.json({ ok: true, about: note.card ? note.card.heading : '' });
    } catch { res.status(500).json({ error: "Couldn't keep the note." }); }
  });
  app.post('/api/channel/notes/take', requireAuth, caseTarget, json, async (req, res) => {
    try {
      const rows = await new Promise((ok, no) => d.db.all(`SELECT id, data FROM channel_notes WHERE case_key = ? ORDER BY id ASC`, [req.caseOwnerId], (e, r) => (e ? no(e) : ok(r || []))));
      const notes = [];
      for (const r of rows) { try { notes.push(JSON.parse(r.data)); } catch { /* skip a broken row */ } }
      if (rows.length) await dbRun(`DELETE FROM channel_notes WHERE case_key = ? AND id <= ?`, [req.caseOwnerId, rows[rows.length - 1].id]);
      res.json({ notes });
    } catch { res.status(500).json({ error: "Couldn't read the notes" }); }
  });
  // The workspace takes in what was marked on the TV for the case it has open
  app.post('/api/channel/marks/take', requireAuth, caseTarget, json, async (req, res) => {
    try {
      const rows = await new Promise((ok, no) => d.db.all(`SELECT id, data FROM channel_marks WHERE case_key = ? ORDER BY id DESC`, [req.caseOwnerId], (e, r) => (e ? no(e) : ok(r || []))));
      const marks = [];
      for (const r of rows) { try { marks.push(JSON.parse(r.data)); } catch { /* skip a broken row */ } }
      if (rows.length) await dbRun(`DELETE FROM channel_marks WHERE case_key = ? AND id <= ?`, [req.caseOwnerId, rows[0].id]);
      res.json({ marks });
    } catch { res.status(500).json({ error: "Couldn't read the marks" }); }
  });
  app.get('/api/tv/:token/now', async (req, res) => {
    try {
      const token = String(req.params.token || '');
      if (!(await live(token))) return res.status(404).json({ error: 'This TV link was turned off.' });
      res.set({ 'Cache-Control': 'no-store' }).json({ now: remoteOf(token).now });
    } catch { res.status(500).json({ error: "Couldn't read what's on screen" }); }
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
      if (row.public) {
        // only the channel board leaves the matter
        dbRun(`UPDATE channel_public SET last_used = ? WHERE token = ?`, [new Date().toISOString(), token]).catch(() => {});
        // Home, the household's own screen, also gets each open renewal's name and date (homeOnly)
        const loaded = await d.loadCase(row.case_key);
        const household = (PublicChannels.GENRES.find(g => g.id === row.public) || {}).household;
        const only = PublicChannels.boardOnly(loaded);
        // What the Stand board phone app sent and the computer hasn't taken yet (#1314) shows on the screen already,
        // on this copy only: the saved board changes when SuperSuit next takes it. A photo that's small enough comes too.
        if (typeof d.dbAll === 'function') {
          try {
            const waiting = await d.dbAll(`SELECT kind, title, text, meta, files FROM companion_items WHERE user_id = ? AND case_key = ? AND app = 'stand' ORDER BY id LIMIT 100`, [row.user_id, row.case_key]);
            for (const w of waiting) {
              let meta = {}, files = [], image = '';
              try { meta = JSON.parse(w.meta || '{}'); files = JSON.parse(w.files || '[]'); } catch { meta = {}; files = []; }
              if (w.kind === 'boardpost' && files[0]) {
                const f = await dbGet(`SELECT type, bytes FROM companion_files WHERE id = ? AND user_id = ? AND case_key = ? AND app = 'stand'`, [Number(files[0]), row.user_id, row.case_key]).catch(() => null);
                if (f && /^image\/(jpeg|png|webp)$/.test(f.type || '') && f.bytes && f.bytes.length <= 400000) image = `data:${f.type};base64,${Buffer.from(f.bytes).toString('base64')}`;
              }
              ChannelBoard.applyPhone(only, { kind: w.kind, title: w.title, text: w.text, meta }, image);
            }
          } catch { /* the companion tables aren't there: play the saved board */ }
        }
        const prog = PublicChannels.program(row.public, household ? { ...only, renewals: loaded && loaded.renewals } : only);
        return res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).json({ ...prog, tv: true });
      }
      let options = {};
      try { options = JSON.parse(row.options || '{}'); } catch { options = {}; }
      if (row.all) {
        dbRun(`UPDATE channel_matters SET last_used = ? WHERE token = ?`, [new Date().toISOString(), token]).catch(() => {});
        const cases = [];
        for (const c of await d.ownCases(row.user_id)) {
          if (c.archived) continue;
          let caseData = null;
          try { caseData = await d.loadCase(c.id); } catch { caseData = null; }
          if (caseData) cases.push({ id: c.id, name: c.name, archived: false, caseData });
        }
        const now = new Date();
        return res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).json(mattersProgram(cases, options, now, c => dayStartFor(`${token}:${c.id}`, c.caseData, now)));
      }
      const caseData = await d.loadCase(row.case_key);
      dbRun(`UPDATE channel_feeds SET last_used = ? WHERE token = ?`, [new Date().toISOString(), token]).catch(() => {});
      res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).json(tvProgram(caseData, options, new Date(), dayStartFor(token, caseData)));
    } catch { res.status(500).json({ error: "Couldn't build the channel" }); }
  });
}

module.exports = { mount, findCard, cleanOptions, cleanMatterOptions, mattersProgram, tvProgram, dayStartFor, validToken, remotePush, remoteSince, remoteNow, remotePage, noteOf, NOTE_MAX };
