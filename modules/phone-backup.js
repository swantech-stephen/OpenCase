// Server-only (plain CommonJS, like phone-link.js): reads an iPhone backup that the Apple Devices app, iTunes or
// Finder saved on this computer, for "Search a phone". It finds the backups, then reads texts and iMessages
// (sms.db) with their attachments, contact names (AddressBook) and the camera roll, the same way forensic tools
// do. Read-only: nothing in the backup is changed. Encrypted backups are listed but not opened.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

/* ---------- Property lists: XML (Info.plist) and binary (Manifest.plist, Manifest.db file records) ---------- */

function parseXmlPlist(xml) {
  const tokens = String(xml).replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '').match(/<[^>]+>|[^<]+/g) || [];
  let i = 0;
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const text = close => { let s = ''; while (i < tokens.length && tokens[i] !== close) s += tokens[i++]; i++; return unesc(s.trim()); };
  function value() {
    while (i < tokens.length && !/^<[a-z]/i.test(tokens[i])) i++;
    const t = tokens[i++];
    if (!t) return undefined;
    const tag = (t.match(/^<\s*([a-z]+)/i) || [])[1];
    if (/\/>$/.test(t)) return tag === 'true' ? true : tag === 'false' ? false : tag === 'dict' ? {} : tag === 'array' ? [] : '';
    if (tag === 'plist') { const v = value(); return v; }
    if (tag === 'dict') {
      const out = {};
      for (;;) {
        while (i < tokens.length && !/^<\/?[a-z]/i.test(tokens[i])) i++;
        if (/^<\/dict/i.test(tokens[i])) { i++; return out; }
        if (!/^<key/i.test(tokens[i] || '')) return out;
        i++; const k = text('</key>');
        out[k] = value();
      }
    }
    if (tag === 'array') {
      const out = [];
      for (;;) {
        while (i < tokens.length && !/^<\/?[a-z]/i.test(tokens[i])) i++;
        if (/^<\/array/i.test(tokens[i]) || i >= tokens.length) { i++; return out; }
        out.push(value());
      }
    }
    const s = text(`</${tag}>`);
    if (tag === 'integer') return Number(s);
    if (tag === 'real') return Number(s);
    if (tag === 'data') return Buffer.from(s.replace(/\s+/g, ''), 'base64');
    return s; // string, date
  }
  return value();
}

function parseBinaryPlist(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 40 || buf.toString('ascii', 0, 6) !== 'bplist') return null;
  const trailer = buf.length - 32;
  const offSize = buf[trailer + 6], refSize = buf[trailer + 7];
  const numObjects = Number(buf.readBigUInt64BE(trailer + 8));
  const top = Number(buf.readBigUInt64BE(trailer + 16));
  const tableOff = Number(buf.readBigUInt64BE(trailer + 24));
  const readUInt = (pos, size) => { let v = 0; for (let k = 0; k < size; k++) v = v * 256 + buf[pos + k]; return v; };
  const offsets = []; for (let k = 0; k < numObjects; k++) offsets.push(readUInt(tableOff + k * offSize, offSize));
  const cache = new Map();
  function obj(ref, depth = 0) {
    if (depth > 64) return null;
    if (cache.has(ref)) return cache.get(ref);
    let p = offsets[ref];
    const marker = buf[p], type = marker >> 4, info = marker & 0xf;
    const len = () => { if (info !== 0xf) { p += 1; return info; } const m = buf[p + 1]; const sz = 1 << (m & 0xf); const v = readUInt(p + 2, sz); p += 2 + sz; return v; };
    let v = null;
    if (type === 0) v = info === 8 ? false : info === 9 ? true : null;
    else if (type === 1) { const sz = 1 << info; v = sz === 8 ? Number(buf.readBigInt64BE(p + 1)) : readUInt(p + 1, sz); }
    else if (type === 2) v = info === 2 ? buf.readFloatBE(p + 1) : buf.readDoubleBE(p + 1);
    else if (type === 3) v = new Date((buf.readDoubleBE(p + 1) + 978307200) * 1000);
    else if (type === 4) { const n = len(); v = buf.subarray(p, p + n); }
    else if (type === 5) { const n = len(); v = buf.toString('latin1', p, p + n); }
    else if (type === 6) { const n = len(); const b = Buffer.from(buf.subarray(p, p + n * 2)); b.swap16(); v = b.toString('utf16le'); }
    else if (type === 8) v = { UID: readUInt(p + 1, info + 1) };
    else if (type === 0xa) { const n = len(); v = []; cache.set(ref, v); for (let k = 0; k < n; k++) v.push(obj(readUInt(p + k * refSize, refSize), depth + 1)); }
    else if (type === 0xd) {
      const n = len(); v = {}; cache.set(ref, v);
      for (let k = 0; k < n; k++) v[String(obj(readUInt(p + k * refSize, refSize), depth + 1))] = obj(readUInt(p + (n + k) * refSize, refSize), depth + 1);
    }
    cache.set(ref, v);
    return v;
  }
  return obj(top);
}

