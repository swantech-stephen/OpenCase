// Before anything else: a package added by an update is installed here, not met as a stack trace below
if (!require('./modules/deps-check').ensure(__dirname).ok) process.exit(1);
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const crypto = require('crypto');
const AIProviders = require('./modules/ai-providers');
const LmStudioPool = require('./modules/lm-studio-pool');
const JobModels = require('./modules/job-models');
const FreeLaw = require('./modules/freelaw');
const CaseMembers = require('./modules/case-members');
const DemoCases = require('./modules/demo-cases');
const PrecedentSearch = require('./modules/precedent-search');
const PublicRecords = require('./modules/public-records');
const CloudVersions = require('./modules/cloud-versions');
const DeadlineDigest = require('./modules/deadline-digest');
const AppBundle = require('./modules/app-bundle');
const zlib = require('zlib');
const TOTP = require('./modules/totp');

const app = express();
const PORT = process.env.PORT || 13641;
// Local runs stay on loopback; Docker sets HOST=0.0.0.0 so the port mapping can reach the app.
const HOST = process.env.HOST || '127.0.0.1';
const PhoneLink = require('./modules/phone-link');
const NetworkLog = require('./modules/network-log');
const PluginManifest = require('./modules/plugin-manifest');

// Privacy mode (#316): every request the server makes goes through fetch, so wrapping it here logs each one for the
// Network panel and, while offline mode is on, refuses any host outside this computer and the local network.
const networkLog = NetworkLog.createLog({ max: 1000 });
let offlineMode = false;
{
  const realFetch = globalThis.fetch;
  const sizeOf = body => (typeof body === 'string' ? Buffer.byteLength(body) : body && typeof body.byteLength === 'number' ? body.byteLength : body && typeof body.size === 'number' ? body.size : 0);
  globalThis.fetch = async function loggedFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : input && (input.url || input.href) || String(input);
    const host = NetworkLog.hostOf(url);
    const local = NetworkLog.isLocalHost(host);
    const method = init.method || (input && input.method) || 'GET';
    if (offlineMode && !local) {
      networkLog.record({ url, method, sent: sizeOf(init.body), blocked: true });
      const err = new Error(NetworkLog.blockedMessage(host));
      err.status = 503; err.offline = true;
      throw err;
    }
    let res;
    try { res = await realFetch(input, init); }
    catch (err) { networkLog.record({ url, method, sent: sizeOf(init.body), failed: true }); throw err; }
    networkLog.record({ url, method, sent: sizeOf(init.body), received: Number(res.headers.get('content-length')) || 0, status: res.status });
    return res;
  };
}
// A known secret lets anyone forge a login token (including admin), so never fall back to one.
const JWT_SECRET_PLACEHOLDER = 'YOUR_SUPER_SECRET_RANDOM_KEY_HEREEE';
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === JWT_SECRET_PLACEHOLDER) {
  if (process.env.NODE_ENV === 'production') {
    console.error('JWT_SECRET must be set to a long random value in production (see docs/DEVELOPMENT.md). Refusing to start.');
    process.exit(1);
  }
  JWT_SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('JWT_SECRET is not set; using a random secret for this run, so logins reset on restart.');
}

if (!fs.existsSync('./data')) {
  fs.mkdirSync('./data');
}

const db = new sqlite3.Database('./data/users.db');

