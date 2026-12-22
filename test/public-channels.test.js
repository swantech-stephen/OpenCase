// Public channels (#1306): the farm stand's program is built from the channel board alone.
const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/public-channels");
const B = require("../modules/channel-board");
const C = require("../modules/case-channel");
const D = require("../modules/demo-cases");

const stand = () => {
  const cd = JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));
  cd.journal = [{ id: "j1", at: "2026-07-06", text: "SECRET journal line about the wolf" }];
  cd.testify = [{ id: "T1", text: "SECRET note", createdAt: "2026-07-06T10:00:00" }];
  cd.payments = { lines: [{ id: "p1", date: "2026-07-01", description: "SECRET payment", amount: 12345, kind: "payment" }] };
  cd.clerkCalendarEvents = [{ date: "2026-07-09", title: "SECRET hearing" }];
  B.state(cd).name = "Three Pigs Farm"; cd.channelBoard.tagline = "Brick-built since 1998";
  B.addPost(cd, { kind: "fresh", title: "Strawberries", text: "Picked this morning", image: `data:image/jpeg;base64,${"A".repeat(40)}` });
  B.addPost(cd, { kind: "special", title: "Two dozen eggs for $9", until: "2026-07-10" });
  B.addPost(cd, { kind: "announcement", title: "Old news", until: "2026-07-01" });
  B.addPost(cd, { kind: "announcement", title: "Sweet corn", text: "First ears of the year", from: "2026-07-15" });
  B.addPost(cd, { kind: "story", title: "Meet Pip", text: "He built the brick house" });
  B.addPost(cd, { kind: "tip", title: "For the waiting room only", channels: ["waiting"] });
  B.addPrice(cd, { item: "Eggs", price: "5", unit: "dozen" });
  B.addPrice(cd, { item: "Honey", price: "9.50", unit: "jar", soldOut: true });
  for (const d of [2, 3, 4, 5, 6]) B.setHours(cd, d, "08:00", "17:00");
  B.setClosure(cd, "2026-07-08", "County fair");
  return cd;
};
const NOW = new Date(2026, 6, 7, 10, 0);   // a Tuesday

test("the stand's program: welcome with open or closed, fresh, prices, specials, coming soon, about us, hours", () => {
  const p = P.program("stand", stand(), { now: NOW });
  assert.strictEqual(p.public, true);
  assert.strictEqual(p.title, "Three Pigs Farm");
  assert.deepStrictEqual(p.segments.map(s => s.id), ["welcome", "fresh", "prices", "specials", "coming", "story", "hours"]);
  const seg = id => p.segments.find(s => s.id === id);
  assert.deepStrictEqual(seg("welcome").cards[0].lines, ["Brick-built since 1998", "Open until 5 pm"]);
  assert.strictEqual(seg("welcome").cards[0].status, "open");
  assert.ok(seg("fresh").cards[0].image.startsWith("data:image/jpeg"));
  assert.deepStrictEqual(seg("prices").cards[0].prices, [{ item: "Eggs", price: "$5.00 / dozen", soldOut: false, note: "" }, { item: "Honey", price: "Sold out", soldOut: true, note: "" }]);
  assert.deepStrictEqual(seg("specials").cards.map(c => c.heading), ["Two dozen eggs for $9"], "a post past its last day doesn't play; another channel's post doesn't either");
  assert.deepStrictEqual(seg("coming").cards[0].lines, ["Wednesday, July 15", "First ears of the year"]);
  assert.strictEqual(seg("hours").cards[0].today, "Tuesday");
  assert.deepStrictEqual(seg("hours").cards[0].hours[1], { day: "Tuesday", time: "8 am to 5 pm" });
  assert.deepStrictEqual(p.ticker, ["Open until 5 pm", "Two dozen eggs for $9", "Sold out: Honey", "Closed tomorrow, Wednesday, July 8: County fair"]);
  for (const s of p.segments) for (const c of s.cards) assert.ok(c.say && c.seconds >= 5 && c.seconds <= 40, s.id);
  assert.match(seg("prices").cards[0].say, /Eggs, \$5\.00 a dozen\. Honey, sold out\./);
  // the player's own helpers take it as they take the case's program
  assert.ok(C.playlist(p).length > p.segments.length);
  assert.ok(C.guide(p).length);
});