const parsePlist = buf => {
  if (!buf) return null;
  if (buf.toString('ascii', 0, 6) === 'bplist') return parseBinaryPlist(buf);
  try { return parseXmlPlist(buf.toString('utf8')); } catch { return null; }
};

/* ---------- Finding backups ---------- */

function backupRoots(env = process.env, platform = process.platform, home = os.homedir()) {
  const roots = [];
  if (env.OPENCASE_IPHONE_BACKUPS) roots.push(...env.OPENCASE_IPHONE_BACKUPS.split(path.delimiter));
  if (platform === 'win32') {
    if (env.APPDATA) roots.push(path.join(env.APPDATA, 'Apple Computer', 'MobileSync', 'Backup'));
    roots.push(path.join(home, 'Apple', 'MobileSync', 'Backup'));                  // Apple Devices / Microsoft Store iTunes
    if (env.USERPROFILE) roots.push(path.join(env.USERPROFILE, 'Apple', 'MobileSync', 'Backup'));
  } else if (platform === 'darwin') {
    roots.push(path.join(home, 'Library', 'Application Support', 'MobileSync', 'Backup'));
  }
  return [...new Set(roots)];
}

/** The iPhone backups on this computer, newest first */
function listBackups(roots = backupRoots()) {
  const out = [];
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { continue; }
    for (const d of dirs) {
      const dir = path.join(root, d.name);
      const read = f => { try { return fs.readFileSync(path.join(dir, f)); } catch { return null; } };
      const info = parsePlist(read('Info.plist')) || {};
      const manifest = parsePlist(read('Manifest.plist')) || {};
      if (!fs.existsSync(path.join(dir, 'Manifest.db')) && !Object.keys(info).length) continue;
      const when = info['Last Backup Date'] ? new Date(info['Last Backup Date']) : (() => { try { return fs.statSync(dir).mtime; } catch { return null; } })();
      out.push({
        id: crypto.createHash('sha1').update(dir).digest('hex').slice(0, 16), path: dir,
        name: info['Device Name'] || info['Display Name'] || d.name, model: info['Product Type'] || '', ios: info['Product Version'] || '',
        phone: info['Phone Number'] || '', date: when && !isNaN(when) ? when.toISOString() : '',
        encrypted: manifest.IsEncrypted === true || manifest.IsEncrypted === 1
      });
    }
  }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/* ---------- Reading a backup ---------- */

const fileIdOf = (domain, relativePath) => crypto.createHash('sha1').update(`${domain}-${relativePath}`).digest('hex');
const fileInBackup = (dir, id) => { const p = path.join(dir, id.slice(0, 2), id); return fs.existsSync(p) ? p : (fs.existsSync(path.join(dir, id)) ? path.join(dir, id) : ''); };

function openDb(file) {
  const sqlite3 = require('sqlite3');
  return new Promise((resolve, reject) => { const db = new sqlite3.Database(file, sqlite3.OPEN_READONLY, err => (err ? reject(err) : resolve(db))); });
}
const all = (db, sql, params = []) => new Promise(resolve => db.all(sql, params, (err, rows) => resolve(err ? [] : rows)));
const closeDb = db => new Promise(resolve => db.close(() => resolve()));

