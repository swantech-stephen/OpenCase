// Companion phone apps (#1134, #1135): the shared checks (companion-apps.js) and the server's links, inbox and
// phone routes (companion-server.js) on an in-memory database with a stand-in sign-in.
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const path = require("path");
const express = require("express");
const sqlite3 = require("sqlite3");
const CompanionApps = require("../modules/companion-apps");
const CompanionServer = require("../modules/companion-server");

test("cleanItem keeps what the app may send, trims it and drops the rest", () => {
  const ok = CompanionApps.cleanItem("scanner", { kind: "scan", title: "  Letter \u0000from landlord ", text: "came today", at: "2026-12-01T09:30", files: [3, 3, "4", -1, "x"],
    meta: { pages: 2, lat: 33.7490123456, lon: -84.388, acc: 12.4, secret: "no" }, cid: "abc12345-xyz" });
  assert.deepStrictEqual(ok.item, { kind: "scan", title: "Letter from landlord", text: "came today", at: "2026-12-01T09:30", meta: { pages: 2, lat: 33.749012, lon: -84.388, acc: 12 }, files: [3, 4], cid: "abc12345-xyz" });
  assert.match(CompanionApps.cleanItem("scanner", { kind: "note" }).error, /can't send that/);
  assert.match(CompanionApps.cleanItem("scanner", {}).error, /nothing to send/);
  assert.match(CompanionApps.cleanItem("nope", { title: "x" }).error, /isn't part/);
  assert.strictEqual(CompanionApps.cleanItem("scanner", { title: "x", meta: { lat: 200, lon: 0 } }).item.meta.lat, undefined);
  assert.strictEqual(CompanionApps.cleanItem("scanner", { title: "x", cid: "bad cid!" }).item.cid, "");
});

test("checkFile takes Scanner's photos only; names lose folders", () => {
  assert.ok(CompanionApps.checkFile("scanner", "image/jpeg; q=1", 10).ok);
  assert.match(CompanionApps.checkFile("scanner", "application/pdf", 10).error, /can't send this kind/);
  assert.match(CompanionApps.checkFile("scanner", "image/png", 0).error, /empty/);
  assert.match(CompanionApps.checkFile("scanner", "image/png", 50 * 1024 * 1024).error, /too large/);
  assert.strictEqual(CompanionApps.fileName("..%2F..%2Fetc%2Fpasswd", "image/jpeg"), ".._.._etc_passwd");
  assert.strictEqual(CompanionApps.fileName("", "image/jpeg", 2), "Page 2.jpg");
});

test("each app's page, manifest and offline files", () => {
  const t = "a".repeat(40);
  assert.strictEqual(CompanionApps.manifest("scanner", t).start_url, `/a/scanner/${t}/`);
  assert.strictEqual(CompanionApps.manifest("scanner", t).scope, `/a/scanner/${t}/`);
  assert.strictEqual(CompanionApps.page('<b data-app="{{APP}}">{{NAME}}</b>', "scanner"), '<b data-app="scanner">Scanner</b>');
  assert.ok(CompanionApps.scripts().includes("companion-scanner.js"));
  assert.ok(CompanionApps.offlineFiles("scanner").includes("/companion/companion-scanner.js"));
  assert.deepStrictEqual(CompanionApps.counts([{ app: "scanner" }, { app: "scanner" }]), { total: 2, byApp: { scanner: 2 } });
  assert.match(CompanionApps.provenance({ app: "scanner", at: "2026-12-01T09:30", receivedAt: "2026-12-01T14:31:00.000Z", meta: { lat: 1, lon: 2, acc: 5 } }, "Scanner"),
    /Sent from the Scanner app on a phone, saved there 2026-12-01 09:30, received 2026-12-01 14:31:00 UTC, at 1, 2 \(within 5 m\)\./);
});

test("every file the server hands out under /companion/ and the phone page exist", () => {
  const fs = require("fs");
  for (const f of CompanionApps.scripts()) assert.ok(fs.existsSync(path.join(__dirname, "..", "modules", f)), f);
  const html = fs.readFileSync(path.join(__dirname, "..", "companion.html"), "utf8");
  for (const id of ["cpApp", "cpStatus", "cpSent", "cpNet", "cpInstall", "cpWhere", "cpOff", "cpCert", "cpCertPrint", "cpCertCheck", "cpCertStatus", "cpInsecureHint", "cpIosHint"]) assert.ok(html.includes(`id="${id}"`), id);
});

async function server() {
  const db = new sqlite3.Database(":memory:");
  // Statements run in order: the tables the module makes when it is mounted are there before the first request (#1408)
  db.serialize();
  const dbRun = (sql, p) => new Promise((res, rej) => db.run(sql, p, e => (e ? rej(e) : res())));
  const dbGet = (sql, p) => new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r))));
  const dbAll = (sql, p) => new Promise((res, rej) => db.all(sql, p, (e, r) => (e ? rej(e) : res(r || []))));
  const app = express();
  let role = "owner";
  const requireAuth = (req, res, next) => { req.user = { id: 7 }; next(); };
  const caseTarget = (req, res, next) => { req.caseOwnerId = 7; req.caseRole = role; next(); };
  CompanionServer.mount(app, { express, db, dbRun, dbGet, dbAll, requireAuth, caseTarget, root: path.join(__dirname, ".."),
    canSave: r => r !== "viewer", phoneBase: () => ({ base: "http://192.168.1.5:3000" }), phoneCert: () => null });
  const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, close: () => { srv.close(); db.close(); }, setRole: r => { role = r; } };
}

