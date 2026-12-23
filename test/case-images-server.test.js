// The cloud copy's page images, kept apart from the case (#1340): the store and its routes, on an in-memory database
const test = require("node:test");
const assert = require("node:assert/strict");
const sqlite3 = require("sqlite3");
const express = require("express");
const CaseImages = require("../modules/case-images-server");
const CaseImageStore = require("../modules/case-image-store");
const CaseHash = require("../modules/case-hash");

const image = (seed, n = 3000) => "data:image/jpeg;base64," + String(seed).repeat(Math.ceil(n / String(seed).length)).slice(0, n);
const refOf = data => CaseImageStore.REF_PREFIX + CaseHash.contentId(data);

async function setup({ maxMb = 50, graceHours = 0, sealed = false } = {}) {
  const db = new sqlite3.Database(":memory:");
  // Statements run in order: the tables the module makes when it is mounted are there before the first request (#1408)
  db.serialize();
  const dbRun = (sql, p) => new Promise((res, rej) => db.run(sql, p, e => (e ? rej(e) : res())));
  const dbGet = (sql, p) => new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r))));
  const dbAll = (sql, p) => new Promise((res, rej) => db.all(sql, p, (e, r) => (e ? rej(e) : res(r || []))));
  await dbRun("CREATE TABLE cases (user_id INTEGER PRIMARY KEY, case_data TEXT)", []);
  await dbRun("CREATE TABLE case_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, case_data TEXT)", []);
  const store = CaseImages.create({ db, dbRun, dbGet, dbAll, maxMb, graceHours,
    seal: (owner, text) => (sealed ? `enc1:${owner}:${Buffer.from(text).toString("base64")}` : text),
    open: (owner, text) => (String(text).startsWith("enc1:") ? Buffer.from(text.split(":")[2], "base64").toString() : text) });
  await new Promise(r => db.run("SELECT 1", r));
  return { db, dbRun, dbGet, dbAll, store };
}

test("images are kept once, named for their contents, and found again", async () => {
  const { store, dbAll } = await setup();
  const a = image("a"), b = image("b"), c = image("c");
  assert.deepEqual(await store.missing(7, [refOf(a), refOf(b), refOf(a), "not-a-ref", 12]), [refOf(a), refOf(b)]);
  assert.deepEqual(await store.put(7, { [refOf(a)]: a, [refOf(b)]: b }), { saved: 2, refused: [], full: false });
  // Again: nothing new is written
  assert.deepEqual(await store.put(7, { [refOf(a)]: a }), { saved: 0, refused: [], full: false });
  assert.equal((await dbAll("SELECT ref FROM case_images", [])).length, 2);
  assert.deepEqual(await store.missing(7, [refOf(a), refOf(b), refOf(c)]), [refOf(c)]);
  // Another case doesn't see them
  assert.deepEqual(await store.missing(8, [refOf(a)]), [refOf(a)]);
  assert.deepEqual((await store.get(8, [refOf(a)])).images, {});
  const got = await store.get(7, [refOf(b), refOf(c), refOf(a)]);
  assert.deepEqual(got, { images: { [refOf(b)]: b, [refOf(a)]: a }, more: [] });
  assert.equal(await store.total(7), a.length + b.length);
});

test("an image under another image's name, or that isn't an image, is refused", async () => {
  const { store } = await setup();
  const a = image("a"), b = image("b");
  const out = await store.put(7, { [refOf(a)]: b, [refOf(b)]: "not a data url", "opencase-image:../../etc": a, plain: a, [refOf(a) + "x"]: a });
  assert.equal(out.saved, 0);
  assert.equal(out.refused.length, 5);
  assert.deepEqual(await store.missing(7, [refOf(a), refOf(b)]), [refOf(a), refOf(b)]);
  assert.deepEqual(await store.put(7, null), { saved: 0, refused: [], full: false });
});

