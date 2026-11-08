// Run with: npm test
// Tests for Case Link Sharing token generation, database schema and endpoints
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const sqlite3 = require("sqlite3").verbose();

test("share token generation produces 32-character hexadecimal string", () => {
  const token = crypto.randomBytes(16).toString("hex");
  assert.equal(token.length, 32);
  assert.match(token, /^[0-9a-f]{32}$/);
});

test("case_shares table supports inserting, querying and revoking share tokens", async () => {
  const db = new sqlite3.Database(":memory:");

  await new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE
        )
      `);
      db.run(`
        CREATE TABLE cases (
          user_id INTEGER PRIMARY KEY,
          case_data TEXT,
          is_compressed INTEGER DEFAULT 0
        )
      `);
      db.run(`
        CREATE TABLE case_shares (
          user_id INTEGER PRIMARY KEY,
          token TEXT UNIQUE,
          permission TEXT DEFAULT 'view',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => (err ? reject(err) : resolve()));
    });
  });

  // Seed user and case
  await new Promise((resolve, reject) => {
    db.run(`INSERT INTO users (id, email) VALUES (1, 'attorney@example.com')`, (err) => (err ? reject(err) : resolve()));
  });
  await new Promise((resolve, reject) => {
    db.run(`INSERT INTO cases (user_id, case_data, is_compressed) VALUES (1, '{"partyRole":"PLAINTIFF"}', 0)`, (err) => (err ? reject(err) : resolve()));
  });

  // Create share link
  const token = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";
  await new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO case_shares (user_id, token, permission) VALUES (?, ?, 'view')`,
      [1, token],
      (err) => (err ? reject(err) : resolve())
    );
  });

  // Query shared case by token
  const sharedRow = await new Promise((resolve, reject) => {
    db.get(
      `SELECT c.case_data, c.is_compressed, s.token
       FROM case_shares s
       JOIN cases c ON c.user_id = s.user_id
       WHERE s.token = ?`,
      [token],
      (err, row) => (err ? reject(err) : resolve(row))
    );
  });

  assert.ok(sharedRow);
  assert.equal(sharedRow.token, token);
  assert.equal(sharedRow.case_data, '{"partyRole":"PLAINTIFF"}');

  // Revoke share link
  await new Promise((resolve, reject) => {
    db.run(`DELETE FROM case_shares WHERE user_id = ?`, [1], (err) => (err ? reject(err) : resolve()));
  });

  const revokedRow = await new Promise((resolve, reject) => {
    db.get(`SELECT token FROM case_shares WHERE token = ?`, [token], (err, row) => (err ? reject(err) : resolve(row)));
  });
  assert.equal(revokedRow, undefined);

  db.close();
});