test("a phone link: make it, open the app, send photos and a scan, collect them, turn it off", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    s.setRole("viewer");
    assert.strictEqual((await j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"app":"scanner"}' })).status, 403);
    s.setRole("owner");
    assert.strictEqual((await j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"app":"nope"}' })).status, 400);
    const made = await j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"app":"scanner","label":"My phone"}' });
    assert.strictEqual(made.status, 200);
    const { token, url } = made.body.link;
    assert.match(token, /^[0-9a-f]{40}$/);
    assert.strictEqual(url, `http://192.168.1.5:3000/a/scanner/${token}/`);
    assert.strictEqual(made.body.secure, false);

    // The phone's page, its files and its manifest
    const page = await fetch(`${s.base}/a/scanner/${token}/`);
    assert.strictEqual(page.status, 200);
    const html = await page.text();
    assert.match(html, /<title>Scanner<\/title>/);
    assert.match(html, /companion-scanner\.js/);
    assert.ok(!html.includes("{{"));
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${token}`, { redirect: "manual" })).status, 301);
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${"b".repeat(40)}/`)).status, 404);
    assert.strictEqual((await fetch(`${s.base}/companion/companion-scanner.js`)).status, 200);
    assert.strictEqual((await fetch(`${s.base}/companion/server.js`)).status, 404);
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${token}/sw.js`)).headers.get("service-worker-allowed"), `/a/scanner/${token}/`);
    assert.strictEqual((await j(`/a/scanner/${token}/manifest.webmanifest`)).body.short_name, "Scanner");
    assert.deepStrictEqual((await j(`/api/a/${token}/ping`)).body, { ok: true, app: "scanner", config: {} });

    // Two photos; the first sent twice (a lost answer) is kept once
    const photo = Buffer.from("fake jpeg bytes");
    const send = (bytes, cid, type = "image/jpeg") => j(`/api/a/${token}/file`, { method: "POST", headers: { "Content-Type": type, "X-File-Name": "Page%201.jpg", "X-Cid": cid }, body: bytes });
    const f1 = await send(photo, "scan0001-f0");
    assert.strictEqual(f1.body.sha256, crypto.createHash("sha256").update(photo).digest("hex"));
    assert.strictEqual((await send(photo, "scan0001-f0")).body.id, f1.body.id);
    const f2 = await send(Buffer.from("page two"), "scan0001-f1");
    assert.strictEqual((await send(Buffer.from("%PDF"), "scan0001-f2", "application/pdf")).status, 415);

    // The scan, also sent twice
    const item = { kind: "scan", title: "Letter from landlord", text: "came today", at: "2026-12-01T09:30", files: [f1.body.id, f2.body.id], meta: { pages: 2 }, cid: "scan0001" };
    const sent = await j(`/api/a/${token}/item`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
    assert.strictEqual(sent.body.received, true);
    assert.strictEqual((await j(`/api/a/${token}/item`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) })).body.again, true);
    // A file id this phone didn't send can't be named
    const bad = await j(`/api/a/${token}/item`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...item, files: [999], cid: "scan0002" }) });
    assert.strictEqual(bad.status, 400);
    assert.strictEqual(bad.body.resend, true);

    // The workspace collects it
    const box = (await j("/api/companion/inbox")).body;
    assert.strictEqual(box.items.length, 1);
    assert.deepStrictEqual({ ...box.items[0], receivedAt: undefined, id: undefined }, { id: undefined, app: "scanner", kind: "scan", title: "Letter from landlord", text: "came today", at: "2026-12-01T09:30", meta: { pages: 2 }, files: [f1.body.id, f2.body.id], receivedAt: undefined });
    assert.deepStrictEqual(box.files.map(f => [f.name, f.size]), [["Page 1.jpg", photo.length], ["Page 1.jpg", 8]]);
    const back = await fetch(`${s.base}/api/companion/inbox/files/${f1.body.id}`);
    assert.strictEqual(Buffer.from(await back.arrayBuffer()).toString(), "fake jpeg bytes");
    const links = (await j("/api/companion/apps")).body;
    assert.strictEqual(links.links[0].label, "My phone");
    assert.ok(links.links[0].lastUsed);
    assert.ok(links.apps.some(a => a.id === "scanner"));

    await j("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [box.items[0].id] }) });
    const after = (await j("/api/companion/inbox")).body;
    assert.deepStrictEqual([after.items.length, after.files.length], [0, 0]);

    // Turned off: the phone is told so
    await j(`/api/companion/links/${token}`, { method: "DELETE" });
    assert.strictEqual((await j(`/api/a/${token}/ping`)).status, 404);
    assert.strictEqual((await send(photo, "scan0003-f0")).status, 404);
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${token}/`)).status, 404);
  } finally { s.close(); }
});