test("a case's images stop at the limit", async () => {
  const { store } = await setup({ maxMb: 1 });
  const big = n => image(`i${n}`, 400 * 1024);
  const out = await store.put(7, { [refOf(big(1))]: big(1), [refOf(big(2))]: big(2), [refOf(big(3))]: big(3) });
  assert.equal(out.full, true);
  assert.equal(out.saved, 2);
  // The other case has its own room
  assert.equal((await store.put(8, { [refOf(big(3))]: big(3) })).saved, 1);
});

test("an answer holds about 24 MB of images and says which are still to come", async () => {
  const { store } = await setup({ maxMb: 200 });
  const images = Array.from({ length: 5 }, (_, i) => image(`p${i}`, 9 * 1024 * 1024));
  for (const d of images) assert.equal((await store.put(7, { [refOf(d)]: d })).saved, 1);
  const refs = images.map(refOf);
  const first = await store.get(7, refs);
  assert.deepEqual(Object.keys(first.images), refs.slice(0, 2));
  assert.deepEqual(first.more, refs.slice(2));
  const second = await store.get(7, first.more);
  assert.deepEqual(Object.keys(second.images), refs.slice(2, 4));
  assert.deepEqual((await store.get(7, second.more)).more, []);
});

test("join puts a saved case's images back; drop takes the references out", async () => {
  const { store } = await setup();
  const a = image("a"), b = image("b");
  await store.put(7, { [refOf(a)]: a });
  const saved = () => ({ documents: [{ id: "Exhibit 1", pages: [{ imageBase64: refOf(a), rawText: "one" }, { imageBase64: refOf(b), rawText: "two" }, { imageBase64: "data:image/png;base64,tiny", rawText: "three" }] }] });
  assert.deepEqual(store.refsOf(saved()), [refOf(a), refOf(b)]);
  const joined = await store.join(7, saved());
  // The image the server lacks is left out; the page keeps its text
  assert.deepEqual(joined.documents[0].pages, [{ imageBase64: a, rawText: "one" }, { rawText: "two" }, { imageBase64: "data:image/png;base64,tiny", rawText: "three" }]);
  assert.deepEqual(store.drop(saved()).documents[0].pages, [{ rawText: "one" }, { rawText: "two" }, { imageBase64: "data:image/png;base64,tiny", rawText: "three" }]);
  // A case saved with its images inside is left as it is
  const old = { documents: [{ pages: [{ imageBase64: a }] }] };
  assert.deepEqual(await store.join(7, JSON.parse(JSON.stringify(old))), old);
});

test("images no kept copy refers to are deleted; ones a copy or an earlier copy uses stay", async () => {
  const { store, dbRun, dbAll } = await setup({ graceHours: 0 });
  const [a, b, c, d] = ["a", "b", "c", "d"].map(s => image(s));
  await store.put(7, { [refOf(a)]: a, [refOf(b)]: b, [refOf(c)]: c, [refOf(d)]: d });
  await store.put(8, { [refOf(d)]: d });
  await dbRun("INSERT INTO cases (user_id, case_data, image_refs) VALUES (7, 'x', ?)", [JSON.stringify([refOf(a)])]);
  await dbRun("INSERT INTO case_versions (user_id, case_data, image_refs) VALUES (7, 'x', ?)", [JSON.stringify([refOf(a), refOf(b)])]);
  await dbRun("INSERT INTO case_versions (user_id, case_data, image_refs) VALUES (7, 'old way', NULL)", []);
  assert.equal(await store.collect(7), 2);
  assert.deepEqual((await dbAll("SELECT owner_id, ref FROM case_images ORDER BY owner_id, ref", [])).map(r => `${r.owner_id} ${r.ref}`),
    [`7 ${refOf(a)}`, `7 ${refOf(b)}`, `8 ${refOf(d)}`].sort());
  // The earlier copy goes: its image goes with it
  await dbRun("DELETE FROM case_versions WHERE user_id = 7", []);
  assert.equal(await store.collect(7), 1);
  assert.deepEqual(await store.missing(7, [refOf(a), refOf(b)]), [refOf(b)]);
  // A list that can't be read deletes nothing
  await dbRun("UPDATE cases SET image_refs = 'not json' WHERE user_id = 7", []);
  assert.equal(await store.collect(7), 0);
  assert.deepEqual(await store.missing(7, [refOf(a)]), []);
  await store.remove(7);
  assert.deepEqual(await store.missing(7, [refOf(a)]), [refOf(a)]);
});

