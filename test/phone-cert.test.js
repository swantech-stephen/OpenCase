const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");
const crypto = require("crypto");
const forge = require("node-forge");
const PhoneCert = require("../modules/phone-cert");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phone-cert-"));
const ca = PhoneCert.load(dir);

test("private addresses only", () => {
  for (const ip of ["10.1.2.3", "172.20.0.9", "192.168.1.50", "100.101.102.103", "127.0.0.1"]) assert.ok(PhoneCert.isPrivate(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "192.169.0.1", "fe80::1", "", "999.1.1.1"]) assert.ok(!PhoneCert.isPrivate(ip), ip);
});

test("the authority is kept and reused, with name constraints", () => {
  const again = PhoneCert.load(dir);
  assert.strictEqual(again.fingerprint, ca.fingerprint);
  assert.match(ca.fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  const x = new crypto.X509Certificate(ca.der);
  assert.ok(x.ca);
  assert.strictEqual(fs.statSync(path.join(dir, "ca-key.pem")).mode & 0o077, 0);
  const ext = forge.pki.certificateFromPem(ca.pem).getExtension({ id: "2.5.29.30" });
  assert.ok(ext && ext.critical);
});

test("the server certificate covers the private addresses and verifies against the authority", () => {
  const leaf = ca.leaf(["192.168.1.50", "8.8.8.8"]);
  assert.deepStrictEqual(leaf.addresses, ["127.0.0.1", "192.168.1.50"]);
  const x = new crypto.X509Certificate(leaf.cert);
  assert.ok(x.verify(new crypto.X509Certificate(ca.der).publicKey));
  assert.ok(x.checkIP("192.168.1.50"));
  assert.ok(!x.checkIP("8.8.8.8"));
  assert.ok(x.checkHost("localhost"));
});

test("an https server with it is trusted by a client that trusts the authority", async () => {
  const leaf = ca.leaf(["127.0.0.1"]);
  const srv = https.createServer({ cert: leaf.cert, key: leaf.key }, (req, res) => res.end("ok"));
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  const get = (opts) => new Promise((resolve) => {
    https.get({ host: "127.0.0.1", port, path: "/", ...opts }, res => { let b = ""; res.on("data", d => (b += d)); res.on("end", () => resolve(b)); })
      .on("error", e => resolve(`error: ${e.code}`));
  });
  assert.strictEqual(await get({ ca: ca.pem }), "ok");
  assert.match(await get({}), /^error: /);
  srv.close();
});

test("the authority can't vouch for a real website (name constraints)", { skip: !hasOpenssl() }, () => {
  // Sign a certificate for a public name with the authority's key and check that openssl refuses it
  const caKey = forge.pki.privateKeyFromPem(fs.readFileSync(path.join(dir, "ca-key.pem"), "utf8"));
  const caCert = forge.pki.certificateFromPem(ca.pem);
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const bad = forge.pki.createCertificate();
  bad.publicKey = keys.publicKey; bad.serialNumber = "0a01";
  bad.validity.notBefore = new Date(Date.now() - 3600e3); bad.validity.notAfter = new Date(Date.now() + 86400e3);
  bad.setSubject([{ name: "commonName", value: "www.example-bank.com" }]); bad.setIssuer(caCert.subject.attributes);
  bad.setExtensions([{ name: "subjectAltName", altNames: [{ type: 2, value: "www.example-bank.com" }, { type: 7, ip: "8.8.8.8" }] }, { name: "extKeyUsage", serverAuth: true }]);
  bad.sign(caKey, forge.md.sha256.create());
  const good = ca.leaf(["192.168.1.50"]);
  fs.writeFileSync(path.join(dir, "bad.pem"), forge.pki.certificateToPem(bad));
  fs.writeFileSync(path.join(dir, "good.pem"), good.cert);
  const { spawnSync } = require("child_process");
  const verify = f => spawnSync("openssl", ["verify", "-CAfile", path.join(dir, "ca.pem"), path.join(dir, f)], { encoding: "utf8" });
  assert.strictEqual(verify("good.pem").status, 0, verify("good.pem").stderr);
  const r = verify("bad.pem");
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /subtree|name constraint/i);
});

function hasOpenssl() { try { return require("child_process").spawnSync("openssl", ["version"]).status === 0; } catch { return false; } }

test("a serial number is always a positive number written the short way, whatever the random bytes", () => {
  const fixed = hex => () => Buffer.from(hex, "hex");
  // The case that broke about once in 500: 00, then a small byte
  assert.equal(PhoneCert.serial(fixed("0000" + "11".repeat(14))), "0100" + "11".repeat(14));
  assert.equal(PhoneCert.serial(fixed("00".repeat(16))), "01" + "00".repeat(15));
  assert.equal(PhoneCert.serial(fixed("ff".repeat(16))), "7f" + "ff".repeat(15));
  assert.equal(PhoneCert.serial(fixed("80" + "22".repeat(15))), "01" + "22".repeat(15));
  for (let i = 0; i < 2000; i++) {
    const s = PhoneCert.serial();
    assert.match(s, /^[0-9a-f]{32}$/);
    const first = parseInt(s.slice(0, 2), 16);
    assert.ok(first >= 1 && first <= 0x7f, s);
  }
});

test("a stored certificate that https refuses is replaced, and every one made is usable", () => {
  const tls = require("node:tls");
  const forge = require("node-forge");
  const bad = fs.mkdtempSync(path.join(os.tmpdir(), "phone-cert-bad-"));
  // A certificate authority as the old code could make it: a serial with a zero too many in front
  const made = PhoneCert.makeCa();
  made.cert.serialNumber = "0000" + "11".repeat(14);
  made.cert.sign(made.key, forge.md.sha256.create());
  const pem = forge.pki.certificateToPem(made.cert);
  assert.equal(PhoneCert.usable(pem), false);
  assert.throws(() => tls.createSecureContext({ cert: pem, key: forge.pki.privateKeyToPem(made.key) }), /illegal padding/);
  fs.writeFileSync(path.join(bad, "ca.pem"), pem);
  fs.writeFileSync(path.join(bad, "ca-key.pem"), forge.pki.privateKeyToPem(made.key));
  const fresh = PhoneCert.load(bad);
  assert.notEqual(fresh.pem, pem);
  assert.ok(PhoneCert.usable(fresh.pem));
  assert.equal(fs.readFileSync(path.join(bad, "ca.pem"), "utf8"), fresh.pem);
  const leaf = fresh.leaf(["192.168.1.50"]);
  assert.ok(PhoneCert.usable(leaf.cert));
  assert.doesNotThrow(() => tls.createSecureContext({ cert: leaf.cert, key: leaf.key }));
  // A good stored one is kept
  assert.equal(PhoneCert.load(bad).pem, fresh.pem);
});