test("the wall: nothing from the rest of the matter reaches a public program", () => {
  const cd = stand();
  const text = JSON.stringify(P.program("stand", cd, { now: NOW }));
  for (const word of ["SECRET", "Wolfe", "Porcino", "wolf", "Exhibit", "12345", "123.45"]) assert.ok(!text.includes(word), word);
  assert.deepStrictEqual(Object.keys(P.boardOnly(cd)), ["channelBoard"]);
  // a matter with no board plays nothing, whatever else it holds
  const bare = JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));
  assert.deepStrictEqual(P.program("stand", bare, { now: NOW }).segments, []);
  assert.strictEqual(P.program("stand", bare, { now: NOW }).title, "Welcome");
  assert.strictEqual(P.program("nope", cd), null);
  // building it doesn't change the matter
  const before = JSON.stringify(cd);
  P.program("stand", cd, { now: NOW });
  assert.strictEqual(JSON.stringify(cd), before);
});

test("closed: the welcome card says when it opens; a long price list is split over cards", () => {
  const cd = stand();
  const p = P.program("stand", cd, { now: new Date(2026, 6, 8, 10, 0) });
  assert.deepStrictEqual(p.segments[0].cards[0].lines, ["Brick-built since 1998", "Closed. Opens tomorrow at 8 am", "Closed today: County fair"]);
  assert.strictEqual(p.segments[0].cards[0].status, "closed");
  for (let i = 0; i < 12; i++) B.addPrice(cd, { item: `Item ${i}`, price: "1" });
  const prices = P.program("stand", cd, { now: NOW }).segments.find(s => s.id === "prices");
  assert.deepStrictEqual(prices.cards.map(c => c.prices.length), [8, 6]);
});

test("Waiting room (#1307): the board arranged for people sitting a while, from the board alone", () => {
  const cd = stand();
  B.addPost(cd, { kind: "announcement", title: "Closed Friday", channels: ["waiting"] });
  const p = P.program("waiting", cd, { now: NOW });
  assert.strictEqual(p.public, true);
  assert.ok(!p.household);
  assert.deepStrictEqual(p.segments.map(s => s.id), ["welcome", "specials", "prices", "tips", "story", "coming", "hours"]);
  assert.deepStrictEqual(p.segments[0].cards[0].lines, ["Brick-built since 1998", "We'll be right with you.", "Open until 5 pm"]);
  assert.strictEqual(p.segments[0].cards[0].heading, "Welcome to Three Pigs Farm");
  assert.strictEqual(p.segments[2].cards[0].heading, "Services and prices");
  assert.deepStrictEqual(p.segments[3].cards.map(c => c.heading), ["For the waiting room only"]);
  assert.ok(!JSON.stringify(P.program("stand", cd, { now: NOW })).includes("Closed Friday"), "a post for the waiting room alone stays off the stand");
  for (const word of ["SECRET", "Wolfe", "Porcino", "12345"]) assert.ok(!JSON.stringify(p).includes(word), word);
});

test("Home (#1307): the household's screen reads the board and each open renewal's name and date, nothing else", () => {
  const cd = stand();
  cd.renewals = [
    { id: "R1", title: "Truck insurance", due: "2026-07-09", number: "POLICY-SECRET-77", notes: "SECRET note", who: "SECRET Mutual" },
    { id: "R2", title: "Food handler permit", due: "2026-07-07" },
    { id: "R3", title: "Barn lease", due: "2026-12-01" },
    { id: "R4", title: "Old thing", due: "2026-07-01", done: true },
    { id: "R5", title: "Dog license", due: "2026-07-02" }
  ];
  B.addPost(cd, { kind: "tip", title: "Take out the bins", channels: ["home"] });
  const p = P.program("home", cd, { now: NOW });
  assert.strictEqual(p.household, true);
  assert.deepStrictEqual(p.segments.map(s => s.id), ["welcome", "specials", "due"]);
  assert.strictEqual(p.segments[0].cards[0].heading, "Tuesday, July 7");
  assert.strictEqual(p.segments[0].cards[0].clock, true);
  assert.deepStrictEqual(p.segments[1].cards.map(c => c.heading), ["Take out the bins"]);
  assert.deepStrictEqual(p.segments[2].cards.map(c => [c.heading, ...c.lines]), [
    ["Dog license", "Was due Thursday, July 2"],
    ["Food handler permit", "Due today"],
    ["Truck insurance", "Due Thursday, July 9", "In 2 days"]
  ]);
  assert.deepStrictEqual(p.ticker, ["Dog license: Thursday, July 2", "Food handler permit: today", "Truck insurance: Thursday, July 9"]);
  for (const word of ["SECRET", "POLICY", "Wolfe", "Porcino", "Barn lease", "Old thing"]) assert.ok(!JSON.stringify(p).includes(word), word);
  assert.deepStrictEqual(Object.keys(P.homeOnly(cd)), ["channelBoard", "due"]);
  // a public genre never gets the renewals, whatever it's handed
  assert.ok(!JSON.stringify(P.program("stand", cd, { now: NOW })).includes("Truck insurance"));
  assert.ok(!JSON.stringify(P.program("waiting", cd, { now: NOW })).includes("Truck insurance"));
});