test("Share to SuperSuit: shows in the phone's Share sheet, takes its kinds of files, and finds the link in shared text", () => {
  const t = "b".repeat(40);
  const st = CompanionApps.manifest("share", t).share_target;
  assert.strictEqual(st.action, `/a/share/${t}/share`);
  assert.strictEqual(st.method, "POST");
  assert.strictEqual(st.enctype, "multipart/form-data");
  assert.strictEqual(st.params.files[0].name, "files");
  assert.strictEqual(CompanionApps.manifest("scanner", t).share_target, undefined);
  for (const type of ["image/png", "application/pdf", "video/mp4", "audio/x-m4a", "text/plain"]) assert.ok(CompanionApps.checkFile("share", type, 10).ok, type);
  assert.match(CompanionApps.checkFile("share", "application/x-msdownload", 10).error, /can't send this kind/);
  assert.deepStrictEqual(CompanionApps.cleanItem("share", { title: "Shared link", meta: { url: "https://example.com/p", from: "share" } }).item.meta, { url: "https://example.com/p", from: "share" });
  assert.deepStrictEqual(CompanionApps.sharedParts({ title: "A post", text: "Look at this https://example.com/a/b?c=1).", url: "" }), { title: "A post", text: "Look at this", url: "https://example.com/a/b?c=1" });
  assert.deepStrictEqual(CompanionApps.sharedParts({ title: "Page", text: "Page", url: "https://example.com" }), { title: "Page", text: "", url: "https://example.com" });
  assert.strictEqual(CompanionApps.sharedParts({ url: "javascript:alert(1)" }).url, "");
  assert.ok(CompanionApps.scripts().includes("companion-share.js") && CompanionApps.scripts().includes("companion-apps.js"));
});

test("Quick log: its buttons are cleaned and kept per phone, and a tap reads as one journal line", async () => {
  assert.deepStrictEqual(CompanionApps.cleanConfig("quicklog", { buttons: ["No heat", " no heat ", "", { label: "Noise after 11 pm" }, "x".repeat(80)] }).buttons, ["No heat", "Noise after 11 pm", "x".repeat(60)]);
  assert.deepStrictEqual(CompanionApps.cleanConfig("quicklog", {}).buttons, CompanionApps.QUICKLOG_DEFAULT);
  assert.strictEqual(CompanionApps.cleanConfig("quicklog", { buttons: Array.from({ length: 20 }, (_, i) => `B${i}`) }).buttons.length, 12);
  assert.deepStrictEqual(CompanionApps.cleanConfig("scanner", { buttons: ["x"] }), {});
  assert.strictEqual(CompanionApps.logLine({ title: "No heat this morning", text: "58 inside" }), "No heat this morning: 58 inside");
  assert.strictEqual(CompanionApps.logLine({ title: "", text: "" }), "Logged");
  assert.ok(CompanionApps.cleanItem("quicklog", { kind: "log", title: "No heat", meta: { button: "No heat" } }).item);
  assert.match(CompanionApps.checkFile("quicklog", "application/pdf", 10).error, /can't send/);

  // Kept per phone on the server: set when the link is made, changed for every phone at once, read by the phone
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const post = body => j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const a = (await post({ app: "quicklog", config: { buttons: ["No heat"] } })).body.link;
    const b = (await post({ app: "quicklog" })).body.link;
    assert.deepStrictEqual(a.config, { buttons: ["No heat"] });
    assert.deepStrictEqual((await j(`/api/a/${b.token}/ping`)).body.config, { buttons: CompanionApps.QUICKLOG_DEFAULT });
    assert.strictEqual((await j("/api/companion/config/scanner", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 400);
    const put = await j("/api/companion/config/quicklog", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ buttons: ["No heat", "Noise after 11 pm"] }) });
    assert.deepStrictEqual(put.body.config.buttons, ["No heat", "Noise after 11 pm"]);
    for (const l of [a, b]) assert.deepStrictEqual((await j(`/api/a/${l.token}/ping`)).body.config.buttons, ["No heat", "Noise after 11 pm"]);
    s.setRole("viewer");
    assert.strictEqual((await j("/api/companion/config/quicklog", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 403);
  } finally { s.close(); }
});

test("Recorder: the phone's SHA-256 matches Node's, the notice follows the case's state, recordings only", () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 127, 128, 1000, 70001]) {
    const b = crypto.randomBytes(n);
    assert.strictEqual(CompanionApps.sha256Hex(b), crypto.createHash("sha256").update(b).digest("hex"), `length ${n}`);
  }
  assert.strictEqual(CompanionApps.sha256Hex(new Uint8Array(Buffer.from("abc")).buffer), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.match(CompanionApps.recordingNotice("GA").rule, /^In Georgia, .*one-party consent/);
  assert.match(CompanionApps.recordingNotice("ca").rule, /^In California, .*consent of everyone/);
  assert.match(CompanionApps.recordingNotice("OR").rule, /in-person conversations/);
  assert.strictEqual(CompanionApps.recordingNotice("US").rule, "");
  for (const st of ["GA", "CA", "US", ""]) assert.match(CompanionApps.recordingNotice(st).text, /not advice about your situation/);
  assert.strictEqual(Object.keys(CompanionApps.STATES).length, 51);
  assert.deepStrictEqual(CompanionApps.cleanConfig("recorder", { state: "ga" }), { state: "GA" });
  assert.deepStrictEqual(CompanionApps.cleanConfig("recorder", { state: "US" }), { state: "" });
  for (const t of ["audio/mp4", "audio/webm", "video/quicktime", "audio/amr"]) assert.ok(CompanionApps.checkFile("recorder", t, 10).ok, t);
  assert.match(CompanionApps.checkFile("recorder", "image/jpeg", 10).error, /can't send/);
  assert.match(CompanionApps.cleanItem("recorder", { kind: "recording", title: "x", files: [1, 2] }).error, /At most 1/);
  assert.deepStrictEqual(CompanionApps.cleanItem("recorder", { kind: "recording", title: "x", files: [1], meta: { sha256: "ab", media: "audio", seconds: 12 } }).item.meta, { sha256: "ab", media: "audio", seconds: 12 });
});

test("Mail and service: its choices are the service log's, a log reads as one line, and clues come off an envelope", () => {
  const ServiceLog = require("../modules/service-log");
  for (const [id] of CompanionApps.MAIL_KINDS) assert.ok(ServiceLog.KINDS.some(k => k.id === id), id);
  for (const [id] of CompanionApps.MAIL_METHODS) if (id !== "other") assert.ok(ServiceLog.methodOf(id), id);
  const got = CompanionApps.cleanItem("mail", { kind: "mail", title: "First Requests for Production", meta: { direction: "on-us", paperKind: "documentRequests", method: "certified", on: "2026-03-03", party: "Acme Corp", tracking: "9407111898765432101234", extra: "dropped" } });
  assert.deepStrictEqual(Object.keys(got.item.meta).sort(), ["direction", "method", "on", "paperKind", "party", "tracking"]);
  assert.strictEqual(CompanionApps.mailLine(got.item), "Came: First Requests for Production from Acme Corp, certified mail, 2026-03-03 (tracking 9407111898765432101234)");
  assert.strictEqual(CompanionApps.mailLine({ meta: { direction: "by-us", paperKind: "interrogatories", party: "Bob" } }), "Sent: Interrogatories to Bob");
  assert.ok(!CompanionApps.checkFile("mail", "video/mp4", 10).ok);

  const clues = ServiceLog.mailClues("USPS CERTIFIED MAIL\n9407 1118 9876 5432 1012 34\nPOSTMARK MAR 03 2026");
  assert.deepStrictEqual(clues, { tracking: "9407111898765432101234", carrier: "USPS", dates: ["2026-03-03"] });
  assert.strictEqual(ServiceLog.mailClues("UPS 1z999aa10123456784").tracking, "1Z999AA10123456784");
  assert.strictEqual(ServiceLog.mailClues("call 404 555 1212 today").tracking, "");
});

test("Mail and service: a paper served on us suggests its response deadline, with mail days counted", () => {
  const ServiceLog = require("../modules/service-log");
  const caseData = { caseInfo: {}, partyRole: "plaintiff" };
  const d = ServiceLog.suggestDeadline(caseData, { direction: "on-us", kind: "interrogatories", on: "2026-03-03", method: "certified", party: "Acme" });
  assert.strictEqual(d.what, "Respond to the interrogatories from Acme");
  assert.strictEqual(d.due, "2026-04-06");   // 30 days + 3 for mail lands on a Sunday, so the next court day
  assert.ok(d.steps.some(s => /by mail/.test(s)));
  assert.strictEqual(ServiceLog.suggestDeadline(caseData, { direction: "on-us", kind: "complaint", on: "2026-03-03", method: "personal" }).what, "Answer the complaint");
  assert.strictEqual(ServiceLog.suggestDeadline(caseData, { direction: "on-us", kind: "motion", on: "2026-03-03" }), null);
  assert.strictEqual(ServiceLog.suggestDeadline(caseData, { direction: "by-us", kind: "interrogatories", on: "2026-03-03" }), null);
});

test("Helper link: what a helper's phone sends is marked with their name, set by the link and not by the phone", async () => {
  assert.strictEqual(CompanionApps.helperName("  Mom \n  Smith "), "Mom Smith");
  assert.strictEqual(CompanionApps.helperName("x".repeat(90)).length, 60);
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const post = body => j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const mine = (await post({ app: "share" })).body.link;
    const theirs = (await post({ app: "share", helper: "Mom" })).body.link;
    assert.strictEqual(mine.helper, "");
    assert.deepStrictEqual([theirs.helper, theirs.label], ["Mom", "Mom's phone"]);
    assert.strictEqual((await j(`/api/a/${theirs.token}/ping`)).body.helper, "Mom");
    assert.strictEqual((await j(`/api/a/${mine.token}/ping`)).body.helper, undefined);
    const send = (l, body) => j(`/api/a/${l.token}/item`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    // A phone can't claim to be a helper, or another helper
    await send(mine, { kind: "share", title: "Mine", text: "a", meta: { helper: "Someone" }, cid: "share-0001" });
    await send(theirs, { kind: "share", title: "Theirs", text: "b", meta: { helper: "Someone else" }, cid: "share-0002" });
    const box = (await j("/api/companion/inbox")).body;
    assert.deepStrictEqual(box.items.map(i => [i.title, i.meta.helper]), [["Mine", undefined], ["Theirs", "Mom"]]);
    assert.deepStrictEqual((await j("/api/companion/apps")).body.links.map(l => l.helper), ["", "Mom"]);
  } finally { s.close(); }
});

test("Witness link: made per witness with an end date, its settings kept per link, and the signed text is fixed", async () => {
  const cfg = CompanionApps.cleanConfig("witness", { personId: "p1", name: "Jane Roe", questions: ["What did you see?", { q: "When?" }, ""], sworn: "I declare…", notary: 1, expires: "2026-12-31T00:00:00.000Z", extra: "x" });
  assert.deepStrictEqual(cfg, { personId: "p1", name: "Jane Roe", questions: ["What did you see?", "When?"], first: "", sworn: "I declare…", notary: true, expires: "2026-12-31T00:00:00.000Z" });
  assert.strictEqual(CompanionApps.cleanConfig("witness", { expires: "next week" }).expires, "");
  // Long answers fit: a statement may carry more text than other apps
  assert.strictEqual(CompanionApps.cleanItem("witness", { kind: "statement", text: "a".repeat(50000), meta: { personId: "p1" } }).item.text.length, 50000);
  const text = CompanionApps.witnessDeclaration(cfg, [{ q: "What did you see?", a: "The red car\nran the light." }, { q: "When?", a: "" }], { signer: "Jane Roe", signedOn: "2026-12-20", place: "Macon, Georgia" });
  assert.match(text, /^DECLARATION OF JANE ROE\n\nI, Jane Roe, declare as follows:\n\n1\. I am over eighteen/);
  assert.match(text, /\n2\. The red car ran the light\.\n\nI declare…\n\nSigned on 2026-12-20 at Macon, Georgia\.\n\nJane Roe$/);
  assert.ok(!/\n3\./.test(text));

  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const post = body => j("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.strictEqual((await post({ app: "witness" })).status, 400);   // only from a person's statement
    const soon = new Date(Date.now() + 86400000).toISOString();
    const a = (await post({ app: "witness", config: { personId: "p1", name: "Jane Roe", questions: ["What did you see?"], expires: soon } })).body.link;
    const b = (await post({ app: "witness", config: { personId: "p2", name: "Sam Poe", questions: ["Where were you?"], expires: soon } })).body.link;
    assert.strictEqual(a.label, "Jane Roe");
    assert.deepStrictEqual((await j(`/api/a/${a.token}/ping`)).body.config.questions, ["What did you see?"]);
    assert.deepStrictEqual((await j(`/api/a/${b.token}/ping`)).body.config.questions, ["Where were you?"]);
    // Shared settings don't apply: each witness keeps their own
    assert.strictEqual((await j("/api/companion/config/witness", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 400);
    const apps = (await j("/api/companion/apps")).body;
    assert.strictEqual(apps.apps.find(x => x.id === "witness").perLink, true);
    // Past its end date it works like a link turned off
    const old = (await post({ app: "witness", config: { personId: "p3", name: "Old", questions: ["Q"], expires: new Date(Date.now() - 1000).toISOString() } })).body.link;
    assert.strictEqual((await j(`/api/a/${old.token}/ping`)).status, 404);
    assert.strictEqual((await fetch(`${s.base}/a/witness/${old.token}/`)).status, 404);
    assert.strictEqual((await j(`/api/a/${old.token}/item`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "statement", text: "{}", meta: { personId: "p3" } }) })).status, 404);
    assert.strictEqual((await j("/api/companion/apps")).body.links.find(l => l.token === old.token).expired, true);
    assert.strictEqual((await fetch(`${s.base}/a/witness/${a.token}/`)).status, 200);
  } finally { s.close(); }
});

