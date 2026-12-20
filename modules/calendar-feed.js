// A live calendar feed for a case (issue #1152). Server-only CommonJS, mounted by server.js.
//
// A secret link (a 40-hex token) that a phone's calendar app subscribes to once. Each time the calendar checks it,
// the server builds the .ics from the case as it is saved now (CalendarExport.buildIcs, the same as the
// download), so new deadlines and court dates show up without exporting again. One link per person per case;
// a new link ends the old one, and it can be turned off. The link stops working if the person loses access.
const crypto = require('crypto');
const CalendarExport = require('./calendar-export');

const validToken = t => /^[0-9a-f]{40}$/.test(String(t || ''));

/**
 * d: { db, dbRun, dbGet, requireAuth, caseTarget, loadCase(caseKey), canRead(userId, caseKey), feedBase(req) }
 * feedBase(req) gives { base, reachable, loopbackOnly, noNetwork } (PhoneLink.phoneBase); calendars refuse a
 * certificate they don't trust, so it should be plain http unless a real https address is set.
 */
function mount(app, d) {
  const { dbRun, dbGet, requireAuth, caseTarget } = d;
  d.db.run(`CREATE TABLE IF NOT EXISTS calendar_feeds (user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT, last_used TEXT, PRIMARY KEY (user_id, case_key))`);

  const describe = (req, row) => {
    if (!row) return { on: false };
    const b = d.feedBase(req);
    const url = `${b.base}/cal/${row.token}.ics`;
    return { on: true, url, webcal: url.replace(/^https?:/, 'webcal:'), createdAt: row.created_at, lastUsed: row.last_used || null,
      reachable: b.reachable !== false, loopbackOnly: !!b.loopbackOnly, noNetwork: !!b.noNetwork, public: !!b.public };
  };
  const mine = req => dbGet(`SELECT * FROM calendar_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]);

  app.get('/api/calendar/feed', requireAuth, caseTarget, async (req, res) => {
    try { res.json(describe(req, await mine(req))); } catch { res.status(500).json({ error: "Couldn't read the calendar link" }); }
  });
  app.post('/api/calendar/feed', requireAuth, caseTarget, async (req, res) => {
    try {
      const token = crypto.randomBytes(20).toString('hex');
      await dbRun(`DELETE FROM calendar_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]);
      await dbRun(`INSERT INTO calendar_feeds (user_id, case_key, token, created_at) VALUES (?, ?, ?, ?)`, [req.user.id, req.caseOwnerId, token, new Date().toISOString()]);
      res.json(describe(req, await mine(req)));
    } catch { res.status(500).json({ error: "Couldn't make the calendar link" }); }
  });
  app.delete('/api/calendar/feed', requireAuth, caseTarget, async (req, res) => {
    try { await dbRun(`DELETE FROM calendar_feeds WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]); res.json({ on: false }); }
    catch { res.status(500).json({ error: "Couldn't turn the calendar link off" }); }
  });

  // What the calendar app fetches. Unknown, turned-off and no-longer-allowed links all answer the same 404.
  app.get(['/cal/:token.ics', '/cal/:token'], async (req, res) => {
    const gone = () => res.status(404).type('text').send('This calendar link was turned off. Make a new one in SuperSuit.');
    try {
      const token = String(req.params.token || '').replace(/\.ics$/, '');
      if (!validToken(token)) return gone();
      const row = await dbGet(`SELECT * FROM calendar_feeds WHERE token = ?`, [token]);
      if (!row || !(await d.canRead(row.user_id, row.case_key))) return gone();
      const caseData = await d.loadCase(row.case_key);
      const b = d.feedBase(req);
      const { ics } = CalendarExport.buildIcs(caseData || {}, { appUrl: `${b.base}/` });
      dbRun(`UPDATE calendar_feeds SET last_used = ? WHERE token = ?`, [new Date().toISOString(), token]).catch(() => {});
      res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Content-Disposition': 'inline; filename="opencase.ics"' })
        .type('text/calendar; charset=utf-8').send(ics);
    } catch { res.status(500).type('text').send("Couldn't build the calendar"); }
  });
}

module.exports = { mount, validToken };
