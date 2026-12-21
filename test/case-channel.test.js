// Case channel (#1250): the program is made from the case only, plays in a daily order, and hides names in private room.
const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/case-channel");
const D = require("../modules/demo-cases");
const pigs = () => JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));
const NOW = new Date("2026-05-01T12:00:00");

test("segments come from the case, with sources pulled out of the fact text", () => {
  const p = C.program(pigs(), { now: NOW });
  const ids = p.segments.map(s => s.id);
  for (const id of ["story", "spotlight", "numbers", "claims", "open"]) assert.ok(ids.includes(id), id);
  const story = p.segments.find(s => s.id === "story");
  assert.ok(story.cards.every(c => !/#\[/.test(c.lines.join(" "))), "no raw source tags on screen");
  assert.ok(story.cards.some(c => /Exhibit \d/.test(c.source)));
  const nums = p.segments.find(s => s.id === "numbers").cards[0].big;
  assert.ok(nums.some(b => b.label === "Exhibits" && b.value === "4"));
  for (const s of p.segments) for (const c of s.cards) { assert.ok(c.say && c.seconds >= 5 && c.seconds <= 30); }
  assert.match(p.title, /Porcino.*v\. Ulric Wolfe/);
});

test("same seed, same order; another day, maybe another; coming up always first", () => {
  const cd = pigs();
  cd.timeline.push({ date: "2026-05-04", event: "Hearing on the motion", status: "" });
  const a = C.program(cd, { now: NOW }), b = C.program(cd, { now: NOW });
  assert.deepStrictEqual(a.segments.map(s => s.id), b.segments.map(s => s.id));
  assert.equal(a.seed, "2026-05-01");
  const orders = new Set();
  for (let d = 1; d <= 12; d++) orders.add(C.program(cd, { now: new Date(`2026-06-${String(d).padStart(2, "0")}T12:00:00`) }).segments.map(s => s.id).join());
  assert.ok(orders.size > 1, "the order changes from day to day");
});

test("On this day: facts from today's month and day", () => {
  const p = C.program(pigs(), { now: new Date("2027-04-06T12:00:00") });
  const story = p.segments.find(s => s.id === "story");
  assert.equal(story.title, "On this day");
  assert.ok(story.cards.every(c => /Apr 6/.test(c.heading)));
});

test("include picks segments; an empty case plays nothing", () => {
  const p = C.program(pigs(), { now: NOW, include: ["claims"] });
  assert.deepStrictEqual(p.segments.map(s => s.id), ["claims"]);
  assert.equal(C.program({}, { now: NOW }).segments.length, 0);
  assert.equal(C.program(null, { now: NOW }).segments.length, 0);
});

test("private room: party names become Plaintiff and Defendant, no pictures, private exhibits skipped", () => {
  const cd = pigs();
  cd.exhibits[0].pages[0].imageBase64 = "data:image/jpeg;base64,AAAA";
  cd.exhibits[0].pages[0].sourceFile = "photo.jpg";
  const open = C.program(cd, { now: NOW });
  assert.ok(open.segments.some(s => s.id === "photos"));
  const p = C.program(cd, { now: NOW, privacy: true });
  const all = JSON.stringify(p);
  assert.ok(!/Wolfe|Porcino|Penelope/.test(all), "no names");
  assert.ok(/Defendant/.test(all));
  assert.ok(!p.segments.some(s => s.id === "photos"));
  assert.ok(!/data:image/.test(all));
  assert.equal(p.title, "This case");
  assert.ok(C.isPrivate({ tags: ["Privileged"] }) && C.isPrivate({ sealed: true }) && !C.isPrivate({ tags: ["Receipt"] }));
});

test("AI lead-ins are kept only when they stick to the segment's facts", () => {
  const seg = C.program(pigs(), { now: NOW, include: ["claims"] }).segments[0];
  assert.match(C.leadFallback(seg), /^The claims: \d claims\.$/);
  assert.equal(C.checkLead("Here are the claims about the straw house and the $412 loss.", seg), "Here are the claims about the straw house and the $412 loss.");
  assert.equal(C.checkLead("The defendant owes $9,000 for the house.", seg), "", "a number that isn't there");
  assert.equal(C.checkLead("Here the claims involve Judge Thompson and the house.", seg), "", "a name that isn't there");
  assert.equal(C.checkLead("x".repeat(400), seg), "");
  const m = C.leadPrompt(seg);
  assert.equal(m.length, 2);
  assert.match(m[1].content, /Trespass/);
});

test("playlist: a title card then each card, per segment", () => {
  const p = C.program(pigs(), { now: NOW, include: ["claims", "open"] });
  const l = C.playlist(p);
  assert.equal(l.length, p.segments.reduce((n, s) => n + s.cards.length + 1, 0));
  assert.equal(l[0].card, null);
  assert.equal(l[0].say, p.segments[0].lead);
  assert.deepStrictEqual(C.playlist(null), []);
});

test("everyday records roll on the channel and can be added to the case", () => {
  const cd = pigs();
  cd.testify = [{ id: "N1", text: "Saw the wolf at the fence again #wolf", createdAt: "2026-04-30T10:00:00.000Z", files: [] },
    { id: "N2", text: "old", createdAt: "2026-01-01T00:00:00.000Z", archived: true, files: [] }];
  cd.journal = [{ id: "J1", at: "2026-04-29T08:00", text: "Fence post knocked down", where: "north pasture", who: ["Pip"] }];
  cd.farm = { fields: [{ id: "F1", name: "North 40" }], fieldLog: [{ id: "L1", fieldId: "F1", date: "2026-04-20", what: "planted", crop: "corn" }], animals: [], treatments: [] };
  cd.payments = { lines: [{ id: "P1", date: "2026-04-02", description: "Fence wire", amount: 4210 }] };
  const p = C.program(cd, { now: NOW });
  const seg = id => p.segments.find(s => s.id === id);
  assert.equal(seg("notes").cards.length, 1, "archived notes stay off");
  assert.deepStrictEqual(seg("notes").cards[0].send, { to: "testify", id: "N1", done: false });
  assert.match(seg("notes").cards[0].lines.join(" "), /#wolf/);
  assert.equal(seg("journal").cards[0].send.to, "journal");
  const farm = seg("farm").cards[0];
  assert.match(farm.heading, /2026-04-20, North 40/);
  assert.equal(farm.send.key, "farm:L1");
  assert.match(farm.send.event, /^Farm log: planted, corn on North 40/);
  const pay = seg("records").cards.find(c => c.send);
  assert.match(pay.send.event, /Fence wire, \$42\.10/);
  // once in the chronology, the card says so
  cd.timeline.push({ date: "2026-04-20", event: "x", channelRef: "farm:L1" });
  cd.timeline.push({ date: "2026-04-29", event: "y", journal: "J1" });
  const q = C.program(cd, { now: NOW });
  assert.equal(q.segments.find(s => s.id === "farm").cards[0].send.done, true);
  assert.equal(q.segments.find(s => s.id === "journal").cards[0].send.done, true);
  // private room keeps the words off the screen's add request
  const r = C.program(cd, { now: NOW, privacy: true });
  assert.equal(r.segments.find(s => s.id === "farm").cards[0].send.event, undefined);
});
