// Channel board (#1305): public posts, a price list and hours, kept apart from the rest of the matter.
const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/channel-board");

test("posts: cleaned, kept with an id, played only inside their dates and on their channels", () => {
  const cd = {};
  assert.strictEqual(B.addPost(cd, {}).error, "Write a title or a line of text.");
  assert.match(B.addPost(cd, { title: "x", from: "2026-07-10", until: "2026-07-01" }).error, /before the first day/);
  const a = B.addPost(cd, { title: "  Eggs are back   Saturday ", kind: "special", until: "2026-07-04", channels: ["stand", "nope"] }).post;
  assert.deepStrictEqual(a, { id: "BP1", kind: "special", title: "Eggs are back Saturday", text: "", image: "", from: "", until: "2026-07-04", channels: ["stand"] });
  const b = B.addPost(cd, { title: "Sweet corn", from: "2026-07-15", kind: "weird" }).post;
  assert.strictEqual(b.kind, "announcement");
  assert.deepStrictEqual(b.channels, ["stand", "waiting"], "public channels by default, not Home");
  const at = d => new Date(`${d}T12:00:00`);
  assert.deepStrictEqual(B.livePosts(cd, { now: at("2026-07-03"), channel: "stand" }).map(p => p.id), ["BP1"]);
  assert.deepStrictEqual(B.livePosts(cd, { now: at("2026-07-05"), channel: "stand" }).map(p => p.id), [], "past its last day");
  assert.deepStrictEqual(B.livePosts(cd, { now: at("2026-07-20") }).map(p => p.id), ["BP2"]);
  assert.deepStrictEqual(B.livePosts(cd, { now: at("2026-07-03"), channel: "waiting" }), []);
  assert.deepStrictEqual(B.comingPosts(cd, { now: at("2026-07-03") }).map(p => p.id), ["BP2"]);
  assert.deepStrictEqual(B.comingPosts(cd, { now: at("2026-01-03") }), [], "more than 60 days off");
  assert.deepStrictEqual(B.expiredPosts(cd, at("2026-07-05")).map(p => p.id), ["BP1"]);
  assert.strictEqual(B.editPost(cd, "BP1", { text: "By the dozen" }).post.text, "By the dozen");
  assert.strictEqual(B.editPost(cd, "BP9", {}).error, "No post BP9.");
  assert.ok(B.removePost(cd, "BP1").ok);
  assert.strictEqual(B.addPost(cd, { title: "Next" }).post.id, "BP3", "an id isn't used twice while a later one is kept");
});

test("pictures: a small data: image is kept, anything else is refused", () => {
  const img = `data:image/jpeg;base64,${"A".repeat(100)}`;
  assert.strictEqual(B.addPost({}, { title: "Goats", image: img }).post.image, img);
  assert.match(B.addPost({}, { title: "Goats", image: "https://example.com/a.jpg" }).error, /picture/);
  assert.match(B.addPost({}, { title: "Goats", image: `data:image/jpeg;base64,${"A".repeat(B.MAX_IMAGE)}` }).error, /too big/);
  assert.match(B.addPost({}, { title: "Goats", image: "data:text/html;base64,AAAA" }).error, /picture/);
});

test("prices: read from what a person types, shown with the unit, sold out with one change", () => {
  assert.strictEqual(B.parsePrice("$4.50"), 450);
  assert.strictEqual(B.parsePrice("4.5"), 450);
  assert.strictEqual(B.parsePrice("1,200"), 120000);
  assert.strictEqual(B.parsePrice("free"), null);
  assert.strictEqual(B.parsePrice("-3"), null);
  assert.strictEqual(B.parsePrice("4.555"), null);
  const cd = {};
  assert.strictEqual(B.addPrice(cd, { item: "", price: "3" }).error, "Name the item.");
  assert.match(B.addPrice(cd, { item: "Eggs", price: "a lot" }).error, /number/);
  const eggs = B.addPrice(cd, { item: "Eggs", price: "5", unit: "dozen" }).price;
  assert.deepStrictEqual(eggs, { id: "BR1", item: "Eggs", price: 500, unit: "dozen", soldOut: false, note: "" });
  assert.strictEqual(B.priceText(eggs), "$5.00 / dozen");
  assert.strictEqual(B.priceText(B.addPrice(cd, { item: "Pumpkin", price: 300, unit: "each" }).price), "$3.00 each");
  // the same item again changes its price instead of listing it twice
  assert.strictEqual(B.addPrice(cd, { item: "eggs", price: "5.50", unit: "dozen" }).changed, true);
  assert.strictEqual(cd.channelBoard.prices.length, 2);
  assert.strictEqual(B.priceText(B.editPrice(cd, "Eggs", { soldOut: true }).price), "Sold out");
  assert.strictEqual(B.editPrice(cd, "BR1", { soldOut: false }).price.price, 550);
  assert.ok(B.removePrice(cd, "BR2").ok);
});