test("Receipts: amounts read as cents, items checked, and one line to show in the inbox", () => {
  assert.strictEqual(CompanionApps.receiptCents("$1,234.56"), 123456);
  assert.strictEqual(CompanionApps.receiptCents("12,50"), 1250);
  assert.strictEqual(CompanionApps.receiptCents("42.1"), 4210);
  assert.strictEqual(CompanionApps.receiptCents("free"), 0);
  assert.strictEqual(CompanionApps.receiptCents("-0"), 0);
  const got = CompanionApps.cleanItem("receipts", { kind: "receipt", title: "Fence posts", meta: { direction: "out", amount: "42.10", on: "2026-03-03", vendor: "Tractor Supply", extra: "dropped" } });
  assert.deepStrictEqual(got.item.meta, { direction: "out", amount: "42.10", on: "2026-03-03", vendor: "Tractor Supply" });
  assert.strictEqual(CompanionApps.receiptLine(got.item), "Paid $42.10 to Tractor Supply, 2026-03-03: Fence posts");
  assert.strictEqual(CompanionApps.receiptLine({ title: "Money in", meta: { direction: "in", amount: "1500", vendor: "Co-op" } }), "Got $1,500.00 from Co-op");
  assert.ok(CompanionApps.checkFile("receipts", "application/pdf", 10).ok);
  assert.ok(!CompanionApps.checkFile("receipts", "video/mp4", 10).ok);
  assert.ok(CompanionApps.scripts().includes("companion-receipts.js"));
});

