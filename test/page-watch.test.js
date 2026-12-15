const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/page-watch");

test("adds a watch once, with a checked address and a schedule from the list", () => {
  const cd = {};
  assert.ok(P.add(cd, { url: "ftp://x" }).error);
  const { watch } = P.add(cd, { url: "https://example.com/post/1", every: 6 });
  assert.equal(watch.every, 6);
  assert.equal(P.add(cd, { url: "https://example.com/post/1" }).existing, true);
  assert.equal(P.add(cd, { url: "https://example.com/post/2", every: 5 }).watch.every, 24);
  assert.equal(P.watchesOf(cd).length, 2);
  assert.equal(P.due(watch), true);
  watch.lastChecked = new Date().toISOString();
  assert.equal(P.due(watch), false);
  assert.equal(P.due(watch, new Date(Date.now() + 6 * 3600 * 1000)), true);
  assert.equal(P.remove(cd, watch.id), true);
  assert.equal(P.watchesOf(cd).length, 1);
});

test("the visible text of a page: scripts and tags dropped, entities decoded", () => {
  const t = P.textOf("<html><head><title>T</title><script>var x='hidden'</script></head><body><h1>Post</h1><p>I&#39;ll pay you &amp; that&nbsp;is it.</p><style>p{}</style><div>Line two</div></body></html>");
  assert.equal(t, "Post\nI'll pay you & that is it.\nLine two");
});

test("keeps a version only when the text changed; notes when it's gone and when it's back", () => {
  const cd = {};
  const { watch: w } = P.add(cd, { url: "https://example.com/p" });
  assert.deepEqual(P.record(w, { at: "2025-03-01T00:00:00Z", status: 200, text: "I owe him nothing.", sha256: "a" }), { first: true, changed: false, back: false });
  assert.deepEqual(P.record(w, { at: "2025-03-02T00:00:00Z", status: 200, text: "I owe him  nothing" }), { changed: false, back: false });
  assert.equal(w.versions.length, 1);
  assert.equal(w.versions[0].seen, "2025-03-02T00:00:00Z");
  const out = P.record(w, { at: "2025-03-03T00:00:00Z", status: 200, text: "I owe him $500.", sha256: "b" });
  assert.equal(out.changed, true);
  assert.equal(w.unseen, true);
  const diff = P.changes(w);
  assert.ok(diff.hunks.some(h => h.type === "changed" && /nothing/.test(h.a.text) && /\$500/.test(h.b.text)));
  assert.deepEqual(P.record(w, { at: "2025-03-04T00:00:00Z", status: 404 }), { gone: true });
  assert.deepEqual(P.record(w, { at: "2025-03-05T00:00:00Z", status: 410 }), { gone: true, still: true });
  assert.equal(w.gone.status, 404);
  assert.equal(w.versions.length, 2);
  assert.equal(P.record(w, { status: 200, text: "I owe him $500." }).back, true);
  assert.equal(w.gone, null);
  assert.equal(P.record(w, { error: "timeout" }).failed, true);
  assert.equal(w.error, "timeout");
  const page = P.versionPage(w, 1);
  assert.match(page, /Version 2 of 2/);
  assert.match(page, /SHA-256 of the page as sent: b/);
  assert.match(page, /I owe him \$500\./);
});

test("view counters don't make a new version, prices do, and bad character codes don't crash", () => {
  const P = require("../modules/page-watch");
  assert.strictEqual(P.comparable("Post\nViews: 120"), P.comparable("Post\nViews: 121"));
  assert.notStrictEqual(P.comparable("Price $100"), P.comparable("Price $200"));
  assert.strictEqual(P.textOf("a &#99999999; b"), "a � b");
});

test("schedule wording, the due list, and the minute of slack before a check is due", () => {
  assert.deepEqual(P.EVERY.map(P.everyText), ["every hour", "4 times a day", "once a day", "once a week"]);
  assert.equal(P.everyText(12), "every 12 hours");
  const now = new Date("2026-01-01T12:00:00Z");
  const cd = { pageWatches: [
    { id: "a", every: 1, lastChecked: "2026-01-01T11:00:30Z" },
    { id: "b", every: 1, lastChecked: "2026-01-01T11:30:00Z" },
    { id: "c", every: 0, lastChecked: "2026-01-01T00:00:00Z" },
    { id: "d", lastChecked: "" }
  ] };
  assert.deepEqual(P.dueWatches(cd, now).map(w => w.id), ["a", "d"], "within a minute counts");
  assert.equal(P.due({ every: 0, lastChecked: "2026-01-01T00:00:00Z" }, new Date("2026-01-02T00:00:00Z")), true, "a bad interval falls back to daily");
  assert.equal(P.remove(cd, "zzz"), false);
});

test("a page back after being taken down, unchanged, still counts as news", () => {
  const cd = {};
  const { watch: w } = P.add(cd, { url: "https://example.com/q" });
  P.record(w, { status: 200, text: "Hello" });
  assert.equal(w.unseen, false, "the first copy isn't a change");
  P.record(w, { status: 451 });
  w.unseen = false;
  assert.deepEqual(P.record(w, { status: 200, text: "Hello" }), { changed: false, back: true });
  assert.equal(w.unseen, true);
  assert.equal(w.versions.length, 1);
});

test("very long pages are cut, versions keep where they were fetched from, and missing versions say so", () => {
  const cd = {};
  const { watch: w } = P.add(cd, { url: "https://example.com/long" });
  P.record(w, { status: 200, text: "x".repeat(P.MAX_TEXT + 50), title: "t".repeat(400), finalUrl: "https://example.com/long?r=1" });
  assert.equal(w.versions[0].text.length, P.MAX_TEXT);
  assert.equal(w.versions[0].title.length, 300);
  assert.match(P.versionPage(w, 0), /^Web page: https:\/\/example\.com\/long\?r=1/);
  assert.match(P.versionPage(w, 0), /from server IP unknown\nSHA-256 of the page as sent: not recorded/);
  assert.equal(P.versionPage(w, 5), "");
  assert.equal(P.changes(w), null, "one version has nothing to compare");
});

test("comments, hidden blocks and line breaks in the HTML", () => {
  assert.equal(P.textOf("<!-- secret --><noscript>enable js</noscript>a<br>b<template>x</template><li>c</li>&unknown; &#x41;"), "a\nb\nc\n&unknown; A");
  assert.equal(P.textOf(null), "");
  assert.notEqual(P.comparable("Posted 3 minutes ago\nI paid"), P.comparable("Posted 3 minutes ago\nI never paid"));
  assert.equal(P.comparable("Updated 2 hours ago"), P.comparable("Updated 5 hours ago"));
});