// Database Setup & Auto-Migration
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE,
      password TEXT,
      role TEXT DEFAULT 'user',
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Table to store exactly 1 case per user, including compression status
  db.run(`
    CREATE TABLE IF NOT EXISTS cases (
      user_id INTEGER PRIMARY KEY,
      case_data TEXT,
      is_compressed INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Table to store share links for cases
  db.run(`
    CREATE TABLE IF NOT EXISTS case_shares (
      user_id INTEGER PRIMARY KEY,
      token TEXT UNIQUE,
      permission TEXT DEFAULT 'view',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'`, () => {});
  db.run(`ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'pending'`, () => {});
  db.run(`ALTER TABLE cases ADD COLUMN is_compressed INTEGER DEFAULT 0`, () => {});
  // Each save gets the next version number; the copy it replaces goes to case_versions (issue #130)
  db.run(`ALTER TABLE cases ADD COLUMN version INTEGER DEFAULT 0`, () => {});
  db.run(`
    CREATE TABLE IF NOT EXISTS case_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      case_data TEXT,
      is_compressed INTEGER DEFAULT 0,
      version INTEGER DEFAULT 0,
      saved_at DATETIME,
      size INTEGER DEFAULT 0,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS case_versions_user ON case_versions(user_id, saved_at)`);

  // More than one case per account (issue #200). An account's first case is keyed by its user id; each further
  // case gets a negative key here, so case keys never collide with user ids. Every per-case table (cases,
  // case_versions, case_members, case_activity, case_shares) and the originals folder use the case key.
  db.run(`
    CREATE TABLE IF NOT EXISTS case_keys (
      id INTEGER PRIMARY KEY,
      owner_id INTEGER,
      name TEXT,
      archived INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Working together (issue #131): accounts invited to another account's case, and who saved what
  db.run(`
    CREATE TABLE IF NOT EXISTS case_members (
      owner_id INTEGER,
      member_id INTEGER,
      role TEXT DEFAULT 'viewer',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (owner_id, member_id),
      FOREIGN KEY(owner_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(member_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS case_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER,
      user_id INTEGER,
      email TEXT,
      summary TEXT,
      at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(owner_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Account security (issue #178): one row per signed-in browser, the sign-in history, two-factor sign-in, and
  // server-wide settings an admin can change (such as requiring two-factor sign-in)
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
      ip TEXT,
      user_agent TEXT,
      revoked INTEGER DEFAULT 0,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS login_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ip TEXT,
      user_agent TEXT,
      outcome TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  db.run(`CREATE INDEX IF NOT EXISTS login_events_user ON login_events(user_id, at)`);
  db.run(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`);
  db.run(`ALTER TABLE users ADD COLUMN totp_secret TEXT`, () => {});
  db.run(`ALTER TABLE users ADD COLUMN totp_enabled INTEGER DEFAULT 0`, () => {});
  db.run(`ALTER TABLE users ADD COLUMN totp_last_step INTEGER DEFAULT -1`, () => {});
  db.run(`ALTER TABLE users ADD COLUMN recovery_codes TEXT`, () => {});
});

// How many earlier cloud saves each user keeps (plus the newest of each day for CASE_VERSION_DAYS days)
const CASE_VERSIONS_KEEP = Math.max(0, parseInt(process.env.CASE_VERSIONS_KEEP, 10) || CloudVersions.DEFAULT_KEEP);
const CASE_VERSION_DAYS = Math.max(0, parseInt(process.env.CASE_VERSION_DAYS, 10) || CloudVersions.DEFAULT_DAYS);

// Increased payload limits to support compressed or base64 embedded payloads
// Only the case save needs a large body (compressed case with embedded exhibit images), and it
// is parsed after requireAuth so anonymous requests can't make the server buffer 200mb.
const CASE_SAVE_PATH = '/api/case/save';
const smallJson = express.json({ limit: '100kb' });
// The most a saved case may be, in MB (the compressed text, page images and all). Raise it for cases with many scans.
const MAX_CASE_MB = Math.max(1, Number(process.env.OPENCASE_MAX_CASE_MB) || 200);
const caseJsonBody = express.json({ limit: `${MAX_CASE_MB}mb` });
// A case over the limit gets an answer the page can explain, not the body parser's bare error page
const caseJson = (req, res, next) => caseJsonBody(req, res, (err) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) return res.status(413).json({ error: `The case is larger than the ${MAX_CASE_MB} MB this server takes.`, limitMb: MAX_CASE_MB });
  next(err);
});
// AI calls carry exhibit page images, so they get a larger limit too (also parsed after requireAuth)
const AI_CHAT_PATH = '/api/ai/chat';
const aiChatJson = express.json({ limit: '30mb' });
// The citation finder (#77) reads the text of every document in a case
const CITATIONS_PATH = '/api/freelaw/citations';
const citationsJson = express.json({ limit: '20mb' });
// Page images kept apart from the cloud copy (#1340) come many MB at a time; case-images-server.js reads those bodies
const CASE_IMAGES_PATH = /^\/api\/(case\/images(\/missing|\/get)?|shared\/[0-9a-f]{32}\/images)$/;
app.use((req, res, next) => ([CASE_SAVE_PATH, AI_CHAT_PATH, CITATIONS_PATH, '/api/citations/check', '/api/bridge/hello', '/api/bridge/result', '/api/bridge/call'].includes(req.path) || CASE_IMAGES_PATH.test(req.path) ? next() : smallJson(req, res, next)));
app.use(cookieParser());

// --- 1. AUTH MIDDLEWARES ---
const requireAuth = (req, res, next) => {
  const token = req.cookies.token;

  if (!token) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    return res.redirect('/login.html');
  }

  try {
    const verified = jwt.verify(token, JWT_SECRET);
    // Every sign-in is a session row (issue #178), so it can be listed and signed out from elsewhere
    if (!verified.sid || verified.purpose) throw new Error('not a session token');

    db.get(`SELECT u.id, u.email, u.role, u.status, u.totp_enabled, s.revoked, s.last_seen
            FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = ? AND s.id = ?`, [verified.id, verified.sid], (err, user) => {
      if (err || !user || user.revoked) {
        res.clearCookie('token');
        if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Signed out. Sign in again.' });
        return res.redirect('/login.html');
      }
      if (user.status !== 'approved') {
        res.clearCookie('token');
        if (req.path.startsWith('/api/')) {
          return res.status(403).json({ error: 'Account pending approval or denied.' });
        }
        return res.redirect('/login.html?error=pending');
      }
      // last_seen is kept to the nearest few minutes, so each request doesn't write
      if (Date.now() - Date.parse(`${String(user.last_seen).replace(" ", "T")}Z`) > 5 * 60 * 1000) {
        db.run(`UPDATE sessions SET last_seen = CURRENT_TIMESTAMP WHERE id = ?`, [verified.sid]);
      }
      req.sessionId = verified.sid;
      req.user = { id: user.id, email: user.email, role: user.role, status: user.status, twoFactor: user.totp_enabled === 1 };
      // When an admin requires two-factor sign-in, an account without it can only reach its security settings
      if (!req.user.twoFactor && requireTwoFactor && !TWO_FACTOR_EXEMPT.test(req.originalUrl)) {
        if (req.path.startsWith('/api/') || req.originalUrl.startsWith('/api/')) {
          return res.status(403).json({ error: 'Set up two-factor sign-in first (Security).', needsTwoFactor: true });
        }
      }
      next();
    });
  } catch (err) {
    res.clearCookie('token');
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    return res.redirect('/login.html');
  }
};

const requireAuthOrShare = (req, res, next) => {
  if (req.cookies.token) {
    return requireAuth(req, res, next);
  }
  // The no-account demo (/demo) only needs the front-end files; it never reaches a user's data
  if (req.cookies.demo === '1') {
    req.isDemo = true;
    return next();
  }
  const shareToken = req.cookies.share_token || req.query.share;
  if (shareToken && /^[0-9a-f]{32}$/.test(shareToken)) {
    return db.get(`SELECT user_id FROM case_shares WHERE token = ?`, [shareToken], (err, row) => {
      if (!err && row) {
        req.isShared = true;
        return next();
      }
      return res.redirect('/login.html?error=invalid_share');
    });
  }
  return requireAuth(req, res, next);
};

// Whether every account must use two-factor sign-in (an admin setting, kept in app_settings)
let requireTwoFactor = false;
db.get(`SELECT value FROM app_settings WHERE key = 'offline'`, [], (err, row) => { if (!err && row) offlineMode = row.value === '1'; });
db.get(`SELECT value FROM app_settings WHERE key = 'require_2fa'`, [], (err, row) => { if (!err && row) requireTwoFactor = row.value === '1'; });
// (an admin can still change the setting, so turning it on can't lock everyone out of it)
const TWO_FACTOR_EXEMPT = /^\/api\/(auth\/|account\/|admin\/settings$)/;

const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 64);
const clientAgent = req => String(req.headers['user-agent'] || '').slice(0, 300);
const logSignIn = (req, userId, outcome) => db.run(
  `INSERT INTO login_events (user_id, ip, user_agent, outcome) VALUES (?, ?, ?, ?)`, [userId, clientIp(req), clientAgent(req), outcome]);

// Starts a session for a signed-in user: a session row and the cookie that names it
function startSession(req, res, user, done) {
  const sid = crypto.randomBytes(16).toString('hex');
  db.run(`INSERT INTO sessions (id, user_id, ip, user_agent) VALUES (?, ?, ?, ?)`, [sid, user.id, clientIp(req), clientAgent(req)], (err) => {
    if (err) return res.status(500).json({ error: 'Could not start a session.' });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, sid }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, secure: true, sameSite: 'lax' });
    done();
  });
}

const requireAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    return next();
  }
  res.status(403).json({ error: 'Access denied. Admin required.' });
};

// --- 2. PUBLIC ROUTES & STATIC ASSETS ---
app.get('/login.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'login.html'));
});

app.use('/public', express.static(path.join(__dirname, 'public')));

// --- 3. AUTHENTICATION API ENDPOINTS ---
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Missing fields' });

  try {
    const hashedPassword = await bcrypt.hash(password, 10);

    db.get(`SELECT COUNT(*) as count FROM users`, async (err, row) => {
      const isFirstUser = row.count === 0;
      const role = isFirstUser ? 'admin' : 'user';
      const status = isFirstUser ? 'approved' : 'pending';

      db.run(
        `INSERT INTO users (email, password, role, status) VALUES (?, ?, ?, ?)`,
        [email, hashedPassword, role, status],
        function (err) {
          if (err) return res.status(400).json({ error: 'User already exists' });

          if (isFirstUser) {
            return startSession(req, res, { id: this.lastID, email, role }, () =>
              res.json({ success: true, message: 'Admin account created and logged in.', status: 'approved' }));
          }

          res.json({
            success: true,
            message: 'Registration submitted! Your account is pending admin approval.',
            status: 'pending'
          });
        }
      );
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  db.get(`SELECT * FROM users WHERE email = ?`, [email], async (err, user) => {
    if (err || !user) return res.status(400).json({ error: 'Invalid credentials' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      logSignIn(req, user.id, 'wrong password');
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    if (user.status === 'pending') {
      return res.status(403).json({ error: 'Your account is pending administrator approval.' });
    }
    if (user.status === 'rejected') {
      return res.status(403).json({ error: 'Your registration request was denied.' });
    }

    // Two-factor sign-in: the password only earns a short-lived ticket, exchanged for a session with a code
    if (user.totp_enabled === 1) {
      const ticket = jwt.sign({ id: user.id, purpose: '2fa' }, JWT_SECRET, { expiresIn: '5m' });
      return res.json({ success: false, twoFactor: true, ticket });
    }
    startSession(req, res, user, () => {
      logSignIn(req, user.id, 'signed in');
      res.json({ success: true, user: { id: user.id, email: user.email, role: user.role } });
    });
  });
});

// The second step of a two-factor sign-in: an authenticator code, or one of the recovery codes
app.post('/api/auth/2fa', async (req, res) => {
  const { ticket, code } = req.body || {};
  let claim;
  try { claim = jwt.verify(String(ticket || ''), JWT_SECRET); } catch { claim = null; }
  if (!claim || claim.purpose !== '2fa') return res.status(401).json({ error: 'That sign-in took too long. Enter your password again.' });
  try {
    const user = await dbGet(`SELECT * FROM users WHERE id = ?`, [claim.id]);
    if (!user || user.totp_enabled !== 1 || user.status !== 'approved') return res.status(401).json({ error: 'Enter your password again.' });
    const secret = decryptAiKeys(user.id, user.totp_secret)?.secret;
    const step = secret ? TOTP.verify(secret, code, { lastStep: Number(user.totp_last_step) }) : -1;
    let outcome = null;
    if (step >= 0) {
      await dbRun(`UPDATE users SET totp_last_step = ? WHERE id = ?`, [step, user.id]);
      outcome = 'signed in (two-factor)';
    } else {
      let hashes = [];
      try { hashes = JSON.parse(user.recovery_codes || '[]'); } catch { hashes = []; }
      const left = TOTP.useRecoveryCode(hashes, code);
      if (left) {
        await dbRun(`UPDATE users SET recovery_codes = ? WHERE id = ?`, [JSON.stringify(left), user.id]);
        outcome = `signed in (recovery code; ${left.length} left)`;
      }
    }
    if (!outcome) {
      logSignIn(req, user.id, 'wrong two-factor code');
      return res.status(400).json({ error: 'That code is not right. Try the current code from your authenticator app.' });
    }
    startSession(req, res, user, () => {
      logSignIn(req, user.id, outcome);
      res.json({ success: true, user: { id: user.id, email: user.email, role: user.role } });
    });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  try {
    const claim = jwt.verify(String(req.cookies.token || ''), JWT_SECRET);
    if (claim.sid) db.run(`UPDATE sessions SET revoked = 1 WHERE id = ?`, [claim.sid]);
  } catch { /* already invalid */ }
  res.clearCookie('token');
  res.clearCookie('caseOwner');
  res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  // caseOwner: the case this browser has open when it isn't the account's own (#131)
  const owner = Number(req.cookies.caseOwner);
  res.json({ user: req.user, needsTwoFactor: requireTwoFactor && !req.user.twoFactor, caseOwner: owner && owner !== req.user.id ? owner : null });
});

// --- Account security (issue #178) ---
const dbAllP = (sql, params) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || []))));

app.get('/api/account/security', requireAuth, async (req, res) => {
  try {
    const user = await dbGet(`SELECT totp_enabled, recovery_codes FROM users WHERE id = ?`, [req.user.id]);
    let left = 0;
    try { left = JSON.parse(user.recovery_codes || '[]').length; } catch { left = 0; }
    const sessions = await dbAllP(`SELECT id, created_at AS createdAt, last_seen AS lastSeen, ip, user_agent AS userAgent FROM sessions
      WHERE user_id = ? AND revoked = 0 AND created_at > datetime('now', '-7 days') ORDER BY last_seen DESC`, [req.user.id]);
    const history = await dbAllP(`SELECT at, ip, user_agent AS userAgent, outcome FROM login_events WHERE user_id = ? ORDER BY at DESC, id DESC LIMIT 30`, [req.user.id]);
    res.json({
      email: req.user.email,
      twoFactor: user.totp_enabled === 1,
      recoveryCodesLeft: left,
      required: requireTwoFactor,
      sessions: sessions.map(s => ({ ...s, current: s.id === req.sessionId, id: undefined, ref: crypto.createHash('sha256').update(s.id).digest('hex').slice(0, 16) })),
      history
    });
  } catch {
    res.status(500).json({ error: 'Could not load the security settings.' });
  }
});

// Starts setting up two-factor sign-in: a new secret, kept (encrypted) until a code from it is confirmed
app.post('/api/account/2fa/setup', requireAuth, async (req, res) => {
  if (req.user.twoFactor) return res.status(400).json({ error: 'Two-factor sign-in is already on.' });
  const secret = TOTP.newSecret();
  await dbRun(`UPDATE users SET totp_secret = ? WHERE id = ?`, [encryptAiKeys(req.user.id, { secret }), req.user.id]);
  res.json({ secret, otpauth: TOTP.otpauthUrl(secret, req.user.email) });
});

app.post('/api/account/2fa/enable', requireAuth, async (req, res) => {
  const user = await dbGet(`SELECT totp_secret FROM users WHERE id = ?`, [req.user.id]);
  const secret = decryptAiKeys(req.user.id, user?.totp_secret)?.secret;
  if (!secret) return res.status(400).json({ error: 'Start the setup again.' });
  const step = TOTP.verify(secret, (req.body || {}).code);
  if (step < 0) return res.status(400).json({ error: 'That code is not right. Check the time on your phone and try the current code.' });
  const codes = TOTP.newRecoveryCodes();
  await dbRun(`UPDATE users SET totp_enabled = 1, totp_last_step = ?, recovery_codes = ? WHERE id = ?`, [step, JSON.stringify(codes.map(TOTP.hashCode)), req.user.id]);
  logSignIn(req, req.user.id, 'two-factor sign-in turned on');
  res.json({ enabled: true, recoveryCodes: codes });
});

// Turning it off (or making new recovery codes) needs the password again
async function checkPassword(req, res) {
  const user = await dbGet(`SELECT password FROM users WHERE id = ?`, [req.user.id]);
  if (!user || !(await bcrypt.compare(String((req.body || {}).password || ''), user.password))) {
    res.status(400).json({ error: 'That password is not right.' });
    return false;
  }
  return true;
}

app.post('/api/account/2fa/disable', requireAuth, async (req, res) => {
  if (requireTwoFactor) return res.status(400).json({ error: 'Your administrator requires two-factor sign-in.' });
  if (!(await checkPassword(req, res))) return;
  await dbRun(`UPDATE users SET totp_enabled = 0, totp_secret = NULL, recovery_codes = NULL, totp_last_step = -1 WHERE id = ?`, [req.user.id]);
  logSignIn(req, req.user.id, 'two-factor sign-in turned off');
  res.json({ enabled: false });
});

app.post('/api/account/2fa/recovery-codes', requireAuth, async (req, res) => {
  if (!req.user.twoFactor) return res.status(400).json({ error: 'Two-factor sign-in is off.' });
  if (!(await checkPassword(req, res))) return;
  const codes = TOTP.newRecoveryCodes();
  await dbRun(`UPDATE users SET recovery_codes = ? WHERE id = ?`, [JSON.stringify(codes.map(TOTP.hashCode)), req.user.id]);
  res.json({ recoveryCodes: codes });
});

// Signs out every other browser (this one stays signed in)
app.post('/api/account/sessions/sign-out-others', requireAuth, async (req, res) => {
  await dbRun(`UPDATE sessions SET revoked = 1 WHERE user_id = ? AND id != ?`, [req.user.id, req.sessionId]);
  logSignIn(req, req.user.id, 'signed out other sessions');
  res.json({ success: true });
});

app.get('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
  res.json({ require2fa: requireTwoFactor, caseEncryption: CASE_ENCRYPTION });
});

app.put('/api/admin/settings', requireAuth, requireAdmin, async (req, res) => {
  const want = Boolean((req.body || {}).require2fa);
  await dbRun(`INSERT INTO app_settings (key, value) VALUES ('require_2fa', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [want ? '1' : '0']);
  requireTwoFactor = want;
  res.json({ require2fa: requireTwoFactor });
});

// --- 4. CASE API ENDPOINTS ---

// Which case a request works on (issue #131): the signed-in account's own, or one it was invited to, chosen with
// the caseOwner cookie (set by POST /api/case/open, so page images and original files follow it too). Sets
// req.caseOwnerId and req.caseRole ('owner', 'editor', 'contributor' or 'viewer').
// The caseOwner cookie holds a case key (#200): the account's id for its first case, a negative id for the others.
// req.caseUserId is the account that owns the case.
const caseTarget = (req, res, next) => {
  const key = Number(req.cookies.caseOwner) || req.user.id;
  caseAccessFor(req.user.id, key).then((access) => {
    if (!access) {
      res.clearCookie('caseOwner');
      return res.status(403).json({ error: 'You no longer have access to that case. Reload to go back to your own.', noAccess: true });
    }
    req.caseOwnerId = key;
    req.caseUserId = access.ownerId;
    req.caseRole = access.role;
    next();
  }, () => res.status(500).json({ error: 'Failed to check access to this case' }));
};

/** The account that owns a case key, or null when the key names no case */
async function caseOwnerOf(key) {
  key = Number(key);
  if (!key) return null;
  if (key > 0) return key;
  const row = await dbGet(`SELECT owner_id FROM case_keys WHERE id = ?`, [key]);
  return row ? row.owner_id : null;
}

/** { ownerId, role } for a user and a case key, or null when they have no access */
async function caseAccessFor(userId, key) {
  const ownerId = await caseOwnerOf(key);
  if (!ownerId) return null;
  if (ownerId === userId) return { ownerId, role: 'owner' };
  const row = await dbGet(`SELECT role FROM case_members WHERE owner_id = ? AND member_id = ?`, [key, userId]);
  return row ? { ownerId, role: row.role } : null;
}

/** "Smith v. Jones", or the case number, from a case object */
function caseTitleOf(c) {
  const i = (c && c.caseInfo) || {};
  return [i.plaintiff, i.defendant].map(x => String(x || '').trim()).filter(Boolean).join(' v. ') || String(i.caseNumber || '').trim();
}

/** The cases an account owns: its first case (its user id) and any others, oldest first */
async function ownCases(userId) {
  const keys = await dbAllP(`SELECT id, name, archived, created_at FROM case_keys WHERE owner_id = ? ORDER BY created_at, id DESC`, [userId]);
  const first = keys.find(k => k.id === userId) || { id: userId, name: null, archived: 0 };
  const list = [first, ...keys.filter(k => k.id !== userId)];
  const out = [];
  for (const k of list) {
    const row = await dbGet(`SELECT case_data, is_compressed, updated_at FROM cases WHERE user_id = ?`, [k.id]);
    const title = row ? caseTitleOf(caseObjectOf(k.id, row.case_data, row.is_compressed === 1)) : '';
    out.push({ id: k.id, custom: k.name || '', name: k.name || title || (k.id === userId ? 'My first case' : 'Untitled case'), title, archived: k.archived === 1, primary: k.id === userId, updatedAt: row ? row.updated_at : null });
  }
  return out;
}

/** The case object in a stored row, or null when it can't be read */
function caseObjectOf(ownerId, stored, compressed) {
  try {
    let text = openCase(ownerId, stored);
    if (compressed) text = zlib.gunzipSync(Buffer.from(String(text), 'base64')).toString('utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// The cloud copy's page images, kept apart from the case (#1340). OPENCASE_MAX_IMAGES_MB is the most one case's
// images may come to; OPENCASE_IMAGE_GRACE_HOURS is how long an image no saved copy refers to is kept.
const MAX_IMAGES_MB = Math.max(1, Number(process.env.OPENCASE_MAX_IMAGES_MB) || 4000);
const CaseImages = require('./modules/case-images-server');
const caseImages = CaseImages.create({
  db, dbRun: (...a) => dbRun(...a), dbGet: (...a) => dbGet(...a), dbAll: (...a) => dbAllP(...a),   // declared further down
  seal: (ownerId, text) => sealCase(ownerId, text), open: (ownerId, text) => openCase(ownerId, text),
  maxMb: MAX_IMAGES_MB, graceHours: process.env.OPENCASE_IMAGE_GRACE_HOURS == null ? 24 : Number(process.env.OPENCASE_IMAGE_GRACE_HOURS)
});
CaseImages.mount(app, {
  store: caseImages, requireAuth, caseTarget, canSave: role => CaseMembers.canSave(role), maxMb: MAX_IMAGES_MB,
  sharedOwner: async (token) => {
    if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return null;
    const row = await dbGet(`SELECT user_id FROM case_shares WHERE token = ?`, [token]);
    return row ? row.user_id : null;
  }
});

function logCaseActivity(ownerId, user, summary) {
  db.run(`INSERT INTO case_activity (owner_id, user_id, email, summary) VALUES (?, ?, ?, ?)`, [ownerId, user.id, user.email, summary], () => {
    db.run(`DELETE FROM case_activity WHERE owner_id = ? AND id NOT IN (SELECT id FROM case_activity WHERE owner_id = ? ORDER BY id DESC LIMIT 200)`, [ownerId, ownerId]);
  });
}

// Save or Update Case (UPSERT bound strictly to req.user.id)
// `baseVersion` is the cloud version this browser last saved or loaded. When the cloud copy has moved on since (a
// save from another device or browser), the save is refused with 409 unless `force` is set; either way the copy
// a save replaces is kept in case_versions (issue #130).
app.post(CASE_SAVE_PATH, requireAuth, caseTarget, caseJson, (req, res) => {
  const { caseData, isCompressed, baseVersion, force, caseOwner } = req.body;
  if (!caseData) return res.status(400).json({ error: 'No case data provided' });
  // A tab still showing another case than the one this browser has open now (#131)
  if (caseOwner != null && Number(caseOwner) !== req.caseOwnerId) {
    return res.status(409).json({ error: 'This browser switched to another case since this page loaded. Reload the page, then save again.', wrongCase: true });
  }
  if (!CaseMembers.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not save changes to it.' });

  const jsonString = typeof caseData === 'string' ? caseData : JSON.stringify(caseData);
  const compressedFlag = isCompressed ? 1 : 0;
  const userId = req.caseOwnerId;

  db.get(`SELECT case_data, is_compressed, updated_at, version, image_refs FROM cases WHERE user_id = ?`, [userId], async (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to save case to database' });
    const current = row ? Number(row.version) || 0 : 0;
    if (row && !force && Number(baseVersion) !== current) {
      return res.status(409).json({
        error: 'The cloud copy was saved from somewhere else since this case last synced.',
        conflict: true, cloudVersion: current, cloudSavedAt: row.updated_at
      });
    }
    // What this save changes, for the activity list; contributors can add and edit but not delete
    const before = row ? caseObjectOf(userId, row.case_data, row.is_compressed === 1) : null;
    const after = caseObjectOf(userId, jsonString, compressedFlag === 1);
    if (!CaseMembers.canDelete(req.caseRole)) {
      const removed = before && after ? CaseMembers.removals(before, after) : [];
      if (!after || removed.length) {
        return res.status(403).json({ error: after ? `Contributors can't delete. This save removes ${removed.join(', ')}; ask an editor, or put them back and save again.` : 'This save could not be checked.' });
      }
    }
    const summary = before && after ? CaseMembers.summarize(before, after) : 'saved the case';
    // Page images are kept apart (#1340): every one this copy refers to must have arrived first
    const imageRefs = after ? caseImages.refsOf(after) : [];
    if (imageRefs.length) {
      let lacking;
      try { lacking = await caseImages.missing(userId, imageRefs); } catch { return res.status(500).json({ error: 'Failed to save case to database' }); }
      if (lacking.length) return res.status(409).json({ error: `${lacking.length} page image${lacking.length === 1 ? " hasn't" : "s haven't"} reached the server yet.`, missingImages: lacking.slice(0, 5000) });
    }
    const refsText = imageRefs.length ? JSON.stringify(imageRefs) : null;
    const next = current + 1;
    const keepOld = (done) => {
      if (!row) return done();
      db.run(
        `INSERT INTO case_versions (user_id, case_data, is_compressed, version, saved_at, size, image_refs) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [userId, row.case_data, row.is_compressed, current, row.updated_at, String(row.case_data || '').length, row.image_refs || null],
        done
      );
    };
    keepOld((verr) => {
      if (verr) {
        console.error('Case version error:', verr);
        return res.status(500).json({ error: 'Failed to keep the previous cloud copy, so nothing was saved' });
      }
      db.run(
        `INSERT INTO cases (user_id, case_data, is_compressed, updated_at, version, image_refs)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           case_data = excluded.case_data,
           is_compressed = excluded.is_compressed,
           updated_at = CURRENT_TIMESTAMP,
           version = excluded.version,
           image_refs = excluded.image_refs`,
        [userId, sealCase(userId, jsonString), compressedFlag, next, refsText],
        function (serr) {
          if (serr) {
            console.error('Case save error:', serr);
            return res.status(500).json({ error: 'Failed to save case to database' });
          }
          pruneCaseVersions(userId);
          logCaseActivity(userId, req.user, summary);
          res.json({ success: true, version: next, message: 'Case successfully saved to cloud!' });
        }
      );
    });
  });
});

function pruneCaseVersions(userId) {
  // Once the copies no longer kept are gone, so are the page images only they used
  const collect = () => caseImages.collect(userId).catch(err => console.error('Case images (collect):', err && err.message));
  db.all(`SELECT id, saved_at AS savedAt FROM case_versions WHERE user_id = ?`, [userId], (err, rows) => {
    if (err || !rows) return;
    const keep = CloudVersions.toKeep(rows, { keep: CASE_VERSIONS_KEEP, days: CASE_VERSION_DAYS });
    const drop = rows.filter(r => !keep.has(r.id)).map(r => r.id);
    if (drop.length) db.run(`DELETE FROM case_versions WHERE user_id = ? AND id IN (${drop.map(() => '?').join(',')})`, [userId, ...drop], collect);
    else collect();
  });
}

// Earlier cloud saves, newest first (without their data)
app.get('/api/case/versions', requireAuth, caseTarget, (req, res) => {
  db.all(`SELECT id, version, saved_at AS savedAt, size FROM case_versions WHERE user_id = ? ORDER BY saved_at DESC, id DESC`, [req.caseOwnerId], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to list cloud versions' });
    res.json({ versions: rows || [] });
  });
});

// One earlier cloud save, as /api/case/load returns the current one
app.get('/api/case/versions/:id', requireAuth, caseTarget, (req, res) => {
  db.get(`SELECT case_data, is_compressed, version, saved_at FROM case_versions WHERE user_id = ? AND id = ?`, [req.caseOwnerId, Number(req.params.id)], (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to load that version' });
    if (!row) return res.status(404).json({ error: 'That version was not found.' });
    res.json({ caseData: openCase(req.caseOwnerId, row.case_data), isCompressed: row.is_compressed === 1, version: row.version, savedAt: row.saved_at });
  });
});

// Load Case (Fetches ONLY the authenticated user's row)
app.get('/api/case/load', requireAuth, caseTarget, (req, res) => {
  db.get(`SELECT case_data, is_compressed, updated_at, version FROM cases WHERE user_id = ?`, [req.caseOwnerId], (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to load case data' });
    if (!row) return res.status(404).json({ error: 'No cloud case saved yet for this account.' });

    res.json({ 
      caseData: openCase(req.caseOwnerId, row.case_data),
      isCompressed: row.is_compressed === 1,
      updatedAt: row.updated_at,
      version: Number(row.version) || 0
    });
  });
});

// --- 4a. WORKING TOGETHER (issue #131) ---

// Who has access to the case this browser has open, and its recent changes. Only the owner sees invitations'
// controls; members see the list.
app.get('/api/case/members', requireAuth, caseTarget, (req, res) => {
  db.get(`SELECT email FROM users WHERE id = ?`, [req.caseUserId], (err, owner) => {
    if (err || !owner) return res.status(500).json({ error: 'Failed to list who has access' });
    db.all(`SELECT u.id, u.email, m.role, m.created_at AS invitedAt FROM case_members m JOIN users u ON u.id = m.member_id WHERE m.owner_id = ? ORDER BY u.email`, [req.caseOwnerId], (merr, members) => {
      if (merr) return res.status(500).json({ error: 'Failed to list who has access' });
      db.all(`SELECT email, summary, at FROM case_activity WHERE owner_id = ? ORDER BY id DESC LIMIT 30`, [req.caseOwnerId], (aerr, activity) => {
        ownCases(req.caseUserId).then(cases => {
          const here = cases.find(c => c.id === req.caseOwnerId);
          const active = cases.filter(c => !c.archived).length;
          res.json({ ownerId: req.caseOwnerId, ownerEmail: owner.email, role: req.caseRole, you: req.user.id, youEmail: req.user.email, members: members || [], activity: activity || [],
            caseName: here ? (req.caseRole === 'owner' ? here.name : here.custom || here.title) : '', caseCount: req.caseRole === 'owner' ? active : 1 });
        }, () => res.status(500).json({ error: 'Failed to list access' }));
      });
    });
  });
});

// Invite an account to the open case (yours), or change its role
app.post('/api/case/members', requireAuth, caseTarget, async (req, res) => {
  if (req.caseRole !== 'owner') return res.status(403).json({ error: 'Only the owner can invite people to this case.' });
  const email = String(req.body?.email || '').trim().toLowerCase();
  const role = String(req.body?.role || '');
  if (!CaseMembers.isRole(role)) return res.status(400).json({ error: 'Choose editor, contributor or viewer.' });
  db.get(`SELECT id, email, status FROM users WHERE lower(email) = ?`, [email], (err, user) => {
    if (err) return res.status(500).json({ error: 'Failed to invite' });
    if (!user || user.status !== 'approved') return res.status(404).json({ error: `No approved account uses ${email || 'that address'}. They need to sign up first.` });
    if (user.id === req.user.id) return res.status(400).json({ error: "That's your own account." });
    db.run(`INSERT INTO case_members (owner_id, member_id, role) VALUES (?, ?, ?) ON CONFLICT(owner_id, member_id) DO UPDATE SET role = excluded.role`, [req.caseOwnerId, user.id, role], (ierr) => {
      if (ierr) return res.status(500).json({ error: 'Failed to invite' });
      res.json({ success: true, member: { id: user.id, email: user.email, role } });
    });
  });
});

app.delete('/api/case/members/:id', requireAuth, caseTarget, (req, res) => {
  if (req.caseRole !== 'owner') return res.status(403).json({ error: 'Only the owner can remove people from this case.' });
  db.run(`DELETE FROM case_members WHERE owner_id = ? AND member_id = ?`, [req.caseOwnerId, Number(req.params.id)], (err) => {
    if (err) return res.status(500).json({ error: 'Failed to remove access' });
    res.json({ success: true });
  });
});

// Cases other accounts invited you to
app.get('/api/case/shared-with-me', requireAuth, (req, res) => {
  db.all(`SELECT m.owner_id AS ownerId, u.email AS ownerEmail, k.name, m.role, c.updated_at AS updatedAt, c.case_data, c.is_compressed
          FROM case_members m LEFT JOIN case_keys k ON k.id = m.owner_id
          JOIN users u ON u.id = COALESCE(k.owner_id, m.owner_id) LEFT JOIN cases c ON c.user_id = m.owner_id
          WHERE m.member_id = ? AND COALESCE(k.archived, 0) = 0 ORDER BY u.email, m.owner_id`, [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to list shared cases' });
    const cases = (rows || []).map(({ case_data, is_compressed, ...r }) => ({
      ...r, name: r.name || (case_data ? caseTitleOf(caseObjectOf(r.ownerId, case_data, is_compressed === 1)) : '') || ''
    }));
    res.json({ cases, current: Number(req.cookies.caseOwner) || req.user.id });
  });
});

// Switch this browser to a case: your own (owner = your id) or one you were invited to
app.post('/api/case/open', requireAuth, async (req, res) => {
  const owner = Number(req.body?.owner) || req.user.id;
  const cookie = { httpOnly: true, secure: true, sameSite: 'lax' };
  if (owner === req.user.id) { res.clearCookie('caseOwner'); return res.json({ ownerId: owner, role: 'owner' }); }
  try {
    const access = await caseAccessFor(req.user.id, owner);
    if (!access) return res.status(403).json({ error: "You don't have access to that case." });
    res.cookie('caseOwner', String(owner), cookie);
    res.json({ ownerId: owner, role: access.role });
  } catch {
    res.status(500).json({ error: 'Failed to open that case' });
  }
});

// --- Your cases (issue #200) ---
app.get('/api/cases', requireAuth, async (req, res) => {
  try {
    res.json({ cases: await ownCases(req.user.id), current: Number(req.cookies.caseOwner) || req.user.id });
  } catch {
    res.status(500).json({ error: 'Failed to list your cases' });
  }
});

// One search across every matter the account owns (#1371): the saved copies, read here and never sent anywhere.
// `skip` lists the matters the page has already searched itself (the open one, and those with a copy in the browser).
app.get('/api/cases/search', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').slice(0, 200);
    const skip = new Set(String(req.query.skip || '').split(',').map(Number).filter(Number.isFinite));
    const cases = [];
    for (const c of await ownCases(req.user.id)) {
      if (c.archived || skip.has(c.id)) continue;
      const data = await loadCaseFor(c.id).catch(() => null);
      if (data) cases.push({ id: c.id, name: c.name, data });
    }
    // Matters other people shared with this account (#1381), marked with whose they are
    const shared = await dbAllP(`SELECT m.owner_id AS id, k.name, u.email FROM case_members m LEFT JOIN case_keys k ON k.id = m.owner_id
      JOIN users u ON u.id = COALESCE(k.owner_id, m.owner_id) WHERE m.member_id = ? AND COALESCE(k.archived, 0) = 0 ORDER BY m.owner_id`, [req.user.id]);
    let sharedSearched = 0;
    for (const c of shared) {
      if (skip.has(c.id) || cases.some(x => x.id === c.id)) continue;
      const data = await loadCaseFor(c.id).catch(() => null);
      if (!data) continue;
      sharedSearched++;
      cases.push({ id: c.id, name: c.name || caseTitleOf(data), data, sharedBy: c.email });
    }
    res.json({ ...require('./modules/case-search').searchMany(cases, q), sharedSearched });
  } catch {
    res.status(500).json({ error: 'Failed to search your matters' });
  }
});

const caseNameOf = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 120);

app.post('/api/cases', requireAuth, async (req, res) => {
  try {
    const row = await dbGet(`SELECT MIN(id) AS low FROM case_keys`, []);
    const id = Math.min(Number(row && row.low) || 0, 0) - 1;
    await dbRun(`INSERT INTO case_keys (id, owner_id, name) VALUES (?, ?, ?)`, [id, req.user.id, caseNameOf(req.body?.name) || null]);
    res.json({ id });
  } catch {
    res.status(500).json({ error: 'Failed to create the case' });
  }
});

// Rename, archive or restore one of your cases
app.patch('/api/cases/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  try {
    if (await caseOwnerOf(id) !== req.user.id) return res.status(404).json({ error: 'No such case.' });
    if (id === req.user.id && req.body?.archived) return res.status(400).json({ error: "Your first case can't be archived." });
    const cur = (await dbGet(`SELECT name, archived FROM case_keys WHERE id = ?`, [id])) || { name: null, archived: 0 };
    const name = req.body && 'name' in req.body ? caseNameOf(req.body.name) || null : cur.name;
    const archived = req.body && 'archived' in req.body ? (req.body.archived ? 1 : 0) : cur.archived;
    await dbRun(`INSERT INTO case_keys (id, owner_id, name, archived) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, archived = excluded.archived`,
      [id, req.user.id, name, archived]);
    if (archived && Number(req.cookies.caseOwner) === id) res.clearCookie('caseOwner');
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update the case' });
  }
});

// Delete an archived case for good: its cloud copy, versions, sharing, activity and original files
app.delete('/api/cases/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  try {
    if (id === req.user.id || await caseOwnerOf(id) !== req.user.id) return res.status(404).json({ error: 'No such case.' });
    const k = await dbGet(`SELECT archived FROM case_keys WHERE id = ?`, [id]);
    if (!k || k.archived !== 1) return res.status(400).json({ error: 'Archive the case before deleting it.' });
    for (const [table, col] of [['cases', 'user_id'], ['case_versions', 'user_id'], ['case_shares', 'user_id'], ['case_members', 'owner_id'], ['case_activity', 'owner_id'], ['case_images', 'owner_id'], ['case_keys', 'id']]) {
      await dbRun(`DELETE FROM ${table} WHERE ${col} = ?`, [id]);
    }
    await fs.promises.rm(userOriginalsDir(id), { recursive: true, force: true });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete the case' });
  }
});

// Who else has this case open: each open page checks in every 30 seconds
const casePresence = new Map(); // ownerId -> Map(userId -> { email, at })
const PRESENCE_MS = 75 * 1000;
app.post('/api/case/presence', requireAuth, caseTarget, (req, res) => {
  const now = Date.now();
  let here = casePresence.get(req.caseOwnerId);
  if (!here) casePresence.set(req.caseOwnerId, (here = new Map()));
  here.set(req.user.id, { email: req.user.email, at: now });
  for (const [id, p] of here) if (now - p.at > PRESENCE_MS) here.delete(id);
  const others = [...here].filter(([id]) => id !== req.user.id).map(([, p]) => p.email);
  // The cloud copy's version and its last save, so open pages can pick up each other's saves (#201)
  db.get(`SELECT version FROM cases WHERE user_id = ?`, [req.caseOwnerId], (err, row) => {
    db.get(`SELECT email, summary, at, user_id AS userId FROM case_activity WHERE owner_id = ? ORDER BY id DESC LIMIT 1`, [req.caseOwnerId], (aerr, last) => {
      res.json({
        others,
        version: Number(row && row.version) || 0,
        lastSave: last ? { email: last.email, summary: last.summary, at: last.at, byYou: last.userId === req.user.id } : null,
      });
    });
  });
});

// --- 4b. LINK SHARING API ENDPOINTS ---

// Get current share status/link for authenticated user
app.get('/api/case/share', requireAuth, caseTarget, (req, res) => {
  db.get(`SELECT token, created_at FROM case_shares WHERE user_id = ?`, [req.caseOwnerId], (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to query share link' });
    if (!row) return res.json({ shared: false });
    const shareUrl = `${req.protocol}://${req.get('host')}/shared/${row.token}`;
    res.json({ shared: true, token: row.token, shareUrl, createdAt: row.created_at });
  });
});

// Create or regenerate share link for authenticated user
app.post('/api/case/share', requireAuth, caseTarget, (req, res) => {
  if (req.caseRole !== 'owner') return res.status(403).json({ error: 'Only the owner can share a read-only link.' });
  const token = crypto.randomBytes(16).toString('hex');
  db.run(
    `INSERT INTO case_shares (user_id, token, permission, created_at)
     VALUES (?, ?, 'view', CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       token = excluded.token,
       created_at = CURRENT_TIMESTAMP`,
    [req.caseOwnerId, token],
    function (err) {
      if (err) return res.status(500).json({ error: 'Failed to create share link' });
      const shareUrl = `${req.protocol}://${req.get('host')}/shared/${token}`;
      res.json({ success: true, token, shareUrl });
    }
  );
});

// Revoke/disable share link for authenticated user
app.delete('/api/case/share', requireAuth, caseTarget, (req, res) => {
  if (req.caseRole !== 'owner') return res.status(403).json({ error: 'Only the owner can turn off the link.' });
  db.run(`DELETE FROM case_shares WHERE user_id = ?`, [req.caseOwnerId], function (err) {
    if (err) return res.status(500).json({ error: 'Failed to revoke share link' });
    res.json({ success: true, message: 'Share link disabled' });
  });
});

// Public read-only endpoint for shared case
app.get('/api/shared/:token', (req, res) => {
  const token = req.params.token;
  if (!token || !/^[0-9a-f]{32}$/.test(token)) {
    return res.status(400).json({ error: 'Invalid share token' });
  }

  db.get(
    `SELECT c.user_id, c.case_data, c.is_compressed, c.updated_at, s.created_at as shared_at
     FROM case_shares s
     JOIN cases c ON c.user_id = s.user_id
     WHERE s.token = ?`,
    [token],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Failed to load shared case' });
      if (!row) return res.status(404).json({ error: 'Shared case not found or link has expired' });

      res.json({
        caseData: openCase(row.user_id, row.case_data),
        isCompressed: row.is_compressed === 1,
        readOnly: true,
        updatedAt: row.updated_at,
        sharedAt: row.shared_at
      });
    }
  );
});

// --- 4b. ORIGINAL FILES API ---
// Uploaded exhibits and answers keep their original bytes here, per user, outside the case JSON.
// The case only holds a small reference ({ id, name, type, size, sha256, ... }) to each file.
const ORIGINALS_DIR = path.resolve('./data/originals');
const MAX_ORIGINAL_BYTES = (Number(process.env.MAX_ORIGINAL_MB) || 100) * 1024 * 1024;
const MAX_USER_ORIGINALS_BYTES = (Number(process.env.MAX_USER_ORIGINALS_MB) || 2048) * 1024 * 1024;
const ORIGINAL_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Each user's files live in their own folder, named by the numeric user id from the verified session
function userOriginalsDir(userId) {
  const dir = path.resolve(ORIGINALS_DIR, String(Number(userId)));
  if (path.dirname(dir) !== ORIGINALS_DIR) throw new Error('Invalid user folder');
  return dir;
}

// Only ids this server generated are accepted, so a request can't point outside the user's folder
function originalPaths(userId, id) {
  if (!ORIGINAL_ID_PATTERN.test(id)) return null;
  const dir = userOriginalsDir(userId);
  return { dir, data: path.join(dir, `${id}.bin`), meta: path.join(dir, `${id}.json`) };
}

function headerValue(req, name) {
  const raw = req.get(name);
  if (!raw) return '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

function cleanFileName(name) {
  const cleaned = String(name || '')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/^.*[\\/]/, '')
    .trim()
    .slice(0, 255);
  return cleaned || 'original';
}

function cleanMimeType(type) {
  const value = String(type || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value) && value.length <= 100
    ? value
    : 'application/octet-stream';
}

async function userOriginalsBytes(dir) {
  let total = 0;
  const names = await fs.promises.readdir(dir).catch(() => []);
  for (const name of names.filter((n) => n.endsWith('.bin'))) {
    const stat = await fs.promises.stat(path.join(dir, name)).catch(() => null);
    if (stat) total += stat.size;
  }
  return total;
}

// Upload: the request body is the file itself, streamed to disk unchanged.
// Details travel in headers: X-File-Name (URI-encoded), X-File-Type, X-File-Last-Modified (ms),
// and optionally X-File-Sha256, which the server checks against what it received.
app.post('/api/originals', requireAuth, caseTarget, async (req, res) => {
  let tmpPath = null;
  try {
    const declared = Number(req.get('content-length'));
    if (declared > MAX_ORIGINAL_BYTES) {
      return res.status(413).json({ error: `File is larger than the ${Math.round(MAX_ORIGINAL_BYTES / 1024 / 1024)} MB limit.` });
    }

    const id = crypto.randomUUID();
    // Files added to a shared case are kept with the case, under its owner's storage (#131)
    if (!CaseMembers.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add files to it.' });
    const paths = originalPaths(req.caseOwnerId, id);
    await fs.promises.mkdir(paths.dir, { recursive: true });
    if (declared && (await userOriginalsBytes(paths.dir)) + declared > MAX_USER_ORIGINALS_BYTES) {
      return res.status(413).json({ error: 'Your stored originals have reached the storage limit.' });
    }

    tmpPath = path.join(paths.dir, `${id}.part`);
    const hash = crypto.createHash('sha256');
    let size = 0;
    let tooLarge = false;
    const out = fs.createWriteStream(tmpPath);

    await new Promise((resolve, reject) => {
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_ORIGINAL_BYTES) {
          tooLarge = true;
          req.unpipe(out);
          out.destroy();
          req.resume();
          return resolve();
        }
        hash.update(chunk);
      });
      req.on('error', reject);
      req.on('aborted', () => reject(new Error('Upload aborted')));
      out.on('error', reject);
      out.on('finish', resolve);
      req.pipe(out);
    });

    if (tooLarge) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      return res.status(413).json({ error: `File is larger than the ${Math.round(MAX_ORIGINAL_BYTES / 1024 / 1024)} MB limit.` });
    }
    if (size === 0) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      return res.status(400).json({ error: 'The file is empty.' });
    }

    const sha256 = hash.digest('hex');
    const claimed = req.get('x-file-sha256');
    if (claimed && claimed.toLowerCase() !== sha256) {
      await fs.promises.unlink(tmpPath).catch(() => {});
      return res.status(400).json({ error: 'The file changed in transit (checksum mismatch). Please try again.' });
    }

    const lastModified = Number(req.get('x-file-last-modified'));
    const original = {
      id,
      name: cleanFileName(headerValue(req, 'x-file-name')),
      type: cleanMimeType(headerValue(req, 'x-file-type')),
      size,
      sha256,
      lastModified: Number.isFinite(lastModified) && lastModified > 0 ? lastModified : null,
      uploadedAt: new Date().toISOString()
    };

    await fs.promises.writeFile(paths.meta, JSON.stringify(original));
    await fs.promises.rename(tmpPath, paths.data);
    tmpPath = null;
    res.json({ original });
  } catch (err) {
    if (tmpPath) await fs.promises.unlink(tmpPath).catch(() => {});
    console.error('Original upload error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Failed to store the original file' });
  }
});

// Download: only files in the signed-in user's own folder can be found.
// ?inline=1 lets the page viewer play an audio or video original in place (sendFile answers the range
// requests used for seeking); every other type is always sent as a download.
app.get('/api/originals/:id', requireAuth, caseTarget, async (req, res) => {
  const paths = originalPaths(req.caseOwnerId, req.params.id);
  if (!paths) return res.status(404).json({ error: 'Original not found' });

  try {
    const meta = JSON.parse(await fs.promises.readFile(paths.meta, 'utf8'));
    await fs.promises.access(paths.data);

    const asciiName = meta.name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\%]/g, '_');
    const playable = req.query.inline === '1' && /^(audio|video)\//.test(meta.type);
    res.set({
      'Content-Type': meta.type,
      'Content-Disposition': `${playable ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
      'Content-Security-Policy': 'sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'X-File-Sha256': meta.sha256
    });
    res.sendFile(paths.data, { dotfiles: 'allow' }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'Original not found' });
    });
  } catch {
    res.status(404).json({ error: 'Original not found' });
  }
});

// --- Free Law Project tools (issue #77) -------------------------------------------------------------
// Doctor (https://github.com/freelawproject/doctor) and an eyecite service (freelaw/citations) run beside SuperSuit
// in Docker. Both are optional: DOCTOR_URL and CITATIONS_URL point at them, and without them these routes say
// the tool isn't set up.
const DOCTOR_URL = (process.env.DOCTOR_URL || '').replace(/\/+$/, '');
const CITATIONS_URL = (process.env.CITATIONS_URL || '').replace(/\/+$/, '');
const FREELAW_STATUS_MS = 60 * 1000;
let freelawStatus = { at: 0, value: null };

async function serviceUp(url) {
  if (!url) return false;
  try {
    const res = await fetch(url + '/', { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

app.get('/api/freelaw/status', requireAuth, async (req, res) => {
  if (!freelawStatus.value || Date.now() - freelawStatus.at > FREELAW_STATUS_MS) {
    const [doctor, citations] = await Promise.all([serviceUp(DOCTOR_URL), serviceUp(CITATIONS_URL)]);
    freelawStatus = { at: Date.now(), value: { doctor, citations } };
  }
  res.json(freelawStatus.value);
});

/** A stored original of this user, as { meta, bytes }, or null */
async function readOriginal(userId, id) {
  const paths = originalPaths(userId, String(id || ''));
  if (!paths) return null;
  try {
    const meta = JSON.parse(await fs.promises.readFile(paths.meta, 'utf8'));
    return { meta, bytes: await fs.promises.readFile(paths.data) };
  } catch {
    return null;
  }
}

/** Sends one stored original to a Doctor endpoint as the multipart field "file" (Doctor goes by the file name) */
async function callDoctor(endpoint, original, timeoutMs) {
  const form = new FormData();
  form.append('file', new Blob([original.bytes], { type: original.meta.type || 'application/octet-stream' }), original.meta.name);
  const res = await fetch(DOCTOR_URL + endpoint, { method: 'POST', body: form, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { ok: res.ok, status: res.status, json, text };
}

const doctorMissing = (res) => res.status(503).json({ error: 'Doctor is not set up on this server. See docs/DEVELOPMENT.md (Free Law Project tools).' });

// X-Ray, through Doctor: text that is still in the PDF under a black box
app.post('/api/freelaw/redactions/:id', requireAuth, caseTarget, async (req, res) => {
  if (!DOCTOR_URL) return doctorMissing(res);
  const original = await readOriginal(req.caseOwnerId, req.params.id);
  if (!original) return res.status(404).json({ error: 'Original not found' });
  if (!/\.pdf$/i.test(original.meta.name) && original.meta.type !== 'application/pdf') return res.status(400).json({ error: 'Only PDFs can be checked for redactions.' });
  try {
    const out = await callDoctor('/utils/check-redactions/pdf/', original, 120000);
    if (!out.ok || !out.json || out.json.error) return res.status(502).json({ error: `Doctor could not check this PDF${out.json && out.json.msg ? `: ${out.json.msg}` : ''}.` });
    res.json({ findings: FreeLaw.redactionFindings(out.json) });
  } catch (err) {
    res.status(502).json({ error: `Doctor did not answer (${err.message}).` });
  }
});

// Text from files the browser can't read (Word 97-2003 .doc, WordPerfect, RTF), OCR included where Doctor has it
app.post('/api/freelaw/text/:id', requireAuth, caseTarget, async (req, res) => {
  if (!DOCTOR_URL) return doctorMissing(res);
  const original = await readOriginal(req.caseOwnerId, req.params.id);
  if (!original) return res.status(404).json({ error: 'Original not found' });
  try {
    const out = await callDoctor('/extract/doc/text/?ocr_available=True', original, 300000);
    if (!out.ok || !out.json) return res.status(502).json({ error: 'Doctor could not read this file.' });
    if (out.json.err) return res.status(502).json({ error: `Doctor could not read this file: ${out.json.err}` });
    res.json({ text: String(out.json.content || ''), pageCount: Number(out.json.page_count) || null, byOcr: Boolean(out.json.extracted_by_ocr) });
  } catch (err) {
    res.status(502).json({ error: `Doctor did not answer (${err.message}).` });
  }
});

// Transcription (issue #213): a Whisper service beside SuperSuit (openai-whisper-asr-webservice, or anything with
// the same /asr API), so recordings never leave the server. A long recording takes a while, so starting one gives a
// job id to poll. TRANSCRIBE_DIARIZE=1 asks for speaker labels (needs the whisperx engine).
const TRANSCRIBE_URL = (process.env.TRANSCRIBE_URL || '').replace(/\/+$/, '');
const TRANSCRIBE_MODEL = process.env.TRANSCRIBE_MODEL || '';
const TRANSCRIBE_ENGINE = process.env.TRANSCRIBE_ENGINE || 'Whisper';
const transcribeJobs = new Map();
let transcribeStatus = { at: 0, value: null };

app.get('/api/transcribe/status', requireAuth, async (req, res) => {
  if (!transcribeStatus.value || Date.now() - transcribeStatus.at > FREELAW_STATUS_MS) {
    transcribeStatus = { at: Date.now(), value: { available: await serviceUp(TRANSCRIBE_URL) } };
  }
  res.json(transcribeStatus.value);
});

app.post('/api/transcribe/:id', requireAuth, caseTarget, async (req, res) => {
  if (!TRANSCRIBE_URL) return res.status(503).json({ error: 'Transcription is not set up on this server. See docs/DEVELOPMENT.md (Transcription).' });
  const original = await readOriginal(req.caseOwnerId, req.params.id);
  if (!original) return res.status(404).json({ error: 'Original not found' });
  const id = crypto.randomBytes(12).toString('hex');
  const job = { owner: req.user.id, state: 'running', started: Date.now(), json: null, error: '' };
  transcribeJobs.set(id, job);
  // Finished jobs are kept an hour for the browser to collect
  for (const [k, j] of transcribeJobs) if (j.state !== 'running' && Date.now() - j.started > 3600 * 1000) transcribeJobs.delete(k);
  (async () => {
    try {
      const form = new FormData();
      form.append('audio_file', new Blob([original.bytes], { type: original.meta.type || 'application/octet-stream' }), original.meta.name);
      const params = new URLSearchParams({ task: 'transcribe', output: 'json', encode: 'true' });
      if (process.env.TRANSCRIBE_DIARIZE === '1') params.set('diarize', 'true');
      const out = await fetch(`${TRANSCRIBE_URL}/asr?${params}`, { method: 'POST', body: form, signal: AbortSignal.timeout(4 * 3600 * 1000) });
      const text = await out.text();
      if (!out.ok) throw new Error(`the transcription service answered ${out.status}`);
      job.json = JSON.parse(text);
      job.state = 'done';
    } catch (err) {
      job.state = 'error';
      job.error = `Transcription failed: ${err.message}`;
    }
  })();
  res.json({ job: id });
});

app.get('/api/transcribe/jobs/:job', requireAuth, (req, res) => {
  const job = transcribeJobs.get(req.params.job);
  if (!job || job.owner !== req.user.id) return res.status(404).json({ error: 'No such transcription' });
  res.json({ state: job.state, seconds: Math.round((Date.now() - job.started) / 1000), error: job.error || undefined,
    result: job.state === 'done' ? job.json : undefined, model: TRANSCRIBE_MODEL, engine: TRANSCRIBE_ENGINE });
});

// Dictation (issue #352): a short clip from the microphone, transcribed by the same Whisper service, so the audio
// stays on this server. Nothing is stored; the text goes back to the field it was spoken into.
app.post('/api/dictate', requireAuth, express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
  if (!TRANSCRIBE_URL) return res.status(503).json({ error: 'Transcription is not set up on this server. See docs/DEVELOPMENT.md (Transcription).' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'No audio was received.' });
  try {
    const type = String(req.headers['content-type'] || 'audio/webm').split(';')[0];
    const form = new FormData();
    form.append('audio_file', new Blob([req.body], { type }), `dictation.${type.split('/')[1] || 'webm'}`);
    const params = new URLSearchParams({ task: 'transcribe', output: 'json', encode: 'true' });
    if (typeof req.query.language === 'string' && /^[a-z]{2}$/.test(req.query.language)) params.set('language', req.query.language);
    const out = await fetch(`${TRANSCRIBE_URL}/asr?${params}`, { method: 'POST', body: form, signal: AbortSignal.timeout(10 * 60 * 1000) });
    const text = await out.text();
    if (!out.ok) return res.status(502).json({ error: `The transcription service answered ${out.status}.` });
    let json;
    try { json = JSON.parse(text); } catch { json = { text }; }
    res.json({ text: String(json.text || '').trim() });
  } catch (err) {
    res.status(502).json({ error: `Transcription failed: ${err.message}` });
  }
});

// eyecite: legal citations in a piece of text
app.post(CITATIONS_PATH, requireAuth, citationsJson, async (req, res) => {
  if (!CITATIONS_URL) return res.status(503).json({ error: 'The citation finder is not set up on this server. See docs/DEVELOPMENT.md (Free Law Project tools).' });
  const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 5000000) : '';
  try {
    const r = await fetch(CITATIONS_URL + '/citations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(120000) });
    const json = await r.json().catch(() => null);
    if (!r.ok || !json || !Array.isArray(json.citations)) return res.status(502).json({ error: 'The citation finder could not read this text.' });
    res.json({ citations: json.citations });
  } catch (err) {
    res.status(502).json({ error: `The citation finder did not answer (${err.message}).` });
  }
});

// --- 5. ADMIN ENDPOINTS & ROUTE ---
app.get('/admin', requireAuth, requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  db.all(`SELECT id, email, role, status, created_at FROM users ORDER BY created_at DESC`, (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch users' });
    res.json({ users: rows });
  });
});

app.post('/api/admin/approve', requireAuth, requireAdmin, (req, res) => {
  const { userId } = req.body;
  db.run(`UPDATE users SET status = 'approved' WHERE id = ?`, [userId], function (err) {
    if (err) return res.status(500).json({ error: 'Database update failed' });
    res.json({ success: true, message: 'User approved' });
  });
});

app.post('/api/admin/deny', requireAuth, requireAdmin, (req, res) => {
  const { userId } = req.body;
  db.run(`UPDATE users SET status = 'rejected' WHERE id = ?`, [userId], function (err) {
    if (err) return res.status(500).json({ error: 'Database update failed' });
    res.json({ success: true, message: 'User denied' });
  });
});

// --- 6. PROTECTED APP ROUTES ---
app.get('/', (req, res) => {
  const shareToken = req.query.share;
  if (shareToken && /^[0-9a-f]{32}$/.test(shareToken)) {
    return db.get(`SELECT user_id FROM case_shares WHERE token = ?`, [shareToken], (err, row) => {
      if (!err && row) {
        res.cookie('share_token', shareToken, { httpOnly: true, sameSite: 'lax' });
        return res.sendFile(path.join(__dirname, 'opencase.html'));
      }
      return res.redirect('/login.html?error=invalid_share');
    });
  }
  if (req.cookies.token){
    res.sendFile(path.join(__dirname, 'opencase.html'));
  }
  else{
    res.sendFile(path.join(__dirname, 'index.html'));
  }
});
app.use('/styles', express.static(path.join(__dirname, 'styles')));
// Installable app (issue #350): the manifest, its icons and the service worker are public, like the login page
app.get('/manifest.webmanifest', (req, res) => res.type('application/manifest+json').sendFile(path.join(__dirname, 'manifest.webmanifest')));
app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').type('application/javascript').sendFile(path.join(__dirname, 'sw.js')));
app.use('/icons', express.static(path.join(__dirname, 'icons')));
// The landing page's pictures are the README's screenshots (fictional demo cases only)
app.use('/docs/screenshots', express.static(path.join(__dirname, 'docs', 'screenshots'), { maxAge: '1h' }));
// No-account demo (issue #56): the workspace with a fictional demo case, linked from the sales page.
// The cookie only unlocks the front-end files (see requireAuthOrShare); every /api route still needs an account,
// and the page saves nothing (modules/demo-workspace.js).
app.get('/demo', (req, res) => {
  res.cookie('demo', '1', { httpOnly: true, sameSite: 'lax' });
  res.sendFile(path.join(__dirname, 'opencase.html'));
});

// --- Web page capture (issue #210) ---
// The server fetches the page itself, so the record shows what the site sent: every redirect, the final address,
// the site's IP address and response headers, the time from the server's clock, and a WARC file of the exchange.
// A full-page screenshot and PDF are added when Chromium (Playwright) is installed on the server. Optionally the
// Internet Archive saves its own copy. Pages on the server's own machine or private networks are refused.
const WebCapture = require('./modules/web-capture');
const PageWatch = require('./modules/page-watch');
const dnsLookup = require('dns').promises.lookup;
const CAPTURE_MAX_BYTES = 15 * 1024 * 1024;
const captureAllowPrivate = () => process.env.CAPTURE_ALLOW_PRIVATE === '1';
async function captureAddress(host) {
  // Every address the name has, so a name with one public and one private record can't slip through
  const all = await dnsLookup(host, { all: true });
  const address = all[0] && all[0].address;
  if (!address || (all.some(r => WebCapture.isPrivateAddress(r.address)) && !captureAllowPrivate())) {
    const e = new Error('That address is on a private network, so the server won\'t fetch it.'); e.status = 400; throw e;
  }
  return address;
}
let captureBrowserType;
function captureChromium() {
  if (captureBrowserType !== undefined) return captureBrowserType;
  for (const mod of ['playwright', 'playwright-core', '@playwright/test']) {
    try { captureBrowserType = require(mod).chromium; if (captureBrowserType) return captureBrowserType; } catch {}
  }
  return (captureBrowserType = null);
}
async function captureRendered(url) {
  const chromium = captureChromium();
  if (!chromium) return { note: 'No screenshot or PDF: Chromium (Playwright) isn\'t installed on the server.' };
  let browser;
  try {
    browser = await chromium.launch(process.env.CAPTURE_CHROMIUM_PATH ? { executablePath: process.env.CAPTURE_CHROMIUM_PATH } : {});
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.route('**/*', async route => {
      try { const h = new URL(route.request().url()); if (/^https?:$/.test(h.protocol)) await captureAddress(h.hostname.replace(/^\[|\]$/g, '')); return route.continue(); }
      catch { return route.abort(); }
    });
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(800);
    const title = await page.title().catch(() => '');
    const png = await page.screenshot({ fullPage: true });
    const pdf = await page.pdf({ format: 'Letter', printBackground: true }).catch(() => null);
    return { png, pdf, title, note: 'The screenshot and PDF were made by the server\'s browser loading the same address.' };
  } catch (err) {
    return { note: `No screenshot or PDF: the server's browser couldn't load the page (${err.message.split('\n')[0]}).` };
  } finally { if (browser) await browser.close().catch(() => {}); }
}
async function captureArchive(url) {
  const base = (process.env.CAPTURE_ARCHIVE_URL || 'https://web.archive.org').replace(/\/+$/, '');
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(`${base}/save/${url}`, { headers: { 'User-Agent': 'SuperSuit' }, redirect: 'follow', signal: ctrl.signal });
    const loc = r.headers.get('content-location');
    if (loc) return { archiveUrl: /^https?:/.test(loc) ? loc : `${base}${loc}` };
    if (r.ok && /\/web\/\d{8,14}/.test(r.url)) return { archiveUrl: r.url };
    return { archiveError: `HTTP ${r.status}` };
  } catch (err) {
    return { archiveError: err.name === 'AbortError' ? 'it took too long' : 'couldn\'t reach it' };
  } finally { clearTimeout(timer); }
}
const sha256Of = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** Fetches a page the way a capture does (no private addresses, redirects followed and recorded, 15 MB at most).
 *  Returns the hops; the last is the page. Throws an error with .status for the client. */
async function captureFetch(startUrl) {
  const requestHeaders = { 'User-Agent': 'Mozilla/5.0 (compatible; SuperSuit web capture)', Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
  const hops = [];
  let url = startUrl;
  const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
  try {
    for (let i = 0; i < 6; i++) {
      const u = new URL(url);
      const ip = await captureAddress(u.hostname.replace(/^\[|\]$/g, ''));
      const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 30000);
      let r;
      try { r = await fetch(url, { headers: requestHeaders, redirect: 'manual', signal: ctrl.signal }); }
      finally { clearTimeout(timer); }
      const responseHeaders = {}; r.headers.forEach((v, k) => { responseHeaders[k] = v; });
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) {
        hops.push({ url, ip, status: r.status, statusText: r.statusText, requestHeaders, responseHeaders, body: new Uint8Array(0) });
        url = new URL(loc, url).toString();
        continue;
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > CAPTURE_MAX_BYTES) throw fail(413, 'That page is larger than 15 MB.');
      hops.push({ url, ip, status: r.status, statusText: r.statusText, requestHeaders, responseHeaders, body: new Uint8Array(buf) });
      break;
    }
  } catch (err) {
    if (err.status) throw err;
    throw fail(502, `Couldn't fetch the page: ${err.name === 'AbortError' ? 'it took too long' : (err.cause && err.cause.code) || err.message}.`);
  }
  const last = hops[hops.length - 1];
  if (!last || (last.status >= 300 && last.status < 400)) throw fail(502, 'The page redirected too many times.');
  return hops;
}

// Watch a web page (issue #363): one check of a watched page. The text is what the browser compares; the HTML
// comes back too so a changed version can be kept as an original with its SHA-256.
app.post('/api/watch/check', requireAuth, async (req, res) => {
  const checked = WebCapture.checkUrl(req.body && req.body.url);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const at = new Date().toISOString();
  let hops;
  try { hops = await captureFetch(checked.url); }
  catch (err) { return res.status(err.status || 502).json({ error: err.message }); }
  const last = hops[hops.length - 1];
  if (last.status >= 500) return res.status(502).json({ error: `The site answered HTTP ${last.status}.` });
  const html = Buffer.from(last.body);
  const page = html.toString('utf8');
  const titleMatch = page.match(/<title[^>]*>([^<]{0,300})<\/title>/i);
  res.json({
    at, url: checked.url, finalUrl: last.url, ip: last.ip, status: last.status, contentType: last.responseHeaders['content-type'] || '',
    sha256: sha256Of(html), title: titleMatch ? titleMatch[1].trim() : '', text: PageWatch.textOf(page),
    html: last.status < 400 && html.length <= 5 * 1024 * 1024 ? html.toString('base64') : ''
  });
});

app.post('/api/capture', requireAuth, async (req, res) => {
  const checked = WebCapture.checkUrl(req.body && req.body.url);
  if (!checked.ok) return res.status(400).json({ error: checked.error });
  const at = new Date().toISOString();
  let hops;
  try { hops = await captureFetch(checked.url); }
  catch (err) { return res.status(err.status || 502).json({ error: err.message }); }
  const last = hops[hops.length - 1];

  const [rendered, archived] = await Promise.all([captureRendered(last.url), req.body.archive ? captureArchive(checked.url) : Promise.resolve({})]);
  const html = Buffer.from(last.body);
  const titleMatch = html.toString('utf8').match(/<title[^>]*>([^<]{0,300})<\/title>/i);
  const capture = {
    url: checked.url, finalUrl: last.url, at, ip: last.ip, status: last.status, headers: last.responseHeaders,
    redirects: hops.slice(0, -1).map(h => `${h.url} (${h.status})`), title: (rendered.title || (titleMatch ? titleMatch[1] : '')).trim(),
    ...archived, browserNote: rendered.note
  };
  const isHtml = /html/i.test(last.responseHeaders['content-type'] || '') || /^\s*</.test(html.toString('utf8', 0, 200));
  const files = [];
  const add = (ext, type, bytes) => files.push({ name: WebCapture.fileName(capture, ext), type, bytes: Buffer.from(bytes) });
  if (rendered.pdf) add('pdf', 'application/pdf', rendered.pdf);
  if (rendered.png) add('png', 'image/png', rendered.png);
  add(isHtml ? 'html' : 'bin', last.responseHeaders['content-type'] || 'application/octet-stream', html);
  add('warc', 'application/warc', WebCapture.buildWarc({ at, hops }));
  capture.files = files.map(f => ({ name: f.name, type: f.type, sha256: sha256Of(f.bytes), size: f.bytes.length }));
  const manifestText = WebCapture.manifest(capture);
  files.push({ name: WebCapture.fileName(capture, 'txt').replace(/\.txt$/, ' record.txt'), type: 'text/plain', bytes: Buffer.from(manifestText) });
  capture.files.push({ name: files[files.length - 1].name, type: 'text/plain', sha256: sha256Of(files[files.length - 1].bytes), size: files[files.length - 1].bytes.length, manifest: true });
  res.json({ capture, files: files.map(f => ({ name: f.name, type: f.type, base64: f.bytes.toString('base64') })) });
});

// --- Online accounts (#460) ---
// Checks the public sites in modules/online-accounts.js for an account under one username or email: only the sites
// the person turned on, one at a time with a pause between, no logins, a short timeout, and only when they press
// Search. Addresses come only from the site list, so nothing else on the network can be reached this way.
const OnlineAccounts = require('./modules/online-accounts');
const onlineBusy = new Set();
app.post('/api/online-accounts', requireAuth, async (req, res) => {
  const username = OnlineAccounts.cleanUsername(req.body && req.body.username);
  if (!username) return res.status(400).json({ error: 'Give a username (letters, numbers, . _ -) or an email address.' });
  const key = String(req.user && req.user.id || req.ip);
  if (onlineBusy.has(key)) return res.status(429).json({ error: 'A search is already running; wait for it to finish.' });
  onlineBusy.add(key);
  const hash = OnlineAccounts.EMAIL.test(username) ? crypto.createHash('md5').update(username.trim().toLowerCase()).digest('hex') : '';
  const sites = OnlineAccounts.sitesFor(username, Array.isArray(req.body.sites) ? req.body.sites.map(String) : undefined);
  const results = [];
  try {
    for (const s of sites) {
      const u = OnlineAccounts.urls(s, username, hash);
      if (s.check === 'link') { results.push({ site: s.id, name: s.name, url: u.profile, status: 0, ...OnlineAccounts.classify(s) }); continue; }
      let status = 0, body = '', error = '';
      const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetch(u.check, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SuperSuit account check)', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }, redirect: 'follow', signal: ctrl.signal });
        status = r.status;
        if (s.check === 'present' || s.check === 'absent') body = (await r.text()).slice(0, 300000);
        else r.body && r.body.cancel && r.body.cancel().catch(() => {});
      } catch (err) { error = err.name === 'AbortError' ? 'no answer within 8 seconds' : err.message; }
      finally { clearTimeout(timer); }
      results.push({ site: s.id, name: s.name, url: u.profile, status, ...OnlineAccounts.classify(s, { status, body, error }) });
      await new Promise(r => setTimeout(r, 300));
    }
  } finally { onlineBusy.delete(key); }
  res.json({ username, at: new Date().toISOString(), results });
});

// --- Add photos from a phone (issue #204) ---
// The workspace opens a short-lived upload link (shown as a QR code). The phone needs no account: the link's
// token is the only key, it lasts 30 minutes, and it only accepts files. Files wait here in memory until the
// workspace that opened the link fetches them and adds them as evidence the usual way.
const PHONE_MS = 30 * 60 * 1000;
const PHONE_MAX_FILES = 40;
const PHONE_MAX_FILE = 25 * 1024 * 1024;
const PHONE_MAX_TOTAL = 200 * 1024 * 1024;
const phoneUploads = new Map(); // token -> { userId, caseKey, expires, files: [{ name, type, bytes }], total }
const phoneSession = (token) => {
  const s = /^[0-9a-f]{32}$/.test(String(token)) ? phoneUploads.get(token) : null;
  if (s && s.expires < Date.now()) { phoneUploads.delete(token); return null; }
  return s || null;
};
setInterval(() => { for (const [t, s] of phoneUploads) if (s.expires < Date.now()) phoneUploads.delete(t); }, 60 * 1000).unref();

// Phone access on the local network: a server started on loopback only (the default) can also listen on this
// computer's network address, so a phone on the same Wi-Fi reaches it, without a restart. Turned on with the
// button in the phone upload window (only from this computer), remembered in app_settings, and turned off again there.
// It listens on every network address (a phone may be on any of them), and the QR code uses the best one.
let lanServers = [];
let lanHost = '';
let preferredIp = '';
const refreshPreferredIp = () => PhoneLink.routeAddress().then(ip => { preferredIp = ip; return ip; });
refreshPreferredIp();
setInterval(() => refreshPreferredIp().then(() => syncPhoneHttps()).catch(() => {}), 5 * 60 * 1000).unref();
const loopbackListen = () => /^(localhost|127\.|::1$)/i.test(HOST);
const fromThisComputer = req => PhoneLink.isLoopback(String(req.socket.remoteAddress || '').replace(/^::ffff:/, ''));
const listenOn = ip => new Promise(resolve => {
  const srv = require('http').createServer(app);
  srv.once('error', err => resolve({ ip, error: err.code === 'EADDRINUSE' ? `another program is using ${ip}:${PORT}` : err.code === 'EACCES' ? `this computer didn't allow listening on ${ip}:${PORT}` : err.message }));
  srv.listen(PORT, ip, () => resolve({ ip, srv }));
});
async function startLanListener() {
  if (!loopbackListen()) return HOST;
  await refreshPreferredIp();
  const ips = PhoneLink.lanAddresses(undefined, preferredIp);
  if (!ips.length) throw new Error('This computer isn\'t connected to a network. Connect to Wi-Fi and try again.');
  const have = new Set(lanServers.map(s => s.ip));
  const results = await Promise.all(ips.filter(ip => !have.has(ip)).map(listenOn));
  for (const r of results) if (r.srv) lanServers.push(r);
  if (!lanServers.length) throw new Error(results.map(r => r.error).join('; '));
  lanHost = ips.find(ip => lanServers.some(s => s.ip === ip)) || lanServers[0].ip;
  syncPhoneHttps();
  console.log(`SuperSuit also reachable on your network at ${lanServers.map(s => `http://${s.ip}:${PORT}`).join(', ')}`);
  return lanHost;
}
function stopLanListener() {
  for (const { srv } of lanServers) { srv.close(); srv.closeAllConnections?.(); }
  lanServers = []; lanHost = '';
  syncPhoneHttps();
}

// The phone link over https with SuperSuit's own certificate (phone-cert.js), on PORT + 1, wherever the plain server
// listens: this computer, and its network addresses once phone access is on. A phone that trusts the certificate
// (a one-time step the phone page walks through) installs Testify as an app. PHONE_HTTPS=0 turns it off.
// node-forge came with the phone certificate; a copy updated with git pull but not "npm install" lacks it, so
// the server still starts and only the phone link's https is off until it's installed.
let PhoneCert = null;
try { PhoneCert = require('./modules/phone-cert'); } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
  console.warn('Phone link https is off: run "npm install" to add node-forge, then restart SuperSuit.');
}
const PHONE_HTTPS_PORT = Number(process.env.PHONE_HTTPS_PORT) || Number(PORT) + 1;
let phoneCert = null;
let phoneLeaf = null;          // { cert, key, addresses }
let httpsServers = [];         // { ip, srv }
const phoneCertDir = () => path.resolve('data', 'phone-cert');   // next to users.db
const phoneCertOn = () => process.env.PHONE_HTTPS !== '0';
function getPhoneCert() {
  if (!phoneCert && PhoneCert && phoneCertOn()) {
    try { phoneCert = PhoneCert.load(phoneCertDir()); } catch (e) { console.warn('SuperSuit phone certificate:', e.message); }
  }
  return phoneCert;
}
async function syncPhoneHttps() {
  const ca = getPhoneCert();
  if (!ca) return;
  const want = loopbackListen() ? ['127.0.0.1', ...lanServers.map(s => s.ip)] : [HOST];
  const ips = [...new Set([...PhoneLink.lanAddresses(undefined, preferredIp), ...lanServers.map(s => s.ip)])].filter(PhoneCert.isPrivate);
  if (!phoneLeaf || ips.some(ip => !phoneLeaf.addresses.includes(ip))) {
    phoneLeaf = ca.leaf(ips);
    for (const { srv } of httpsServers) {
      try { srv.setSecureContext({ cert: phoneLeaf.cert, key: phoneLeaf.key }); }
      catch (err) { console.warn(`Phone link over https: ${err.message}`); }
    }
  }
  for (const s of httpsServers.filter(x => !want.includes(x.ip))) { s.srv.close(); s.srv.closeAllConnections?.(); }
  httpsServers = httpsServers.filter(x => want.includes(x.ip));
  const have = new Set(httpsServers.map(s => s.ip));
  await Promise.all(want.filter(ip => !have.has(ip)).map(ip => new Promise(resolve => {
    let srv;
    // A certificate https won't take must not stop the server: the phone link stays on http and says why
    try { srv = require('https').createServer({ cert: phoneLeaf.cert, key: phoneLeaf.key }, app); }
    catch (err) { console.warn(`Phone link over https isn't available on ${ip}:${PHONE_HTTPS_PORT}: ${err.message}`); return resolve(); }
    srv.once('error', err => { console.warn(`Phone link over https isn't available on ${ip}:${PHONE_HTTPS_PORT}: ${err.code || err.message}`); resolve(); });
    srv.listen(PHONE_HTTPS_PORT, ip, () => { httpsServers.push({ ip, srv }); resolve(); });
  })));
}
const phoneHttpsReady = () => httpsServers.length > 0 && Boolean(phoneCert);
// The certificate for the phone to trust, and a check the phone page uses to see whether it already does
app.get('/phone-cert/opencase.crt', (req, res) => {
  const ca = getPhoneCert();
  if (!ca) return res.status(404).type('text').send('The phone certificate is turned off on this computer.');
  res.set({ 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="SuperSuit-phone.crt"', 'Cache-Control': 'no-store' }).send(ca.der);
});
app.get('/api/phone-cert/info', (req, res) => {
  const ca = phoneHttpsReady() ? phoneCert : null;
  res.set('Cache-Control', 'no-store').json(ca ? { httpsPort: PHONE_HTTPS_PORT, fingerprint: ca.fingerprint, name: ca.name } : { httpsPort: null });
});
app.get('/api/phone-cert/ping', (req, res) => res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).json({ ok: true, secure: req.secure }));
// --- Search a phone: read an iPhone backup or a USB-connected Android phone on this computer (read-only) ---
const PhoneBackup = require('./modules/phone-backup');
const AndroidAdb = require('./modules/android-adb');
const phoneScans = new Map(); // scanId -> { user, source, media: Map(id -> item), at }
const PHONE_SCAN_MS = 6 * 60 * 60 * 1000;
const phoneOnly = (req, res) => {
  if (fromThisComputer(req)) return true;
  res.status(403).json({ error: 'Search a phone only works on the computer SuperSuit runs on, where the phone or its backup is.' });
  return false;
};
app.get('/api/phone/sources', requireAuth, async (req, res) => {
  if (!phoneOnly(req, res)) return;
  const iphone = PhoneBackup.listBackups().map(({ path: _p, ...b }) => b);
  const { adb, devices } = await AndroidAdb.listDevices();
  res.json({ iphone, android: { adb: Boolean(adb), devices } });
});
app.post('/api/phone/scan', requireAuth, express.json(), async (req, res) => {
  if (!phoneOnly(req, res)) return;
  const { kind, id, me } = req.body || {};
  try {
    let source, data;
    if (kind === 'iphone') {
      const b = PhoneBackup.listBackups().find(x => x.id === id);
      if (!b) return res.status(404).json({ error: 'That backup is no longer on this computer.' });
      source = { kind, id, name: b.name, date: b.date, model: b.model };
      data = await PhoneBackup.readBackup(b.path, { me: me || 'Me' });
    } else if (kind === 'android') {
      const { devices } = await AndroidAdb.listDevices();
      const d = devices.find(x => x.serial === id);
      if (!d) return res.status(404).json({ error: 'That phone is not connected. Plug it in and allow USB debugging.' });
      if (d.state !== 'device') return res.status(409).json({ error: d.state === 'unauthorized' ? 'Unlock the phone and tap "Allow" on the USB debugging prompt, then try again.' : `The phone is ${d.state}. Reconnect it and try again.` });
      source = { kind, id, serial: d.serial, name: d.model || d.serial };
      data = await AndroidAdb.readDevice(d.serial, { me: me || 'Me' });
    } else return res.status(400).json({ error: 'Choose an iPhone backup or an Android phone.' });
    for (const [k, v] of phoneScans) if (Date.now() - v.at > PHONE_SCAN_MS || v.user === req.user.id) phoneScans.delete(k);
    const scanId = crypto.randomBytes(12).toString('hex');
    phoneScans.set(scanId, { user: req.user.id, source, media: new Map(data.media.map(m => [m.id, m])), at: Date.now() });
    res.json({ scanId, source, note: data.note || '', conversations: data.conversations, media: data.media.map(({ file: _f, ...m }) => m) });
  } catch (e) {
    console.error('Phone scan failed:', e.message);
    res.status(500).json({ error: e.message || 'Could not read the phone.' });
  }
});
app.get('/api/phone/scan/:scan/media/:id', requireAuth, async (req, res) => {
  if (!phoneOnly(req, res)) return;
  const scan = phoneScans.get(req.params.scan);
  const item = scan && scan.user === req.user.id ? scan.media.get(req.params.id) : null;
  if (!item) return res.status(404).json({ error: 'Search the phone again.' });
  try {
    const heic = /^image\/hei[cf]$/.test(item.type);
    if (req.query.preview === '1' && heic) {
      let convert;
      try { convert = require('heic-convert'); } catch { return res.status(415).json({ error: 'Run "npm install" to preview iPhone HEIC photos.' }); }
      const input = scan.source.kind === 'iphone' ? fs.readFileSync(item.file) : await streamToBuffer(await AndroidAdb.pullFile(scan.source.serial, item.path));
      const jpeg = await convert({ buffer: input, format: 'JPEG', quality: 0.8 });
      res.type('image/jpeg'); return res.end(Buffer.from(jpeg));
    }
    res.type(item.type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${String(item.name).replace(/[^\w.() -]/g, '_')}"`);
    if (scan.source.kind === 'iphone') return fs.createReadStream(item.file).on('error', () => res.end()).pipe(res);
    (await AndroidAdb.pullFile(scan.source.serial, item.path)).on('error', () => res.end()).pipe(res);
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ error: e.message || 'Could not read that file.' });
  }
});
const streamToBuffer = stream => new Promise((resolve, reject) => { const parts = []; stream.on('data', d => parts.push(d)); stream.on('end', () => resolve(Buffer.concat(parts))); stream.on('error', reject); });

const setPhoneNetwork = on => dbRun(`INSERT INTO app_settings (key, value) VALUES ('phone_network', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [on ? '1' : '0']);

app.post('/api/phone-network', requireAuth, async (req, res) => {
  if (!fromThisComputer(req)) return res.status(403).json({ error: 'Turn on phone access from the computer SuperSuit runs on.' });
  try {
    const ip = await startLanListener();
    await setPhoneNetwork(true);
    res.json({ on: true, address: `http://${ip}:${PORT}` });
  } catch (err) { res.status(409).json({ error: err.message }); }
});
app.delete('/api/phone-network', requireAuth, async (req, res) => {
  if (!fromThisComputer(req)) return res.status(403).json({ error: 'Turn off phone access from the computer SuperSuit runs on.' });
  stopLanListener();
  await setPhoneNetwork(false).catch(() => {});
  res.json({ on: false });
});

// Privacy & network (#316): the requests the server made this session, and the offline switch (from this computer, or an admin)
app.get('/api/network', requireAuth, (req, res) => {
  res.json({ offline: offlineMode, entries: networkLog.list().slice(-500), onlineFeatures: NetworkLog.ONLINE_FEATURES });
});
app.put('/api/network', requireAuth, async (req, res) => {
  if (!fromThisComputer(req) && req.user.role !== 'admin') return res.status(403).json({ error: 'Change offline mode from the computer SuperSuit runs on, or as an admin.' });
  offlineMode = Boolean((req.body || {}).offline);
  await dbRun(`INSERT INTO app_settings (key, value) VALUES ('offline', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [offlineMode ? '1' : '0']).catch(() => {});
  console.log(`Offline mode ${offlineMode ? 'on: only this computer and your network are reachable' : 'off'}`);
  res.json({ offline: offlineMode });
});
app.delete('/api/network', requireAuth, (req, res) => { networkLog.clear(); res.json({ ok: true }); });

// Plugins (#314): folders under plugins/ (or OPENCASE_PLUGINS_DIR), each with a plugin.json. They're off until turned
// on from this computer or by an admin; only an enabled plugin's named files are served to the page.
const PLUGINS_DIR = path.resolve(process.env.OPENCASE_PLUGINS_DIR || path.join(__dirname, 'plugins'));
let enabledPlugins = new Set();
db.get(`SELECT value FROM app_settings WHERE key = 'plugins_enabled'`, [], (err, row) => {
  if (!err && row) { try { enabledPlugins = new Set(JSON.parse(row.value)); } catch { /* none */ } }
});
const savePluginState = () => dbRun(`INSERT INTO app_settings (key, value) VALUES ('plugins_enabled', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [JSON.stringify([...enabledPlugins])]);
function readPlugins() {
  let dirs = [];
  try { dirs = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')); } catch { return []; }
  return dirs.map(d => {
    let raw = null;
    try { raw = fs.readFileSync(path.join(PLUGINS_DIR, d.name, 'plugin.json'), 'utf8'); } catch { return null; }
    const v = PluginManifest.validate(raw);
    if (v.plugin && v.plugin.id !== d.name) v.errors.push(`The folder is named ${d.name} but plugin.json says id ${v.plugin.id}.`);
    const plugin = v.plugin || { id: d.name, name: d.name, scripts: [], styles: [], adds: {}, access: [], hosts: [] };
    return { ...plugin, folder: d.name, errors: v.errors, ok: v.errors.length === 0, enabled: v.errors.length === 0 && enabledPlugins.has(plugin.id) };
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}
const canManagePlugins = req => fromThisComputer(req) || req.user.role === 'admin';
app.get('/api/plugins', requireAuth, (req, res) => {
  res.json({ plugins: readPlugins().map(p => ({ ...p, describe: p.ok ? PluginManifest.describe(p) : null })), canManage: canManagePlugins(req), folder: PLUGINS_DIR });
});
app.put('/api/plugins/:id', requireAuth, smallJson, async (req, res) => {
  if (!canManagePlugins(req)) return res.status(403).json({ error: 'Turn plugins on or off from the computer SuperSuit runs on, or as an admin.' });
  const p = readPlugins().find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'No such plugin.' });
  if (!p.ok) return res.status(400).json({ error: p.errors.join(' ') });
  if ((req.body || {}).enabled) enabledPlugins.add(p.id); else enabledPlugins.delete(p.id);
  await savePluginState().catch(() => {});
  res.json({ id: p.id, enabled: enabledPlugins.has(p.id) });
});
// Install from files the page read out of a folder ({ files: [{ path, text }] }) or from the web address of a plugin.json
app.post('/api/plugins', requireAuth, express.json({ limit: '4mb' }), async (req, res) => {
  if (!canManagePlugins(req)) return res.status(403).json({ error: 'Install plugins from the computer SuperSuit runs on, or as an admin.' });
  const body = req.body || {};
  let files = Array.isArray(body.files) ? body.files : null;
  try {
    if (!files && body.url) {
      if (!/^https:\/\//i.test(String(body.url))) return res.status(400).json({ error: 'Use the https:// address of the plugin.json.' });
      const mres = await fetch(String(body.url), { signal: AbortSignal.timeout(15000) });
      if (!mres.ok) return res.status(400).json({ error: `Couldn't fetch the plugin.json (HTTP ${mres.status}).` });
      const manifestText = await mres.text();
      const v = PluginManifest.validate(manifestText);
      if (!v.ok) return res.status(400).json({ error: v.errors.join(' ') });
      files = [{ path: 'plugin.json', text: manifestText }];
      for (const f of PluginManifest.urlsFor(String(body.url), v.plugin)) {
        const fres = await fetch(f.url, { signal: AbortSignal.timeout(15000) });
        if (!fres.ok) return res.status(400).json({ error: `Couldn't fetch ${f.path} (HTTP ${fres.status}).` });
        files.push({ path: f.path, text: await fres.text() });
      }
    }
  } catch (err) { return res.status(err.status || 400).json({ error: err.message }); }
  const check = PluginManifest.checkInstall(files || []);
  if (!check.ok) return res.status(400).json({ error: check.errors.join(' ') });
  const dir = path.join(PLUGINS_DIR, check.plugin.id);
  if (fs.existsSync(dir) && !body.replace) return res.status(409).json({ error: `${check.plugin.name} is already installed.`, exists: true });
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of check.files) {
    const target = path.join(dir, f.path);
    if (!target.startsWith(dir + path.sep)) return res.status(400).json({ error: 'A file path leaves the plugin folder.' });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.text);
  }
  res.json({ plugin: check.plugin, enabled: enabledPlugins.has(check.plugin.id) });
});
app.delete('/api/plugins/:id', requireAuth, async (req, res) => {
  if (!canManagePlugins(req)) return res.status(403).json({ error: 'Remove plugins from the computer SuperSuit runs on, or as an admin.' });
  const p = readPlugins().find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: 'No such plugin.' });
  fs.rmSync(path.join(PLUGINS_DIR, p.folder), { recursive: true, force: true });
  enabledPlugins.delete(p.id);
  await savePluginState().catch(() => {});
  res.json({ ok: true });
});
app.get('/plugins/:id/*', requireAuthOrShare, (req, res) => {
  const p = readPlugins().find(x => x.id === req.params.id && x.enabled);
  const file = String(req.params[0] || '');
  if (!p || ![...p.scripts, ...p.styles].includes(file)) return res.status(404).end();
  res.type(file.endsWith('.css') ? 'text/css' : 'application/javascript').sendFile(path.join(PLUGINS_DIR, p.folder, file));
});

app.post('/api/phone-upload', requireAuth, caseTarget, (req, res) => {
  if (!CaseMembers.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add to it.' });
  const token = crypto.randomBytes(16).toString('hex');
  phoneUploads.set(token, { userId: req.user.id, caseKey: req.caseOwnerId, expires: Date.now() + PHONE_MS, files: [], entries: [], total: 0 });
  const link = PhoneLink.phoneBase({ publicUrl: process.env.PUBLIC_URL || phoneHttpsUrl, protocol: req.protocol, host: req.get('host'), listenHost: lanHost || HOST, preferred: preferredIp });
  // Other addresses this computer listens on, to try when the first doesn't work (a phone on another card's network)
  const others = PhoneLink.isLoopback((req.get('host') || '').split(':')[0]) && !process.env.PUBLIC_URL
    ? PhoneLink.lanAddresses(undefined, preferredIp).filter(ip => !link.base.includes(`//${ip}:`) && (!lanServers.length || lanServers.some(s => s.ip === ip))).map(ip => `${req.protocol}://${ip}:${PORT}/phone/${token}`)
    : [];
  res.json({ token, url: `${link.base}/phone/${token}`, others, reachable: link.reachable, loopbackOnly: !!link.loopbackOnly, canOpen: !!link.loopbackOnly && fromThisComputer(req), networkOn: !!lanHost, noNetwork: !!link.noNetwork, expiresAt: Date.now() + PHONE_MS, maxFiles: PHONE_MAX_FILES });
});

// The workspace that opened the link: what has arrived since `after`, one file's bytes, and closing the link
const ownPhoneSession = (req, res) => {
  const s = phoneSession(req.params.token);
  if (!s || s.userId !== req.user.id) { res.status(404).json({ error: 'That upload link has ended.' }); return null; }
  return s;
};
app.get('/api/phone-upload/:token', requireAuth, (req, res) => {
  const s = ownPhoneSession(req, res);
  if (!s) return;
  const after = Math.max(0, Number(req.query.after) || 0);
  const afterEntry = Math.max(0, Number(req.query.afterEntry) || 0);
  const entries = s.entries || [];
  res.json({ count: s.files.length, files: s.files.slice(after).map((f, i) => ({ index: after + i, name: f.name, type: f.type, size: f.bytes.length })), entryCount: entries.length, entries: entries.slice(afterEntry).map((e, i) => ({ index: afterEntry + i, ...e })), expiresAt: s.expires });
});
app.get('/api/phone-upload/:token/files/:index', requireAuth, (req, res) => {
  const s = ownPhoneSession(req, res);
  if (!s) return;
  const f = s.files[Number(req.params.index)];
  if (!f) return res.status(404).json({ error: 'No such file.' });
  res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }).send(f.bytes);
});
app.delete('/api/phone-upload/:token', requireAuth, (req, res) => {
  if (ownPhoneSession(req, res)) { phoneUploads.delete(req.params.token); res.json({ success: true }); }
});

// The phone's side: the page, its script, and each file it sends
app.get('/phone/:token', (req, res) => {
  if (!phoneSession(req.params.token)) return res.status(404).type('text').send('This upload link has ended. Open a new one from SuperSuit on your computer.');
  res.set('Cache-Control', 'no-store').sendFile(path.join(__dirname, 'phone-upload.html'));
});
app.get('/present', (req, res) => res.sendFile(path.join(__dirname, 'present.html')));
app.get('/channel', (req, res) => res.sendFile(path.join(__dirname, 'channel.html')));
app.get('/phone-upload-page.js', (req, res) => res.sendFile(path.join(__dirname, 'modules', 'phone-upload-page.js')));
app.post('/api/phone-upload/:token/send', express.raw({ type: () => true, limit: PHONE_MAX_FILE }), (req, res) => {
  const s = phoneSession(req.params.token);
  if (!s) return res.status(404).json({ error: 'This upload link has ended. Open a new one from SuperSuit on your computer.' });
  const type = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!/^(image|video|audio)\/[\w.+-]+$|^application\/pdf$/.test(type)) return res.status(415).json({ error: 'Only photos, videos, recordings and PDFs can be sent.' });
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!bytes.length) return res.status(400).json({ error: 'The file was empty.' });
  if (s.files.length >= PHONE_MAX_FILES || s.total + bytes.length > PHONE_MAX_TOTAL) return res.status(413).json({ error: 'This link has taken all it can. Open a new one from your computer.' });
  let name = String(req.get('x-file-name') || '');
  try { name = decodeURIComponent(name); } catch {}
  name = name.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 120) || `Photo ${s.files.length + 1}.${(type.split('/')[1] || 'bin').replace('jpeg', 'jpg')}`;
  s.files.push({ name, type, bytes });
  s.total += bytes.length;
  res.json({ received: s.files.length, index: s.files.length - 1 });
});
// A journal entry written on the phone (issue #313): text only; its photos and recordings were sent first, and it
// names them by their index. Time-stamped here, when the server received it; the workspace fingerprints it.
app.post('/api/phone-upload/:token/journal', express.json({ limit: '100kb' }), (req, res) => {
  const s = phoneSession(req.params.token);
  if (!s) return res.status(404).json({ error: 'This link has ended. Open a new one from SuperSuit on your computer.' });
  const b = req.body || {};
  const text = String(b.text || '').trim().slice(0, 20000);
  if (!text) return res.status(400).json({ error: 'Write what happened.' });
  s.entries = s.entries || [];
  if (s.entries.length >= 100) return res.status(413).json({ error: 'This link has taken all it can. Open a new one from your computer.' });
  const files = (Array.isArray(b.files) ? b.files : []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < s.files.length).slice(0, 40);
  s.entries.push({ text, at: String(b.at || '').slice(0, 25), where: String(b.where || '').slice(0, 300), who: String(b.who || '').slice(0, 1000), files, receivedAt: new Date().toISOString() });
  res.json({ received: s.entries.length });
});

// Testify's phone link: a link that keeps working (unlike the 30-minute upload link), for jotting notes and
// sending photos from the phone's home screen. One per account and case; making a new one or turning it off ends
// the old one. Notes and files wait in the inbox here until the workspace collects them into the case's Testify.
const TESTIFY_MAX_FILE = 25 * 1024 * 1024;
const TESTIFY_MAX_INBOX = 300 * 1024 * 1024;
const TESTIFY_MAX_NOTES = 1000;
db.run(`CREATE TABLE IF NOT EXISTS testify_links (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS testify_inbox (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, text TEXT, at TEXT, files TEXT, received_at TEXT)`,
  // where it happened and who was there (#1419), on a table made before notes could say
  () => db.run(`ALTER TABLE testify_inbox ADD COLUMN extra TEXT`, () => {}));
// The phone's own id for each note, so a note it sends twice (a retry after a dropped answer) is kept once
const testifySeen = new Map(); // `${token}:${cid}` -> the time it was received
db.run(`CREATE TABLE IF NOT EXISTS testify_files (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, case_key INTEGER NOT NULL, name TEXT, type TEXT, bytes BLOB, received_at TEXT)`);
const MemosFetch = require('./modules/memos-fetch');
const testifyLink = async (token) => (/^[0-9a-f]{40}$/.test(String(token)) ? dbGet(`SELECT * FROM testify_links WHERE token = ?`, [String(token)]) : null);
// An https address for the phone links (Testify and phone upload), set from this computer in the Testify phone
// link window, for example the one `tailscale serve` gives. Phones only install the Testify app on https.
let phoneHttpsUrl = '';
db.get(`SELECT value FROM app_settings WHERE key = 'phone_https_url'`, [], (err, row) => { if (!err && row) phoneHttpsUrl = row.value || ''; });
app.get('/api/phone/https-address', requireAuth, (req, res) => res.json({ url: phoneHttpsUrl, fromEnv: Boolean(process.env.PUBLIC_URL), thisComputer: fromThisComputer(req) }));
app.post('/api/phone/https-address', requireAuth, express.json(), async (req, res) => {
  if (!fromThisComputer(req)) return res.status(403).json({ error: 'Set the https address on the computer SuperSuit runs on.' });
  const raw = String((req.body && req.body.url) || '').trim();
  let url = '';
  if (raw) {
    let u; try { u = new URL(raw); } catch { return res.status(400).json({ error: 'Enter a full address, such as https://my-pc.example.ts.net' }); }
    if (u.protocol !== 'https:') return res.status(400).json({ error: 'The address must start with https://' });
    url = `${u.origin}${u.pathname}`.replace(/\/+$/, '');
  }
  await dbRun(`INSERT INTO app_settings (key, value) VALUES ('phone_https_url', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [url]);
  phoneHttpsUrl = url;
  res.json({ url });
});
const testifyBase = (req) => PhoneLink.phoneBase({ publicUrl: process.env.PUBLIC_URL || phoneHttpsUrl, protocol: req.protocol, host: req.get('host'), listenHost: lanHost || HOST, preferred: preferredIp });

app.get('/api/testify/link', requireAuth, caseTarget, async (req, res) => {
  const row = await dbGet(`SELECT token, created_at, last_used FROM testify_links WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]).catch(() => null);
  if (!row) return res.json({ on: false });
  const link = testifyBase(req);
  res.json({ on: true, url: `${link.base}/t/${row.token}/`, secure: /^https:/i.test(link.base), phoneCert: phoneHttpsReady() && !/^https:/i.test(link.base) ? { httpsPort: PHONE_HTTPS_PORT, fingerprint: phoneCert.fingerprint } : null, createdAt: row.created_at, lastUsed: row.last_used, loopbackOnly: !!link.loopbackOnly, reachable: link.reachable, noNetwork: !!link.noNetwork });
});
app.post('/api/testify/link', requireAuth, caseTarget, async (req, res) => {
  if (req.isDemo) return res.status(403).json({ error: 'Sign in to use Testify from your phone.' });
  if (!CaseMembers.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add to it.' });
  const token = crypto.randomBytes(20).toString('hex');
  try {
    await dbRun(`DELETE FROM testify_links WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]);
    await dbRun(`INSERT INTO testify_links (token, user_id, case_key) VALUES (?, ?, ?)`, [token, req.user.id, req.caseOwnerId]);
  } catch { return res.status(500).json({ error: 'Could not make the link.' }); }
  const link = testifyBase(req);
  res.json({ on: true, url: `${link.base}/t/${token}/`, secure: /^https:/i.test(link.base), phoneCert: phoneHttpsReady() && !/^https:/i.test(link.base) ? { httpsPort: PHONE_HTTPS_PORT, fingerprint: phoneCert.fingerprint } : null, loopbackOnly: !!link.loopbackOnly, reachable: link.reachable, noNetwork: !!link.noNetwork });
});
app.delete('/api/testify/link', requireAuth, caseTarget, async (req, res) => {
  await dbRun(`DELETE FROM testify_links WHERE user_id = ? AND case_key = ?`, [req.user.id, req.caseOwnerId]).catch(() => {});
  res.json({ on: false });
});
// The workspace collects what the phone sent: notes (with the ids of their files), then each file, then clears them
app.get('/api/testify/inbox', requireAuth, caseTarget, async (req, res) => {
  try {
    const notes = await dbAllP(`SELECT id, text, at, files, extra, received_at FROM testify_inbox WHERE user_id = ? AND case_key = ? ORDER BY id LIMIT 200`, [req.user.id, req.caseOwnerId]);
    const all = await dbAllP(`SELECT id, name, type, length(bytes) AS size, received_at FROM testify_files WHERE user_id = ? AND case_key = ? ORDER BY id`, [req.user.id, req.caseOwnerId]);
    const extraOf = n => { try { const e = JSON.parse(n.extra || '{}'); return { ...(e.where ? { where: String(e.where) } : {}), ...(e.who ? { who: String(e.who) } : {}) }; } catch { return {}; } };
    const out = notes.map(n => ({ id: n.id, text: n.text || '', at: n.at || '', ...extraOf(n), files: JSON.parse(n.files || '[]'), receivedAt: n.received_at }));
    // A file the phone sent for a note it's still writing waits for that note; one sent on its own comes after 15 minutes
    const named = new Set(out.flatMap(n => n.files));
    const files = all.filter(f => named.has(f.id) || Date.now() - Date.parse(f.received_at) > 15 * 60 * 1000).map(({ received_at, ...f }) => f);
    res.json({ notes: out, files });
  } catch { res.status(500).json({ error: 'Could not read the phone inbox.' }); }
});
app.get('/api/testify/inbox/files/:id', requireAuth, caseTarget, async (req, res) => {
  const f = await dbGet(`SELECT name, type, bytes FROM testify_files WHERE id = ? AND user_id = ? AND case_key = ?`, [Number(req.params.id), req.user.id, req.caseOwnerId]).catch(() => null);
  if (!f) return res.status(404).json({ error: 'No such file.' });
  res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }).send(f.bytes);
});
app.post('/api/testify/inbox/done', requireAuth, caseTarget, express.json(), async (req, res) => {
  const ids = k => (Array.isArray(req.body && req.body[k]) ? req.body[k] : []).map(Number).filter(Number.isInteger).slice(0, 1000);
  const q = (table, list) => (list.length ? dbRun(`DELETE FROM ${table} WHERE user_id = ? AND case_key = ? AND id IN (${list.map(() => '?').join(',')})`, [req.user.id, req.caseOwnerId, ...list]) : null);
  try { await q('testify_inbox', ids('notes')); await q('testify_files', ids('files')); res.json({ success: true }); } catch { res.status(500).json({ error: 'Could not clear the phone inbox.' }); }
});
// Testify's import from a running Memos server, fetched here so the browser needn't reach it
app.post('/api/testify/memos', requireAuth, express.json(), async (req, res) => {
  const out = await MemosFetch.fetchAll(req.body && req.body.url, req.body && req.body.token);
  if (out.error) return res.status(400).json({ error: out.error });
  res.json({ memos: out.memos });
});

// The phone's side: the page (with a home-screen manifest), each file and each note
// The phone app lives under /t/<token>/ so its service worker (which lets it open with no signal) covers it
app.get('/t/:token', async (req, res) => {
  if (!req.path.endsWith('/')) return res.redirect(301, `/t/${String(req.params.token).replace(/[^0-9a-f]/g, '')}/`);
  if (!(await testifyLink(req.params.token).catch(() => null))) return res.status(404).type('text').send('This Testify link was turned off. Make a new one in SuperSuit on your computer: Testify, then Phone link.');
  res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'testify-phone.html'));
});
app.get('/t/:token/sw.js', (req, res) => res.set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': req.path.replace(/sw\.js$/, '') }).type('application/javascript').sendFile(path.join(__dirname, 'modules', 'testify-sw.js')));
app.get('/t/:token/manifest.webmanifest', (req, res) => {
  const start = `/t/${String(req.params.token).replace(/[^0-9a-f]/g, '')}/`;
  res.type('application/manifest+json').send(JSON.stringify({ name: 'Testify', short_name: 'Testify', start_url: start, scope: start, display: 'standalone', background_color: '#f4f3ef', theme_color: '#1f3a5f',
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }));
});
app.get('/testify-phone-page.js', (req, res) => res.sendFile(path.join(__dirname, 'modules', 'testify-phone-page.js')));
app.post('/api/t/:token/file', express.raw({ type: () => true, limit: TESTIFY_MAX_FILE }), async (req, res) => {
  const l = await testifyLink(req.params.token).catch(() => null);
  if (!l) return res.status(404).json({ error: 'This Testify link was turned off.' });
  const type = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!/^(image|video|audio)\/[\w.+-]+$|^application\/pdf$/.test(type)) return res.status(415).json({ error: 'Only photos, videos, recordings and PDFs can be sent.' });
  const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!bytes.length) return res.status(400).json({ error: 'The file was empty.' });
  const { total } = (await dbGet(`SELECT COALESCE(SUM(length(bytes)), 0) AS total FROM testify_files WHERE user_id = ? AND case_key = ?`, [l.user_id, l.case_key]).catch(() => null)) || { total: 0 };
  if (total + bytes.length > TESTIFY_MAX_INBOX) return res.status(413).json({ error: 'Your computer hasn\'t collected what you sent yet. Open Testify in SuperSuit, then try again.' });
  let name = String(req.get('x-file-name') || '');
  try { name = decodeURIComponent(name); } catch {}
  name = name.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 120) || `Photo.${(type.split('/')[1] || 'bin').replace('jpeg', 'jpg')}`;
  db.run(`INSERT INTO testify_files (user_id, case_key, name, type, bytes, received_at) VALUES (?, ?, ?, ?, ?, ?)`, [l.user_id, l.case_key, name, type, bytes, new Date().toISOString()], function (err) {
    if (err) return res.status(500).json({ error: 'Could not keep the file.' });
    res.json({ id: this.lastID });
  });
});
app.post('/api/t/:token/note', express.json({ limit: '100kb' }), async (req, res) => {
  const l = await testifyLink(req.params.token).catch(() => null);
  if (!l) return res.status(404).json({ error: 'This Testify link was turned off.' });
  const b = req.body || {};
  const text = String(b.text || '').replace(/\r\n?/g, '\n').trim().slice(0, 20000);
  const files = (Array.isArray(b.files) ? b.files : []).map(Number).filter(Number.isInteger).slice(0, 40);
  if (!text && !files.length) return res.status(400).json({ error: 'Write something first.' });
  const { n } = (await dbGet(`SELECT COUNT(*) AS n FROM testify_inbox WHERE user_id = ? AND case_key = ?`, [l.user_id, l.case_key]).catch(() => null)) || { n: 0 };
  if (n >= TESTIFY_MAX_NOTES) return res.status(413).json({ error: 'Your computer hasn\'t collected your notes yet. Open Testify in SuperSuit, then try again.' });
  const cid = /^[\w-]{8,64}$/.test(String(b.cid || '')) ? `${l.token}:${b.cid}` : '';
  if (cid && testifySeen.has(cid)) return res.json({ received: true, at: testifySeen.get(cid), again: true });
  const now = new Date().toISOString();
  if (cid) { testifySeen.set(cid, now); if (testifySeen.size > 5000) testifySeen.delete(testifySeen.keys().next().value); }
  try {
    const where = String(b.where || '').trim().slice(0, 300), who = String(b.who || '').trim().slice(0, 600);
    await dbRun(`INSERT INTO testify_inbox (user_id, case_key, text, at, files, extra, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, [l.user_id, l.case_key, text, String(b.at || '').slice(0, 16), JSON.stringify(files), where || who ? JSON.stringify({ where, who }) : '', now]);
    await dbRun(`UPDATE testify_links SET last_used = ? WHERE token = ?`, [now, l.token]);
  } catch { return res.status(500).json({ error: 'Could not keep the note.' }); }
  res.json({ received: true, at: now });
});

// Companion phone apps (issue #1134): Scanner and the others, each installed from a QR code (modules/companion-server.js)
require('./modules/companion-server').mount(app, {
  express, db, requireAuth, caseTarget, root: __dirname,
  dbRun: (...a) => dbRun(...a), dbGet: (...a) => dbGet(...a), dbAll: (...a) => dbAllP(...a),   // declared further down
  canSave: role => CaseMembers.canSave(role),
  phoneBase: testifyBase,
  phoneCert: () => (phoneHttpsReady() ? { httpsPort: PHONE_HTTPS_PORT, fingerprint: phoneCert.fingerprint } : null),
  // Phone reminders (#1169): read the case as saved; the push services want a contact in the key's token
  loadCase: key => loadCaseFor(key),
  canRead: async (userId, key) => !!(await caseAccessFor(userId, key)),
  subject: () => process.env.VAPID_SUBJECT || (/^https:\/\//.test(process.env.PUBLIC_URL || '') ? process.env.PUBLIC_URL : 'mailto:reminders@opencase.invalid'),
  allowHttpLocal: process.env.OPENCASE_PUSH_TEST === '1'
});

// A live calendar link for a case (issue #1152): a phone's calendar subscribes once and keeps the deadlines current
require('./modules/calendar-feed').mount(app, {
  db, requireAuth, caseTarget,
  dbRun: (...a) => dbRun(...a), dbGet: (...a) => dbGet(...a),
  loadCase: key => loadCaseFor(key),
  canRead: async (userId, key) => !!(await caseAccessFor(userId, key)),
  // Plain http on this network (calendar apps refuse a certificate they don't trust), or PUBLIC_URL when set
  feedBase: req => ({ ...PhoneLink.phoneBase({ publicUrl: process.env.PUBLIC_URL, protocol: req.protocol, host: req.get('host'), listenHost: lanHost || HOST, preferred: preferredIp }), public: !!process.env.PUBLIC_URL })
});

// The case channel on a TV (#1253): a secret link that plays the saved case, no sign-in on the TV
require('./modules/channel-feed').mount(app, {
  db, requireAuth, caseTarget, json: smallJson, root: __dirname,
  dbRun: (...a) => dbRun(...a), dbGet: (...a) => dbGet(...a), dbAll: (...a) => dbAllP(...a),
  loadCase: key => loadCaseFor(key, { images: true }),   // the channel shows pages and photos
  canRead: async (userId, key) => !!(await caseAccessFor(userId, key)),
  ownCases: userId => ownCases(userId),   // All my matters (#1273)
  feedBase: req => PhoneLink.phoneBase({ publicUrl: process.env.PUBLIC_URL, protocol: req.protocol, host: req.get('host'), listenHost: lanHost || HOST, preferred: preferredIp })
});

app.get('/shared/:token', (req, res) => {
  const token = req.params.token;
  if (token && /^[0-9a-f]{32}$/.test(token)) {
    return res.redirect(`/?share=${token}`);
  }
  res.redirect('/login.html');
});

// Safely serve module files from the /modules directory
app.use('/modules', requireAuthOrShare, express.static(path.join(__dirname, 'modules')));

// Only serve the frontend assets by name; a static mount of __dirname would also
// expose data/users.db, server.js, .git, etc. to any logged-in user.
// By default the browser loads every module and stylesheet as its own file, which keeps development simple.
// OPENCASE_BUNDLE=1 sends main.js and style.css joined into one file each (modules/app-bundle.js): about 2,100
// requests become two, which loads much faster on a phone or over the network.
const appBundle = process.env.OPENCASE_BUNDLE === '1' ? AppBundle.createAppBundle(__dirname) : null;
const sendBundled = (req, res, bundle, type) => {
  res.set({ 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: bundle.etag, Vary: 'Accept-Encoding' });
  if (req.headers['if-none-match'] === bundle.etag) return res.status(304).end();
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    bundle.gz = bundle.gz || zlib.gzipSync(bundle.code);
    return res.set('Content-Encoding', 'gzip').send(bundle.gz);
  }
  res.send(bundle.code);
};
app.get('/main.js', requireAuthOrShare, (req, res) => {
  const bundle = appBundle && appBundle.js();
  if (bundle) return sendBundled(req, res, bundle, 'application/javascript; charset=utf-8');
  res.sendFile(path.join(__dirname, 'main.js'));
});
app.get('/main.js.map', requireAuthOrShare, (req, res) => {
  const bundle = appBundle && appBundle.js();
  if (!bundle) return res.status(404).end();
  res.set('Cache-Control', 'no-cache').type('application/json').send(bundle.map);
});
app.get('/style.css', requireAuthOrShare, (req, res) => {
  const bundle = appBundle && appBundle.css();
  if (bundle) return sendBundled(req, res, bundle, 'text/css; charset=utf-8');
  res.sendFile(path.join(__dirname, 'style.css'));
});

// Read-only demo cases (the same data as the "Demo cases" menu), for trying the app or scripting against it.
// Public: the cases are fictional, and the sales page lists them to open in the demo.
app.get('/api/demo-cases', (req, res) => {
  res.json({ demoCases: DemoCases.list() });
});

app.get('/api/demo-cases/:key', (req, res) => {
  const { key } = req.params;
  if (!Object.prototype.hasOwnProperty.call(DemoCases.DEMO_CASES, key)) {
    return res.status(404).json({ error: 'Demo case not found' });
  }
  const { label, description, data } = DemoCases.DEMO_CASES[key];
  res.json({ key, label, description, data });
});

// --- 7. AI PROVIDERS: SETTINGS, ENCRYPTED KEYS AND CALL PROXY ---
// LM Studio is called straight from the browser. Cloud providers (OpenAI, Anthropic, Gemini, custom)
// are called from here so the API key is never sent to the browser after it is saved.
// Keys are encrypted with AES-256-GCM using AI_KEY_SECRET (or a random secret kept in data/ai-key-secret).

const AI_PROVIDER_IDS = Object.keys(AIProviders.PROVIDERS);

function loadAiKeySecret() {
  if (process.env.AI_KEY_SECRET) return process.env.AI_KEY_SECRET;
  const file = path.join('data', 'ai-key-secret');
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, generated, { mode: 0o600 });
    console.warn('AI_KEY_SECRET is not set; saved API keys are encrypted with a random secret in data/ai-key-secret.');
    return generated;
  }
}
const AI_KEY = crypto.scryptSync(loadAiKeySecret(), 'opencase-ai-keys', 32);

// The user id is bound in as authenticated data, so one user's stored keys can't be replayed as another's
function encryptAiKeys(userId, keys) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AI_KEY, iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const enc = Buffer.concat([cipher.update(JSON.stringify(keys), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}

function decryptAiKeys(userId, stored) {
  if (!stored) return {};
  try {
    const [iv, tag, enc] = stored.split('.').map(p => Buffer.from(p, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', AI_KEY, iv);
    decipher.setAAD(Buffer.from(String(userId)));
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8'));
  } catch {
    return null; // wrong secret or damaged data
  }
}

// Encryption of saved cases at rest (issue #178), on when CASE_ENCRYPTION=1. Uses a key derived from the same server
// secret as the AI keys, with the user id bound in. Encrypted rows start with "enc1:"; they stay readable after the
// setting is turned off, and turning it on encrypts the rows already saved.
const CASE_ENCRYPTION = /^(1|true|on|yes)$/i.test(String(process.env.CASE_ENCRYPTION || ''));
const CASE_KEY = crypto.scryptSync(loadAiKeySecret(), 'opencase-case-data', 32);
const SEALED = 'enc1:';
function sealCase(userId, text) {
  if (!CASE_ENCRYPTION || text == null || String(text).startsWith(SEALED)) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', CASE_KEY, iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const enc = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return SEALED + [iv, cipher.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
function openCase(userId, stored) {
  if (typeof stored !== 'string' || !stored.startsWith(SEALED)) return stored;
  const [iv, tag, enc] = stored.slice(SEALED.length).split('.').map(p => Buffer.from(p, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', CASE_KEY, iv);
  decipher.setAAD(Buffer.from(String(userId)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}
if (CASE_ENCRYPTION) {
  for (const table of ['cases', 'case_versions']) {
    const key = table === 'cases' ? 'user_id' : 'id';
    db.all(`SELECT ${key} AS k, user_id, case_data FROM ${table} WHERE case_data IS NOT NULL AND case_data NOT LIKE 'enc1:%'`, [], (err, rows) => {
      if (err || !rows) return;
      for (const r of rows) db.run(`UPDATE ${table} SET case_data = ? WHERE ${key} = ?`, [sealCase(r.user_id, r.case_data), r.k]);
      if (rows.length) console.log(`Encrypted ${rows.length} saved ${table === 'cases' ? 'cases' : 'case versions'}.`);
    });
  }
  // And the page images kept apart from them (#1340)
  db.all(`SELECT owner_id, ref, data FROM case_images WHERE data NOT LIKE 'enc1:%'`, [], (err, rows) => {
    if (err || !rows) return;
    for (const r of rows) db.run(`UPDATE case_images SET data = ? WHERE owner_id = ? AND ref = ?`, [sealCase(r.owner_id, r.data), r.owner_id, r.ref]);
    if (rows.length) console.log(`Encrypted ${rows.length} saved page images.`);
  });
}

db.run(`
  CREATE TABLE IF NOT EXISTS ai_settings (
    user_id INTEGER PRIMARY KEY,
    provider TEXT DEFAULT 'lmstudio',
    config TEXT DEFAULT '{}',
    keys_enc TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )
`);

const dbGet = (sql, params) => new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
const dbRun = (sql, params) => new Promise((resolve, reject) => db.run(sql, params, (err) => (err ? reject(err) : resolve())));

async function loadAiSettings(userId) {
  const row = await dbGet(`SELECT provider, config, keys_enc FROM ai_settings WHERE user_id = ?`, [userId]);
  let config = {};
  try { config = JSON.parse(row?.config || '{}'); } catch { config = {}; }
  const keys = decryptAiKeys(userId, row?.keys_enc);
  return { provider: row?.provider || 'lmstudio', config, keys: keys || {}, keysUnreadable: keys === null };
}

// A custom endpoint is fetched by this server, so keep it to http(s) and away from cloud metadata addresses
function checkEndpointUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return 'Enter the endpoint as a full web address, such as https://example.com/v1.'; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'The endpoint must start with http:// or https://.';
  if (url.username || url.password) return 'Leave the user name and password out of the endpoint address; use the API key field.';
  const host = url.hostname.toLowerCase();
  if (host.startsWith('169.254.') || host === 'metadata.google.internal' || host.startsWith('[fd00:ec2:')) {
    return 'That endpoint address is not allowed.';
  }
  return null;
}

function cleanAiConfig(input) {
  const out = {};
  for (const id of AI_PROVIDER_IDS) {
    const src = (input && input[id]) || {};
    const entry = {};
    if (typeof src.model === 'string') entry.model = src.model.trim().slice(0, 200);
    if ((id === 'custom' || id === 'lmstudio') && typeof src.baseUrl === 'string') entry.baseUrl = src.baseUrl.trim().slice(0, 500);
    if (id === 'lmstudio') {
      // The embedding model for search by meaning (#450), loaded in LM Studio
      if (typeof src.embedModel === 'string' && src.embedModel.trim()) entry.embedModel = src.embedModel.trim().slice(0, 200);
      // A second reading confirms what the AI read before it's suggested (#453): on/off, and the model that checks
      if (src.secondCheck === 'on') entry.secondCheck = 'on';
      // Ask the model again about one field when the two readers disagree (#1244): on unless turned off
      if (src.askAgain === 'off') entry.askAgain = 'off';
      if (typeof src.checkModel === 'string' && src.checkModel.trim()) entry.checkModel = src.checkModel.trim().slice(0, 200);
      // Model for each job: which loaded model does which kind of AI work
      const jobs = JobModels.clean(src.jobModels);
      if (Object.keys(jobs).length) entry.jobModels = Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.slice(0, 200)]));
      // More LM Studio servers, each with how many requests it takes at once
      const pool = LmStudioPool.clean(src);
      if (pool.parallel !== undefined) entry.parallel = pool.parallel;
      entry.servers = pool.servers;
    }
    out[id] = entry;
  }
  return out;
}

function aiSettingsView(s) {
  const hasKey = {};
  AIProviders.CLOUD_PROVIDERS.forEach(id => { hasKey[id] = !!s.keys[id]; });
  return { provider: s.provider, config: s.config, hasKey, keysUnreadable: s.keysUnreadable };
}

function sendAiError(res, err) {
  if (!(err instanceof AIProviders.AIError)) {
    console.error('AI route error:', err);
    return res.status(500).json({ error: 'Something went wrong on the server.', code: 'server' });
  }
  res.status(err.status).json({ error: err.message, code: err.code });
}

// The AI test bench's results on this computer (npm run eval writes eval-results/results.json): the best tested
// model for each AI feature, shown in AI settings
const AIBench = require('./modules/ai-bench');
app.get('/api/ai/bench', requireAuth, (req, res) => {
  let results = [];
  try { results = JSON.parse(fs.readFileSync(path.join(__dirname, 'eval-results', 'results.json'), 'utf8')); } catch {}
  res.json(AIBench.suggest(results));
});

// Reader bench (#1216): the made-up sample papers with their right answers, and the last result of
// npm run bench:readers on this computer, for AI settings → Reader bench
app.get('/api/ai/reader-papers', requireAuth, (req, res) => {
  const dir = path.join(__dirname, 'bench', 'readers');
  let papers = [];
  try { papers = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch {}
  res.json({ papers });
});
app.get('/api/ai/reader-bench', requireAuth, (req, res) => {
  let result = null;
  try { result = JSON.parse(fs.readFileSync(path.join(__dirname, 'eval-results', 'reader-bench.json'), 'utf8')); } catch {}
  res.json({ result });
});

app.get('/api/ai/settings', requireAuth, async (req, res) => {
  try {
    res.json(aiSettingsView(await loadAiSettings(req.user.id)));
  } catch (err) {
    sendAiError(res, err);
  }
});

// Body: { provider, config: { <provider>: { model, baseUrl? } }, keys: { <provider>: "new key" | "" to remove } }
// A provider missing from `keys` keeps its saved key.
app.put('/api/ai/settings', requireAuth, async (req, res) => {
  try {
    const { provider, config, keys } = req.body || {};
    if (!AI_PROVIDER_IDS.includes(provider)) return res.status(400).json({ error: 'Choose a provider from the list.' });

    const current = await loadAiSettings(req.user.id);
    const nextConfig = cleanAiConfig(config);
    if (nextConfig.custom.baseUrl) {
      const problem = checkEndpointUrl(nextConfig.custom.baseUrl);
      if (problem) return res.status(400).json({ error: problem });
    }
    if (nextConfig.lmstudio.baseUrl) {
      const problem = checkEndpointUrl(AIProviders.lmStudioBase(nextConfig.lmstudio.baseUrl));
      if (problem) return res.status(400).json({ error: problem.replace('The endpoint', 'The LM Studio address').replace('the endpoint', 'the LM Studio address') });
    }
    for (const srv of nextConfig.lmstudio.servers || []) {
      const problem = checkEndpointUrl(AIProviders.lmStudioBase(srv.baseUrl));
      if (problem) return res.status(400).json({ error: `${srv.baseUrl}: ${problem.replace('The endpoint', 'the LM Studio address').replace('the endpoint', 'the LM Studio address')}` });
    }
    if (provider === 'custom' && !nextConfig.custom.baseUrl) return res.status(400).json({ error: 'Enter the endpoint address for the custom provider.' });

    const nextKeys = current.keysUnreadable ? {} : { ...current.keys };
    for (const [id, value] of Object.entries(keys || {})) {
      if (!AIProviders.CLOUD_PROVIDERS.includes(id) || typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (trimmed) nextKeys[id] = trimmed.slice(0, 500);
      else delete nextKeys[id];
    }

    await dbRun(
      `INSERT INTO ai_settings (user_id, provider, config, keys_enc, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET provider = excluded.provider, config = excluded.config,
         keys_enc = excluded.keys_enc, updated_at = CURRENT_TIMESTAMP`,
      [req.user.id, provider, JSON.stringify(nextConfig), encryptAiKeys(req.user.id, nextKeys)]
    );
    res.json(aiSettingsView({ provider, config: nextConfig, keys: nextKeys, keysUnreadable: false }));
  } catch (err) {
    sendAiError(res, err);
  }
});

// Body: { provider, model?, baseUrl?, apiKey? }. Uses the typed values, falling back to what is saved.
app.post('/api/ai/test', requireAuth, async (req, res) => {
  try {
    const { provider, model, baseUrl, apiKey } = req.body || {};
    if (!AIProviders.CLOUD_PROVIDERS.includes(provider)) return res.status(400).json({ error: 'Choose a provider from the list.' });
    const saved = await loadAiSettings(req.user.id);
    const settings = { model: (model || '').trim(), baseUrl: (baseUrl || saved.config.custom?.baseUrl || '').trim() };
    const key = (typeof apiKey === 'string' && apiKey.trim()) || saved.keys[provider] || '';

    if (AIProviders.PROVIDERS[provider].needsKey && !key) return res.status(400).json({ error: 'Enter an API key first.', code: 'no_key' });
    if (provider === 'custom') {
      const problem = settings.baseUrl ? checkEndpointUrl(settings.baseUrl) : 'Enter the endpoint address first.';
      if (problem) return res.status(400).json({ error: problem });
    }

    const models = await AIProviders.testConnection({ provider, settings, apiKey: key });
    res.json({ ok: true, models: models.slice(0, 300), modelFound: !settings.model || !models.length || models.includes(settings.model) });
  } catch (err) {
    sendAiError(res, err);
  }
});

// Body: { payload: { messages, temperature?, response_format? } }. Always uses the saved provider, model and key.
app.post(AI_CHAT_PATH, requireAuth, aiChatJson, async (req, res) => {
  try {
    const p = req.body && req.body.payload;
    if (!p || !Array.isArray(p.messages) || p.messages.length === 0) return res.status(400).json({ error: 'No messages to send.' });

    const saved = await loadAiSettings(req.user.id);
    const provider = saved.provider;
    if (!AIProviders.CLOUD_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: 'The selected provider runs in the browser, not through the server.', code: 'bad_request' });
    }
    if (saved.keysUnreadable) {
      return res.status(409).json({ error: 'The saved API keys can no longer be read. Enter them again in AI settings.', code: 'keys_unreadable' });
    }
    const settings = { ...(saved.config[provider] || {}) };
    const key = saved.keys[provider] || '';
    if (AIProviders.PROVIDERS[provider].needsKey && !key) {
      return res.status(400).json({ error: `Add an API key for ${AIProviders.PROVIDERS[provider].label} in AI settings.`, code: 'no_key' });
    }
    if (provider === 'custom') {
      const problem = settings.baseUrl ? checkEndpointUrl(settings.baseUrl) : 'Enter the endpoint address in AI settings.';
      if (problem) return res.status(400).json({ error: problem, code: 'bad_request' });
    }

    const payload = { messages: p.messages, temperature: p.temperature, response_format: p.response_format };
    let usage = null;
    const content = await AIProviders.callProvider({ provider, settings, apiKey: key, payload, onUsage: u => { usage = u; } });
    res.json({ content, provider, model: settings.model || AIProviders.PROVIDERS[provider].defaultModel, usage });
  } catch (err) {
    sendAiError(res, err);
  }
});

// --- Case-law search (CourtListener) -------------------------------------------------------------
// GET /api/precedent/search?q=&court=&after=&before=. When tested without a token the v4 search API answered 401, so set COURTLISTENER_TOKEN (free).
const PRECEDENT_TIMEOUT_MS = 15000;
const PRECEDENT_CACHE_MS = 10 * 60 * 1000;
const PRECEDENT_CACHE_MAX = 200;
const precedentCache = new Map();

// The only function that talks to CourtListener; fix the call here if their API changes.
async function fetchCourtListener(url, options = {}) {
  const headers = { Accept: 'application/json', 'User-Agent': 'SuperSuit', ...(options.headers || {}) };
  if (process.env.COURTLISTENER_TOKEN) headers.Authorization = `Token ${process.env.COURTLISTENER_TOKEN}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PRECEDENT_TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: options.method || 'GET', body: options.body, headers, signal: ctrl.signal });
    if (r.status === 429) { const e = new Error('CourtListener is limiting requests right now. Wait a minute and try again.'); e.status = 429; throw e; }
    if (r.status === 401 || r.status === 403) { const e = new Error((process.env.COURTLISTENER_TOKEN ? 'CourtListener rejected the server\'s COURTLISTENER_TOKEN. Check that it is valid.' : 'CourtListener needs a free API token. Create one at courtlistener.com (profile, API) and set COURTLISTENER_TOKEN on the server.')); e.status = 502; throw e; }
    if (!r.ok) { const e = new Error(`CourtListener returned an error (HTTP ${r.status}).`); e.status = 502; throw e; }
    return await r.json();
  } catch (err) {
    if (err.status) throw err;
    const e = new Error(err.name === 'AbortError' ? 'CourtListener took too long to answer. Try again.' : "Could not reach CourtListener. Check the server's internet connection.");
    e.status = 504;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Citation checker (issue #211): CourtListener's citation-lookup API checks every case citation in a draft.
const COURTLISTENER_URL = (process.env.COURTLISTENER_URL || 'https://www.courtlistener.com').replace(/\/+$/, '');
app.post('/api/citations/check', requireAuth, citationsJson, async (req, res) => {
  const text = String((req.body && req.body.text) || '').slice(0, 64000);
  if (!text.trim()) return res.json({ results: [] });
  try {
    const results = await fetchCourtListener(`${COURTLISTENER_URL}/api/rest/v4/citation-lookup/`, {
      method: 'POST', body: new URLSearchParams({ text }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    res.json({ results: Array.isArray(results) ? results : [] });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

app.get('/api/precedent/search', requireAuth, async (req, res) => {
  const built = PrecedentSearch.buildSearchRequest({
    query: req.query.q, court: req.query.court, filedAfter: req.query.after, filedBefore: req.query.before
  });
  if (!built.ok) return res.status(400).json({ error: built.error });
  const hit = precedentCache.get(built.url);
  if (hit && Date.now() - hit.at < PRECEDENT_CACHE_MS) return res.json(hit.data);
  try {
    const data = PrecedentSearch.normalizeResponse(await fetchCourtListener(built.url));
    if (precedentCache.size >= PRECEDENT_CACHE_MAX) precedentCache.delete(precedentCache.keys().next().value);
    precedentCache.set(built.url, { at: Date.now(), data });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Search failed.' });
  }
});

// Public records research (issue #217): federal dockets naming a party (CourtListener) and company registrations
// (OpenCorporates, only when the server has OPENCORPORATES_API_TOKEN). Results are cached like precedent searches.
const recordsCache = new Map();
async function cachedRecords(key, load) {
  const hit = recordsCache.get(key);
  if (hit && Date.now() - hit.at < PRECEDENT_CACHE_MS) return hit.data;
  const data = await load();
  if (recordsCache.size >= PRECEDENT_CACHE_MAX) recordsCache.delete(recordsCache.keys().next().value);
  recordsCache.set(key, { at: Date.now(), data });
  return data;
}
app.get('/api/records/dockets', requireAuth, async (req, res) => {
  const path = PublicRecords.docketSearchPath(req.query.q);
  if (!path) return res.status(400).json({ error: 'Enter a name to search for.' });
  try {
    res.json(await cachedRecords('d' + path, async () => PublicRecords.normalizeDockets(await fetchCourtListener(COURTLISTENER_URL + path), 'https://www.courtlistener.com')));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Search failed.' });
  }
});
const OPENCORPORATES_URL = (process.env.OPENCORPORATES_URL || 'https://api.opencorporates.com').replace(/\/+$/, '');
app.get('/api/records/companies', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 200);
  if (!q) return res.status(400).json({ error: 'Enter a name to search for.' });
  if (!process.env.OPENCORPORATES_API_TOKEN) return res.status(501).json({ error: 'Company lookups in place need OPENCORPORATES_API_TOKEN on the server. Use the OpenCorporates link instead.' });
  const params = new URLSearchParams({ q, api_token: process.env.OPENCORPORATES_API_TOKEN, per_page: '20' });
  if (/^us_[a-z]{2}$/.test(String(req.query.jurisdiction || ''))) params.set('jurisdiction_code', req.query.jurisdiction);
  try {
    res.json(await cachedRecords('c' + q + (req.query.jurisdiction || ''), async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), PRECEDENT_TIMEOUT_MS);
      try {
        const r = await fetch(`${OPENCORPORATES_URL}/v0.4/companies/search?${params}`, { headers: { Accept: 'application/json', 'User-Agent': 'SuperSuit' }, signal: ctrl.signal });
        if (!r.ok) { const e = new Error(r.status === 401 || r.status === 403 ? "OpenCorporates rejected the server's OPENCORPORATES_API_TOKEN." : `OpenCorporates returned an error (HTTP ${r.status}).`); e.status = 502; throw e; }
        return PublicRecords.normalizeCompanies(await r.json());
      } catch (err) {
        if (err.status) throw err;
        const e = new Error(err.name === 'AbortError' ? 'OpenCorporates took too long to answer. Try again.' : 'Could not reach OpenCorporates.'); e.status = 504; throw e;
      } finally { clearTimeout(timer); }
    }));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Search failed.' });
  }
});
// Judge research (issue #224): the judge's opinions on a kind of motion, from CourtListener
const JudgeResearch = require('./modules/judge-research');
app.get('/api/judge/opinions', requireAuth, async (req, res) => {
  const built = JudgeResearch.searchRequest({ judge: req.query.judge, motion: req.query.motion, court: req.query.court, words: req.query.q });
  if (!built.ok) return res.status(400).json({ error: built.error });
  const url = built.url.replace('https://www.courtlistener.com', COURTLISTENER_URL);
  try {
    res.json(await cachedRecords('j' + url, async () => JudgeResearch.normalizeResults(await fetchCourtListener(url), String(req.query.motion || 'any'))));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Search failed.' });
  }
});
app.get('/api/records/config', requireAuth, (req, res) => res.json({ companies: Boolean(process.env.OPENCORPORATES_API_TOKEN) }));

// Docket watch (issue #218): reads a CourtListener docket's entries or a court's RSS feed, and fetches free RECAP
// documents. RSS feeds on private networks are refused, like web captures.
const DocketWatch = require('./modules/docket-watch');
const COURTLISTENER_STORAGE = (process.env.COURTLISTENER_STORAGE_URL || 'https://storage.courtlistener.com/').replace(/\/*$/, '/');
app.get('/api/docket/check', requireAuth, async (req, res) => {
  const src = DocketWatch.parseSource(req.query.url);
  if (src.error) return res.status(400).json({ error: src.error });
  try {
    if (src.kind === 'courtlistener') {
      const json = await fetchCourtListener(`${COURTLISTENER_URL}/api/rest/v4/docket-entries/?docket=${src.docketId}&order_by=-entry_number`);
      return res.json({ kind: src.kind, entries: DocketWatch.fromCourtListener(json, COURTLISTENER_STORAGE) });
    }
    if (src.kind !== 'rss') return res.json({ kind: src.kind, entries: [] });
    await captureAddress(new URL(src.url).hostname.replace(/^\[|\]$/g, ''));
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(src.url, { headers: { 'User-Agent': 'SuperSuit', Accept: 'application/rss+xml, application/xml, text/xml' }, redirect: 'error', signal: ctrl.signal });
      if (!r.ok) return res.status(502).json({ error: `The feed answered HTTP ${r.status}.` });
      const xml = (await r.text()).slice(0, 3 * 1024 * 1024);
      res.json({ kind: src.kind, entries: DocketWatch.fromRss(xml) });
    } finally { clearTimeout(timer); }
  } catch (err) {
    res.status(err.status || 502).json({ error: err.name === 'AbortError' ? 'The docket took too long to answer.' : (err.message || 'Could not read the docket.') });
  }
});
app.get('/api/docket/document', requireAuth, async (req, res) => {
  const url = String(req.query.url || '');
  if (!url.startsWith(COURTLISTENER_STORAGE) || /\.\./.test(url)) return res.status(400).json({ error: 'Only free RECAP documents can be fetched.' });
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'SuperSuit' }, signal: ctrl.signal });
    if (!r.ok) return res.status(502).json({ error: `RECAP answered HTTP ${r.status}.` });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 50 * 1024 * 1024) return res.status(413).json({ error: 'The document is too large.' });
    res.type('application/pdf').send(buf);
  } catch (err) {
    res.status(504).json({ error: 'Could not download the document.' });
  } finally { clearTimeout(timer); }
});

// Court forms (issue #311): read a fillable PDF's fields, fill it, and check its link for a newer version.
// The blank form is kept as an original (POST /api/originals, or downloaded here from a link).
let courtFormsPdfModule = null;
function courtFormsPdf() {
  if (!courtFormsPdfModule) {
    try { courtFormsPdfModule = require('./modules/court-forms-pdf'); }
    catch (err) { if (err.code === 'MODULE_NOT_FOUND') return null; throw err; }
  }
  return courtFormsPdfModule;
}
const COURT_FORM_MAX_BYTES = 25 * 1024 * 1024;
async function courtFormBytes(req) {
  const paths = originalPaths(req.caseOwnerId, String((req.body || {}).originalId || ''));
  if (!paths) return null;
  return fs.promises.readFile(paths.data).catch(() => null);
}
/** Downloads a form from an https link: { bytes, sha256, name } */
async function downloadCourtForm(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { throw Object.assign(new Error('That is not a web address.'), { status: 400 }); }
  if (u.protocol !== 'https:') throw Object.assign(new Error('Only https:// links can be used.'), { status: 400 });
  const r = await fetch(u.href, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw Object.assign(new Error(`The court's site answered HTTP ${r.status}.`), { status: 502 });
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length > COURT_FORM_MAX_BYTES) throw Object.assign(new Error('That file is larger than 25 MB.'), { status: 413 });
  if (bytes.slice(0, 5).toString('latin1') !== '%PDF-') throw Object.assign(new Error("That link isn't a PDF."), { status: 415 });
  const name = cleanFileName(decodeURIComponent(u.pathname.split('/').pop() || 'form.pdf')) || 'form.pdf';
  return { bytes, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), name: /\.pdf$/i.test(name) ? name : `${name}.pdf` };
}
app.post('/api/court-forms/fields', requireAuth, caseTarget, smallJson, async (req, res) => {
  const P = courtFormsPdf();
  if (!P) return res.status(503).json({ error: 'Court forms need the pdf-lib package. Run npm install, then restart.' });
  const bytes = await courtFormBytes(req);
  if (!bytes) return res.status(404).json({ error: 'The form file was not found.' });
  try {
    const out = await P.readFields(bytes);
    if (!out.fields.length) return res.status(422).json({ error: "This PDF has no fillable fields. Look for the court's fillable version of the form." });
    res.json(out);
  } catch (err) { res.status(422).json({ error: `Couldn't read the form: ${err.message}` }); }
});
app.post('/api/court-forms/fill', requireAuth, caseTarget, express.json({ limit: '2mb' }), async (req, res) => {
  const P = courtFormsPdf();
  if (!P) return res.status(503).json({ error: 'Court forms need the pdf-lib package. Run npm install, then restart.' });
  const bytes = await courtFormBytes(req);
  if (!bytes) return res.status(404).json({ error: 'The form file was not found.' });
  try {
    const out = await P.fill(bytes, req.body.values || {}, { flatten: !!req.body.flatten });
    res.set({ 'Content-Type': 'application/pdf', 'X-Skipped-Fields': encodeURIComponent(JSON.stringify(out.skipped)), 'Cache-Control': 'no-store' });
    res.send(Buffer.from(out.bytes));
  } catch (err) { res.status(422).json({ error: `Couldn't fill the form: ${err.message}` }); }
});
// Downloads a form from its link and keeps it as an original, like an upload
app.post('/api/court-forms/download', requireAuth, caseTarget, smallJson, async (req, res) => {
  if (!CaseMembers.canSave(req.caseRole)) return res.status(403).json({ error: 'You can view this case but not add files to it.' });
  try {
    const got = await downloadCourtForm(req.body.url);
    const id = crypto.randomUUID();
    const paths = originalPaths(req.caseOwnerId, id);
    await fs.promises.mkdir(paths.dir, { recursive: true });
    const original = { id, name: got.name, type: 'application/pdf', size: got.bytes.length, sha256: got.sha256, lastModified: null, uploadedAt: new Date().toISOString() };
    await fs.promises.writeFile(paths.data, got.bytes);
    await fs.promises.writeFile(paths.meta, JSON.stringify(original));
    res.json({ original });
  } catch (err) { res.status(err.status || 502).json({ error: err.status ? err.message : `Couldn't download the form: ${err.message}` }); }
});
// Fetches the form's link again and returns its SHA-256, so the page can tell whether the court published a new version
app.post('/api/court-forms/check', requireAuth, smallJson, async (req, res) => {
  try {
    const got = await downloadCourtForm(req.body.url);
    res.json({ sha256: got.sha256, checkedAt: new Date().toISOString() });
  } catch (err) { res.status(err.status || 502).json({ error: err.status ? err.message : `Couldn't reach the form's link: ${err.message}` }); }
});

// Filing package (issue #219): the document rendered by the server's Chromium (searchable text, its headings as
// bookmarks), a cover sheet and the pages of each exhibit, page numbers, PDF/A-2b metadata, split under the size limit.
// Loaded on first use, so the server still starts when pdf-lib isn't installed yet (only Prepare for filing needs it)
let filingPdfModule = null;
function filingPdf() {
  if (!filingPdfModule) {
    try { filingPdfModule = require('./modules/filing-pdf'); }
    catch (err) { if (err.code === 'MODULE_NOT_FOUND') return null; throw err; }
  }
  return filingPdfModule;
}
const filingJson = express.json({ limit: '150mb' });
const filingEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
async function filingRender(browser, html, opts = {}) {
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => (/^(data|about):/.test(route.request().url()) ? route.continue() : route.abort()));
    await page.setContent(html, { waitUntil: 'load' });
    return await page.pdf({ format: 'Letter', printBackground: true, preferCSSPageSize: true, tagged: true, outline: true, ...opts });
  } finally { await page.close().catch(() => {}); }
}
app.post('/api/filing/package', requireAuth, caseTarget, filingJson, async (req, res) => {
  const body = req.body || {};
  const title = String(body.title || 'Filing').slice(0, 200);
  const limitMB = Math.min(500, Math.max(1, Number(body.maxMB) || 10));
  const FilingPdf = filingPdf();
  if (!FilingPdf) return res.status(503).json({ error: "Prepare for filing needs the pdf-lib package. Run npm install on the server, then restart it." });
  const chromium = captureChromium();
  if (!chromium || !String(body.html || '').trim()) {
    return res.status(chromium ? 400 : 501).json({ error: chromium ? 'The document is empty.' : "Preparing a filing needs Chromium on the server (Playwright's, or set CAPTURE_CHROMIUM_PATH). Use Print / Save PDF instead." });
  }
  let browser;
  try {
    const exhibits = [];
    for (const ex of (Array.isArray(body.exhibits) ? body.exhibits : []).slice(0, 200)) {
      const label = String(ex.label || 'Exhibit').slice(0, 60), exTitle = String(ex.title || '').slice(0, 200);
      let item = null;
      const paths = ex.originalId ? originalPaths(req.caseOwnerId, String(ex.originalId)) : null;
      if (paths) {
        try {
          const meta = JSON.parse(await fs.promises.readFile(paths.meta, 'utf8'));
          if (/pdf/i.test(meta.type) || /^image\/(jpeg|png)$/i.test(meta.type)) {
            item = { label, title: exTitle, kind: /pdf/i.test(meta.type) ? 'pdf' : 'image', type: meta.type, bytes: await fs.promises.readFile(paths.data), text: String(ex.text || '') };
          }
        } catch {}
      }
      if (!item) {
        const pages = (Array.isArray(ex.pages) ? ex.pages : []).map(p => {
          const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(String(p.image || ''));
          return m ? { type: m[1], bytes: Buffer.from(m[2], 'base64'), text: String(p.text || '').slice(0, 100000) } : null;
        }).filter(Boolean);
        if (!pages.length) return res.status(400).json({ error: `${label} has no PDF, picture or page image to include.` });
        item = { label, title: exTitle, kind: 'pages', pages };
      }
      exhibits.push(item);
    }
    browser = await chromium.launch(process.env.CAPTURE_CHROMIUM_PATH ? { executablePath: process.env.CAPTURE_CHROMIUM_PATH } : {});
    const mainPdf = await filingRender(browser, String(body.html));
    const caption = String(body.caption || '').slice(0, 300);
    const covers = [];
    for (const ex of exhibits) {
      covers.push(await filingRender(browser, `<!doctype html><html><head><title>${filingEsc(ex.label)}</title><style>@page{size:letter;margin:1in}body{font-family:'Times New Roman',Times,serif;margin:0;height:9in;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}h1{font-size:40pt;letter-spacing:2pt;margin:0 0 18pt}p{font-size:14pt;margin:4pt 0}</style></head><body><h1>${filingEsc(ex.label.toUpperCase())}</h1>${ex.title ? `<p>${filingEsc(ex.title)}</p>` : ''}${caption ? `<p style="margin-top:36pt;font-size:11pt">${filingEsc(caption)}</p>` : ''}</body></html>`, { outline: false }));
    }
    const renderNumbers = body.pageNumbers === false ? null : n => filingRender(browser, `<!doctype html><html><head><style>@page{size:letter;margin:0}body{margin:0;font-family:'Times New Roman',Times,serif}div{height:11in;position:relative;page-break-after:always}div:last-child{page-break-after:auto}span{position:absolute;bottom:0.35in;left:0;right:0;text-align:center;font-size:10pt}</style></head><body>${Array.from({ length: n }, (_, i) => `<div><span>Page ${i + 1} of ${n}</span></div>`).join('')}</body></html>`, { outline: false, tagged: false });
    const parts = await FilingPdf.build({ mainPdf, covers: body.coverSheets === false ? [] : covers, exhibits, title, pdfa: body.pdfa !== false, renderNumbers }, limitMB * 1024 * 1024);
    res.json({ parts: parts.map(p => ({ pages: p.pages, size: p.bytes.length, exhibits: p.exhibits, pdf: Buffer.from(p.bytes).toString('base64') })), limitMB });
  } catch (err) {
    res.status(500).json({ error: /encrypt/i.test(err.message) ? 'An exhibit PDF is password-protected, so it can\'t be combined. Remove the password and attach it again.' : `Couldn't build the filing: ${err.message.split('\n')[0]}` });
  } finally { if (browser) await browser.close().catch(() => {}); }
});

// --- Deadline reminder emails (issue #180) ---
// Sent through the SMTP server in SMTP_URL (for example smtps://user:pass@smtp.example.com:465), from SMTP_FROM.
// Each account chooses whether to get a daily digest; it goes out once a day at or after REMINDER_HOUR (server time).
db.run(`
  CREATE TABLE IF NOT EXISTS reminder_prefs (
    user_id INTEGER PRIMARY KEY,
    prefs TEXT DEFAULT '{}',
    last_sent TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )
`);
const REMINDER_HOUR = Math.min(23, Math.max(0, Number(process.env.REMINDER_HOUR ?? 7) || 0));
let mailer = null;
function getMailer() {
  if (!process.env.SMTP_URL) return null;
  if (!mailer) mailer = require('nodemailer').createTransport(process.env.SMTP_URL);
  return mailer;
}
const mailFrom = () => process.env.SMTP_FROM || 'SuperSuit <no-reply@localhost>';
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function reminderPrefs(userId) {
  const row = await dbGet(`SELECT prefs, last_sent FROM reminder_prefs WHERE user_id = ?`, [userId]);
  let p = {};
  try { p = JSON.parse(row?.prefs || '{}'); } catch { p = {}; }
  return { prefs: DeadlineDigest.prefs(p), lastSent: row?.last_sent || null };
}

// The saved case. Its page images are kept apart (#1340): `images: true` puts them back, for what shows pages;
// without it the case comes with no page images, which is all the reminders and the calendar need.
async function loadCaseFor(userId, { images = false } = {}) {
  const row = await dbGet(`SELECT case_data, is_compressed FROM cases WHERE user_id = ?`, [userId]);
  if (!row || !row.case_data) return null;
  const data = openCase(userId, row.case_data);
  const json = row.is_compressed === 1 ? zlib.gunzipSync(Buffer.from(data, 'base64')).toString('utf8') : data;
  const saved = JSON.parse(json);
  return images ? caseImages.join(userId, saved) : caseImages.drop(saved);
}

// Builds and sends one account's digest. Returns 'sent', 'nothing' (nothing due) or 'nocase'
async function sendDigest(user, prefs, { force = false } = {}) {
  const entries = [];
  for (const c of await ownCases(user.id)) {
    if (c.archived) continue;
    const caseData = await loadCaseFor(c.id);
    if (caseData) entries.push({ caseData, digest: DeadlineDigest.build(caseData, { prefs, me: user.email }), url: process.env.PUBLIC_URL || '' });
  }
  // Cases shared with this account: only the comments that @mention them (#202), not the owner's deadlines
  const shared = await dbAllP(`SELECT m.owner_id AS id FROM case_members m LEFT JOIN case_keys k ON k.id = m.owner_id
    WHERE m.member_id = ? AND COALESCE(k.archived, 0) = 0`, [user.id]).catch(() => []);
  for (const c of shared) {
    const caseData = await loadCaseFor(c.id);
    if (!caseData) continue;
    const digest = DeadlineDigest.build(caseData, { prefs, me: user.email });
    digest.overdue = []; digest.upcoming = []; digest.admissions = [];
    digest.total = digest.mentions.length;
    if (digest.total) entries.push({ caseData, digest, url: process.env.PUBLIC_URL || '' });
  }
  if (!entries.length) return 'nocase';
  const mail = DeadlineDigest.email(entries, { days: prefs.days });
  if (!mail && !force) return 'nothing';
  const message = mail || { subject: 'SuperSuit: nothing due', text: `Nothing is overdue or due in the next ${prefs.days} days.`, html: `<p>Nothing is overdue or due in the next ${prefs.days} days.</p>` };
  await getMailer().sendMail({ from: mailFrom(), to: user.email, ...message });
  return mail ? 'sent' : 'nothing';
}

app.get('/api/reminders', requireAuth, async (req, res) => {
  try {
    const { prefs, lastSent } = await reminderPrefs(req.user.id);
    res.json({ prefs, lastSent, email: req.user.email, configured: Boolean(process.env.SMTP_URL), hour: REMINDER_HOUR });
  } catch {
    res.status(500).json({ error: 'Could not load reminder settings.' });
  }
});

app.put('/api/reminders', requireAuth, async (req, res) => {
  const prefs = DeadlineDigest.prefs(req.body && req.body.prefs);
  try {
    await dbRun(`INSERT INTO reminder_prefs (user_id, prefs) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET prefs = excluded.prefs`, [req.user.id, JSON.stringify(prefs)]);
    res.json({ prefs });
  } catch {
    res.status(500).json({ error: 'Could not save reminder settings.' });
  }
});

app.post('/api/reminders/test', requireAuth, async (req, res) => {
  if (!getMailer()) return res.status(400).json({ error: 'Email is not set up on this server (SMTP_URL).' });
  try {
    const { prefs } = await reminderPrefs(req.user.id);
    const outcome = await sendDigest(req.user, prefs, { force: true });
    if (outcome === 'nocase') return res.status(404).json({ error: 'Save the case to the cloud first; reminders read the cloud copy.' });
    res.json({ sent: true, outcome });
  } catch (err) {
    res.status(502).json({ error: `The email could not be sent: ${err.message}` });
  }
});

async function runReminders(now = new Date()) {
  if (!getMailer() || now.getHours() < REMINDER_HOUR) return;
  const today = localDay(now);
  const rows = await new Promise((resolve, reject) => db.all(
    `SELECT u.id, u.email, r.prefs, r.last_sent FROM reminder_prefs r JOIN users u ON u.id = r.user_id WHERE u.status = 'approved'`,
    [], (err, r) => (err ? reject(err) : resolve(r || []))));
  for (const row of rows) {
    let p = {};
    try { p = JSON.parse(row.prefs || '{}'); } catch { p = {}; }
    const prefs = DeadlineDigest.prefs(p);
    if (!prefs.enabled || row.last_sent === today) continue;
    try {
      await sendDigest(row, prefs);
      await dbRun(`UPDATE reminder_prefs SET last_sent = ? WHERE user_id = ?`, [today, row.id]);
    } catch (err) {
      console.error(`Reminder email to user ${row.id} failed: ${err.message}`);
    }
  }
}
if (process.env.SMTP_URL) {
  setInterval(() => runReminders().catch(err => console.error('Reminder run failed:', err.message)), 15 * 60 * 1000).unref();
  setTimeout(() => runReminders().catch(() => {}), 10 * 1000).unref();
}

// --- Claude Code link (#612) ---------------------------------------------------------------------------------
// Claude Code's MCP script (claude-code-plugin/supersuit-mcp.js) calls SuperSuit's agent tools; the open tab runs them.
// The script signs in with a link token (only its hash is stored); the tab uses the ordinary sign-in cookie.
const ClaudeBridge = require('./modules/claude-bridge');
const claudeBridge = ClaudeBridge.create();
const bridgeJson = express.json({ limit: '20mb' });
db.run(`CREATE TABLE IF NOT EXISTS bridge_tokens (user_id INTEGER PRIMARY KEY, token_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
const bridgeHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const bridgeAuth = (req, res, next) => {
  const m = /^Bearer\s+(\S+)$/.exec(String(req.headers.authorization || ''));
  if (!m) return res.status(401).json({ error: 'No SuperSuit link token. In SuperSuit, open AI settings → Connect Claude Code and copy the token.' });
  db.get(`SELECT b.user_id AS id, u.status FROM bridge_tokens b JOIN users u ON u.id = b.user_id WHERE b.token_hash = ?`, [bridgeHash(m[1])], (err, row) => {
    if (err || !row || (row.status && row.status !== 'approved')) return res.status(401).json({ error: 'That SuperSuit link token is not valid any more. Make a new one in AI settings → Connect Claude Code.' });
    req.bridgeUser = row.id;
    next();
  });
};
// The tab: a new token (the old one stops working), shown once; saved for Claude Code on this computer when asked
app.post('/api/bridge/token', requireAuth, async (req, res) => {
  const token = crypto.randomBytes(24).toString('base64url');
  try {
    await dbRun(`INSERT INTO bridge_tokens (user_id, token_hash) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = CURRENT_TIMESTAMP`, [req.user.id, bridgeHash(token)]);
  } catch (err) { return res.status(500).json({ error: err.message }); }
  const url = `http://localhost:${PORT}`;
  let savedTo = null;
  if (req.body && req.body.save && fromThisComputer(req)) {
    try {
      const home = require('os').homedir();
      const dir = path.join(home, '.supersuit');
      fs.mkdirSync(dir, { recursive: true });
      savedTo = path.join(dir, 'claude-code.json');
      fs.writeFileSync(savedTo, JSON.stringify({ url, token }, null, 2), { mode: 0o600 });
      // A plugin installed under the project's earlier name reads ~/.opencase: keep its copy current while it exists
      const old = path.join(home, '.opencase', 'claude-code.json');
      if (fs.existsSync(old)) fs.writeFileSync(old, JSON.stringify({ url, token }, null, 2), { mode: 0o600 });
    } catch (err) { savedTo = null; }
  }
  res.json({ token, url, savedTo });
});
app.post('/api/bridge/hello', requireAuth, bridgeJson, (req, res) => res.json(claudeBridge.hello(req.user.id, req.body || {})));
app.post('/api/bridge/bye', requireAuth, (req, res) => res.json(claudeBridge.bye(req.user.id)));
app.get('/api/bridge/next', requireAuth, async (req, res) => {
  // A tab that reloads or closes leaves its poll behind: without this the next call went to it and was lost
  const waiting = claudeBridge.next(req.user.id);
  let gone = false;
  res.on('close', () => { if (!res.writableEnded) { gone = true; claudeBridge.drop(req.user.id, waiting); } });
  const call = await waiting;
  if (gone) { if (call) claudeBridge.giveBack(req.user.id, call.id); return; }
  res.json({ call, known: claudeBridge.status(req.user.id).tools > 0 });
});
app.post('/api/bridge/result', requireAuth, bridgeJson, (req, res) => res.json(claudeBridge.result(req.user.id, req.body && req.body.id, req.body && req.body.result)));
// Claude Code's side
app.get('/api/bridge/status', bridgeAuth, (req, res) => res.json(claudeBridge.status(req.bridgeUser)));
app.get('/api/bridge/tools', bridgeAuth, (req, res) => res.json({ ...claudeBridge.status(req.bridgeUser), tools: claudeBridge.tools(req.bridgeUser) }));
app.post('/api/bridge/call', bridgeAuth, bridgeJson, async (req, res) => {
  req.setTimeout(ClaudeBridge.CALL_MS + 60000);
  const body = req.body || {};
  res.json({ result: await claudeBridge.call(req.bridgeUser, String(body.name || ''), body.arguments) });
});

app.listen(PORT, HOST, () => {
  console.log(`SuperSuit running at http://localhost:${PORT}`);
  // Join the app's files now, so the first page load doesn't wait for it
  if (appBundle) setTimeout(() => { const j = appBundle.js(); if (j) j.gz = zlib.gzipSync(j.code); const c = appBundle.css(); if (c) c.gz = zlib.gzipSync(c.code); }, 20);
  setTimeout(() => syncPhoneHttps().catch(e => console.warn('Phone link over https:', e.message)), 50);
  // Phone access was turned on before: listen on the network address again
  db.get(`SELECT value FROM app_settings WHERE key = 'phone_network'`, [], (err, row) => {
    if (!err && row && row.value === '1') startLanListener().catch(e => console.warn('Phone access on the network is off:', e.message));
  });
});