test("Mileage: the vehicles setting is cleaned and a trip reads as one line", () => {
  assert.deepStrictEqual(CompanionApps.cleanConfig("mileage", { vehicles: [{ id: "eq1", name: "Truck", extra: 1 }, { id: "", name: "x" }, "junk"] }), { vehicles: [{ id: "eq1", name: "Truck" }] });
  const got = CompanionApps.cleanItem("mileage", { kind: "trip", title: "Sale barn", meta: { vehicleId: "eq1", vehicle: "Truck", start: "81250", end: "81292", on: "2026-03-03", from: "Home", to: "Sale barn", business: "yes" } });
  assert.strictEqual(CompanionApps.tripLine(got.item), "42 miles in the Truck, 2026-03-03, Home to Sale barn: Sale barn (for work)");
  assert.strictEqual(CompanionApps.tripLine({ title: "Trip", meta: { miles: "1" } }), "1 mile");
  assert.ok(!CompanionApps.checkFile("mileage", "application/pdf", 10).ok);
});

test("Phone apps home (#1162): its settings keep one link per allowed app, in the shelf's order", () => {
  const C = require("../modules/companion-apps");
  const t = n => String(n).repeat(40).slice(0, 40);
  const out = C.cleanHub({ apps: [{ app: "receipts", token: t(1) }, { app: "scanner", token: t(2) }, { app: "scanner", token: t(3) }, { app: "witness", token: t(4) }, { app: "nope", token: t(5) }, { app: "mileage", token: "bad" }] });
  assert.deepStrictEqual(out.apps.map(a => a.app), ["scanner", "receipts"]);
  assert.strictEqual(out.apps[0].token, t(2));
  assert.ok(out.apps[0].name && out.apps[0].icon);
  assert.ok(!C.hubApps().includes("witness"));
  const m = C.hubManifest(t(7));
  assert.strictEqual(m.scope, "/a/");
  assert.strictEqual(m.start_url, `/a/hub/${t(7)}/`);
  assert.ok(C.scripts().includes("companion-hub.js"));
  assert.match(C.cleanItem("hub", { kind: "x" }).error, /isn't part/);
});

test("Phone apps home (#1162): one link opens a menu; apps added and turned off follow it; its token can't send", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const send = (method, u, body) => j(u, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert.strictEqual((await send("POST", "/api/companion/hub", { apps: [] })).status, 400);
    const made = await send("POST", "/api/companion/hub", { apps: ["receipts", "scanner", "witness"], configs: { quicklog: { buttons: ["x"] } } });
    assert.strictEqual(made.status, 200, JSON.stringify(made.body));
    const hub = made.body.link;
    assert.strictEqual(hub.url, `http://192.168.1.5:3000/a/hub/${hub.token}/`);
    assert.deepStrictEqual(hub.config.apps.map(a => a.app), ["scanner", "receipts"]);
    const page = await fetch(`${s.base}/a/hub/${hub.token}/`);
    assert.strictEqual(page.status, 200);
    assert.match(await page.text(), /companion-hub\.js/);
    assert.strictEqual((await j(`/a/hub/${hub.token}/manifest.webmanifest`)).body.scope, "/a/");
    assert.strictEqual((await fetch(`${s.base}/a/hub/${hub.token}/sw.js`)).status, 200);
    let ping = (await j(`/api/a/${hub.token}/ping`)).body;
    assert.deepStrictEqual(ping.config.apps.map(a => a.app), ["scanner", "receipts"]);
    // Each app on it is an ordinary link: its page opens and it sends; the home's own token can't send
    const scan = ping.config.apps[0];
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${scan.token}/`)).status, 200);
    assert.strictEqual((await send("POST", `/api/a/${hub.token}/item`, { kind: "share", text: "x" })).status, 400);
    // The workspace lists the home apart from the single-app links
    let list = (await j("/api/companion/apps")).body;
    assert.strictEqual(list.hubs.length, 1);
    assert.deepStrictEqual(list.links.map(l => [l.app, l.label]).sort(), [["receipts", "Phone apps home"], ["scanner", "Phone apps home"]]);
    // Add Mileage, take off Scanner: the phone sees it with signal, and Scanner's link is off
    const changed = await send("PUT", `/api/companion/hub/${hub.token}`, { apps: ["receipts", "mileage"], configs: { mileage: { vehicles: [{ id: "v1", name: "Truck" }] } } });
    assert.deepStrictEqual(changed.body.made, ["mileage"]);
    ping = (await j(`/api/a/${hub.token}/ping`)).body;
    assert.deepStrictEqual(ping.config.apps.map(a => a.app), ["receipts", "mileage"]);
    assert.strictEqual(ping.config.apps.find(a => a.app === "receipts").token, hub.config.apps[1].token);
    assert.strictEqual((await fetch(`${s.base}/a/scanner/${scan.token}/`)).status, 404);
    const miles = ping.config.apps.find(a => a.app === "mileage");
    assert.deepStrictEqual((await j(`/api/a/${miles.token}/ping`)).body.config.vehicles, [{ id: "v1", name: "Truck" }]);
    // Turning off one app's link takes it off the menu; turning off the home turns off its apps
    await j(`/api/companion/links/${miles.token}`, { method: "DELETE" });
    assert.deepStrictEqual((await j(`/api/a/${hub.token}/ping`)).body.config.apps.map(a => a.app), ["receipts"]);
    await j(`/api/companion/links/${hub.token}`, { method: "DELETE" });
    assert.strictEqual((await j(`/api/a/${hub.token}/ping`)).status, 404);
    list = (await j("/api/companion/apps")).body;
    assert.deepStrictEqual([list.hubs.length, list.links.length], [0, 0]);
    assert.strictEqual((await fetch(`${s.base}/a/hub/${hub.token}/`)).status, 404);
  } finally { s.close(); }
});

test("Check (#1229): the batch is cleaned, its pages are the packet's, an answer reads as a line", () => {
  const C = require("../modules/companion-apps");
  const p = C.cleanConfig("check", { key: "b1", caseTitle: "Lee v. Acme", sentAt: "2026-12-20T10:00:00.000Z", items: [
    { id: "paystub:S1:gross", area: "Hours and pay", label: "Gross pay", type: "money", shown: "$1,250.00", cite: "Exhibit 1, Pg 1", text: "Gross pay 1,250.00", needles: ["1,250.00"], page: 7 },
    { id: "paystub:S1:net", label: "Net pay", type: "weird", shown: "$980.00", page: "x" },
    { id: "no colons", label: "Bad" }, { id: "a:b:c" }, null] });
  assert.equal(p.items.length, 2);
  assert.equal(p.items[1].type, "text");
  assert.equal(p.items[1].page, 0);
  assert.deepEqual(C.packetPages(p), [7]);
  assert.deepEqual(C.cleanConfig("check", { items: [] }), {});
  assert.equal(C.checkLine({ meta: { how: "fixed", label: "Gross pay", value: "1,265.00", shown: "$1,250.00", cite: "Exhibit 1, Pg 1" } }), "Gross pay: fixed to 1,265.00 (was $1,250.00), Exhibit 1, Pg 1");
  assert.equal(C.checkLine({ meta: { how: "right", label: "Net pay", shown: "$980.00" } }), "Net pay: $980.00 is right");
  const ok = C.cleanItem("check", { kind: "checked", title: "Net pay: $980.00 is right", meta: { fieldId: "paystub:S1:net", how: "right", shown: "$980.00" } });
  assert.equal(ok.item.meta.fieldId, "paystub:S1:net");
  assert.ok(C.cleanItem("check", { kind: "checked", title: "x", files: [1] }).error, "Check sends no files");
});

test("Check packet keeps the other reader's reading when the readers disagree (#1243)", () => {
  const A = require("../modules/companion-apps");
  const base = { id: "paystub:S1:gross", area: "Hours and pay", label: "Gross pay", type: "money", shown: "$1,250.00" };
  const p = A.cleanConfig("check", { key: "b1", items: [{ ...base, alt: "$1,265.00", altBy: "text", altNeedles: ["1,265.00", 5] }, { ...base, id: "paystub:S1:net", alt: "$1,250.00", altBy: "evil" }] });
  assert.deepStrictEqual([p.items[0].alt, p.items[0].altBy, p.items[0].altNeedles], ["$1,265.00", "text", ["1,265.00", "5"]]);
  assert.strictEqual(p.items[1].alt, undefined);   // the same as what was kept: nothing to show
  assert.match(A.checkLine({ meta: { label: "Gross pay", how: "fixed", value: "$1,265.00", shown: "$1,250.00", other: "true" } }), /fixed to \$1,265\.00 \(the other reader's reading\) \(was \$1,250\.00\)/);
});

test("Answers (#1234): open questions are cleaned for the phone, an answer reads as a line", () => {
  const C = require("../modules/companion-apps");
  const c = C.cleanConfig("answers", { caseTitle: "Lee v. Acme", questions: [
    { id: "Q1", text: "Did you sign the lease renewal?", about: "Lease", choices: ["Yes", "No", "", "Yes"] },
    { id: "bad", text: "Not a question id" }, { id: "Q2", text: "" }, null] });
  assert.equal(c.questions.length, 1);
  assert.deepEqual(c.questions[0].choices, ["Yes", "No", "Yes"]);
  assert.deepEqual(C.cleanConfig("answers", {}), { caseTitle: "", questions: [] });
  const ok = C.cleanItem("answers", { kind: "answer", title: "Did you sign the lease renewal?", text: "No, I never got it.", meta: { questionId: "Q1", question: "Did you sign the lease renewal?" } });
  assert.equal(ok.item.meta.questionId, "Q1");
  assert.equal(C.answerLine(ok.item), "Did you sign the lease renewal? No, I never got it.");
  assert.ok(C.cleanItem("answers", { kind: "checked", title: "x" }).error);
  assert.ok(C.cleanItem("answers", { kind: "answer", title: "x", files: [1] }).error, "Answers sends no files");
});

test("Scanner's quick scan (#1248): the edge finder is served, kept offline and loaded on its page only", () => {
  const C = require("../modules/companion-apps");
  assert.ok(C.scripts().includes("doc-edges.js"));
  assert.ok(C.offlineFiles("scanner").includes("/companion/doc-edges.js"));
  assert.ok(!C.offlineFiles("receipts").includes("/companion/doc-edges.js"));
  assert.strictEqual(C.page("{{EXTRA}}|{{APP}}", "scanner"), '<script src="/companion/doc-edges.js"></script>|scanner');
  assert.strictEqual(C.page("{{EXTRA}}|{{APP}}", "receipts"), "|receipts");
  assert.ok(C.SCAN_KINDS.some(k => k[0] === "receipt") && C.SCAN_KINDS.some(k => k[0] === "mail"));
  assert.ok(C.APPS.find(a => a.id === "scanner").meta.includes("quick"));
});
