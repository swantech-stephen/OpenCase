// The case channel on a TV (#1253): the TV link's routes (channel-feed.js) on an in-memory database with a stand-in
// sign-in, and what the TV is sent.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const express = require("express");
const sqlite3 = require("sqlite3");
const ChannelFeed = require("../modules/channel-feed");

const CASE = {
  caseInfo: { plaintiff: "Penelope Porcino", defendant: "Ulric Wolfe", caseNumber: "26-CV-9" },
  timeline: [{ date: "2026-04-01", event: "Ulric Wolfe knocked the fence down", status: "Pending" }],
  clerkCalendarEvents: [{ id: "H1", date: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), title: "Motion hearing", type: "Hearing" }],
  testify: [{ id: "N1", text: "Saw Ulric Wolfe at the fence again", createdAt: "2026-04-30T10:00:00.000Z", files: [] }]
};

async function server() {
  const db = new sqlite3.Database(":memory:");
  // Statements run in order: the tables the module makes when it is mounted are there before the first request (#1408)
  db.serialize();
  const dbRun = (sql, p) => new Promise((res, rej) => db.run(sql, p, e => (e ? rej(e) : res())));
  const dbGet = (sql, p) => new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r))));
  const app = express();
  let allowed = true, caseData = CASE;
  const requireAuth = (req, res, next) => { req.user = { id: 7 }; next(); };
  const caseTarget = (req, res, next) => { req.caseOwnerId = 7; next(); };
  ChannelFeed.mount(app, { db, dbRun, dbGet, requireAuth, caseTarget, json: express.json(), root: path.join(__dirname, ".."),
    loadCase: async () => caseData, canRead: async () => allowed, feedBase: () => ({ base: "http://192.168.1.5:3000", reachable: true }) });
  await new Promise(r => db.run("SELECT 1", r));
  const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, close: () => { srv.close(); db.close(); }, deny: () => { allowed = false; }, setCase: c => { caseData = c; } };
}
const post = (body, method = "POST") => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("options are cleaned: private room on unless turned off, known segments only, seconds kept in range", () => {
  assert.deepStrictEqual(ChannelFeed.cleanOptions(null), { privacy: true, include: null, cardSeconds: 9, lang: "en", schedule: false, corner: true, reviewDay: 0 });
  assert.deepStrictEqual(ChannelFeed.cleanOptions({ privacy: false, include: ["notes", "nope", "notes"], cardSeconds: 500 }), { privacy: false, include: ["notes"], cardSeconds: 60, lang: "en", schedule: false, corner: true, reviewDay: 0 });
  assert.equal(ChannelFeed.cleanOptions({ lang: "es" }).lang, "es");
  assert.equal(ChannelFeed.cleanOptions({ lang: "xx" }).lang, "en");
  assert.strictEqual(ChannelFeed.cleanOptions({ include: [] }).include, null);
});

test("what a TV plays has no Add to the case, and hides names in the private room", () => {
  const p = ChannelFeed.tvProgram(CASE, {}, new Date("2026-05-01T12:00:00Z"));
  assert.ok(p.tv && p.segments.length > 0);
  const cards = p.segments.flatMap(s => s.cards);
  assert.ok(cards.every(c => !("send" in c)), "no send on a TV");
  const all = JSON.stringify(p);
  assert.ok(!/Ulric|Wolfe|Penelope|Porcino/.test(all), "names hidden");
  const open = ChannelFeed.tvProgram(CASE, { privacy: false }, new Date("2026-05-01T12:00:00Z"));
  assert.match(JSON.stringify(open), /Wolfe/);
  assert.ok(open.segments.flatMap(s => s.cards).every(c => !("send" in c)));
});

