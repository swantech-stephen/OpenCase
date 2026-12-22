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

test("history (#1317): each change is kept with its date and where it came from, and never reaches a screen", () => {
  const P = require("../modules/public-channels");
  const cd = {};
  B.setClock(new Date("2026-07-07T14:00:00Z"));
  try {
    B.addPrice(cd, { item: "Eggs", price: "5", unit: "dozen" });
    B.setClock(new Date("2026-07-08T14:00:00Z"));
    B.addPrice(cd, { item: "eggs", price: "5.50", unit: "dozen" });
    B.editPrice(cd, "Eggs", { soldOut: true });
    B.editPrice(cd, "Eggs", { soldOut: true });              // nothing changed: no line
    B.as("phone", () => B.editPrice(cd, "Eggs", { soldOut: false }));
    const post = B.as("agent", () => B.addPost(cd, { kind: "special", title: "Two dozen for $9", until: "2026-07-10" })).post;
    B.suggest(cd, { kind: "fresh", title: "Strawberries", src: "farm:FL1" });
    B.removePost(cd, post.id);
    B.setHours(cd, 2, "08:00", "17:00");
    B.setHours(cd, 2, "", "");
    B.setClosure(cd, "2026-07-09", "County fair");
    B.removePrice(cd, "BR1");
  } finally { B.setClock(null); }
  const h = B.history(cd).reverse().map(e => [e.label, e.item, e.detail, e.by]);
  assert.deepStrictEqual(h, [
    ["Price", "Eggs", "$5.00 / dozen", "you"],
    ["Price", "Eggs", "$5.50 / dozen (was $5.00 / dozen)", "you"],
    ["Sold out", "Eggs", "", "you"],
    ["Back in", "Eggs", "", "phone"],
    ["Posted", "Two dozen for $9", "Special, until 2026-07-10", "agent"],
    ["Posted", "Strawberries", "Fresh today", "ai"],
    ["Post removed", "Two dozen for $9", "", "you"],
    ["Hours", "Tuesday", "8 am to 5 pm", "you"],
    ["Hours", "Tuesday", "Closed", "you"],
    ["Closed day", "2026-07-09", "County fair", "you"],
    ["Taken off the list", "Eggs", "$5.50 / dozen", "you"]
  ]);
  assert.strictEqual(B.history(cd)[10].at, "2026-07-07T14:00:00.000Z");
  assert.strictEqual(B.history(cd, { item: "eggs" }).length, 5);
  const csv = B.historyCsv(cd).split("\r\n");
  assert.strictEqual(csv[0], "When,What,Item,Detail,How");
  assert.strictEqual(csv[2], '"2026-07-08T14:00:00.000Z","Price","Eggs","$5.50 / dozen (was $5.00 / dozen)","On the computer"');
  assert.strictEqual(csv.length, 12);
  // never on a screen
  assert.deepStrictEqual(Object.keys(P.boardOnly(cd).channelBoard).filter(k => ["log", "suggestions", "dismissed"].includes(k)), []);
  assert.ok(!JSON.stringify(P.program("stand", cd)).includes("was $5.00"));
  // capped
  for (let i = 0; i < B.MAX_LOG + 50; i++) B.editPrice(cd, "x", {}), B.setHours(cd, 1, "08:00", "17:00");
  assert.strictEqual(cd.channelBoard.log.length, B.MAX_LOG);
});

test("applyPhone: what the Stand board app sends lands on the board, marked as from the phone", () => {
  const cd = {};
  assert.deepStrictEqual(B.applyPhone(cd, { kind: "boardprice", meta: { item: "Eggs", price: "5", unit: "dozen" } }), { done: "Eggs: $5.00 / dozen" });
  assert.deepStrictEqual(B.applyPhone(cd, { kind: "boardprice", meta: { item: "eggs", soldOut: "1" } }), { done: "Eggs: sold out" });
  assert.match(B.applyPhone(cd, { kind: "boardprice", meta: { item: "Milk", soldOut: "1" } }).error, /No item Milk/);
  assert.deepStrictEqual(B.applyPhone(cd, { kind: "boardpost", title: "Strawberries", text: "Picked today", meta: { postKind: "fresh" } }, "javascript:alert(1)"), { done: 'Posted "Strawberries"' });
  assert.strictEqual(cd.channelBoard.posts[0].image || "", "");
  assert.strictEqual(cd.channelBoard.posts[0].kind, "fresh");
  assert.match(B.applyPhone(cd, { kind: "note" }).error, /can't send that/);
  assert.ok(B.history(cd).every(e => e.by === "phone"));
});

test("the Scan card (#1323): only a web address with its code is kept, and it plays on the stand and the waiting room", () => {
  const P = require("../modules/public-channels");
  const n = 21, qr = `${n}:${"10".repeat(220)}1`;
  const cd = {};
  B.addPrice(cd, { item: "Eggs", price: "5" });
  assert.match(B.setLink(cd, { url: "javascript:alert(1)", qr }).error, /web address/);
  assert.match(B.setLink(cd, { url: "ftp://example.com/x", qr }).error, /web address/);
  assert.match(B.setLink(cd, { url: "example.com/pay", qr: "21:0101" }).error, /couldn't be made/);
  assert.match(B.setLink(cd, { url: "example.com/pay", qr: `21:${"2".repeat(441)}` }).error, /couldn't be made/);
  assert.strictEqual(cd.channelBoard.link, undefined);
  assert.strictEqual(B.linkUrl(" example.com/pay "), "https://example.com/pay");
  assert.deepStrictEqual(B.setLink(cd, { url: "example.com/pay?to=farm", label: "  Scan to pay ", qr }).link, { url: "https://example.com/pay?to=farm", label: "Scan to pay", qr });
  assert.strictEqual(B.setLink(cd, { url: "http://example.com", qr }).link.label, "Scan me");
  assert.deepStrictEqual(B.forAgent(cd).scan_card, { url: "http://example.com", label: "Scan me" });
  B.setLink(cd, { url: "https://www.example.com/pay?to=farm", label: "Scan to pay", qr });
  for (const g of ["stand", "waiting"]) {
    const seg = P.program(g, cd).segments.find(s => s.id === "scan");
    const { heading, lines, qr: code } = seg.cards[0];
    assert.deepStrictEqual({ heading, lines, code }, { heading: "Scan to pay", lines: ["example.com"], code: qr }, g);
  }
  assert.ok(!P.program("home", cd).segments.some(s => s.id === "scan"));
  // a link that was tampered with in the saved case is dropped when the board is read
  assert.strictEqual(B.read({ channelBoard: { link: { url: "javascript:alert(1)", label: "x", qr } } }).link, undefined);
  assert.strictEqual(B.read({ channelBoard: { link: { url: "https://example.com", qr: "<svg>" } } }).link, undefined);
  assert.deepStrictEqual(B.setLink(cd, { url: " " }), { ok: true, removed: true });
  assert.ok(!P.program("stand", cd).segments.some(s => s.id === "scan"));
  assert.deepStrictEqual(B.history(cd).slice(0, 2).map(e => [e.label, e.detail]), [["Scan card", "Taken off"], ["Scan card", "https://www.example.com/pay?to=farm"]]);
});
