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

test("a virtual card (VirtualBox, Hyper-V, VPN) never beats the Wi-Fi card, and the route's address wins", () => {
  const win = {
    "VirtualBox Host-Only Network": [{ family: "IPv4", address: "192.168.56.1", internal: false }],
    "Ethernet 2": [{ family: "IPv4", address: "192.168.56.1", internal: false }],
    "vEthernet (WSL)": [{ family: "IPv4", address: "172.28.112.1", internal: false }],
    "Wi-Fi": [{ family: "IPv4", address: "192.168.1.23", internal: false }],
    "Loopback Pseudo-Interface 1": [{ family: "IPv4", address: "127.0.0.1", internal: true }]
  };
  const { lanAddresses } = require("../modules/phone-link");
  assert.strictEqual(lanAddress(win), "192.168.1.23");
  assert.deepStrictEqual(lanAddresses(win), ["192.168.1.23", "192.168.56.1", "172.28.112.1"]);
  // A renamed VirtualBox card ("Ethernet 2") listed first still loses on its usual address
  const renamed = { "Ethernet 2": win["Ethernet 2"], "Wi-Fi": win["Wi-Fi"] };
  assert.strictEqual(lanAddress(renamed), "192.168.1.23");
  // The address the computer reaches the internet from goes first
  assert.strictEqual(lanAddress({ ...win, "Ethernet": [{ family: "IPv4", address: "10.0.0.8", internal: false }] }, "10.0.0.8"), "10.0.0.8");
  assert.strictEqual(phoneBase({ host: "localhost:13641", listenHost: "192.168.1.23", interfaces: renamed }).base, "http://192.168.1.23:13641");
});