test("make a link, the TV plays the saved case, choices change in place, a new link ends the old, off ends it", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    assert.deepStrictEqual((await j("/api/channel/tv")).body, { on: false });
    const made = (await j("/api/channel/tv", post({ options: { privacy: true, include: ["story", "notes"] } }))).body;
    assert.strictEqual(made.on, true);
    assert.match(made.url, /^http:\/\/192\.168\.1\.5:3000\/tv\/[0-9a-f]{40}$/);
    assert.deepStrictEqual(made.options.include, ["story", "notes"]);
    const token = made.url.split("/tv/")[1];

    const page = await fetch(`${s.base}/tv/${token}`);
    assert.strictEqual(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes(`src="/tv/${token}/f/channel-screen.js"`) && html.includes(`href="/tv/${token}/f/channel.css"`), "its files come from under the link");
    assert.ok(!/(src|href)="\/(modules|styles)\//.test(html));
    for (const f of ["channel-screen.js", "case-channel.js", "channel.css", "variables.css"]) assert.strictEqual((await fetch(`${s.base}/tv/${token}/f/${f}`)).status, 200, f);
    assert.strictEqual((await fetch(`${s.base}/tv/${token}/f/server.js`)).status, 404, "only the page's own files");
    assert.strictEqual((await fetch(`${s.base}/tv/${"0".repeat(40)}/f/channel.css`)).status, 404, "not without a live link");
    const prog = (await j(`/api/tv/${token}`)).body;
    assert.deepStrictEqual(prog.segments.map(x => x.id).sort(), ["notes", "story"]);
    assert.ok(!/Wolfe/.test(JSON.stringify(prog)));
    assert.ok((await j("/api/channel/tv")).body.lastUsed, "last played is kept");

    // New choices keep the address
    const changed = (await j("/api/channel/tv", post({ options: { privacy: false } }, "PUT"))).body;
    assert.strictEqual(changed.url, made.url);
    assert.match(JSON.stringify((await j(`/api/tv/${token}`)).body), /Wolfe/);

    // The TV picks up what's saved now
    s.setCase({ ...CASE, testify: [...CASE.testify, { id: "N2", text: "Second note about the gate", createdAt: "2026-05-01T09:00:00.000Z", files: [] }] });
    assert.match(JSON.stringify((await j(`/api/tv/${token}`)).body), /Second note about the gate/);

    const again = (await j("/api/channel/tv", post({}))).body;
    assert.notStrictEqual(again.url, made.url);
    assert.strictEqual((await fetch(`${s.base}/tv/${token}`)).status, 404, "a new link ends the old");
    assert.strictEqual((await j(`/api/tv/${token}`)).status, 404);

    const token2 = again.url.split("/tv/")[1];
    s.deny();
    assert.strictEqual((await j(`/api/tv/${token2}`)).status, 404, "no access, no channel");
    assert.deepStrictEqual((await j("/api/channel/tv", { method: "DELETE" })).body, { on: false });
    assert.strictEqual((await fetch(`${s.base}/tv/nothex`)).status, 404);
    assert.strictEqual((await j("/api/channel/tv", post({}, "PUT"))).status, 404, "nothing to change once off");
  } finally { s.close(); }
});

test("the phone remote (#1263): commands wait for the TV in order, a TV that just started gets none, what's on screen is kept short", () => {
  const T = "a".repeat(40);
  assert.deepStrictEqual(ChannelFeed.remoteSince(T, -1), { seq: 0, cmds: [] });
  assert.strictEqual(ChannelFeed.remotePush(T, "rm -rf"), 0, "only the remote's buttons");
  assert.ok(ChannelFeed.remotePush(`${T}m`, "mark") > 0, "Mark is one of them (#1287)");
  ChannelFeed.remotePush(T, "next"); ChannelFeed.remotePush(T, "toggle");
  assert.deepStrictEqual(ChannelFeed.remoteSince(T, 0), { seq: 2, cmds: ["next", "toggle"] });
  assert.deepStrictEqual(ChannelFeed.remoteSince(T, 1).cmds, ["toggle"]);
  assert.deepStrictEqual(ChannelFeed.remoteSince(T, -1), { seq: 2, cmds: [] }, "a TV that just started doesn't replay old presses");
  assert.deepStrictEqual(ChannelFeed.remoteSince(T, 0, Date.now() + 120000).cmds, [], "old presses expire");
  const html = ChannelFeed.remotePage(T);
  assert.ok(html.includes(`src="/tv/${T}/f/channel-remote.js"`) && !/(src|href)="\/(modules|styles)\//.test(html));
});

test("remote routes: the page and the queue live under the link, and end with it", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const made = (await j("/api/channel/tv", post({}))).body;
    const token = made.url.split("/tv/")[1];
    assert.strictEqual(made.remoteUrl, `${made.url}/remote`);
    assert.strictEqual((await fetch(`${s.base}/tv/${token}/remote`)).status, 200);
    assert.strictEqual((await fetch(`${s.base}/tv/${token}/f/channel-remote.js`)).status, 200);
    const seq0 = (await j(`/api/tv/${token}/remote?after=-1`)).body.seq;
    assert.strictEqual((await j(`/api/tv/${token}/remote`, post({ cmd: "next" }))).status, 200);
    assert.strictEqual((await j(`/api/tv/${token}/remote`, post({ cmd: "eject" }))).status, 400);
    assert.deepStrictEqual((await j(`/api/tv/${token}/remote?after=${seq0}`)).body.cmds, ["next"]);
    await j(`/api/tv/${token}/now`, post({ seg: "Notes", heading: "x".repeat(500), source: "Testify N1", paused: true }));
    const now = (await j(`/api/tv/${token}/now`)).body.now;
    assert.strictEqual(now.heading.length, 160);
    assert.strictEqual(now.paused, true);
    await j("/api/channel/tv", { method: "DELETE" });
    assert.strictEqual((await fetch(`${s.base}/tv/${token}/remote`)).status, 404);
    assert.strictEqual((await j(`/api/tv/${token}/remote`, post({ cmd: "next" }))).status, 404);
  } finally { s.close(); }
});

