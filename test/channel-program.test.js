// Run with: npm test
// The channel program (#1304): any module can make one from a plain list of segments, and the players walk it.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/channel-program");
const CaseChannel = require("../modules/case-channel");
const PublicChannels = require("../modules/public-channels");
const { DEMO_CASES } = require("../modules/demo-cases");

const now = new Date(2026, 4, 4, 10, 30);

test("a program is made from a plain list of segments", () => {
  const prog = P.make({
    title: "  Grange   hall  ", note: "kept as given",
    segments: [
      { id: "tonight", title: "Tonight", lead: "What's on tonight.", cards: [{ heading: "Potluck", lines: ["6 pm", "Bring a dish"] }, { heading: "Meeting", lines: "7 pm" }] },
      { id: "empty", title: "Nothing here", cards: [] },
      { title: "No id", cards: [{ heading: "x" }] },
      { id: "tonight", title: "A second one with the same id", cards: [{ heading: "y" }] },
      null,
      { id: "minutes", cards: [{ heading: "Minutes", say: "Read by the secretary.", seconds: 12 }, "not a card"] }
    ],
    ticker: ["Dues are due in June", "", null]
  }, { now });

  assert.equal(prog.seed, "2026-05-04");
  assert.equal(prog.made, now.toISOString());
  assert.equal(prog.title, "Grange hall");
  assert.equal(prog.lang, "en");
  assert.equal(prog.note, "kept as given");
  assert.deepEqual(prog.segments.map(s => s.id), ["tonight", "minutes"]);
  assert.deepEqual(prog.ticker, ["Dues are due in June"]);

  const [tonight, minutes] = prog.segments;
  assert.equal(tonight.lead, "What's on tonight.");
  assert.equal(tonight.cards[0].say, "Potluck. 6 pm. Bring a dish");
  assert.deepEqual(tonight.cards[1].lines, ["7 pm"]);
  assert.equal(tonight.cards[0].seconds, 10);                 // 9, and a second for what's read
  // No title: the id stands in. No lead: an empty one. A card's own words and time are kept.
  assert.equal(minutes.title, "minutes");
  assert.equal(minutes.lead, "");
  assert.equal(minutes.cards.length, 1);
  assert.deepEqual([minutes.cards[0].say, minutes.cards[0].seconds, minutes.cards[0].lines], ["Read by the secretary.", 12, []]);
  assert.deepEqual(P.check(prog), []);
});

test("the maker decides what's read, the lead-ins and the time on screen", () => {
  const prog = P.make({ title: "Shop", segments: [{ id: "prices", title: "Prices", cards: [{ heading: "Board", lines: [], rows: 6 }, { heading: "Sign", lines: ["Open"] }] }] }, {
    now, seed: "spring", lang: "es", cardSeconds: 12,
    say: (seg, c) => `${seg.title}: ${c.heading}`, lead: seg => `Now, ${seg.title.toLowerCase()}.`, extra: c => c.rows || 0, timing: { perSecond: 60, max: 16 }
  });
  assert.equal(prog.seed, "spring");
  assert.equal(prog.lang, "es");
  assert.equal(prog.segments[0].lead, "Now, prices.");
  assert.equal(prog.segments[0].cards[0].say, "Prices: Board");
  assert.deepEqual(prog.segments[0].cards.map(c => c.seconds), [16, 12]);    // 12 + 6 rows, held to the most; then 12
  // Nothing to make a program from is an empty program, not an error
  assert.deepEqual(P.make(null, { now }).segments, []);
  assert.deepEqual(P.make({ segments: "no" }, { now }).segments, []);
  assert.equal(P.secondsOf({ say: "x".repeat(4000) }), 30);
  assert.equal(P.secondsOf({ say: "" }, { base: 1 }), 5);
});

test("check says what a player couldn't play", () => {
  assert.deepEqual(P.check(null), ["It isn't a program."]);
  assert.deepEqual(P.check({}), ["It has no list of segments."]);
  const bad = P.check({ ticker: "no", segments: [
    { id: "a", title: "A", lead: "", cards: [{ lines: [], say: "", seconds: 5 }] },
    { id: "a", title: "", cards: [] },
    { title: "B", lead: "", cards: [{ heading: "x" }, null] }
  ] });
  assert.deepEqual(bad, [
    'Segment "a" is there twice.', 'Segment "a" has no title.', 'Segment "a" has no lead-in (an empty one is fine).', 'Segment "a" has no cards.',
    "Segment 3 has no id.", "Segment 3, card 1 has no list of lines.", "Segment 3, card 1 has nothing to read aloud (an empty text is fine).", "Segment 3, card 1 has no time on screen.", "Segment 3, card 2 isn't a card.",
    "The ticker isn't a list."
  ]);
});

test("the players walk any program the same way: the lineup, a title card per segment, then its cards", () => {
  const prog = P.make({ title: "Hall", segments: [
    { id: "one", title: "One", lead: "First.", cards: [{ heading: "a", seconds: 6 }, { heading: "b", seconds: 8 }] },
    { id: "two", title: "Two", cards: [{ heading: "c", seconds: 5 }] }
  ] }, { now });
  const list = P.playlist(prog);
  assert.deepEqual(list.map(i => [i.segIndex, i.cardIndex, i.seconds]), [[-1, -1, 7], [0, -1, 4], [0, 0, 6], [0, 1, 8], [1, -1, 4], [1, 0, 5]]);
  assert.equal(list[0].say, "On the channel: One, Two.");
  assert.equal(list[1].say, "First.");
  assert.deepEqual(P.guide(prog), [{ id: "one", title: "One", starts: 7, seconds: 18 }, { id: "two", title: "Two", starts: 25, seconds: 9 }]);
  // One segment: no lineup card
  assert.equal(P.playlist(P.make({ segments: [prog.segments[1]] }, { now })).length, 2);
  assert.deepEqual(P.playlist(null), []);
  const plan = P.recordPlan(list, { cardSeconds: 6, titleSeconds: 3, guideSeconds: 5, maxSeconds: 20 });
  assert.deepEqual(plan.frames.map(f => [f.seconds, f.at]), [[5, 0], [3, 5], [6, 8], [6, 14]]);
  assert.equal(plan.seconds, 20);
  assert.deepEqual(P.wrapLines("one two three four", 9, t => t.length, 2), ["one two", "three…"]);
});

test("the case channel and the public channels make programs of this shape, and pass the player's functions on", () => {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  const mine = CaseChannel.program(data, { now });
  assert.ok(mine.segments.length > 2);
  assert.deepEqual(P.check(mine), []);
  assert.equal(CaseChannel.playlist, P.playlist);
  assert.equal(CaseChannel.guide, P.guide);
  assert.equal(CaseChannel.recordPlan, P.recordPlan);
  assert.equal(CaseChannel.wrapLines, P.wrapLines);
  data.channelBoard = { name: "Three Pigs Farm Stand", prices: [{ item: "Eggs", price: "$5", unit: "dozen" }], posts: [{ id: "p1", kind: "fresh", text: "Sweet corn, picked this morning", channels: ["stand"] }], hours: {} };
  for (const g of PublicChannels.GENRES) {
    const prog = PublicChannels.program(g.id, data, { now });
    assert.deepEqual(P.check(prog), [], g.id);
    assert.equal(prog.genre, g.id);
  }
});
