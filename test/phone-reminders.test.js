const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const http = require("node:http");
const PR = require("../modules/phone-reminders");
const WP = require("../modules/web-push");

// What the phone does with a message (RFC 8291), to check ours decrypts
function phoneDecrypt(body, phone) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
  const shared = phone.ecdh.computeSecret(asPublic);
  const ikm = hmac(hmac(phone.auth, shared), Buffer.concat([Buffer.from("WebPush: info\0"), phone.ecdh.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2);
  return plain.subarray(0, plain.length - 1).toString();
}
const makePhone = endpoint => {
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ecdh, auth, sub: { endpoint, keys: { p256dh: WP.b64u(ecdh.getPublicKey()), auth: WP.b64u(auth) } } };
};

test("web push: only the phone can read it, and the VAPID token checks out", () => {
  const phone = makePhone("https://push.example.com/send/abc");
  const msg = JSON.stringify({ title: "Deadline in 3 days" });
  assert.equal(phoneDecrypt(WP.encrypt(phone.sub, msg), phone), msg);
  const keys = WP.makeKeys();
  const h = WP.vapidHeader(phone.sub.endpoint, keys, { now: Date.UTC(2026, 0, 1) });
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h);
  assert.equal(k, keys.publicKey);
  const [head, claims, sig] = t.split(".");
  assert.equal(JSON.parse(WP.unb64u(claims)).aud, "https://push.example.com");
  const pub = crypto.createPublicKey({ key: keys.publicJwk, format: "jwk" });
  assert.ok(crypto.verify("sha256", Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: "ieee-p1363" }, WP.unb64u(sig)));
});

test("subscriptions: https push services only (plain http on this computer only for the tests)", () => {
  const ok = makePhone("https://fcm.googleapis.com/fcm/send/x").sub;
  assert.ok(WP.cleanSubscription(ok));
  assert.equal(WP.cleanSubscription({ ...ok, endpoint: "http://fcm.googleapis.com/x" }), null);
  assert.equal(WP.cleanSubscription({ ...ok, endpoint: "https://192.168.1.4/x" }), null);
  assert.equal(WP.cleanSubscription({ ...ok, endpoint: "http://127.0.0.1:9/x" }), null);
  assert.ok(WP.cleanSubscription({ ...ok, endpoint: "http://127.0.0.1:9/x" }, { allowHttpLocal: true }));
  assert.equal(WP.cleanSubscription({ ...ok, keys: { p256dh: "AAAA", auth: ok.keys.auth } }), null);
});

test("send: a stand-in push service gets a message the phone can read", async () => {
  let got = null;
  const server = http.createServer((req, res) => { const parts = []; req.on("data", c => parts.push(c)); req.on("end", () => { got = { headers: req.headers, body: Buffer.concat(parts) }; res.statusCode = 201; res.end(); }); });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const phone = makePhone(`http://127.0.0.1:${server.address().port}/push/1`);
  const out = await WP.send(phone.sub, { title: "Court date tomorrow" }, WP.makeKeys());
  server.close();
  assert.deepEqual(out, { ok: true, status: 201, gone: false });
  assert.equal(got.headers["content-encoding"], "aes128gcm");
  assert.match(got.headers.authorization, /^vapid t=/);
  assert.deepEqual(JSON.parse(phoneDecrypt(got.body, phone)), { title: "Court date tomorrow" });
});

test("schedule: the nearest step not sent, one per date, nothing for past dates", () => {
  const ev = [
    { uid: "clerk-a", date: "2026-03-10", time: "09:00", title: "Motion hearing", description: "Type: hearing" },
    { uid: "response-rfa-2026-03-04", date: "2026-03-04", title: "Response due: 3 requests" },
    { uid: "clerk-b", date: "2026-02-01", title: "Old" },
    { uid: "clerk-c", date: "2026-05-01", title: "Far away", description: "Type: deadline" }
  ];
  const r = PR.due(ev, { today: "2026-03-03", prefs: {} });
  assert.deepEqual(r.map(x => [x.key, x.step, x.daysLeft]), [["clerk-a", 7, 7], ["response-rfa-2026-03-04", 1, 1]]);
  assert.deepEqual(r[1].mark, ["response-rfa-2026-03-04@7", "response-rfa-2026-03-04@3", "response-rfa-2026-03-04@1"]);
  const sent = r.flatMap(x => x.mark);
  assert.deepEqual(PR.due(ev, { today: "2026-03-03", prefs: {}, sent }), []);
  // Missed the 3-day step (computer off): the next check sends the 1-day one only
  assert.deepEqual(PR.due(ev, { today: "2026-03-09", prefs: {}, sent }).map(x => [x.key, x.step]), [["clerk-a", 1]]);
  assert.deepEqual(PR.due(ev, { today: "2026-03-10", prefs: { morning: false }, sent: [...sent, "clerk-a@1"] }), []);
  assert.deepEqual(PR.prune(["clerk-a@7", "clerk-b@1"], ev, "2026-03-03"), ["clerk-a@7"]);
});

test("message: the kind and date only, unless titles are turned on", () => {
  const [court, dl] = PR.due([{ uid: "clerk-a", date: "2026-03-10", time: "09:00", title: "Motion hearing in Smith v. Jones", description: "Type: hearing" }, { uid: "clerk-z", date: "2026-03-03", title: "Brief due", description: "Type: deadline" }], { today: "2026-03-03", prefs: {} });
  const m = PR.message(court);
  assert.equal(m.title, "Court date in 7 days");
  assert.doesNotMatch(m.body, /Smith|Motion/);
  assert.match(PR.message(court, { showTitle: true }).body, /Motion hearing in Smith v\. Jones: Tue, Mar 10 at 09:00\./);
  assert.equal(PR.message(dl).title, "Deadline today");
  assert.deepEqual(PR.clean({ days: [5, 7, 7, 1], morning: false, showTitle: "yes" }), { days: [7, 1], morning: false, showTitle: false });
});