// Newer iOS keeps a message's text in attributedBody (an NSAttributedString "typedstream") when text is empty
function attributedText(blob) {
  if (!blob || !blob.length) return '';
  const b = Buffer.from(blob);
  const at = b.indexOf('NSString');
  if (at < 0) return '';
  let p = at + 'NSString'.length + 5;
  let n = b[p];
  if (n === 0x81) { n = b.readUInt16LE(p + 1); p += 3; } else if (n === 0x82) { n = b.readUInt32LE(p + 1); p += 5; } else p += 1;
  return b.toString('utf8', p, Math.min(b.length, p + n));
}

const pad = n => String(n).padStart(2, '0');
// Apple's time: seconds (older iOS) or nanoseconds (iOS 11+) since 2001-01-01, shown as the phone's local time
function appleTime(v, tzOffsetMin) {
  const n = Number(v) || 0;
  const ms = (n > 1e12 ? n / 1e6 : n * 1000) + 978307200000;
  const d = new Date(ms - (tzOffsetMin == null ? new Date(ms).getTimezoneOffset() : tzOffsetMin) * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
const phoneKey = s => { const d = String(s || '').replace(/[^\d]/g, ''); return d.length >= 10 ? d.slice(-10) : String(s || '').toLowerCase().trim(); };

async function contactNames(dir) {
  const file = fileInBackup(dir, fileIdOf('HomeDomain', 'Library/AddressBook/AddressBook.sqlitedb'));
  const names = new Map();
  if (!file) return names;
  let db; try { db = await openDb(file); } catch { return names; }
  const rows = await all(db, `SELECT p.First AS first, p.Last AS last, p.Organization AS org, v.value AS value FROM ABMultiValue v JOIN ABPerson p ON p.ROWID = v.record_id WHERE v.property IN (3, 4)`);
  for (const r of rows) {
    const name = [r.first, r.last].filter(Boolean).join(' ') || r.org || '';
    if (name && r.value) names.set(phoneKey(r.value), name);
  }
  await closeDb(db);
  return names;
}

/**
 * Everything "Search a phone" needs from a backup: conversations (MessageImport's shape, with attachment ids)
 * and media (camera roll and message attachments), each with an id to fetch its bytes by.
 */
async function readBackup(dir, { me = 'Me', tzOffsetMin } = {}) {
  const manifestPlist = parsePlist((() => { try { return fs.readFileSync(path.join(dir, 'Manifest.plist')); } catch { return null; } })()) || {};
  if (manifestPlist.IsEncrypted === true) throw new Error('This backup is encrypted. In the Apple Devices app (or iTunes), untick "Encrypt local backup", back up again, then search it.');
  const names = await contactNames(dir);
  const nameOf = h => names.get(phoneKey(h)) || h || 'Unknown';
  const media = [];
  const mediaIds = new Map();
  const addMedia = (m) => { if (mediaIds.has(m.file)) return mediaIds.get(m.file); const id = `m${media.length + 1}`; media.push({ id, ...m }); mediaIds.set(m.file, id); return id; };

  // Texts and iMessages
  const conversations = [];
  const smsFile = fileInBackup(dir, fileIdOf('HomeDomain', 'Library/SMS/sms.db'));
  if (smsFile) {
    const db = await openDb(smsFile);
    const chats = await all(db, `SELECT ROWID AS id, chat_identifier AS ident, display_name AS display, service_name AS service FROM chat`);
    const members = await all(db, `SELECT chj.chat_id AS chat, h.id AS handle FROM chat_handle_join chj JOIN handle h ON h.ROWID = chj.handle_id`);
    const msgs = await all(db, `SELECT m.ROWID AS id, m.text AS text, m.attributedBody AS body, m.date AS date, m.is_from_me AS mine, m.service AS service, h.id AS handle, cmj.chat_id AS chat
      FROM message m LEFT JOIN handle h ON h.ROWID = m.handle_id LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID ORDER BY m.date`);
    const atts = await all(db, `SELECT maj.message_id AS msg, a.filename AS filename, a.mime_type AS mime, a.transfer_name AS name, a.total_bytes AS size FROM message_attachment_join maj JOIN attachment a ON a.ROWID = maj.attachment_id`);
    await closeDb(db);
    const attByMsg = new Map();
    for (const a of atts) {
      const rel = String(a.filename || '').replace(/^~\//, '').replace(/^\/var\/mobile\//, '');
      if (!rel) continue;
      const file = fileInBackup(dir, fileIdOf('MediaDomain', rel));
      const nm = a.name || path.basename(rel);
      const entry = { name: nm, mime: a.mime || '', size: Number(a.size) || 0, available: Boolean(file) };
      if (file) entry.id = addMedia({ name: nm, type: a.mime || '', size: Number(a.size) || 0, file, source: 'message', at: '' });
      if (!attByMsg.has(a.msg)) attByMsg.set(a.msg, []);
      attByMsg.get(a.msg).push(entry);
    }
    const byChat = new Map(chats.map(c => [c.id, { chat: c, handles: new Set(), messages: [] }]));
    for (const m of members) if (byChat.has(m.chat)) byChat.get(m.chat).handles.add(m.handle);
    for (const m of msgs) {
      const key = m.chat != null && byChat.has(m.chat) ? m.chat : `h:${m.handle || 'unknown'}`;
      if (!byChat.has(key)) byChat.set(key, { chat: { id: key, ident: m.handle, display: '', service: m.service }, handles: new Set([m.handle].filter(Boolean)), messages: [] });
      const text = (m.text || attributedText(m.body) || '').replace(/￼/g, '').trim();
      const attachments = attByMsg.get(m.id) || [];
      const at = appleTime(m.date, tzOffsetMin);
      for (const a of attachments) if (a.id) { const md = media.find(x => x.id === a.id); if (md && !md.at) md.at = at; }
      if (!text && !attachments.length) continue;
      byChat.get(key).messages.push({ at, sender: m.mine ? me : nameOf(m.handle), text, attachments: attachments.map(a => a.name), attachmentIds: attachments.map(a => a.id || '') });
    }
    for (const { chat, handles, messages } of byChat.values()) {
      if (!messages.length) continue;
      const people = [...handles].map(nameOf);
      const title = chat.display || (people.length ? people.join(', ') : nameOf(chat.ident));
      conversations.push({
        id: `c${conversations.length + 1}`, title: `${chat.service === 'iMessage' ? 'iMessage' : 'Texts'}: ${title}`, kind: 'iphone',
        participants: [...new Set([me, ...people])], handles: [...handles], messages
      });
    }
  }

  // Camera roll (photos, screenshots, videos)
  const manifestDb = path.join(dir, 'Manifest.db');
  if (fs.existsSync(manifestDb)) {
    const db = await openDb(manifestDb);
    const rows = await all(db, `SELECT fileID AS id, relativePath AS rel, file AS blob FROM Files WHERE domain = 'CameraRollDomain' AND flags = 1 AND relativePath LIKE 'Media/DCIM/%'`);
    await closeDb(db);
    for (const r of rows) {
      const file = fileInBackup(dir, r.id);
      if (!file) continue;
      let at = '', size = 0;
      const rec = parseBinaryPlist(r.blob);
      const objects = rec && Array.isArray(rec.$objects) ? rec.$objects : [];
      const meta = objects.find(o => o && typeof o === 'object' && ('LastModified' in o || 'Birth' in o));
      if (meta) {
        const t = Number(meta.Birth || meta.LastModified) || 0;
        if (t) { const d = new Date(t * 1000 - (tzOffsetMin == null ? new Date(t * 1000).getTimezoneOffset() : tzOffsetMin) * 60000); at = d.toISOString().slice(0, 19); }
        size = Number(meta.Size) || 0;
      }
      const name = path.basename(r.rel);
      addMedia({ name, type: mimeOf(name), size: size || (() => { try { return fs.statSync(file).size; } catch { return 0; } })(), file, source: 'camera roll', at, path: r.rel });
    }
  }
  return { conversations, media };
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp', mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/mp4', m4a: 'audio/mp4', caf: 'audio/x-caf', amr: 'audio/amr', pdf: 'application/pdf', vcf: 'text/vcard' };
const mimeOf = name => MIME[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';

module.exports = { parseXmlPlist, parseBinaryPlist, parsePlist, backupRoots, listBackups, readBackup, fileIdOf, attributedText, appleTime, phoneKey, mimeOf };