test("Today in the case on a TV (#1271): the day's first look is kept per link, and a new day starts over", () => {
  const F = require("../modules/channel-feed");
  const cd = { timeline: [{ date: "2026-04-20", event: "First fact." }] };
  const a = F.dayStartFor("t1", cd, new Date(2026, 3, 20, 8));
  cd.timeline.push({ date: "2026-04-20", event: "Second fact." });
  assert.deepEqual(F.dayStartFor("t1", cd, new Date(2026, 3, 20, 19)), a);
  const prog = F.tvProgram(cd, {}, new Date(2026, 3, 20, 19), a);
  const today = prog.segments.find(s => s.id === "today");
  assert.ok(today && today.cards.some(c => c.heading === "New fact: 2026-04-20"));
  assert.ok(today.cards.every(c => !c.open && !c.send));
  assert.notDeepEqual(F.dayStartFor("t1", cd, new Date(2026, 3, 21, 8)), a);
});

const SECOND = {
  caseInfo: { plaintiff: "Harriet Hollis", defendant: "Acme Grain Co.", caseNumber: "26-CV-44" },
  timeline: [{ date: "2026-03-02", event: "Acme Grain Co. kept the deposit", status: "Admitted" }],
  clerkCalendarEvents: [{ id: "D1", date: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10), title: "Answer due", type: "Deadline" }]
};

test("All my matters (#1273): the combined program has each case's title card, private by default, with each next date in the crawl", () => {
  const F = require("../modules/channel-feed");
  const cases = [{ id: 7, name: "Porcino v. Wolfe", caseData: CASE }, { id: 9, name: "Hollis v. Acme", caseData: SECOND }, { id: 11, name: "Old one", archived: true, caseData: CASE }];
  const prog = F.mattersProgram(cases, {});
  assert.strictEqual(prog.all, true);
  assert.strictEqual(prog.matters, 2);
  const titles = prog.segments.filter(s => s.id === "matter");
  assert.deepStrictEqual(titles.map(s => s.cards[0].heading), ["Matter 1 (1 of 2)", "Matter 2 (2 of 2)"]);
  const text = JSON.stringify(prog);
  for (const n of ["Porcino", "Wolfe", "Hollis", "Acme"]) assert.ok(!text.includes(n), `${n} shows in private room`);
  assert.ok(prog.ticker.some(t => /^Matter 1: Motion hearing/.test(t)));
  assert.ok(prog.ticker.some(t => /^Matter 2: Answer due/.test(t)));
  assert.ok(prog.segments.every(s => s.cards.every(c => !c.send && !c.open)));
  assert.strictEqual(new Set(prog.segments.map(s => s.key)).size, prog.segments.length);
  const named = F.mattersProgram(cases, { privacy: false, skip: [7] });
  assert.deepStrictEqual(named.segments.filter(s => s.id === "matter").map(s => s.cards[0].heading), ["Hollis v. Acme"]);
  assert.deepStrictEqual(F.cleanMatterOptions({ skip: [9, "9", -1, "x"] }).skip, [9]);
});

