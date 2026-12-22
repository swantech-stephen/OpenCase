const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../modules/case-history");

const rec = n => ({ n });
const save = (h, n, at) => H.observe(h, rec(n), `h${n}`, at);

test("the first save is the baseline; later changes record the version before them", () => {
  const h = H.create();
  assert.equal(save(h, 0, 0), null);
  assert.equal(save(h, 0, 100), null, "unchanged");
  H.label(h, "deleting Exhibit 2");
  const e = save(h, 1, 1000);
  assert.deepEqual([e.label, e.hash, e.record], ["deleting Exhibit 2", "h0", rec(0)]);
});

test("ordinary edits a few seconds apart are one entry, keeping the oldest version", () => {
  const h = H.create();
  save(h, 0, 0);
  save(h, 1, 1000);
  save(h, 2, 3000);
  save(h, 3, 7000);
  assert.equal(h.entries.length, 1);
  assert.equal(h.entries[0].hash, "h0");
  save(h, 4, 20000);
  assert.deepEqual(h.entries.map(e => e.hash), ["h0", "h3"]);
});

test("an agent run is one entry with the version from before the run", () => {
  const h = H.create();
  save(h, 0, 0);
  H.startHold(h, "the agent's changes");
  H.label(h, "ignored during the run");
  save(h, 1, 1000);
  save(h, 2, 2000);
  assert.equal(h.entries.length, 0);
  H.endHold(h);
  save(h, 3, 3000);
  assert.deepEqual(h.entries.map(e => [e.label, e.hash]), [["the agent's changes", "h0"]]);
});

test("Undo goes back one entry at a time; restores are recorded but skipped by Undo", () => {
  const h = H.create();
  save(h, 0, 0);
  H.label(h, "a"); save(h, 1, 10000);
  H.label(h, "b"); save(h, 2, 20000);
  // Undo -> entry 1 (h1)
  let i = H.undoTarget(h);
  assert.equal(h.entries[i].hash, "h1");
  H.beginRestore(h, i, "undo");
  save(h, 1, 21000); // the restored version is saved
  assert.equal(h.entries.at(-1).kind, "undo");
  assert.equal(h.entries.at(-1).hash, "h2", "the version undone is kept");
  // Undo again -> entry 0 (h0)
  i = H.undoTarget(h);
  assert.equal(h.entries[i].hash, "h0");
  H.beginRestore(h, i, "undo");
  save(h, 0, 22000);
  assert.equal(H.undoTarget(h), -1);
  // A new change ends the undo run
  H.label(h, "c"); save(h, 5, 30000);
  assert.equal(h.entries[H.undoTarget(h)].hash, "h0");
});

test("keeps the newest 20 entries, and lists the image references they use", () => {
  const h = H.create();
  save(h, 0, 0);
  for (let n = 1; n <= 25; n++) { H.label(h, `step ${n}`); save(h, n, n * 10000); }
  assert.equal(h.entries.length, H.LIMIT);
  assert.equal(h.entries[0].label, "step 6");
  const refs = H.refs(h, r => [`img-${r.n % 3}`]);
  assert.deepEqual([...refs].sort(), ["img-0", "img-1", "img-2"]);
  assert.deepEqual(Object.keys(H.toStored(h)[0]).sort(), ["at", "hash", "kind", "label", "lastChangeAt", "record"]);
});

test("the list is stored without the records, which keep their own keys, sizes and image references", () => {
  const h = H.create();
  save(h, 0, 0);
  for (let n = 1; n <= 6; n++) { H.label(h, `step ${n}`); save(h, n, n * 10000); }
  // What the browser does when it stores an entry: a key, its image references and its size, and the record let go
  h.entries.forEach((e, i) => { e.key = `k${i}`; e.refs = [`img-${i}`]; e.bytes = 100; delete e.record; });
  assert.deepEqual(Object.keys(H.toIndex(h)[0]).sort(), ["at", "bytes", "hash", "key", "kind", "label", "lastChangeAt", "refs"]);
  assert.ok(!JSON.stringify(H.toIndex(h)).includes("record"));
  // The references come from the entry, with the record gone; the version as last saved is still read
  assert.deepEqual([...H.refs(h, r => [`now-${r.n}`])].sort(), ["img-0", "img-1", "img-2", "img-3", "img-4", "img-5", "now-6"]);

  // Loaded back: entries with a key and no record are kept; ones with neither are not
  const again = H.create([...H.toIndex(h), { at: 1, hash: "x" }, null]);
  assert.equal(again.entries.length, 6);
  assert.equal(H.undoTarget(again), 5);

  // Within a size: the oldest go first, the newest three always stay, and Undo's place moves with them
  again.cursor = 4;
  const dropped = H.trim(again, 350);
  assert.deepEqual(dropped.map(e => e.key), ["k0", "k1", "k2"]);
  assert.deepEqual(again.entries.map(e => e.key), ["k3", "k4", "k5"]);
  assert.equal(again.cursor, 1);
  assert.deepEqual(H.trim(again, 0), []);
  assert.deepEqual(H.trim(H.create(), 0), []);
});