test("hours: open now, until when, or when next; a closure day is closed", () => {
  const cd = {};
  assert.deepStrictEqual(B.openNow(cd), { set: false, open: false, text: "" });
  assert.match(B.setHours(cd, 2, "17:00", "08:00").error, /before opening/);
  assert.match(B.setHours(cd, 9, "08:00", "17:00").error, /day of the week/);
  for (const d of [2, 3, 4, 5, 6]) B.setHours(cd, d, "08:00", "17:30");
  // Tuesday 2026-07-07
  assert.deepStrictEqual(B.openNow(cd, new Date(2026, 6, 7, 10, 0)), { set: true, open: true, text: "Open until 5:30 pm" });
  assert.strictEqual(B.openNow(cd, new Date(2026, 6, 7, 7, 0)).text, "Closed. Opens today at 8 am");
  assert.strictEqual(B.openNow(cd, new Date(2026, 6, 7, 18, 0)).text, "Closed. Opens tomorrow at 8 am");
  // Saturday evening: closed Sunday and Monday
  assert.strictEqual(B.openNow(cd, new Date(2026, 6, 11, 18, 0)).text, "Closed. Opens Tuesday at 8 am");
  B.setClosure(cd, "2026-07-08", "County fair");
  assert.strictEqual(B.openNow(cd, new Date(2026, 6, 8, 10, 0)).text, "Closed. Opens tomorrow at 8 am");
  assert.strictEqual(B.openNow(cd, new Date(2026, 6, 7, 18, 0)).text, "Closed. Opens Thursday at 8 am");
  assert.deepStrictEqual(B.hoursLines(cd).slice(0, 2), ["Monday  Closed", "Tuesday  8 am to 5:30 pm"]);
  B.setHours(cd, 2, "", "");
  assert.strictEqual(B.hoursLines(cd)[1], "Tuesday  Closed");
});

test("reading the board doesn't change the matter, and gives the agent a short text", () => {
  const cd = { timeline: [{ event: "A private fact" }] };
  B.read(cd);
  assert.strictEqual(cd.channelBoard, undefined);
  B.state(cd).name = "Three Pigs Farm";
  B.addPost(cd, { title: "Eggs are back" });
  B.addPrice(cd, { item: "Eggs", price: "5", unit: "dozen" });
  const a = B.forAgent(cd);
  assert.strictEqual(a.name, "Three Pigs Farm");
  assert.deepStrictEqual(a.prices, [{ id: "BR1", item: "Eggs", price: "$5.00 / dozen", note: "" }]);
  assert.ok(!JSON.stringify(a).includes("private fact"));
});

test("looks (#1313): every look's text reads on its background; the owner's colour is used only if it reads too", () => {
  for (const l of B.LOOKS) {
    assert.ok(B.contrast(l.text, l.bg) >= 7, `${l.id} text`);
    assert.ok(B.contrast(l.muted, l.bg) >= 4.5, `${l.id} muted`);
    assert.ok(B.contrast(l.text, l.panel) >= 7, `${l.id} panel`);
    assert.ok(B.contrast(l.accent, l.bg) >= 4.5, `${l.id} accent`);
  }
  const cd = {};
  assert.strictEqual(B.lookOf(cd).id, "newsroom");
  B.state(cd).look = "daylight"; cd.channelBoard.accent = "#B5121B";
  assert.deepStrictEqual([B.lookOf(cd).id, B.lookOf(cd).accent], ["daylight", "#b5121b"]);
  cd.channelBoard.accent = "#fff7c2";
  assert.strictEqual(B.lookOf(cd).accent, "#2f6b3f", "a pale colour on a pale look falls back to the look's own");
  cd.channelBoard.look = "nope"; cd.channelBoard.accent = "red"; cd.channelBoard.logo = "https://example.com/x.png";
  B.state(cd);
  assert.deepStrictEqual([cd.channelBoard.look, cd.channelBoard.accent, cd.channelBoard.logo], [undefined, undefined, undefined]);
  cd.channelBoard.logo = "data:image/png;base64,AAAA";
  assert.strictEqual(B.lookOf(cd).logo, "data:image/png;base64,AAAA");
  assert.strictEqual(require("../modules/public-channels").program("stand", cd).look.id, "newsroom");
});

test("Stand board phone app (#1314): what it may send and the settings it keeps", () => {
  const CA = require("../modules/companion-apps");
  assert.ok(CA.find("stand") && CA.scripts().includes("companion-stand.js"));
  assert.deepStrictEqual(CA.cleanConfig("stand", { name: "Three Pigs Farm", secret: "x", prices: [{ item: "Eggs", price: "$5.00 / dozen", unit: "dozen", soldOut: 1, cents: 500 }, { price: "1" }] }),
    { name: "Three Pigs Farm", prices: [{ item: "Eggs", price: "$5.00 / dozen", unit: "dozen", soldOut: true }] });
  const sold = CA.cleanItem("stand", { kind: "boardprice", title: "Eggs: sold out", meta: { item: "Eggs", soldOut: "1", extra: "no" } }).item;
  assert.deepStrictEqual(sold.meta, { item: "Eggs", soldOut: "1" });
  assert.strictEqual(CA.cleanItem("stand", { kind: "farm", title: "x" }).error, "Stand board can't send that.");
  assert.match(CA.cleanItem("stand", { kind: "boardpost", title: "x", files: [1, 2] }).error, /At most 1/);
  assert.strictEqual(CA.cleanItem("stand", { kind: "boardpost", title: "Strawberries", text: "y".repeat(900) }).item.text.length, 400);
});