test("All my matters routes: one link per person rotates every case they own, and ends when turned off", async () => {
  const db = new sqlite3.Database(":memory:");
  // Statements run in order: the tables the module makes when it is mounted are there before the first request (#1408)
  db.serialize();
  const dbRun = (sql, p) => new Promise((res, rej) => db.run(sql, p, e => (e ? rej(e) : res())));
  const dbGet = (sql, p) => new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r))));
  const app = express();
  const store = { 7: CASE, 9: SECOND };
  ChannelFeed.mount(app, { db, dbRun, dbGet, json: express.json(), root: path.join(__dirname, ".."),
    requireAuth: (req, res, next) => { req.user = { id: 7 }; next(); }, caseTarget: (req, res, next) => { req.caseOwnerId = 7; next(); },
    loadCase: async k => store[k], canRead: async () => true, feedBase: () => ({ base: "http://192.168.1.5:3000", reachable: true }),
    ownCases: async () => [{ id: 7, name: "Porcino v. Wolfe", archived: false }, { id: 9, name: "Hollis v. Acme", archived: false }] });
  await new Promise(r => db.run("SELECT 1", r));
  const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const j = async (u, init) => { const r = await fetch(base + u, init); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  try {
    const off = (await j("/api/channel/matters")).body;
    assert.strictEqual(off.on, false);
    assert.strictEqual(off.cases.length, 2);
    const made = (await j("/api/channel/matters", post({ options: { privacy: false } }))).body;
    assert.ok(made.on && /\/tv\/[0-9a-f]{40}$/.test(made.url));
    const token = made.url.split("/tv/")[1];
    assert.strictEqual((await fetch(`${base}/tv/${token}`)).status, 200);
    let prog = (await j(`/api/tv/${token}`)).body;
    assert.deepStrictEqual(prog.segments.filter(s => s.id === "matter").map(s => s.title), ["Porcino v. Wolfe", "Hollis v. Acme"]);
    await j("/api/channel/matters", post({ options: { privacy: false, skip: [7] } }, "PUT"));
    prog = (await j(`/api/tv/${token}`)).body;
    assert.deepStrictEqual(prog.segments.filter(s => s.id === "matter").map(s => s.title), ["Hollis v. Acme"]);
    await j("/api/channel/matters", { method: "DELETE" });
    assert.strictEqual((await j(`/api/tv/${token}`)).status, 404);
  } finally { srv.close(); db.close(); }
});

test("The TV link plays Years ago today", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const p = ChannelFeed.tvProgram({ caseName: "X", journal: [{ id: "j1", at: "2024-12-21", text: "Gate left open" }] }, { privacy: false }, now);
  const seg = p.segments.find(s => s.id === "yearsago");
  assert.ok(seg && seg.cards[0].heading.startsWith("2 years ago"));
});

test("The TV link follows the time-of-day schedule when it's on (#1286)", () => {
  assert.strictEqual(ChannelFeed.cleanOptions({ schedule: true }).schedule, true);
  assert.strictEqual(ChannelFeed.cleanOptions({ schedule: "yes" }).schedule, false);
  const cd = { caseName: "X", journal: [{ id: "j1", at: "2026-12-20", text: "Gate left open" }] };
  const p = ChannelFeed.tvProgram(cd, { privacy: false, schedule: true, include: ["journal"] }, new Date(2026, 11, 21, 20, 0, 0));
  assert.strictEqual(p.block.id, "evening");
});

test("Marks from the TV (#1287): a card on the channel is held for the workspace; one that isn't is refused", async () => {
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const made = (await j("/api/channel/tv", post({ options: { privacy: false, include: ["notes"] } }))).body;
    const token = made.url.split("/tv/")[1];
    const prog = (await j(`/api/tv/${token}`)).body;
    const seg = prog.segments.find(x => x.id === "notes");
    const card = seg.cards[0];
    assert.strictEqual(card.open, undefined, "the TV doesn't get what opens a card");
    const ok = await j(`/api/tv/${token}/mark`, post({ seg: "notes", heading: card.heading, source: card.source, line: card.lines[0] }));
    assert.deepStrictEqual(ok, { status: 200, body: { ok: true } });
    const nope = await j(`/api/tv/${token}/mark`, post({ seg: "notes", heading: "Not a card", source: "" }));
    assert.strictEqual(nope.status, 404);
    assert.strictEqual((await j(`/api/tv/${"0".repeat(40)}/mark`, post({ seg: "notes" }))).status, 404);
    const took = (await j("/api/channel/marks/take", post({}))).body;
    assert.strictEqual(took.marks.length, 1);
    assert.strictEqual(took.marks[0].from, "tv");
    assert.strictEqual(took.marks[0].heading, card.heading);
    assert.deepStrictEqual(took.marks[0].open, { to: "testify" }, "the mark knows where its record is");
    assert.deepStrictEqual((await j("/api/channel/marks/take", post({}))).body.marks, [], "taken once");
  } finally { s.close(); }
});

