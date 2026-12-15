// Search a phone: the iPhone backup reader (against a backup built here), the Android adb parsers, and the triage
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const PhoneBackup = require("../modules/phone-backup");
const AndroidAdb = require("../modules/android-adb");
const PhoneTriage = require("../modules/phone-triage");

const { makeBackup } = require("./phone-backup-fixture");

test("iPhone backup: listed with its name and date, texts read with contact names, attachments and the camera roll", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "oc-phone-"));
  const dir = await makeBackup(root);
  const list = PhoneBackup.listBackups([root]);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].name, "Ann's iPhone");
  assert.strictEqual(list[0].ios, "18.2");
  assert.strictEqual(list[0].encrypted, false);
  assert.match(list[0].date, /^2025-04-01/);
  const { conversations, media } = await PhoneBackup.readBackup(dir, { me: "Ann Lee", tzOffsetMin: 0 });
  assert.strictEqual(conversations.length, 1);
  const c = conversations[0];
  assert.strictEqual(c.title, "iMessage: Bob Roe");
  assert.deepStrictEqual(c.participants, ["Ann Lee", "Bob Roe"]);
  assert.deepStrictEqual(c.messages.map(m => [m.at, m.sender, m.text]), [
    ["2025-03-01T15:00:00", "Ann Lee", "Did you get the money for the truck?"],
    ["2025-03-01T15:05:00", "Bob Roe", "I got your deposit."],          // read from attributedBody
    ["2025-03-01T15:06:00", "Bob Roe", ""]                               // an attachment on its own
  ]);
  assert.deepStrictEqual(c.messages[2].attachments, ["IMG_0001.JPG"]);
  const att = media.find(m => m.id === c.messages[2].attachmentIds[0]);
  assert.strictEqual(att.source, "message");
  assert.strictEqual(fs.readFileSync(att.file, "utf8"), "jpeg");
  const cam = media.find(m => m.source === "camera roll");
  assert.strictEqual(cam.type, "image/heic");
  assert.strictEqual(cam.path, "Media/DCIM/100APPLE/IMG_0002.HEIC");
});

test("iPhone backup: an encrypted backup is listed but not read", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "oc-phone-"));
  const dir = await makeBackup(root);
  fs.writeFileSync(path.join(dir, "Manifest.plist"), `<plist version="1.0"><dict><key>IsEncrypted</key><true/></dict></plist>`);
  assert.strictEqual(PhoneBackup.listBackups([root])[0].encrypted, true);
  await assert.rejects(PhoneBackup.readBackup(dir), /encrypted/);
});

test("binary plists: dictionaries, arrays, strings, numbers and booleans", () => {
  // { "a": [1, true], "b": "hi" } written by hand
  const objs = [
    Buffer.from([0xd2, 1, 2, 3, 4]),          // 0: dict, 2 keys -> keys 1,2 values 3,4
    Buffer.from([0x51, 0x61]),                // 1: "a"
    Buffer.from([0x51, 0x62]),                // 2: "b"
    Buffer.from([0xa2, 5, 6]),                // 3: [5, 6]
    Buffer.from([0x52, 0x68, 0x69]),          // 4: "hi"
    Buffer.from([0x10, 0x01]),                // 5: 1
    Buffer.from([0x09])                       // 6: true
  ];
  const head = Buffer.from("bplist00", "ascii");
  const offsets = []; let pos = head.length;
  for (const o of objs) { offsets.push(pos); pos += o.length; }
  const table = Buffer.from(offsets);
  const trailer = Buffer.alloc(32);
  trailer[6] = 1; trailer[7] = 1;
  trailer.writeBigUInt64BE(BigInt(objs.length), 8);
  trailer.writeBigUInt64BE(0n, 16);
  trailer.writeBigUInt64BE(BigInt(pos), 24);
  const plist = PhoneBackup.parseBinaryPlist(Buffer.concat([head, ...objs, table, trailer]));
  assert.deepStrictEqual(plist, { a: [1, true], b: "hi" });
});

