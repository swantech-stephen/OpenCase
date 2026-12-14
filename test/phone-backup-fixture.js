// A small iPhone backup (Info.plist, Manifest.plist/db, sms.db, contacts, one attachment, one camera-roll photo)
// for the phone search tests; start-server.js points the e2e server at one too.
const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3");
const PhoneBackup = require("../modules/phone-backup");

const exec = (db, sql, params = []) => new Promise((res, rej) => db.run(sql, params, err => (err ? rej(err) : res())));
const openRW = file => new Promise((res, rej) => { const db = new sqlite3.Database(file, err => (err ? rej(err) : res(db))); });
const close = db => new Promise(res => db.close(() => res()));
const place = (dir, domain, rel) => { const id = PhoneBackup.fileIdOf(domain, rel); fs.mkdirSync(path.join(dir, id.slice(0, 2)), { recursive: true }); return path.join(dir, id.slice(0, 2), id); };
const appleNs = iso => BigInt(Date.parse(iso) - 978307200000) * 1000000n;

async function makeBackup(root) {
  const dir = path.join(root, "00008030-TEST");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Device Name</key><string>Ann&apos;s iPhone</string><key>Last Backup Date</key><date>2025-04-01T12:00:00Z</date><key>Product Version</key><string>18.2</string></dict></plist>`);
  fs.writeFileSync(path.join(dir, "Manifest.plist"), `<?xml version="1.0"?><plist version="1.0"><dict><key>IsEncrypted</key><false/></dict></plist>`);
  // Texts
  const sms = await openRW(place(dir, "HomeDomain", "Library/SMS/sms.db"));
  for (const sql of [
    "CREATE TABLE handle (ROWID INTEGER PRIMARY KEY, id TEXT)",
    "CREATE TABLE chat (ROWID INTEGER PRIMARY KEY, chat_identifier TEXT, display_name TEXT, service_name TEXT)",
    "CREATE TABLE chat_handle_join (chat_id INTEGER, handle_id INTEGER)",
    "CREATE TABLE message (ROWID INTEGER PRIMARY KEY, text TEXT, attributedBody BLOB, date INTEGER, is_from_me INTEGER, service TEXT, handle_id INTEGER)",
    "CREATE TABLE chat_message_join (chat_id INTEGER, message_id INTEGER)",
    "CREATE TABLE attachment (ROWID INTEGER PRIMARY KEY, filename TEXT, mime_type TEXT, transfer_name TEXT, total_bytes INTEGER)",
    "CREATE TABLE message_attachment_join (message_id INTEGER, attachment_id INTEGER)"
  ]) await exec(sms, sql);
  await exec(sms, "INSERT INTO handle VALUES (1, '+1 (555) 123-4567')");
  await exec(sms, "INSERT INTO chat VALUES (1, '+15551234567', '', 'iMessage')");
  await exec(sms, "INSERT INTO chat_handle_join VALUES (1, 1)");
  const body = Buffer.concat([Buffer.from("\x04\x0bstreamtyped\x81\xe8\x03\x84\x01@\x84\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92\x84\x84\x84\x08NSString\x01\x94\x84\x01+", "latin1"), Buffer.from([19]), Buffer.from("I got your deposit.", "utf8"), Buffer.from("\x86", "latin1")]);
  await exec(sms, "INSERT INTO message VALUES (1, 'Did you get the money for the truck?', NULL, ?, 1, 'iMessage', 1)", [String(appleNs("2025-03-01T15:00:00Z"))]);
  await exec(sms, "INSERT INTO message VALUES (2, NULL, ?, ?, 0, 'iMessage', 1)", [body, String(appleNs("2025-03-01T15:05:00Z"))]);
  await exec(sms, "INSERT INTO message VALUES (3, '￼', NULL, ?, 0, 'iMessage', 1)", [String(appleNs("2025-03-01T15:06:00Z"))]);
  await exec(sms, "INSERT INTO chat_message_join VALUES (1, 1), (1, 2), (1, 3)");
  await exec(sms, "INSERT INTO attachment VALUES (1, '~/Library/SMS/Attachments/ab/01/IMG_0001.JPG', 'image/jpeg', 'IMG_0001.JPG', 4)");
  await exec(sms, "INSERT INTO message_attachment_join VALUES (3, 1)");
  await close(sms);
  fs.writeFileSync(place(dir, "MediaDomain", "Library/SMS/Attachments/ab/01/IMG_0001.JPG"), "jpeg");
  // Contacts
  const ab = await openRW(place(dir, "HomeDomain", "Library/AddressBook/AddressBook.sqlitedb"));
  await exec(ab, "CREATE TABLE ABPerson (ROWID INTEGER PRIMARY KEY, First TEXT, Last TEXT, Organization TEXT)");
  await exec(ab, "CREATE TABLE ABMultiValue (record_id INTEGER, property INTEGER, value TEXT)");
  await exec(ab, "INSERT INTO ABPerson VALUES (1, 'Bob', 'Roe', NULL)");
  await exec(ab, "INSERT INTO ABMultiValue VALUES (1, 3, '555-123-4567')");
  await close(ab);
  // Camera roll
  const man = await openRW(path.join(dir, "Manifest.db"));
  await exec(man, "CREATE TABLE Files (fileID TEXT, domain TEXT, relativePath TEXT, flags INTEGER, file BLOB)");
  const camId = PhoneBackup.fileIdOf("CameraRollDomain", "Media/DCIM/100APPLE/IMG_0002.HEIC");
  await exec(man, "INSERT INTO Files VALUES (?, 'CameraRollDomain', 'Media/DCIM/100APPLE/IMG_0002.HEIC', 1, NULL)", [camId]);
  await close(man);
  fs.writeFileSync(place(dir, "CameraRollDomain", "Media/DCIM/100APPLE/IMG_0002.HEIC"), "heic");
  return dir;
}

module.exports = { makeBackup };
