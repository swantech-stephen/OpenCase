// Channel board, filled by the AI (#1309): which pictures may be looked at, what the model's answer is allowed to do,
// drafts from the farm log, and that a suggestion isn't on a public screen until it's used (or the switch is on).
const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/channel-board-ai");
const B = require("../modules/channel-board");
const P = require("../modules/public-channels");

const img = "data:image/jpeg;base64,AAAA";
const matter = () => ({
  timeline: [{ date: "2026-07-01", event: "SECRET fact" }],
  exhibits: [
    { id: "Exhibit 1", uid: "u1", userDescription: "The lower pasture", pages: [{ sourceFile: "IMG_1001.jpg", imageBase64: img }] },
    { id: "Exhibit 2", uid: "u2", pages: [{ sourceFile: "contract.pdf", imageBase64: img }, { sourceFile: "scan_page 2.jpg", imageBase64: img }] },
    { id: "Exhibit 3", uid: "u3", tags: ["Privileged"], pages: [{ sourceFile: "IMG_1003.jpg", imageBase64: img }] },
    { id: "Exhibit 4", uid: "u4", sealed: true, pages: [{ sourceFile: "IMG_1004.jpg", imageBase64: img }] },
    { id: "Exhibit 5", uid: "u5", pages: [{ sourceFile: "IMG_1005.png", imageBase64: "BBBB" }, { sourceFile: "IMG_1006.jpg" }] }
  ],
  farm: { fieldLog: [
    { id: "FL1", date: "2026-07-07", what: "Harvested", crop: "strawberries" },
    { id: "FL2", date: "2026-07-07", what: "Picked", crop: "Strawberries" },
    { id: "FL3", date: "2026-07-07", what: "Sprayed", crop: "corn", product: "SECRET product" },
    { id: "FL4", date: "2026-07-06", what: "Harvested", crop: "beans" },
    { id: "FL5", date: "2026-07-07", what: "Dug", product: "new potatoes" }
  ] }
});
const NOW = new Date(2026, 6, 7, 10);

test("pictures that may be looked at: photo files only, nothing private, sealed or without a picture", () => {
  const c = A.photoCandidates(matter());
  assert.deepStrictEqual(c.map(x => x.src), ["photo:u5:0", "photo:u2:1", "photo:u1:0"]);
  assert.strictEqual(c[0].image, "data:image/jpeg;base64,BBBB");
  assert.strictEqual(c[2].caption, "The lower pasture");
  assert.strictEqual(A.photoCandidates(matter(), { max: 1 }).length, 1);
});

test("the model's answer: used only when it says suitable, shows a place or a thing, and the file isn't a paper", () => {
  const [png, scan, pasture] = A.photoCandidates(matter());
  assert.deepStrictEqual(A.photoVerdict({ shows: "animals", suitable: true, caption: "Three pigs by the fence" }, png), { use: true, caption: "Three pigs by the fence" });
  assert.strictEqual(A.photoVerdict({ shows: "document", suitable: true, caption: "A letter" }, png).use, false);
  assert.strictEqual(A.photoVerdict({ shows: "people", suitable: true, caption: "A man" }, png).use, false);
  assert.strictEqual(A.photoVerdict({ shows: "field", suitable: "yes" }, png).use, false);
  assert.strictEqual(A.photoVerdict({ shows: "field", suitable: true, caption: "A field" }, scan).use, false, "a scan by its name, whatever the model says");
  assert.strictEqual(A.photoVerdict(null, png).use, false);
  // the owner's own note wins over the model's caption; a rambling caption is dropped
  assert.strictEqual(A.photoVerdict({ shows: "field", suitable: true, caption: "Grass" }, pasture).caption, "The lower pasture");
  assert.strictEqual(A.photoVerdict({ shows: "field", suitable: true, caption: "one two three four five six seven eight nine ten eleven twelve thirteen" }, png).caption, "");
  // no model: the file name decides
  assert.deepStrictEqual(A.photoFallback(pasture), { use: true, caption: "The lower pasture" });
  assert.strictEqual(A.photoFallback(scan).use, false);
  // the prompt carries the picture and no other record
  const m = JSON.stringify(A.photoMessages(pasture));
  assert.ok(m.includes("IMG_1001.jpg") && m.includes("image_url") && !m.includes("SECRET"));
});

test("Fresh today drafts: today's harvest lines, one per crop, playing today only on the stand", () => {
  const d = A.freshDrafts(matter(), NOW);
  assert.deepStrictEqual(d, [
    { kind: "fresh", title: "Strawberries", text: "Picked today", from: "2026-07-07", until: "2026-07-07", channels: ["stand"], src: "farm:FL1" },
    { kind: "fresh", title: "New potatoes", text: "Picked today", from: "2026-07-07", until: "2026-07-07", channels: ["stand"], src: "farm:FL5" }
  ]);
  assert.ok(!JSON.stringify(d).includes("SECRET"));
});

test("the switch: on (the default) puts picks on the screen; off holds them as suggestions until used", () => {
  const cd = matter();
  const [png] = A.photoCandidates(cd);
  // on by default
  assert.strictEqual(B.state(cd).auto, true);
  const r = B.suggest(cd, A.photoPost(png, { use: true, caption: "Three pigs by the fence" }, img));
  assert.ok(r.played && r.post.by === "ai" && r.post.kind === "background");
  assert.strictEqual(B.suggest(cd, A.photoPost(png, { use: true, caption: "x" }, img)).skipped, true, "not twice");
  assert.ok(!A.photoCandidates(cd).some(c => c.src === png.src));
  let prog = P.program("stand", cd, { now: NOW });
  assert.deepStrictEqual(prog.backdrops, [img]);
  assert.strictEqual(prog.segments.find(s => s.id === "story").cards[0].heading, "Three pigs by the fence");
  // a picture with no caption is a background only
  B.suggest(cd, { kind: "background", image: img, src: "photo:u9:0" });
  prog = P.program("stand", cd, { now: NOW });
  assert.strictEqual(prog.backdrops.length, 2);
  assert.strictEqual(prog.segments.find(s => s.id === "story").cards.length, 1);
  // removing an AI pick means it isn't picked again
  B.removePost(cd, r.post.id);
  assert.strictEqual(B.suggest(cd, A.photoPost(png, { use: true, caption: "x" }, img)).skipped, true);

  // off: nothing plays until Use
  const held = matter();
  B.state(held).auto = false;
  for (const d of A.freshDrafts(held, NOW)) assert.ok(B.suggest(held, d).suggestion);
  assert.strictEqual(held.channelBoard.posts.length, 0);
  assert.deepStrictEqual(P.program("stand", held, { now: NOW }).segments, []);
  assert.deepStrictEqual(A.freshDrafts(held, NOW), [], "already suggested");
  const used = B.useSuggestion(held, "BS1").post;
  assert.strictEqual(used.title, "Strawberries");
  assert.deepStrictEqual(P.program("stand", held, { now: NOW }).segments.map(s => s.id), ["fresh"]);
  B.dismissSuggestion(held, "BS2");
  assert.deepStrictEqual(held.channelBoard.dismissed, ["farm:FL5"]);
  assert.deepStrictEqual(A.freshDrafts(held, NOW), []);
  // the day after, the Fresh today post has stopped playing
  assert.deepStrictEqual(P.program("stand", held, { now: new Date(2026, 6, 8, 10) }).segments, []);
});
