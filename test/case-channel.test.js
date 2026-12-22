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
  assert.equal(l.length, 1 + p.segments.reduce((n, s) => n + s.cards.length + 1, 0), "the guide, then a title card and the cards per segment");
  assert.ok(l[0].guide && l[0].seg.id === "guide" && /On the channel/.test(l[0].say));
  assert.equal(l[1].card, null);
  assert.equal(l[1].say, p.segments[0].lead);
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

test("countdown: the next court date first, with a live countdown; it opens the hour", () => {
  const cd = pigs();
  cd.clerkCalendarEvents = [
    { date: "2026-05-03", title: "Response due on the motion", type: "deadline" },
    { date: "2026-05-11", time: "13:30", title: "Hearing on the motion to compel", type: "hearing" }
  ];
  const p = C.program(cd, { now: NOW });
  assert.equal(p.segments[0].id, "countdown");
  const cards = p.segments[0].cards;
  assert.equal(cards[0].heading, "Next court date");
  assert.deepStrictEqual(cards[0].countdown, { to: "2026-05-11T13:30", timed: true });
  assert.equal(cards[1].heading, "Next date on the calendar");
  assert.match(cards[0].say, /10 days away/);
  assert.match(p.ticker[0], /^Next: Response due on the motion, in 2 days/);
});

test("countdownParts: days, hours, minutes; past dates say so; a day alone means 9 am", () => {
  assert.deepStrictEqual(C.countdownParts("2026-05-02T13:30", NOW), { past: false, days: 1, hours: 1, minutes: 30, seconds: 0 });
  assert.equal(C.countdownParts("2026-05-01", NOW).past, true);
  assert.equal(C.countdownParts("2026-05-01", NOW).hours, 3);
  assert.equal(C.countdownParts("soon", NOW), null);
});

