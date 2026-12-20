// Phone reminders, the server's side (issue #1169). Server-only CommonJS, mounted by companion-server.js.
//
// A phone with the Phone apps home (or one of the person's own app links) turns reminders on: it subscribes with
// SuperSuit's own push key and its choices (which days before, the morning of, whether to show titles). Every half
// hour, from 7 am to 9 pm on this computer's clock, SuperSuit reads each such case as saved and sends what's due
// (PhoneReminders.due), encrypted for that phone (web-push.js). Turning the link off, losing access to the case or
// the phone removing the subscription ends it. A helper's or a witness's link can't, since they can't see the case.
const WebPush = require('./web-push');
const PhoneReminders = require('./phone-reminders');
const CalendarExport = require('./calendar-export');
const CompanionApps = require('./companion-apps');

/**
 * d: { db, dbRun, dbGet, dbAll, loadCase(caseKey), canRead(userId, caseKey), subject(), allowHttpLocal }
 * linkOf(token) gives the live link row or null.
 */
function mount(app, d, { linkOf, express }) {
  const { dbRun, dbGet, dbAll } = d;
  d.db.run(`CREATE TABLE IF NOT EXISTS companion_push (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, sub TEXT NOT NULL, prefs TEXT, sent TEXT, created_at TEXT, last_sent TEXT, last_error TEXT)`);
  let keysP = null;
  const keys = () => keysP || (keysP = (async () => {
    const row = await dbGet(`SELECT value FROM app_settings WHERE key = 'vapid'`).catch(() => null);
    try { if (row) return JSON.parse(row.value); } catch { /* make new ones */ }
    const k = WebPush.makeKeys();
    await dbRun(`INSERT INTO app_settings (key, value) VALUES ('vapid', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [JSON.stringify(k)]);
    return k;
  })().catch(e => { keysP = null; throw e; }));
  const today = (now = new Date()) => require("./discovery-response").todayIso(now);
  // Only the person's own links: never a helper's or a witness's
  const ownLink = async token => {
    const l = await linkOf(token).catch(() => null);
    if (!l || l.helper) return null;
    const a = l.app === 'hub' ? { id: 'hub' } : CompanionApps.find(l.app);
    return a && !a.perLink ? l : null;
  };
  // Where tapping a reminder goes: Court day for a court date, else the Case card, else the link itself
  const targetFor = (l, kind) => {
    if (l.app !== 'hub') return CompanionApps.scope(l.app, l.token);
    let apps = [];
    try { apps = CompanionApps.cleanHub(JSON.parse(l.config || '{}')).apps; } catch { apps = []; }
    const pick = (kind === 'court' && apps.find(a => a.app === 'court')) || apps.find(a => a.app === 'card');
    return pick ? CompanionApps.scope(pick.app, pick.token) : CompanionApps.scope('hub', l.token);
  };
  const describe = row => (row ? { on: true, prefs: PhoneReminders.clean(JSON.parse(row.prefs || '{}')), lastSent: row.last_sent || null, lastError: row.last_error || '' } : { on: false, prefs: PhoneReminders.DEFAULTS });

  app.get('/api/a/:token/reminders', async (req, res) => {
    const l = await ownLink(req.params.token);
    res.set('Cache-Control', 'no-store');
    if (!l) return res.status(404).json({ error: 'Reminders are only for your own phone link.' });
    try {
      const row = await dbGet(`SELECT * FROM companion_push WHERE token = ?`, [l.token]);
      res.json({ key: (await keys()).publicKey, choices: PhoneReminders.DAY_CHOICES, ...describe(row) });
    } catch { res.status(500).json({ error: "Couldn't read the reminder settings." }); }
  });
  app.put('/api/a/:token/reminders', express.json({ limit: '16kb' }), async (req, res) => {
    const l = await ownLink(req.params.token);
    if (!l) return res.status(404).json({ error: 'Reminders are only for your own phone link.' });
    const b = req.body || {};
    const old = await dbGet(`SELECT * FROM companion_push WHERE token = ?`, [l.token]).catch(() => null);
    const sub = b.subscription ? WebPush.cleanSubscription(b.subscription, { allowHttpLocal: d.allowHttpLocal }) : old && JSON.parse(old.sub);
    if (!sub) return res.status(400).json({ error: "This phone's notification address wasn't one SuperSuit can send to." });
    const prefs = PhoneReminders.clean(b.prefs);
    await dbRun(`INSERT INTO companion_push (token, user_id, case_key, sub, prefs, sent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(token) DO UPDATE SET sub = excluded.sub, prefs = excluded.prefs`, [l.token, l.user_id, l.case_key, JSON.stringify(sub), JSON.stringify(prefs), '[]', new Date().toISOString()]).catch(() => {});
    res.json(describe(await dbGet(`SELECT * FROM companion_push WHERE token = ?`, [l.token]).catch(() => null)));
  });
  app.delete('/api/a/:token/reminders', async (req, res) => {
    const l = await ownLink(req.params.token);
    if (!l) return res.status(404).json({ error: 'Reminders are only for your own phone link.' });
    await dbRun(`DELETE FROM companion_push WHERE token = ?`, [l.token]).catch(() => {});
    res.json({ on: false });
  });
  // "Send a test": proves the whole path works before a real date depends on it
  app.post('/api/a/:token/reminders/test', async (req, res) => {
    const l = await ownLink(req.params.token);
    if (!l) return res.status(404).json({ error: 'Reminders are only for your own phone link.' });
    const row = await dbGet(`SELECT * FROM companion_push WHERE token = ?`, [l.token]).catch(() => null);
    if (!row) return res.status(400).json({ error: 'Turn reminders on first.' });
    try {
      const out = await WebPush.send(JSON.parse(row.sub), { title: 'SuperSuit reminders are on', body: 'Deadlines and court dates will show up here.', url: CompanionApps.scope(l.app, l.token) }, await keys(), { subject: d.subject() });
      if (out.gone) await dbRun(`DELETE FROM companion_push WHERE token = ?`, [l.token]).catch(() => {});
      if (!out.ok) return res.status(502).json({ error: out.gone ? "The phone turned notifications off. Turn reminders on again." : `The phone's push service answered ${out.status}.` });
      res.json({ sent: true });
    } catch (e) { res.status(e.offline ? 503 : 502).json({ error: e.offline ? e.message : `Couldn't reach the phone's push service: ${e.message}` }); }
  });

  /** One pass over every phone with reminders on. Returns { sent, failed, dropped } */
  async function check({ now = new Date(), force = false } = {}) {
    const out = { sent: 0, failed: 0, dropped: 0 };
    const hour = now.getHours();
    if (!force && (hour < 7 || hour >= 21)) return out;
    const rows = await dbAll(`SELECT * FROM companion_push`).catch(() => []);
    const day = today(now);
    for (const row of rows) {
      const l = await ownLink(row.token);
      if (!l || !(await d.canRead(row.user_id, row.case_key).catch(() => false))) { await dbRun(`DELETE FROM companion_push WHERE token = ?`, [row.token]).catch(() => {}); out.dropped++; continue; }
      let events = [];
      try { events = CalendarExport.events((await d.loadCase(row.case_key)) || {}, { now }); } catch { continue; }
      const prefs = PhoneReminders.clean(JSON.parse(row.prefs || '{}'));
      let sent = PhoneReminders.prune(JSON.parse(row.sent || '[]'), events, day);
      let error = '', n = 0;
      for (const r of PhoneReminders.due(events, { today: day, prefs, sent })) {
        const m = PhoneReminders.message(r, prefs);
        try {
          const res = await WebPush.send(JSON.parse(row.sub), { ...m, url: targetFor(l, m.kind) }, await keys(), { subject: d.subject() });
          if (res.gone) { await dbRun(`DELETE FROM companion_push WHERE token = ?`, [row.token]).catch(() => {}); out.dropped++; sent = null; break; }
          if (!res.ok) { error = `The push service answered ${res.status}.`; out.failed++; continue; }
          sent.push(...r.mark); out.sent++; n++;
        } catch (e) { error = e.message; out.failed++; break; }   // offline mode or no internet: try again next time
      }
      if (sent) await dbRun(`UPDATE companion_push SET sent = ?, last_error = ?${n ? ', last_sent = ?' : ''} WHERE token = ?`, [JSON.stringify([...new Set(sent)]), error, ...(n ? [now.toISOString()] : []), row.token]).catch(() => {});
    }
    return out;
  }
  // The tests' way to run a pass now (only when the tests' stand-in push service is allowed)
  if (d.allowHttpLocal) app.post('/api/companion/reminders/check', async (req, res) => res.json(await check({ force: true }).catch(e => ({ error: e.message }))));
  if (!d.noTimer) {
    const t = setInterval(() => { check().catch(() => {}); }, 30 * 60 * 1000);
    t.unref?.();
    setTimeout(() => { check().catch(() => {}); }, 60 * 1000).unref?.();
  }
  return { check, keys };
}

module.exports = { mount };