test("Notes from the remote (#1301): kept with the card the TV shows, capped, then taken once into the workspace", async () => {
  const at = Date.parse("2026-12-21T10:00:00Z");
  const card = { seg: "Notes", heading: "Gate open", source: "Testify T1", at: at - 60000 };
  assert.strictEqual(ChannelFeed.noteOf({ text: "   " }, card, at), null);
  const n = ChannelFeed.noteOf({ text: "Ask the neighbor\r\nabout the gate" }, card, at);
  assert.deepStrictEqual(n, { at: "2026-12-21T10:00:00.000Z", text: "Ask the neighbor\nabout the gate", card: { seg: "Notes", heading: "Gate open", source: "Testify T1" } });
  assert.strictEqual(ChannelFeed.noteOf({ text: "x".repeat(5000) }, card, at).text.length, ChannelFeed.NOTE_MAX);
  assert.strictEqual(ChannelFeed.noteOf({ text: "late" }, { ...card, at: at - 10 * 60000 }, at).card, null, "an old screen isn't the card");
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const reply = await j("/api/channel/tv", post({ options: { privacy: false, include: ["notes"] } }));
    assert.strictEqual(reply.status, 200, JSON.stringify(reply.body));
    const made = reply.body;
    const token = made.url.split("/tv/")[1];
    assert.match(await (await fetch(`${s.base}/tv/${token}/remote`)).text(), /id="chrWrite"/);
    await j(`/api/tv/${token}/now`, post({ seg: "Notes", heading: "Gate was open", source: "Testify T1" }));
    assert.strictEqual((await j(`/api/tv/${token}/note`, post({ text: "" }))).status, 400);
    const ok = await j(`/api/tv/${token}/note`, post({ text: "Ask the neighbor" }));
    assert.deepStrictEqual(ok, { status: 200, body: { ok: true, about: "Gate was open" } });
    assert.strictEqual((await j(`/api/tv/${"0".repeat(40)}/note`, post({ text: "x" }))).status, 404);
    const took = (await j("/api/channel/notes/take", post({}))).body.notes;
    assert.strictEqual(took.length, 1);
    assert.strictEqual(took[0].text, "Ask the neighbor");
    assert.strictEqual(took[0].card.heading, "Gate was open");
    assert.deepStrictEqual((await j("/api/channel/notes/take", post({}))).body.notes, [], "taken once");
  } finally { s.close(); }
});

test("A public channel's link (#1306) plays the channel board only; marks and notes are refused on it", async () => {
  const Board = require("../modules/channel-board");
  const s = await server();
  try {
    const j = (u, o) => fetch(s.base + u, o).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
    const cd = JSON.parse(JSON.stringify(CASE));
    cd.journal = [{ id: "j1", at: "2026-07-06", text: "SECRET journal line" }];
    Board.state(cd).name = "Three Pigs Farm";
    Board.addPost(cd, { kind: "special", title: "Two dozen eggs for $9" });
    Board.addPrice(cd, { item: "Eggs", price: "5", unit: "dozen" });
    s.setCase(cd);
    assert.strictEqual((await j("/api/channel/public/nope")).status, 404);
    assert.deepStrictEqual((await j("/api/channel/public/stand")).body, { on: false });
    const made = (await j("/api/channel/public/stand", post({}))).body;
    assert.ok(made.on && /\/tv\/[0-9a-f]{40}$/.test(made.url));
    const token = made.url.split("/tv/")[1];
    // the case's own TV link is another link, and stays as it was
    const tv = (await j("/api/channel/tv", post({ options: { privacy: false } }))).body;
    assert.notStrictEqual(tv.url, made.url);
    assert.strictEqual((await fetch(`${s.base}/tv/${token}`)).status, 200);
    const prog = (await j(`/api/tv/${token}`)).body;
    assert.strictEqual(prog.public, true);
    assert.strictEqual(prog.title, "Three Pigs Farm");
    assert.deepStrictEqual(prog.segments.map(x => x.id), ["welcome", "prices", "specials"]);
    const text = JSON.stringify(prog);
    for (const word of ["SECRET", "Wolfe", "Porcino", "Exhibit"]) assert.ok(!text.includes(word), word);
    assert.strictEqual((await j(`/api/tv/${token}/mark`, post({ seg: "prices", heading: "Prices" }))).status, 400);
    assert.strictEqual((await j(`/api/tv/${token}/note`, post({ text: "hello" }))).status, 400);
    const remote = await (await fetch(`${s.base}/tv/${token}/remote`)).text();
    assert.ok(!/chrWrite|chrMark/.test(remote) && /data-cmd="next"/.test(remote), "the remote only moves the channel");
    // a new link ends the old one; off ends it
    const again = (await j("/api/channel/public/stand", post({}))).body;
    assert.strictEqual((await j(`/api/tv/${token}`)).status, 404);
    await j("/api/channel/public/stand", { method: "DELETE" });
    assert.strictEqual((await j(`/api/tv/${again.url.split("/tv/")[1]}`)).status, 404);
    assert.strictEqual((await j(`/api/tv/${tv.url.split("/tv/")[1]}`)).status, 200, "the case's link still plays");
  } finally { s.close(); }
});