test("an image newer than the grace period stays though nothing refers to it yet", async () => {
  const { store, dbRun } = await setup({ graceHours: 24 });
  const a = image("a"), b = image("b");
  await store.put(7, { [refOf(a)]: a, [refOf(b)]: b });
  await dbRun("UPDATE case_images SET created_at = datetime('now', '-2 days') WHERE ref = ?", [refOf(b)]);
  assert.equal(await store.collect(7), 1);
  assert.deepEqual(await store.missing(7, [refOf(a), refOf(b)]), [refOf(b)]);
});

test("images are sealed at rest as cases are, and read back as they were", async () => {
  const { store, dbGet } = await setup({ sealed: true });
  const a = image("a");
  await store.put(7, { [refOf(a)]: a });
  assert.match((await dbGet("SELECT data FROM case_images", [])).data, /^enc1:7:/);
  assert.equal((await store.get(7, [refOf(a)])).images[refOf(a)], a);
  assert.equal((await store.join(7, { pages: [{ imageBase64: refOf(a) }] })).pages[0].imageBase64, a);
});

test("the routes: members may read, only those who can save may add, a share link reads its own case", async () => {
  const { store } = await setup({ maxMb: 1 });
  const app = express();
  let role = "editor";
  CaseImages.mount(app, { store, maxMb: 1, requireAuth: (req, res, next) => next(), caseTarget: (req, res, next) => { req.caseOwnerId = 7; req.caseRole = role; next(); },
    canSave: r => r !== "viewer", sharedOwner: async token => (token === "a".repeat(32) ? 7 : null) });
  const server = await new Promise(r => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const post = async (path, body) => { const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return [res.status, await res.json()]; };
  try {
    const a = image("a"), b = image("b", 900 * 1024), c = image("c", 300 * 1024);
    assert.deepEqual(await post("/api/case/images/missing", { refs: [refOf(a)] }), [200, { missing: [refOf(a)] }]);
    role = "viewer";
    assert.equal((await post("/api/case/images", { images: { [refOf(a)]: a } }))[0], 403);
    role = "editor";
    assert.deepEqual(await post("/api/case/images", { images: { [refOf(a)]: a } }), [200, { saved: 1, refused: [], full: false }]);
    role = "viewer";
    assert.deepEqual(await post("/api/case/images/get", { refs: [refOf(a)] }), [200, { images: { [refOf(a)]: a }, more: [] }]);
    assert.deepEqual(await post(`/api/shared/${"a".repeat(32)}/images`, { refs: [refOf(a)] }), [200, { images: { [refOf(a)]: a }, more: [] }]);
    assert.equal((await post(`/api/shared/${"b".repeat(32)}/images`, { refs: [refOf(a)] }))[0], 404);
    // Over the case's limit: said plainly, with the limit
    role = "editor";
    const full = await post("/api/case/images", { images: { [refOf(b)]: b, [refOf(c)]: c } });
    assert.equal(full[0], 413);
    assert.match(full[1].error, /reached the 1 MB the server keeps for one case/);
    assert.equal(full[1].limitMb, 1);
    // Odd bodies don't break it
    assert.deepEqual(await post("/api/case/images/missing", {}), [200, { missing: [] }]);
    assert.deepEqual(await post("/api/case/images/get", { refs: "x" }), [200, { images: {}, more: [] }]);
  } finally { server.close(); }
});