test("this week: counts of what was added in the last seven days, and the latest of them", () => {
  const cd = pigs();
  cd.journal = [{ id: "j1", at: "2026-04-29T08:00", text: "Fence down again on the north side" }, { id: "j2", at: "2026-03-01T08:00", text: "Old" }];
  cd.testify = [{ id: "n1", at: "2026-04-30T19:00", text: "Saw the truck at the gate #pigs" }];
  const p = C.program(cd, { now: NOW, include: ["week"] });
  const wk = p.segments[0];
  assert.equal(wk.id, "week");
  assert.deepStrictEqual(wk.cards[0].big.map(b => `${b.label} ${b.value}`), ["Notes 1", "Journal entries 1"]);
  assert.match(wk.cards[1].heading, /^Note, 2026-04-30 19:00/);
  assert.doesNotMatch(wk.cards[1].lines[0], /#pigs/);
  assert.ok(p.ticker.some(t => /^This week: 1 notes, 1 journal entries/.test(t)));
});

test("ticker and guide: lines from the case, names hidden in private room; the guide adds up", () => {
  const p = C.program(pigs(), { now: NOW });
  assert.ok(p.ticker.some(t => /facts in the timeline/.test(t)));
  const g = C.guide(p);
  assert.equal(g.length, p.segments.length);
  assert.equal(g[0].starts, 7, "after the guide card");
  for (let i = 1; i < g.length; i++) assert.equal(g[i].starts, g[i - 1].starts + g[i - 1].seconds);
  const priv = C.program(pigs(), { now: NOW, privacy: true });
  const story = priv.segments.find(s => s.id === "story");
  assert.ok(story.track.length === story.cards.length && story.cards.every((c, k) => c.trackAt === k));
  const all = JSON.stringify(priv.ticker) + JSON.stringify(story.track);
  assert.doesNotMatch(all, /Porcino|Wolfe/);
});

test("the week ahead: seven tiles, today first, with what's due each day", () => {
  const cd = pigs();
  cd.clerkCalendarEvents = [{ date: "2026-05-03", title: "Response due on the motion", type: "deadline" }, { date: "2026-05-20", title: "Later", type: "deadline" }];
  const p = C.program(cd, { now: NOW, include: ["coming"] });
  const fc = p.segments[0].cards[0];
  assert.equal(fc.heading, "The week ahead");
  assert.equal(fc.forecast.length, 7);
  assert.equal(fc.forecast[0].label, "Today");
  assert.deepStrictEqual(fc.forecast[2], { day: "2026-05-03", label: "Sun", count: 1, titles: ["Response due on the motion"] });
  assert.equal(fc.forecast.reduce((n, f) => n + f.count, 0), 1, "only the next seven days");
});

test("Just in: record keys, and the cards a new program has that weren't seen", () => {
  const cd = pigs();
  cd.testify = [{ id: "N1", text: "First", at: "2026-04-30T10:00" }];
  cd.journal = [{ id: "J1", at: "2026-04-29T08:00", text: "Gate open" }];
  const a = C.program(cd, { now: NOW, include: ["notes", "journal"] });
  const seen = new Set(a.segments.flatMap(s => s.cards.map(c => c.key)));
  assert.deepStrictEqual([...seen].sort(), ["journal:J1", "testify:N1"]);
  assert.deepStrictEqual(C.recordKeys(cd), ["testify:N1", "journal:J1"]);
  cd.testify.push({ id: "N2", text: "Second, from the phone", at: "2026-04-30T11:00" });
  const b = C.program(cd, { now: NOW, include: ["notes", "journal"] });
  const fresh = C.justIn(b, seen);
  assert.deepStrictEqual(fresh.map(x => x.card.key), ["testify:N2"]);
  assert.equal(fresh[0].seg.id, "notes");
  assert.deepStrictEqual(C.justIn(b, new Set([...seen, "testify:N2"])), []);
});

test("in Spanish (#1261): the channel's own words translate, the person's records stay as written", () => {
  const cd = pigs();
  cd.clerkCalendarEvents = [
    { date: "2026-05-03", title: "Response due on the motion", type: "deadline" },
    { date: "2026-05-11", time: "13:30", title: "Hearing on the motion to compel", type: "hearing" }
  ];
  cd.journal = [{ id: "j1", at: "2026-04-29T08:00", text: "Fence down again on the north side" }];
  const en = C.program(cd, { now: NOW });
  const p = C.program(cd, { now: NOW, lang: "es" });
  assert.equal(p.lang, "es");
  assert.deepStrictEqual(p.segments.map(s => s.id), en.segments.map(s => s.id), "same order in either language");
  const seg = id => p.segments.find(s => s.id === id);
  assert.equal(seg("countdown").title, "Cuenta regresiva");
  assert.equal(seg("countdown").cards[0].heading, "Próxima fecha en el tribunal");
  assert.deepStrictEqual(seg("countdown").cards[0].lines, ["Hearing on the motion to compel", "2026-05-11 a las 13:30"], "the date's own title stays");
  assert.match(seg("countdown").cards[0].say, /Faltan 10 días/);
  const fc = seg("coming").cards[0];
  assert.equal(fc.heading, "La semana que viene");
  assert.equal(fc.forecast[0].label, "Hoy");
  assert.match(fc.forecast[2].label, /^dom/);
  assert.equal(seg("journal").cards[0].lines[0], "Fence down again on the north side");
  assert.ok(seg("numbers").cards[0].big.some(b => b.label === "Pruebas"));
  assert.ok(seg("claims").cards.every(c => /^Demanda \d+: /.test(c.heading)));
  assert.match(seg("story").lead, /^La historia hasta ahora: los hechos, en orden\.$|^Un día como hoy/);
  assert.match(p.ticker[0], /^Siguiente: Response due on the motion, en 2 días/);
  assert.ok(p.ticker.some(t => /hechos en la cronología/.test(t)));
  assert.ok(p.ticker.some(t => /^Esta semana: 1 entradas del diario$/.test(t)), p.ticker.join(" | "));
  assert.equal(p.ui["Pause"], "Pausa");
  const list = C.playlist(p);
  assert.match(list[0].say, /^En el canal: Cuenta regresiva/);
  // English stays English, and no ui table
  assert.equal(en.ui, undefined);
  assert.equal(C.program(cd, { now: NOW, lang: "zz" }).lang, "en");
  // private room still hides names in Spanish
  assert.doesNotMatch(JSON.stringify(C.program(cd, { now: NOW, lang: "es", privacy: true })), /Porcino|Wolfe/);
});

test("From the phone (#1266): today's arrivals from the phone apps, with the picture, and one press to add", () => {
  const at = h => new Date(2026, 4, 1, h, 5).toISOString();
  const inbox = {
    items: [
      { id: 7, app: "scanner", kind: "scan", title: "Letter from the county", text: "", receivedAt: at(9), files: [70, 71] },
      { id: 8, app: "quicklog", kind: "log", title: "Truck at the gate", text: "Truck at the gate #wolf", receivedAt: at(10), files: [] },
      { id: 9, app: "care", kind: "visit", title: "Physical therapy", text: "Knee still swollen", receivedAt: at(11), files: [] },
      { id: 5, app: "quicklog", kind: "log", title: "Yesterday's", text: "", receivedAt: new Date(2026, 3, 30, 9).toISOString(), files: [] },
      { id: 6, app: "sweep", kind: "sweep", title: "Sweep", text: "", receivedAt: at(8), files: [] }
    ],
    files: [{ id: 70, type: "image/jpeg", name: "p1.jpg" }, { id: 71, type: "image/jpeg", name: "p2.jpg" }]
  };
  const p = C.program(pigs(), { now: NOW, inbox, fileUrl: id => `/f/${id}` });
  const seg = p.segments.find(s => s.id === "phone");
  assert.ok(seg, "the segment is there");
  assert.equal(p.segments.findIndex(s => s.id === "phone") <= 1, true, "it opens the hour, after the countdown");
  assert.deepStrictEqual(seg.cards.map(c => c.send.id), [9, 8, 7], "today's only, newest first, never a sweep");
  assert.match(seg.cards[2].heading, /^Scanner, 09:05$/);
  assert.equal(seg.cards[2].image, "/f/70");
  assert.deepStrictEqual(seg.cards[1].lines, ["Truck at the gate"], "tags out, and the text isn't repeated");
  assert.equal(seg.cards[0].key, "inbox:9");
  assert.deepStrictEqual(C.recordKeys({}, inbox), ["inbox:7", "inbox:8", "inbox:9", "inbox:5"]);
  // private room: no pictures
  const priv = C.program(pigs(), { now: NOW, inbox, fileUrl: id => `/f/${id}`, privacy: true });
  assert.ok(priv.segments.find(s => s.id === "phone").cards.every(c => !c.image));
  // no inbox, no segment
  assert.ok(!C.program(pigs(), { now: NOW }).segments.some(s => s.id === "phone"));
  assert.equal(C.program(pigs(), { now: NOW, inbox, lang: "es" }).segments.find(s => s.id === "phone").title, "Desde el teléfono");
});

test("Overnight (#1264): what Night shift found, in the morning, as suggestions to check", () => {
  const NS = require("../modules/night-shift");
  const cd = pigs();
  const night = new Date(2026, 4, 1, 1, 0).getTime();
  NS.start(cd, ["contradictions", "page-digests", "meaning-index"], { now: night });
  const [a, b, c] = cd.nightShift.jobs;
  NS.begin(cd, a.id, { now: night }); NS.finish(cd, a.id, { summary: "3 possible contradictions in the answer.", found: 3, now: night + 40 * 60e3 });
  NS.begin(cd, b.id, { now: night + 41 * 60e3 }); NS.finish(cd, b.id, { summary: "Digested 12 pages.", now: night + 80 * 60e3 });
  NS.begin(cd, c.id, { now: night + 81 * 60e3 }); NS.finish(cd, c.id, { status: "failed", error: "No embedding model set", now: night + 82 * 60e3 });
  const morning = new Date(2026, 4, 1, 7, 30);
  const p = C.program(cd, { now: morning });
  const seg = p.segments.find(s => s.id === "overnight");
  assert.ok(seg, "it plays in the morning");
  assert.ok(p.segments.findIndex(s => s.id === "overnight") <= 1, "it opens the hour");
  assert.equal(seg.cards[0].heading, "While you were away");
  assert.deepStrictEqual(seg.cards[0].big.map(x => `${x.label} ${x.value}`).slice(0, 3), ["Found to check 3", "Jobs done 2", "Failed 1"]);
  assert.match(seg.cards[0].lines[0], /Nothing was changed/);
  assert.deepStrictEqual(seg.cards.slice(1).map(x => x.heading), ["Find contradictions", "Index for search by meaning"], "only what found something or failed");
  assert.match(seg.cards[1].lines[1], /^3 suggestions waiting/);
  assert.ok(!C.program(cd, { now: new Date(2026, 4, 1, 14, 0) }).segments.some(s => s.id === "overnight"), "not in the afternoon");
  assert.ok(!C.program(cd, { now: new Date(2026, 4, 3, 8, 0) }).segments.some(s => s.id === "overnight"), "not days later");
  const es = C.program(cd, { now: morning, lang: "es" }).segments.find(s => s.id === "overnight");
  assert.equal(es.title, "Durante la noche");
  assert.equal(es.cards[0].lines[0], "Sugerencias para revisar. No se cambió nada en el caso.");
  // still running at 3 am: it says so
  const run = pigs();
  NS.start(run, ["contradictions"], { now: night });
  NS.begin(run, run.nightShift.jobs[0].id, { now: night });
  const live = C.program(run, { now: new Date(2026, 4, 1, 3, 0) }).segments.find(s => s.id === "overnight");
  assert.equal(live.cards[0].heading, "Night shift is still working");
  assert.equal(live.cards[1].heading, "Find contradictions");
});

test("Record a loop (#1265): one pass, no Just in copies, capped length", () => {
  const seg = { id: "story", title: "The story", lead: "x", cards: [{ heading: "A", seconds: 12 }, { heading: "B", seconds: 2 }] };
  const list = [
    { guide: true, seg: { id: "guide", cards: [] }, card: null, seconds: 7 },
    { seg, card: null, seconds: 4 },
    { seg, card: seg.cards[0], seconds: 12 },
    { seg, card: seg.cards[0], seconds: 12, justIn: true },
    { seg, card: seg.cards[1], seconds: 2 },
  ];
  const plan = C.recordPlan(list);
  assert.deepEqual(plan.frames.map(f => f.seconds), [5, 3, 6, 3]);
  assert.equal(plan.seconds, 17);
  assert.deepEqual(plan.frames.map(f => f.at), [0, 5, 8, 14]);
  assert.equal(C.recordPlan(list, { maxSeconds: 9 }).frames.length, 2);
  assert.deepEqual(C.recordPlan([]).frames, []);
});

test("Record a loop: lines wrap to the width and end with … when cut", () => {
  const m = t => t.length * 10;
  assert.deepEqual(C.wrapLines("one two three four", 100, m), ["one two", "three four"]);
  const cut = C.wrapLines("aa bb cc dd ee ff gg", 50, m, 2);
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith("…") && m(cut[1]) <= 50);
  assert.deepEqual(C.wrapLines("", 90, m), []);
  assert.equal(C.recordName({}, { now: new Date(2026, 11, 3) }), "Case channel 2026-12-03.webm");
  assert.equal(C.recordName({}, { now: new Date(2026, 11, 3), privacy: true }), "Case channel (private) 2026-12-03.webm");
});

