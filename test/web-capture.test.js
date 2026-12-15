const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/web-capture");

test("only public http(s) addresses", () => {
  assert.deepStrictEqual(W.checkUrl("https://example.com/a#frag"), { ok: true, url: "https://example.com/a", host: "example.com" });
  assert.strictEqual(W.checkUrl("file:///etc/passwd").ok, false);
  assert.strictEqual(W.checkUrl("https://user:pw@example.com").ok, false);
  assert.strictEqual(W.checkUrl("not a url").ok, false);
  for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1", "100.64.0.1"]) assert.ok(W.isPrivateAddress(ip), ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) assert.ok(!W.isPrivateAddress(ip), ip);
});

test("the WARC has warcinfo, then a request and response per hop, with exact lengths", () => {
  const body = new TextEncoder().encode("<h1>hi</h1>");
  const warc = new TextDecoder().decode(W.buildWarc({ at: "2026-12-10T12:00:00.500Z", hops: [
    { url: "https://ex.com/old", ip: "1.2.3.4", status: 302, statusText: "Found", responseHeaders: { location: "/new" } },
    { url: "https://ex.com/new?x=1", ip: "1.2.3.4", status: 200, statusText: "OK", responseHeaders: { "content-type": "text/html" }, body }
  ] }));
  const records = warc.split("WARC/1.1\r\n").slice(1);
  assert.deepStrictEqual(records.map(r => r.match(/WARC-Type: (\w+)/)[1]), ["warcinfo", "request", "response", "request", "response"]);
  assert.match(records[3], /GET \/new\?x=1 HTTP\/1\.1\r\nHost: ex\.com/);
  assert.match(warc, /WARC-Date: 2026-12-10T12:00:00Z/);
  for (const r of records) {
    const [head, ...rest] = r.split("\r\n\r\n");
    const len = Number(head.match(/Content-Length: (\d+)/)[1]);
    assert.strictEqual(Buffer.byteLength(rest.join("\r\n\r\n").replace(/\r\n\r\n$/, "")), len);
  }
});

test("the record lists the capture details and every file's hash", () => {
  const text = W.manifest({ url: "https://ex.com/old", finalUrl: "https://ex.com/new", at: "2026-12-10T12:00:00.000Z", ip: "1.2.3.4", status: 200, redirects: ["https://ex.com/old (302)"], headers: { "content-type": "text/html" }, archiveUrl: "https://web.archive.org/web/1/x", files: [{ name: "a.html", sha256: "ab".repeat(32) }] });
  assert.match(text, /Final address: https:\/\/ex\.com\/new/);
  assert.match(text, /Redirects: https:\/\/ex\.com\/old \(302\)/);
  assert.match(text, /Internet Archive copy: https:\/\/web\.archive\.org/);
  assert.match(text, /abab.* {2}a\.html/);
  assert.strictEqual(W.fileName({ finalUrl: "https://www.ex.com/x", at: "2026-12-10T12:00:00.000Z" }, "pdf"), "Web capture ex.com 2026-12-10-12-00-00.pdf");
  assert.match(W.bookmarklet("https://opencase.example/"), /^javascript:.*"https:\/\/opencase\.example\/#capture="\+encodeURIComponent\(location\.href\)/);
});

test("IPv4 hidden inside IPv6 is judged as IPv4", () => {
  for (const ip of ["::ffff:7f00:1", "::ffff:a00:1", "::127.0.0.1", "64:ff9b::7f00:1", "[::ffff:192.168.1.1]", "fe80::1", "ff02::1", "::", "not-an-ip"]) assert.ok(W.isPrivateAddress(ip), ip);
  for (const ip of ["::ffff:8.8.8.8", "2001:4860:4860::8888"]) assert.ok(!W.isPrivateAddress(ip), ip);
});

test("IPv4 inside 6to4 is judged as IPv4; Teredo and reserved IPv4 ranges are refused", () => {
  assert.strictEqual(W.isPrivateAddress("2002:7f00:1::"), true, "6to4 of 127.0.0.1");
  assert.strictEqual(W.isPrivateAddress("2002:c0a8:101::1"), true, "6to4 of 192.168.1.1");
  assert.strictEqual(W.isPrivateAddress("2002:808:808::1"), false, "6to4 of 8.8.8.8");
  assert.strictEqual(W.isPrivateAddress("2001:0:4136:e378::1"), true, "Teredo");
  assert.strictEqual(W.isPrivateAddress("2001:4860:4860::8888"), false, "an ordinary public IPv6 address");
  for (const ip of ["192.0.0.8", "198.18.0.1", "198.19.255.254"]) assert.strictEqual(W.isPrivateAddress(ip), true, ip);
  for (const ip of ["192.0.1.1", "198.20.0.1", "8.8.8.8"]) assert.strictEqual(W.isPrivateAddress(ip), false, ip);
});
