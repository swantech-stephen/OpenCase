const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/network-log");

test("local and private hosts stay reachable offline; the internet doesn't", () => {
  for (const h of ["localhost", "127.0.0.1", "192.168.1.172", "10.0.0.5", "172.20.1.1", "::1", "doctor", "lmstudio.local", "host.docker.internal"]) assert.ok(N.isLocalHost(h), h);
  for (const h of ["api.openai.com", "8.8.8.8", "172.32.0.1", "www.courtlistener.com", ""]) assert.ok(!N.isLocalHost(h), h);
});

test("purposes and the per-host summary", () => {
  assert.match(N.purposeOf("https://www.courtlistener.com/api/rest/v4/search/"), /Case law/);
  assert.match(N.purposeOf("https://api.anthropic.com/v1/messages"), /AI \(Anthropic\)/);
  assert.equal(N.purposeOf("http://192.168.1.20:1234/v1/models"), "This computer or your network");
  const log = N.createLog({ max: 3 });
  log.record({ url: "https://api.openai.com/v1/chat", method: "post", sent: 2048, received: 100 });
  log.record({ url: "https://api.openai.com/v1/chat", sent: 1024, blocked: true });
  log.record({ url: "http://localhost:1234/v1/models" });
  log.record({ url: "https://web.archive.org/save/x" });
  assert.equal(log.list().length, 3);
  const s = N.summary(log.list());
  assert.deepEqual(s.map(x => x.host), ["api.openai.com", "web.archive.org", "localhost"]);
  assert.equal(s[0].sent, 1024); assert.equal(s[0].blocked, 1);
  assert.equal(N.bytes(2048), "2 KB");
  assert.match(N.blockedMessage("api.openai.com"), /Offline mode is on/);
});