test("Open in the case (#1272): each card says where its record is", () => {
  const cd = JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));
  cd.counts.unshift({ title: "", description: "" }); // an untitled count isn't on the channel; the others keep their own index
  const p = C.program(cd, { now: new Date(2026, 3, 20), include: ["claims", "story", "open", "countdown", "spotlight"] });
  const seg = id => p.segments.find(s => s.id === id);
  assert.deepEqual(seg("claims").cards.map(c => c.open), seg("claims").cards.map((c, i) => ({ to: "claim", index: i + 1 })));
  for (const c of seg("story").cards) { assert.equal(c.open.to, "fact"); assert.ok(cd.timeline[c.open.index]); }
  for (const c of seg("open").cards.filter(c => c.heading === "Still in dispute")) assert.match(cd.timeline[c.open.index].status, /^den/i);
  if (seg("countdown")) assert.deepEqual(seg("countdown").cards[0].open, { to: "deadlines" });
  const sp = seg("spotlight");
  if (sp) { assert.equal(sp.cards[0].open.to, "exhibit"); assert.match(sp.cards[0].open.ref, /^Exhibit/); assert.equal(sp.cards[0].open.page, 0); }
});

test("Ask about this card (#1274): a question that names the record", () => {
  const p = C.program(D.DEMO_CASES.pigs.data, { now: new Date(2026, 3, 20), include: ["claims", "story", "spotlight", "numbers"] });
  const first = id => { const s = p.segments.find(x => x.id === id); return s && C.askQuestion(s.cards[0], id); };
  assert.match(first("claims"), /^Tell me about Count 1: Trespass.*what's still missing\?$/);
  assert.match(first("story"), /^About this fact \(.+\): ".+[^.]"\. What in the case supports it/);
  if (first("spotlight")) assert.match(first("spotlight"), /^What does Exhibit \d+, page 1, show/);
  assert.match(first("numbers"), /numbers/);
  assert.equal(C.askQuestion(null), "");
  assert.match(C.askQuestion({ heading: "Payment", lines: ["Feed, $40"], source: "Receipt 3" }, "records"), /^This record \(Payment, Receipt 3\): "Feed, \$40"\. Does it bear/);
});

test("Today in the case (#1271): in the evening, what changed since the case was first opened today", () => {
  const morning = JSON.parse(JSON.stringify(D.DEMO_CASES.pigs.data));
  const evening = new Date(2026, 3, 20, 19, 0);
  const dayStart = C.dayKeys(morning, new Date(2026, 3, 20, 8, 0));
  const cd = JSON.parse(JSON.stringify(morning));
  cd.timeline.push({ date: "2026-04-20", event: "The wolf came back with a ladder.", status: "Pending" });
  cd.timeline[0].status = "Denied";
  cd.counts.push({ title: "Count for the ladder", description: "Trespass again." });
  const p = C.program(cd, { now: evening, dayStart });
  assert.equal(p.segments[0].id, "today");
  const today = p.segments[0];
  assert.equal(today.cards[0].heading, "Today in the case");
  const heads = today.cards.slice(1).map(c => c.heading);
  assert.ok(heads.includes("New fact: 2026-04-20"));
  assert.ok(heads.some(h => h === "Fact changed: Now Denied"));
  assert.ok(heads.includes("New claim: Count for the ladder"));
  assert.equal(heads.length, 3, "older records stay out");
  const newFact = today.cards.find(c => c.heading === "New fact: 2026-04-20");
  assert.deepEqual(newFact.open, { to: "fact", index: cd.timeline.length - 1 });
  // the morning has no recap, and nothing changed means none either
  assert.ok(!C.program(cd, { now: new Date(2026, 3, 20, 9, 0), dayStart }).segments.some(s => s.id === "today"));
  assert.ok(!C.program(morning, { now: evening, dayStart }).segments.some(s => s.id === "today"));
  // with no record of the morning, only records dated today
  const noted = JSON.parse(JSON.stringify(morning));
  noted.testify = [{ id: "N9", text: "Fence down again #fence", createdAt: new Date(2026, 3, 20, 15, 0).toISOString() }, { id: "N1", text: "old", createdAt: "2026-01-02T10:00:00Z" }];
  const t2 = C.program(noted, { now: evening, include: ["today"] }).segments[0];
  assert.deepEqual(t2.cards.slice(1).map(c => c.heading), ["New note: Testify N9"]);
  assert.equal(t2.cards[1].lines[0], "Fence down again");
  // Spanish
  const es = C.program(cd, { now: evening, dayStart, lang: "es", include: ["today"] }).segments[0];
  assert.equal(es.title, "Hoy en el caso");
  assert.ok(es.cards.some(c => c.heading === "Hecho nuevo: 2026-04-20"));
});

test("Proof check (#1279): each claim's elements from the case board, marked by what proves them", () => {
  const B = require("../modules/case-board");
  const cd = { caseInfo: { plaintiff: "Penelope Porcino", defendant: "Ulric Wolfe" },
    counts: [{ title: "Trespass by Ulric Wolfe", description: "Entered the land." }],
    timeline: [{ date: "2026-04-01", event: "Ulric Wolfe walked through the gate", status: "Admitted" }] };
  B.catalog(cd);
  const count = cd.counts[0];
  const e1 = B.addElement(cd, count.id, "Ulric Wolfe entered the land").element;
  B.addElement(cd, count.id, "Without permission");
  const elCard = B.addCard(cd, "element", e1.id);  // the card addElement made
  const fact = B.addCard(cd, "event", cd.timeline[0].uid);
  B.connect(cd, fact.id, elCard.id, "proves");
  const p = C.program(cd, { now: NOW, include: ["proof"] });
  const seg = p.segments[0];
  assert.equal(seg.id, "proof");
  const card = seg.cards[0];
  assert.equal(card.heading, "Count 1: Trespass by Ulric Wolfe");
  assert.deepStrictEqual(card.lines, ["1 of 2 elements have proof"]);
  assert.deepStrictEqual(card.meter.map(m => [m.status, m.mark]), [["admitted", "Admitted"], ["none", "No proof yet"]]);
  assert.match(card.meter[0].by, /walked through the gate/);
  assert.deepStrictEqual(card.open, { to: "board" });
  assert.match(card.say, /without permission: no proof yet/i);
  const priv = C.program(cd, { now: NOW, include: ["proof"], privacy: true });
  assert.ok(!JSON.stringify(priv).includes("Wolfe"));
  const es = C.program(cd, { now: NOW, include: ["proof"], lang: "es" }).segments[0];
  assert.equal(es.title, "Revisión de pruebas");
  assert.deepStrictEqual(es.cards[0].lines, ["1 de 2 elementos con prueba"]);
  assert.equal(es.cards[0].meter[1].mark, "Sin prueba aún");
  assert.equal(C.program({ counts: [{ title: "X" }] }, { now: NOW, include: ["proof"] }).segments.length, 0);
});

test("Ask about a proof check card names the elements with no proof", () => {
  const q = C.askQuestion({ heading: "Count 1: Trespass", open: { to: "board" }, meter: [{ text: "Entered", status: "admitted" }, { text: "Without permission", status: "none" }] }, "proof");
  assert.match(q, /could prove "Without permission"/);
  assert.ok(!/"Entered"/.test(q));
});

test("Know your case (#1280): every answer is the record its question came from; off unless chosen", () => {
  const cd = pigs();
  assert.ok(!C.program(cd, { now: NOW }).segments.some(s => s.id === "quiz"), "off by default");
  const seg = C.program(cd, { now: NOW, include: ["quiz"] }).segments[0];
  assert.equal(seg.id, "quiz");
  assert.ok(seg.cards.length > 0 && seg.cards.length <= 8);
  const exhibits = require("../modules/case-documents").exhibits(cd);
  for (const c of seg.cards) {
    assert.ok(c.quiz.after >= 3 && c.quiz.after < c.seconds, "the answer shows before the card ends");
    assert.ok(!c.say.includes(c.quiz.answer) || c.heading.includes(c.quiz.answer), "the narration doesn't give the answer away");
    if (c.heading === "When did this happen?") {
      const f = cd.timeline[c.open.index];
      assert.equal(c.quiz.answer, f.date);
      assert.ok(!c.lines[0].includes(f.date));
    } else if (c.heading === "Which exhibit shows this?") {
      assert.ok(exhibits.some(e => e.id === c.quiz.answer && e.id === c.open.ref));
    } else if (/^What does Count (\d+) claim\?$/.test(c.heading)) {
      assert.equal(c.quiz.answer, cd.counts[c.open.index].title);
    }
  }
  // a fact's date in its own words is hidden from the question
  const one = C.program({ timeline: [{ date: "2026-03-02", event: "On March 2, 2026 the buyer kept the deposit #[Ex. 2]" }] }, { now: NOW, include: ["quiz"] }).segments[0].cards[0];
  assert.equal(one.lines[0], "On … the buyer kept the deposit");
  assert.equal(one.quiz.answer, "2026-03-02");
  assert.match(one.source, /^Fact 1; Ex\. 2/);
  const es = C.program({ timeline: [{ date: "2026-03-02", event: "The buyer kept the deposit all spring" }] }, { now: NOW, include: ["quiz"], lang: "es" }).segments[0];
  assert.equal(es.title, "Conozca su caso");
  assert.equal(es.cards[0].heading, "¿Cuándo pasó esto?");
  const priv = C.program({ caseInfo: { plaintiff: "Penelope Porcino", defendant: "Ulric Wolfe" }, counts: [{ title: "Trespass by Ulric Wolfe" }] }, { now: NOW, include: ["quiz"], privacy: true });
  assert.ok(!JSON.stringify(priv).includes("Wolfe"));
});

test("Years ago today (#1281): records from this month and day in earlier years, newest first", () => {
  const now = new Date("2026-12-21T15:00:00");
  const cd = {
    journal: [{ id: "j1", at: "2024-12-21", text: "Fence down again" }, { id: "j2", at: "2026-12-21", text: "This year" }, { id: "j3", at: "2023-12-20", text: "Other day" }],
    farm: { fields: [{ id: "f1", name: "North pasture" }], fieldLog: [{ id: "l1", date: "2022-12-21", what: "Fed hay", fieldId: "f1" }, { id: "l2", date: "2022-11-21", what: "Wrong month" }] },
    testify: [{ id: "t1", at: "2021-12-21T14:00:00", text: "Called the landlord" }, { id: "t2", at: "2021-12-21T14:00:00", text: "Archived", archived: true }],
    payments: { lines: [{ id: "p1", date: "2025-12-21", description: "Rent", amount: 120000 }] }
  };
  const seg = C.program(cd, { now, include: ["yearsago"], privacy: false }).segments[0];
  assert.strictEqual(seg.id, "yearsago");
  assert.deepStrictEqual(seg.cards.map(c => c.heading), ["1 year ago, 2025-12-21", "2 years ago, 2024-12-21", "4 years ago, 2022-12-21", "5 years ago, 2021-12-21"]);
  const text = JSON.stringify(seg.cards);
  for (const not of ["This year", "Other day", "Wrong month", "Archived"]) assert.ok(!text.includes(not), not);
  assert.ok(seg.cards[2].lines[0].includes("Fed hay on North pasture"));
  assert.strictEqual(seg.cards[1].send.id, "j1");
  assert.strictEqual(seg.cards[0].send.key, "pay:p1");
  assert.strictEqual(seg.lead, "Years ago today: what your records hold for this date in earlier years.");
  const es = C.program(cd, { now, include: ["yearsago"], privacy: false, lang: "es" }).segments[0];
  assert.strictEqual(es.cards[1].heading, "Hace 2 años, 2024-12-21");
  assert.strictEqual(es.cards[0].heading, "Hace 1 año, 2025-12-21");
  assert.strictEqual(C.program({ journal: [{ id: "x", at: "2026-12-21", text: "today" }] }, { now, include: ["yearsago"] }).segments.length, 0);
});

test("A segment with no lead phrase reads its title alone, not 'Title: .'", () => {
  const p = C.program({ timeline: [{ date: "2026-12-21", event: "Something", added: "2026-12-21" }] }, { now: new Date("2026-12-21T15:00:00"), privacy: false });
  for (const s of p.segments) assert.ok(!/: \.$/.test(s.lead || ""), s.id + " " + s.lead);
});

test("Loose ends (#1285): records not tied in yet, each with what ties it in; tied-in records left out", () => {
  const cd = {
    exhibits: [{ id: "Exhibit 1", description: "Lease", pages: [{ rawText: "x" }] }, { id: "Exhibit 2", description: "Photo of the gate", pages: [{ rawText: "y" }] }],
    timeline: [
      { date: "2026-01-02", event: "Signed the lease. #[Ex. 1, Pg 1]" },
      { date: "2026-02-03", event: "The gate was left open." },
      { date: "2026-02-04", event: "Journal: hay delivered", journal: "j1" },
      { date: "2026-02-05", event: "Farm log: fed hay", channelRef: "farm:l1" }
    ],
    testify: [{ id: "t1", at: "2026-02-06T10:00:00", text: "Neighbor saw the cows out" }, { id: "t2", at: "2026-02-06T10:00:00", text: "Already in", sent: { fact: 3 } }],
    journal: [{ id: "j1", at: "2026-02-04", text: "Hay delivered" }, { id: "j2", at: "2026-02-07", text: "Fence repaired" }]
  };
  const seg = C.program(cd, { now: new Date("2026-03-01T12:00:00"), include: ["loose"], privacy: false, inbox: { items: [{ id: "i1", kind: "note" }] } }).segments[0];
  assert.strictEqual(seg.id, "loose");
  const heads = seg.cards.map(c => `${c.heading} | ${c.lines[0]}`);
  assert.deepStrictEqual(heads, [
    "A fact with no source | The gate was left open.",
    "An exhibit no fact cites | Exhibit 2",
    "A note not in the case yet | Neighbor saw the cows out",
    "A journal entry not in the case yet | Fence repaired",
    "1 from the phone waiting | Waiting in the phone apps' inbox to be accepted"
  ]);
  assert.deepStrictEqual(seg.cards[0].open, { to: "fact", index: 1 });
  assert.deepStrictEqual(seg.cards[1].open, { to: "exhibit", ref: "Exhibit 2", page: 0 });
  assert.deepStrictEqual(seg.cards[2].send, { to: "testify", id: "t1", done: false });
  assert.deepStrictEqual(seg.cards[3].send, { to: "journal", id: "j2", done: false });
  const es = C.program(cd, { now: new Date("2026-03-01T12:00:00"), include: ["loose"], privacy: false, lang: "es" }).segments[0];
  assert.strictEqual(es.title, "Cabos sueltos");
  assert.strictEqual(es.cards[0].heading, "Un hecho sin fuente");
  // all tied in: no segment
  const tied = { exhibits: [{ id: "Exhibit 1", pages: [{}] }], timeline: [{ date: "2026-01-02", event: "Signed. #[Exhibit 1]" }] };
  assert.strictEqual(C.program(tied, { include: ["loose"] }).segments.length, 0);
});

test("A schedule by time of day (#1286): morning show, your own lineup through the day, evening recap", () => {
  const at = h => new Date(2026, 11, 21, h, 0, 0);
  assert.strictEqual(C.blockAt(at(8)).id, "morning");
  assert.strictEqual(C.blockAt(at(13)).id, "day");
  assert.strictEqual(C.blockAt(at(20)).id, "evening");
  assert.strictEqual(C.blockAt(at(2)).id, "evening");
  assert.strictEqual(C.blockAt(at(5)).id, "morning");
  assert.strictEqual(C.blockAt(at(17)).id, "evening");
  const cd = { caseInfo: { caseTitle: "A v. B" }, journal: [{ id: "j1", at: "2026-12-20", text: "Fence down" }],
    timeline: [{ date: "2026-01-01", event: "Something happened." }], clerkCalendarEvents: [{ date: "2026-12-28", title: "Hearing", type: "hearing" }] };
  const ids = h => C.program(cd, { now: at(h), schedule: true, include: ["journal"] }).segments.map(s => s.id);
  // through the day: the person's own choices
  assert.deepStrictEqual(ids(13), ["journal"]);
  // the morning show has no journal; the evening recap does
  assert.ok(!ids(8).includes("journal") && ids(8).includes("countdown"));
  assert.ok(ids(20).includes("journal"));
  const p = C.program(cd, { now: at(8), schedule: true });
  assert.deepStrictEqual(p.block, { id: "morning", title: "Morning show", hours: "5 am–11 am" });
  assert.deepStrictEqual(C.program(cd, { now: at(20), schedule: true, lang: "es" }).block, { id: "evening", title: "Resumen de la noche", hours: "17:00–05:00" });
  assert.strictEqual(C.program(cd, { now: at(8) }).block, undefined);
  // a block with little to show is filled out with the person's own lineup
  const thin = { journal: [{ id: "j1", at: "2026-12-20", text: "Fence down" }] };
  assert.ok(C.program(thin, { now: at(8), schedule: true, include: ["journal"] }).segments.some(s => s.id === "journal"));
});

test("Marks (#1287): a card marked is kept newest first; marking the same card again moves it up", () => {
  const seg = { id: "story", title: "The story so far" };
  const card = { heading: "2026-01-02", lines: ["Signed the lease."], source: "Exhibit 1", open: { to: "fact", index: 0 } };
  const other = { heading: "2026-02-03", lines: ["Gate left open."], source: "" };
  const a = C.markOf(card, seg, { now: new Date("2026-03-01T10:00:00Z") });
  assert.deepStrictEqual({ ...a, id: "x" }, { id: "x", at: "2026-03-01T10:00:00.000Z", from: "window", seg: "story", segTitle: "The story so far", heading: "2026-01-02", line: "Signed the lease.", source: "Exhibit 1", open: { to: "fact", index: 0 } });
  let list = C.addMark([], a);
  list = C.addMark(list, C.markOf(other, seg));
  assert.deepStrictEqual(list.map(m => m.line), ["Gate left open.", "Signed the lease."]);
  list = C.addMark(list, C.markOf(card, seg));
  assert.deepStrictEqual(list.map(m => m.line), ["Signed the lease.", "Gate left open."]);
  assert.ok(C.isMarked(list, card, seg) && !C.isMarked(list, { heading: "nope" }, seg));
  assert.strictEqual(C.markOf(card, seg, { from: "evil" }).from, "window");
  let many = [];
  for (let i = 0; i < C.MARK_LIMIT + 5; i++) many = C.addMark(many, C.markOf({ heading: `h${i}`, lines: [] }, seg));
  assert.strictEqual(many.length, C.MARK_LIMIT);
  assert.strictEqual(many[0].heading, `h${C.MARK_LIMIT + 4}`);
});

test("The corner countdown (#1292): the nearest date within 14 days, none past 14, counted in days then hours", () => {
  const now = new Date(2026, 11, 21, 10, 0, 0);
  const cd = d => ({ caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" }, clerkCalendarEvents: d });
  assert.strictEqual(C.cornerOf(cd([{ date: "2027-01-05", title: "Hearing" }]), now), null, "15 days away is left out");
  const c = C.cornerOf(cd([{ date: "2027-01-04", title: "Pretrial conference" }, { date: "2026-12-30", title: "Hearing on motion" }]), now);
  assert.deepStrictEqual(c, { title: "Hearing on motion", to: "2026-12-30", date: "2026-12-30" });
  assert.strictEqual(C.cornerText(c, now), "9 days");
  assert.strictEqual(C.cornerText(c, now, "es"), "9 días");
  const soon = C.cornerOf(cd([{ date: "2026-12-21", time: "15:30", title: "Call with Bob Ray" }]), now);
  assert.strictEqual(C.cornerText(soon, now), "5 hours");
  assert.strictEqual(C.cornerText(soon, new Date(2026, 11, 21, 15, 10)), "Today");
  assert.strictEqual(C.cornerText(soon, new Date(2026, 11, 21, 16, 0)), "", "past: nothing");
  // on the program, hidden names in private room, and off when asked
  const p = C.program(cd([{ date: "2026-12-21", time: "15:30", title: "Call with Bob Ray" }]), { now, privacy: true });
  assert.ok(p.corner && !/Bob Ray/.test(p.corner.title), p.corner && p.corner.title);
  assert.strictEqual(C.program(cd([{ date: "2026-12-24", title: "Hearing" }]), { now, corner: false }).corner, undefined);
});

test("Money this month (#1293): adds up this month so far and all of last month; a month with nothing is left out", () => {
  const now = new Date(2026, 11, 21, 10, 0, 0);
  const cd = { payments: { lines: [
    { id: "p1", date: "2026-12-03", description: "Feed", amount: 125000, kind: "payment", cite: "Exhibit 3" },
    { id: "p2", date: "2026-12-10", description: "Vet", amount: 4050, kind: "receipt" },
    { id: "p3", date: "2026-12-12", description: "Hog sale", amount: 300000, kind: "deposit" },
    { id: "p4", date: "2026-11-20", description: "Feed", amount: 90000, kind: "payment" },
    { id: "p5", date: "2026-10-01", description: "Old", amount: 5, kind: "payment" },
    { id: "p6", date: "2026-12-11", description: "Invoice to buyer", amount: 7000, kind: "invoice" }
  ] } };
  const seg = C.program(cd, { now, include: ["money"] }).segments[0];
  assert.strictEqual(seg.id, "money");
  const [m, top, last] = seg.cards;
  assert.deepStrictEqual(m.big, [{ label: "Paid out", value: "$1,290.50" }, { label: "Money in", value: "$3,000.00" }, { label: "Billed", value: "$70.00" }]);
  assert.ok(m.lines.includes("Paid out is $390.50 more than all of last month"), m.lines.join(" | "));
  assert.match(top.lines[0], /^\$3,000\.00 {2}Hog sale, 2026-12-12$/);
  assert.strictEqual(top.lines.length, 3);
  assert.strictEqual(last.heading, "Last month in all");
  assert.deepStrictEqual(last.big, [{ label: "Paid out", value: "$900.00" }]);
  // only last month: just that card; nothing in either month: no segment
  const onlyLast = { payments: { lines: [cd.payments.lines[3]] } };
  assert.deepStrictEqual(C.program(onlyLast, { now, include: ["money"] }).segments[0].cards.map(c => c.heading), ["Last month in all"]);
  assert.strictEqual(C.program({ payments: { lines: [cd.payments.lines[4]] } }, { now, include: ["money"] }).segments.length, 0);
  // Spanish
  const es = C.program(cd, { now, include: ["money"], lang: "es" }).segments[0];
  assert.strictEqual(es.title, "El dinero este mes");
  assert.ok(es.cards[0].lines.some(l => /^Pagado: \$390\.50 más que todo el mes pasado$/.test(l)), es.cards[0].lines.join(" | "));
  // January compares with December of the year before
  assert.strictEqual(C.program({ payments: { lines: [{ id: "x", date: "2026-12-05", description: "Feed", amount: 100, kind: "payment" }] } }, { now: new Date(2027, 0, 4), include: ["money"] }).segments[0].cards[0].heading, "Last month in all");
});

test("Keeping records (#1294): a streak across a month boundary, stopped by a missed day; today without a record doesn't break it", () => {
  const now = new Date(2026, 11, 2, 9, 0, 0); // Dec 2
  const cd = {
    journal: [{ id: "j1", at: "2026-11-29", text: "a" }, { id: "j2", at: "2026-11-30", text: "b" }, { id: "j3", at: "2026-11-20", text: "c" }],
    testify: [{ id: "n1", at: "2026-12-01T21:00:00", text: "note" }, { id: "n2", at: "2026-11-27", text: "note" }],
    farm: { fieldLog: [{ id: "f1", date: "2026-11-28", what: "Fed" }, { id: "f2", date: "2026-11-27", what: "Fed" }] }
  };
  // Nov 27, 28, 29, 30, Dec 1 in a row; nothing yet on Dec 2
  const k = C.streakOf(cd, now);
  assert.strictEqual(k.current, 5);
  assert.strictEqual(k.longest, 5);
  assert.strictEqual(k.week, 6, "Nov 26 to Dec 2: 6 records");
  assert.strictEqual(k.weekBefore, 1);
  // once Dec 2 is over with nothing, Dec 3 starts at 0
  assert.strictEqual(C.streakOf(cd, new Date(2026, 11, 3, 9)).current, 0);
  assert.strictEqual(C.streakOf({}, now), null);
  const seg = C.program(cd, { now, include: ["streak"] }).segments[0];
  assert.deepStrictEqual(seg.cards[0].big.map(b => b.value), ["5", "5", "6"]);
  assert.strictEqual(seg.cards[0].lines[0], "6 records in the last 7 days, 1 the 7 days before");
  const later = C.program(cd, { now: new Date(2026, 11, 9, 9), include: ["streak"] }).segments[0];
  assert.ok(later.cards[0].lines.includes("Last record: 2026-12-01"));
  assert.strictEqual(C.program(cd, { now, include: ["streak"], lang: "es" }).segments[0].cards[0].lines[0], "6 registros en los últimos 7 días, 1 en los 7 días anteriores");
});

test("Week in review (#1295): plays only on the chosen day, from the last 7 days, and stands in for This week", () => {
  const sunday = new Date(2026, 11, 20, 10, 0, 0);
  const cd = {
    journal: [{ id: "j1", at: "2026-12-16", text: "Fence down" }, { id: "j0", at: "2026-12-10", text: "Old" }],
    payments: { lines: [{ id: "p1", date: "2026-12-15", description: "Feed", amount: 5000, kind: "payment" }, { id: "p2", date: "2026-12-12", description: "Old", amount: 7, kind: "payment" }] },
    clerkCalendarEvents: [{ date: "2026-12-17", title: "Status conference" }, { date: "2026-12-24", title: "Hearing" }, { date: "2026-12-29", title: "Later" }]
  };
  const p = C.program(cd, { now: sunday });
  assert.strictEqual(p.segments[0].id, "review");
  assert.ok(!p.segments.some(s => s.id === "week"));
  const [sum, past, ahead] = p.segments[0].cards;
  assert.deepStrictEqual(sum.lines, ["2026-12-14 to 2026-12-20", "Paid out this week: $50.00"]);
  assert.ok(sum.big.some(b => b.label === "Journal entries" && b.value === "1"));
  assert.deepStrictEqual(past.lines, ["2026-12-17  Status conference"]);
  assert.deepStrictEqual(ahead.lines, ["2026-12-24  Hearing"]);
  // another day: no review, This week plays
  const mon = C.program(cd, { now: new Date(2026, 11, 21, 10) });
  assert.ok(!mon.segments.some(s => s.id === "review") && mon.segments.some(s => s.id === "week"));
  // a chosen day
  assert.strictEqual(C.program(cd, { now: new Date(2026, 11, 21, 10), reviewDay: 1 }).segments[0].id, "review");
  assert.strictEqual(C.program(cd, { now: sunday, lang: "es" }).segments[0].cards[0].lines[1], "Pagado esta semana: $50.00");
});

test("Marked (#1300): marked cards come back newest first, 10 at most, each with when and where it was marked", () => {
  const now = new Date(2026, 11, 21, 10);
  const marks = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, at: `2026-12-${String(20 - i).padStart(2, "0")}T09:30:00`, from: i === 0 ? "tv" : "window", seg: "story", segTitle: "The story so far",
    heading: `Fact ${i + 1}`, line: i === 0 ? "Bob Ray left the gate open" : "x", source: "Exhibit 2", open: { to: "fact", index: i } }));
  const cd = { caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" }, channelMarks: marks };
  const seg = C.program(cd, { now, include: ["marked"] }).segments[0];
  assert.strictEqual(seg.id, "marked");
  assert.strictEqual(seg.cards.length, 10);
  const c = seg.cards[0];
  assert.strictEqual(c.heading, "Fact 1");
  assert.strictEqual(c.unmark, "m0");
  assert.strictEqual(c.marked, true);
  assert.deepStrictEqual(c.lines, ["Bob Ray left the gate open", "Marked 2026-12-20 09:30 on the TV, from The story so far"]);
  assert.deepStrictEqual(c.open, { to: "fact", index: 0 });
  // private room hides names
  assert.ok(!/Bob Ray/.test(C.program(cd, { now, include: ["marked"], privacy: true }).segments[0].cards[0].lines[0]));
  // Spanish
  assert.strictEqual(C.program(cd, { now, include: ["marked"], lang: "es" }).segments[0].cards[0].lines[1], "Marcada 2026-12-20 09:30 en la TV, de La historia hasta ahora");
  assert.strictEqual(C.program({ channelMarks: [] }, { now, include: ["marked"] }).segments.length, 0);
});
