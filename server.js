const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 13641;
// Local runs stay on loopback; Docker sets HOST=0.0.0.0 so the port mapping can reach the app.
const HOST = process.env.HOST || '127.0.0.1';
// A known secret lets anyone forge a login token (including admin), so never fall back to one.
const JWT_SECRET_PLACEHOLDER = 'YOUR_SUPER_SECRET_RANDOM_KEY_HEREEE';
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === JWT_SECRET_PLACEHOLDER) {
  if (process.env.NODE_ENV === 'production') {
    console.error('JWT_SECRET must be set to a long random value in production (see README). Refusing to start.');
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

  db.run(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'`, () => {});
  db.run(`ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'pending'`, () => {});
  db.run(`ALTER TABLE cases ADD COLUMN is_compressed INTEGER DEFAULT 0`, () => {});
});

// Increased payload limits to support compressed or base64 embedded payloads
// Only the case save needs a large body (compressed case with embedded exhibit images), and it
// is parsed after requireAuth so anonymous requests can't make the server buffer 200mb.
const CASE_SAVE_PATH = '/api/case/save';
const smallJson = express.json({ limit: '100kb' });
const caseJson = express.json({ limit: '200mb' });
app.use((req, res, next) => (req.path === CASE_SAVE_PATH ? next() : smallJson(req, res, next)));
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
    
    db.get(`SELECT id, email, role, status FROM users WHERE id = ?`, [verified.id], (err, user) => {
      if (err || !user || user.status !== 'approved') {
        res.clearCookie('token');
        if (req.path.startsWith('/api/')) {
          return res.status(403).json({ error: 'Account pending approval or denied.' });
        }
        return res.redirect('/login.html?error=pending');
      }
      
      req.user = user;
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
            const token = jwt.sign({ id: this.lastID, email, role }, JWT_SECRET, { expiresIn: '7d' });
            res.cookie('token', token, { httpOnly: true, secure: true, sameSite: 'lax' });
            return res.json({ success: true, message: 'Admin account created and logged in.', status: 'approved' });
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
    if (!validPassword) return res.status(400).json({ error: 'Invalid credentials' });

    if (user.status === 'pending') {
      return res.status(403).json({ error: 'Your account is pending administrator approval.' });
    }
    if (user.status === 'rejected') {
      return res.status(403).json({ error: 'Your registration request was denied.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, secure: true, sameSite: 'lax' });
    res.json({ success: true, user: { id: user.id, email: user.email, role: user.role } });
  });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- 4. SECURE SINGLE-USER CASE API ENDPOINTS ---

// Save or Update Case (UPSERT bound strictly to req.user.id)
app.post(CASE_SAVE_PATH, requireAuth, caseJson, (req, res) => {
  const { caseData, isCompressed } = req.body;
  if (!caseData) return res.status(400).json({ error: 'No case data provided' });

  const jsonString = typeof caseData === 'string' ? caseData : JSON.stringify(caseData);
  const compressedFlag = isCompressed ? 1 : 0;

  db.run(
    `INSERT INTO cases (user_id, case_data, is_compressed, updated_at) 
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET 
       case_data = excluded.case_data, 
       is_compressed = excluded.is_compressed,
       updated_at = CURRENT_TIMESTAMP`,
    [req.user.id, jsonString, compressedFlag],
    function (err) {
      if (err) {
        console.error('Case save error:', err);
        return res.status(500).json({ error: 'Failed to save case to database' });
      }
      res.json({ success: true, message: 'Case successfully saved to cloud!' });
    }
  );
});

// Load Case (Fetches ONLY the authenticated user's row)
app.get('/api/case/load', requireAuth, (req, res) => {
  db.get(`SELECT case_data, is_compressed, updated_at FROM cases WHERE user_id = ?`, [req.user.id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to load case data' });
    if (!row) return res.status(404).json({ error: 'No cloud case saved yet for this account.' });

    res.json({ 
      caseData: row.case_data, 
      isCompressed: row.is_compressed === 1, 
      updatedAt: row.updated_at 
    });
  });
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
app.get('/', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Only serve the frontend assets by name; a static mount of __dirname would also
// expose data/users.db, server.js, .git, etc. to any logged-in user.
const APP_ASSETS = ['app.js', 'ui.js', 'sample-matters.js', 'style.css'];
APP_ASSETS.forEach((file) => {
  app.get(`/${file}`, requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, file));
  });
});

app.listen(PORT, HOST, () => {
  console.log(`OpenCase running at http://localhost:${PORT}`);
});