test("Android: devices, the media listing and texts from content://sms", () => {
  assert.deepStrictEqual(AndroidAdb.parseDevices("List of devices attached\nR58M123 device usb:1-1 product:x model:Galaxy_S21 device:o1s\nZY22 unauthorized usb:1-2\n"), [
    { serial: "R58M123", state: "device", model: "Galaxy S21", device: "o1s" },
    { serial: "ZY22", state: "unauthorized", model: "", device: "" }
  ]);
  const media = AndroidAdb.parseMediaList("2048|1740841200|/sdcard/DCIM/Camera/PXL_1.jpg\n10|1740841200|/sdcard/Download/notes.txt\n99|1740841200|/sdcard/Pictures/Screenshots/Screenshot_1.png\n");
  assert.deepStrictEqual(media.map(m => [m.name, m.source, m.type]), [["PXL_1.jpg", "camera", "image/jpeg"], ["Screenshot_1.png", "screenshots", "image/png"]]);
  const convs = AndroidAdb.parseSmsRows("Row: 0 _id=1, thread_id=3, address=+15551234567, date=1740841200000, type=1, body=Got the deposit, thanks\nRow: 1 _id=2, thread_id=3, address=+15551234567, date=1740841260000, type=2, body=Good.\nIt's done\nRow: 2 _id=3, thread_id=4, address=777, date=1740841200000, type=1, body=Your code is 1234", { me: "Ann" });
  assert.strictEqual(convs.length, 2);
  assert.deepStrictEqual(convs[0].messages.map(m => [m.sender, m.text]), [["+15551234567", "Got the deposit, thanks"], ["Ann", "Good.\nIt's done"]]);
});

const CASE = {
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Ann Lee", defendant: 'Bob Roe a/k/a "B-Money"' },
  timeline: [{ date: "2025-03-01", event: "Ann paid Bob the deposit for the truck" }, { date: "2025-05-10", event: "Bob sold the truck to someone else" }],
  counts: [{ title: "Breach of contract" }],
  people: [{ name: "Carl Dee", contact: "(555) 999-0000" }]
};

test("triage: the case's people (a/k/a names and numbers), dates and words pick the threads", () => {
  const p = PhoneTriage.caseProfile(CASE, { me: "Ann Lee" });
  assert.deepStrictEqual(p.people.find(x => x.role === "defendant").names, ["Bob Roe", "B-Money"]);
  assert.deepStrictEqual(p.people.find(x => x.name === "Carl Dee").phones, ["5559990000"]);
  assert.strictEqual(p.from, "2025-01-15");
  assert.strictEqual(p.to, "2025-06-24");
  assert.ok(p.keywords.includes("truck"));
  const convs = [
    { id: "c1", title: "Texts: B-Money", participants: ["Ann Lee", "B-Money"], messages: [{ at: "2025-03-01T10:00:00", sender: "B-Money", text: "ok" }] },
    { id: "c2", title: "Texts: +1 555 999 0000", participants: ["Ann Lee", "+15559990000"], handles: ["+15559990000"], messages: [{ at: "2025-03-02T10:00:00", sender: "x", text: "hi" }] },
    { id: "c3", title: "Texts: Mom", participants: ["Ann Lee", "Mom"], messages: [{ at: "2025-03-02T10:00:00", sender: "Mom", text: "Did you sell the truck deposit thing" }] },
    { id: "c4", title: "Texts: Pizza", participants: ["Ann Lee", "Pizza"], messages: [{ at: "2025-03-02T10:00:00", sender: "Pizza", text: "Your order" }] },
    { id: "c5", title: "Texts: B-Money", participants: ["Ann Lee", "B-Money"], messages: [{ at: "2023-01-01T10:00:00", sender: "B-Money", text: "old" }] }
  ];
  const ranked = PhoneTriage.rankThreads(p, convs);
  assert.deepStrictEqual(ranked.map(t => t.id), ["c1", "c2", "c3"]);       // c4 says nothing about the case; c5 is out of range
  assert.match(ranked[0].why, /Bob Roe/);
  assert.ok(PhoneTriage.rankThreads(p, convs, { all: true }).some(t => t.id === "c4"));
});

test("triage: batches, the subagent's ranges kept inside its batch, and joined when they touch", () => {
  const p = PhoneTriage.caseProfile(CASE);
  const conv = { id: "c1", title: "T", messages: Array.from({ length: 130 }, (_, i) => ({ at: "2025-03-01T10:00:00", sender: "B", text: `m${i + 1}` })) };
  const batches = PhoneTriage.batchesOf(p, conv);
  assert.deepStrictEqual(batches.map(b => b.length), [60, 60, 10]);
  const msgs = PhoneTriage.messageBatchMessages(p, conv, batches[1]);
  assert.match(msgs[1].content, /\[61\] 2025-03-01 10:00 B: m61/);
  assert.match(msgs[0].content, /do not give legal advice/);
  const ranges = PhoneTriage.normalizeRanges({ relevant: [{ from: 70, to: 65, reason: "Admits it", strength: "strong" }, { from: 5, to: 6, reason: "out of batch", strength: "strong" }, { from: 119, to: 200, reason: "Threat", strength: "possible" }] }, batches[1]);
  assert.deepStrictEqual(ranges, [{ from: 70, to: 70, reason: "Admits it", strength: "strong" }, { from: 119, to: 120, reason: "Threat", strength: "possible" }]);
  assert.deepStrictEqual(PhoneTriage.mergeRanges([{ from: 10, to: 12, reason: "A", strength: "possible" }, { from: 13, to: 14, reason: "B", strength: "strong" }, { from: 30, to: 30, reason: "C", strength: "possible" }]),
    [{ from: 10, to: 14, reason: "A B", strength: "strong" }, { from: 30, to: 30, reason: "C", strength: "possible" }]);
  const part = PhoneTriage.sliceConversation(conv, 61, 63);
  assert.deepStrictEqual(part.messages.map(m => m.text), ["m61", "m62", "m63"]);
  assert.match(part.title, /messages 61–63/);
});

