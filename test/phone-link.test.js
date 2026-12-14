const test = require("node:test");
const assert = require("node:assert");
const { phoneBase, lanAddress } = require("../modules/phone-link");

const nets = {
  lo: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
  docker0: [{ family: "IPv4", address: "172.17.0.1", internal: false }],
  eth0: [{ family: "IPv6", address: "fe80::1", internal: false }, { family: "IPv4", address: "192.168.1.42", internal: false }]
};

test("lanAddress picks the home network address, not loopback or Docker", () => {
  assert.strictEqual(lanAddress(nets), "192.168.1.42");
  assert.strictEqual(lanAddress({ lo: nets.lo }), "");
});

test("a localhost link becomes this computer's network address with the same port", () => {
  const r = phoneBase({ protocol: "http", host: "localhost:13641", listenHost: "0.0.0.0", interfaces: nets });
  assert.deepStrictEqual(r, { base: "http://192.168.1.42:13641", reachable: true, loopbackOnly: false });
  assert.strictEqual(phoneBase({ host: "127.0.0.1:13641", listenHost: "0.0.0.0", interfaces: nets }).base, "http://192.168.1.42:13641");
});

test("a server listening only on loopback is flagged so the dialog can say how to fix it", () => {
  const r = phoneBase({ host: "localhost:13641", listenHost: "127.0.0.1", interfaces: nets });
  assert.strictEqual(r.base, "http://192.168.1.42:13641");
  assert.strictEqual(r.loopbackOnly, true);
  assert.strictEqual(r.reachable, false);
});

test("PUBLIC_URL and network addresses are kept as they are", () => {
  assert.strictEqual(phoneBase({ publicUrl: "https://case.example.org/", host: "localhost:1" }).base, "https://case.example.org");
  assert.strictEqual(phoneBase({ host: "192.168.1.5:13641", listenHost: "0.0.0.0", interfaces: nets }).base, "http://192.168.1.5:13641");
});

test("no network card: the local address is kept and marked unreachable", () => {
  const r = phoneBase({ host: "localhost:13641", listenHost: "0.0.0.0", interfaces: { lo: nets.lo } });
  assert.strictEqual(r.base, "http://localhost:13641");
  assert.strictEqual(r.noNetwork, true);
});
