const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/online-accounts");

test("usernames come from contact, aliases and the name", () => {
  const c = O.candidates({ name: "Bob Ray", contact: "bob.ray@example.com, @bobbyr", aliases: ["B-Money", "Robert Ray"] });
  assert.ok(c.includes("bob.ray@example.com") && c.includes("bob.ray") && c.includes("bobbyr") && c.includes("B-Money") && c.includes("bobray"));
  assert.ok(!c.includes("Robert Ray"));
  assert.ok(!O.candidates({ name: "Ray Holdings LLC" }).includes("rayholdingsllc"));
  assert.equal(O.cleanUsername("@bob"), "bob");
  assert.equal(O.cleanUsername("bad name!"), "");
  assert.equal(O.cleanUsername("../etc"), "");
});

test("only listed sites are checked; emails go to email sites", () => {
  assert.deepEqual(O.sitesFor("a@b.co").map(s => s.id), ["gravatar"]);
  assert.deepEqual(O.sitesFor("bob", ["github", "evil"]).map(s => s.id), ["github"]);
  assert.ok(O.SITES.every(s => /^https:\/\/[a-z0-9.-]+\//.test(s.url)));
  const u = O.urls(O.site("github"), "a/b?c");
  assert.equal(u.check, "https://github.com/a%2Fb%3Fc");
});

test("answers are read the way each site marks a missing account", () => {
  assert.equal(O.classify(O.site("github"), { status: 200 }).result, "found");
  assert.equal(O.classify(O.site("github"), { status: 404 }).result, "missing");
  assert.equal(O.classify(O.site("github"), { status: 503 }).result, "unknown");
  assert.equal(O.classify(O.site("github"), { status: 429 }).result, "unknown");
  assert.equal(O.classify(O.site("github"), { error: "timeout" }).result, "unknown");
  assert.equal(O.classify(O.site("telegram"), { status: 200, body: "<div class=tgme_page_title>" }).result, "found");
  assert.equal(O.classify(O.site("telegram"), { status: 200, body: "<html>" }).result, "missing");
  assert.equal(O.classify(O.site("instagram"), { status: 200 }).result, "check");
});

test("searches are saved with the date and how, newest first, and hits listed", () => {
  const p = { name: "Bob" };
  O.saveCheck(p, { username: "bob", at: "2026-01-01T00:00:00Z", results: [{ site: "github", name: "GitHub", result: "found", how: "200", url: "https://github.com/bob" }, { site: "reddit", name: "Reddit", result: "missing", how: "404", url: "x" }] });
  O.saveCheck(p, { username: "bobby", at: "2026-01-02T00:00:00Z", results: [] });
  O.saveCheck(p, { username: "BOB", at: "2026-01-03T00:00:00Z", results: [{ site: "github", name: "GitHub", result: "found", how: "200", url: "https://github.com/BOB" }] });
  assert.deepEqual(p.onlineChecks.map(c => c.username), ["BOB", "bobby"]);
  assert.deepEqual(O.hits(p).map(h => h.url), ["https://github.com/BOB"]);
});