test("triage: photos in range go to the AI a few at a time; only the relevant ones come back", () => {
  const p = PhoneTriage.caseProfile(CASE);
  const media = [
    { id: "m1", name: "IMG_1.HEIC", type: "image/heic", at: "2025-03-01T10:00:00" },
    { id: "m2", name: "VID.MOV", type: "video/quicktime", at: "2025-03-01T10:00:00" },
    { id: "m3", name: "old.jpg", type: "image/jpeg", at: "2020-03-01T10:00:00" }
  ];
  const { images, others } = PhoneTriage.pickMedia(p, media);
  assert.deepStrictEqual(images.map(m => m.id), ["m1"]);
  assert.deepStrictEqual(others.map(m => m.id), ["m2"]);
  const imgs = [{ id: "a", name: "a.jpg", at: "", dataUrl: "data:image/jpeg;base64,AA" }, { id: "b", name: "b.jpg", at: "", dataUrl: "data:image/jpeg;base64,BB" }];
  const msgs = PhoneTriage.imageMessages(p, imgs);
  assert.strictEqual(msgs[1].content.filter(c => c.type === "image_url").length, 2);
  assert.deepStrictEqual(PhoneTriage.normalizePhotos({ photos: [{ number: 2, relevant: true, reason: "Receipt for the deposit", strength: "strong" }, { number: 1, relevant: false, reason: "", strength: "possible" }, { number: 9, relevant: true, reason: "x", strength: "strong" }] }, imgs),
    [{ id: "b", reason: "Receipt for the deposit", strength: "strong" }]);
  assert.match(PhoneTriage.custodyNote({ kind: "iphone", name: "Ann's iPhone", date: "2025-04-01T00:00:00Z" }, { path: "Media/DCIM/x.HEIC" }), /iPhone backup of "Ann's iPhone" made 2025-04-01, file Media\/DCIM\/x\.HEIC/);
});

test("aliases: a.k.a. with dots, a quoted nickname inside a name, and 'and' only between two people", () => {
  const A = require("../modules/phone-triage").aliasParts;
  assert.deepEqual(A("John Smith a.k.a. Smitty"), ["John Smith", "Smitty"]);
  assert.deepEqual(A('John "Johnny" Smith'), ["John Smith", "Johnny"]);
  assert.deepEqual(A("ACME LLC d.b.a. Acme Towing"), ["ACME LLC", "Acme Towing"]);
  assert.deepEqual(A("Smith and Wesson LLC"), ["Smith and Wesson LLC"]);
  assert.deepEqual(A("Ann Lee and Bo Lee"), ["Ann Lee", "Bo Lee"]);
  const p = require("../modules/phone-triage").caseProfile({ caseInfo: { plaintiff: "Me Person", defendant: 'Robert "Bobby" Jones' } });
  assert.deepEqual(p.people[1].names, ["Robert Jones", "Bobby"]);
});

test("triage: a small model's loose reply (text, 'Message 12', 'yes', 'Strong') is read as meant", () => {
  const conv = { id: "c1", title: "T", messages: Array.from({ length: 20 }, (_, i) => ({ at: "2025-03-01T10:00:00", sender: "B", text: `m${i + 1}` })) };
  const [batch] = PhoneTriage.batchesOf(PhoneTriage.caseProfile(CASE), conv);
  const text = 'Found these:\n```json\n{"relevant":[{"from":"Message 3","to":"message 4","reason":"Admits it","strength":"Strong"}, "junk"]}\n```';
  assert.deepStrictEqual(PhoneTriage.normalizeRanges(text, batch), [{ from: 3, to: 4, reason: "Admits it", strength: "strong" }]);
  const imgs = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const photos = PhoneTriage.normalizePhotos({ photos: [
    { number: "Photo 1", relevant: "yes", reason: "Receipt", strength: "STRONG" },
    { number: 2, relevant: "false", reason: "x", strength: "possible" },
    { number: 3, relevant: "not relevant", reason: "x", strength: "possible" }
  ] }, imgs);
  assert.deepStrictEqual(photos, [{ id: "a", reason: "Receipt", strength: "strong" }]);
});
