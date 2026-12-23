const test = require("node:test");
const assert = require("node:assert");
const Testify = require("../modules/testify");

const now = new Date("2099-03-04T15:00:00Z");

test("tags: #words and nested tags, not #1 or a link's #part", () => {
  assert.deepStrictEqual(Testify.tagsOf("Called #Landlord about #landlord/repairs. Unit #4, see http://x.com/#top #todo-"), ["landlord", "landlord/repairs", "todo"]);
  assert.deepStrictEqual(Testify.tagsOf("(#ácido) #a_b"), ["ácido", "a_b"]);
});

test("add, edit keeps history, pin, archive, remove", () => {
  const c = {};
  assert.ok(Testify.add(c, { text: "  " }).error);
  const a = Testify.add(c, { text: "Heat out again #heat" }, { now }).note;
  assert.strictEqual(a.id, "T1");
  assert.strictEqual(a.createdAt, now.toISOString());
  a.sha256 = "abc";
  const b = Testify.add(c, { text: "Second", files: ["ex-1", "ex-1"] }, { now: new Date("2099-03-05T10:00:00Z"), source: "phone" }).note;
  assert.deepStrictEqual(b.files, ["ex-1"]);
  assert.strictEqual(b.source, "phone");
  assert.ok(Testify.edit(c, "T1", { text: "Heat out again #heat" }).unchanged);
  const e = Testify.edit(c, "1", { text: "Heat out again, day 3 #heat" }, { now });
  assert.strictEqual(e.note.history.length, 1);
  assert.strictEqual(e.note.history[0].before.text, "Heat out again #heat");
  assert.strictEqual(e.note.history[0].sha256, "abc");
  assert.strictEqual(e.note.sha256, "");
  assert.ok(Testify.edit(c, "T1", { text: "" }).error);
  Testify.set(c, "T2", { pinned: true });
  assert.deepStrictEqual(Testify.filter(c).map(n => n.id), ["T2", "T1"]);
  Testify.set(c, "T2", { archived: true });
  assert.deepStrictEqual(Testify.filter(c).map(n => n.id), ["T1"]);
  assert.deepStrictEqual(Testify.filter(c, { archived: true }).map(n => n.id), ["T2"]);
  assert.ok(Testify.remove(c, "T2"));
  assert.strictEqual(Testify.add(c, { text: "x" }).note.id, "T3");
});

test("filter by words, tag and its sub-tags, day, files and to-dos", () => {
  const c = {};
  Testify.add(c, { text: "Mold under the sink #landlord/repairs" }, { now: new Date("2099-03-01T12:00:00Z") });
  Testify.add(c, { text: "Text from Pat #landlord", files: ["ex-9"] }, { now: new Date("2099-03-02T12:00:00Z") });
  Testify.add(c, { text: "- [ ] call the inspector\n- [x] photos", at: "2099-02-20T09:00" }, { now });
  assert.deepStrictEqual(Testify.filter(c, { tag: "#landlord" }).map(n => n.id), ["T2", "T1"]);
  assert.deepStrictEqual(Testify.filter(c, { tag: "landlord/repairs" }).map(n => n.id), ["T1"]);
  assert.deepStrictEqual(Testify.filter(c, { query: "SINK mold" }).map(n => n.id), ["T1"]);
  assert.deepStrictEqual(Testify.filter(c, { day: "2099-02-20" }).map(n => n.id), ["T3"]);
  assert.deepStrictEqual(Testify.filter(c, { has: "files" }).map(n => n.id), ["T2"]);
  assert.deepStrictEqual(Testify.filter(c, { has: "todo" }).map(n => n.id), ["T3"]);
  assert.deepStrictEqual(Testify.tags(c), [{ tag: "landlord", count: 1 }, { tag: "landlord/repairs", count: 1 }]);
  const heat = Testify.heatmap(c, { days: 30, today: new Date(2099, 2, 4) });
  assert.strictEqual(heat.length, 30);
  assert.strictEqual(heat[heat.length - 1].day, "2099-03-04");
  assert.strictEqual(heat.find(h => h.day === "2099-02-20").count, 1);
});

test("html is safe and renders lists, to-dos, links and tags; toggleTodo", () => {
  const h = Testify.html("<script>x</script> **bold** *it* `c` https://ex.com/a. #tag\n- [ ] one\n- [x] two\n- plain");
  assert.ok(!h.includes("<script>"));
  assert.ok(h.includes("&lt;script&gt;"));
  assert.ok(h.includes("<strong>bold</strong>") && h.includes("<em>it</em>") && h.includes("<code>c</code>"));
  assert.ok(h.includes('href="https://ex.com/a"'));
  assert.ok(h.includes('data-tag="tag"'));
  assert.ok(h.includes('data-line="1"') && h.includes('data-line="2" checked'));
  assert.ok(h.includes("<li>plain</li>"));
  assert.strictEqual(Testify.toggleTodo("a\n- [ ] b", 1), "a\n- [x] b");
  assert.strictEqual(Testify.toggleTodo("a\n- [x] b", 1), "a\n- [ ] b");
  assert.strictEqual(Testify.toggleTodo("a", 0), "a");
  assert.ok(!Testify.html('#x" onclick="y').includes('" onclick'));
});

test("toFact drops tags and to-do marks; canonical is stable", () => {
  const c = {};
  const n = Testify.add(c, { text: "Pat said rent is late #landlord\n- [ ] save the text", at: "2099-01-02T08:00" }, { now }).note;
  assert.deepStrictEqual(Testify.toFact(n), { date: "2099-01-02", event: "Pat said rent is late\nsave the text" });
  assert.strictEqual(Testify.canonical(n), Testify.canonical(JSON.parse(JSON.stringify(n))));
  n.text += "!";
  assert.notStrictEqual(Testify.canonical(n), Testify.canonical({ ...n, text: n.text.slice(0, -1) }));
});

test("fromMemos reads the API list and older exports, and skips ones already here", () => {
  const c = {};
  const api = { memos: [
    { name: "memos/abc", content: "From Memos #idea", createTime: "2098-12-01T10:00:00Z", pinned: true, state: "NORMAL" },
    { name: "memos/def", content: "Old one", displayTime: "2098-11-01T10:00:00Z", state: "ARCHIVED" },
    { name: "memos/empty", content: "" }
  ], nextPageToken: "" };
  const r = Testify.fromMemos(c, api);
  assert.strictEqual(r.notes.length, 2);
  assert.strictEqual(r.skipped, 1);
  assert.deepStrictEqual(r.notes[0], { text: "From Memos #idea", createdAt: "2098-12-01T10:00:00.000Z", pinned: true, archived: false, ref: "memos/abc" });
  assert.strictEqual(r.notes[1].archived, true);
  for (const f of r.notes) Testify.add(c, f, { source: "memos", ref: f.ref });
  assert.strictEqual(Testify.fromMemos(c, api).notes.length, 0);
  const old = Testify.fromMemos({}, [{ id: 7, content: "v0", createdTs: 4070908800, rowStatus: "NORMAL" }]);
  assert.strictEqual(old.notes[0].ref, "memos/7");
  assert.strictEqual(old.notes[0].createdAt.slice(0, 4), "2099");
});

test("forAgent and markdown", () => {
  const c = {};
  Testify.add(c, { text: "x".repeat(2000) + " #long" }, { now });
  const a = Testify.forAgent(c, { tag: "long" });
  assert.strictEqual(a.length, 1);
  assert.ok(a[0].text.length < 1600);
  assert.deepStrictEqual(a[0].tags, ["long"]);
  c.testify[0].sha256 = "f00";
  assert.ok(Testify.markdown(c).includes("## T1 ·") && Testify.markdown(c).includes("SHA-256 f00"));
});

test("a note can say when it happened, where and who was there; those are searched, fingerprinted and kept through edits", () => {
  const c = {};
  const plain = Testify.add(c, { text: "Call the clerk" }, { now: new Date("2026-05-01T15:00:00Z") }).note;
  const plainCanon = Testify.canonical(plain);
  assert.ok(!/where|who/.test(plainCanon), "a note without them keeps the fingerprint it always had");
  const n = Testify.add(c, { text: "He came to the door again #landlord", at: "2026-05-02 21:15", where: " 12 Elm St ", who: "Dana Reyes; Sam Poe" }, { now: new Date("2026-05-03T01:20:00Z") }).note;
  assert.deepStrictEqual([n.at, n.where, n.who], ["2026-05-02T21:15", "12 Elm St", ["Dana Reyes", "Sam Poe"]]);
  assert.match(Testify.canonical(n), /"where":"12 Elm St","who":\["Dana Reyes","Sam Poe"\]/);
  assert.strictEqual(Testify.dayOf(n), "2026-05-02");
  // found by the place, a person, a date range
  assert.deepStrictEqual(Testify.filter(c, { query: "elm" }).map(x => x.id), ["T2"]);
  assert.deepStrictEqual(Testify.filter(c, { person: "reyes" }).map(x => x.id), ["T2"]);
  assert.deepStrictEqual(Testify.filter(c, { from: "2026-05-02", to: "2026-05-02" }).map(x => x.id), ["T2"]);
  assert.deepStrictEqual(Testify.forAgent(c, { person: "poe" })[0].who, ["Dana Reyes", "Sam Poe"]);
  // the fact says where and who
  assert.strictEqual(Testify.toFact(n).event, "He came to the door again (at 12 Elm St; present: Dana Reyes, Sam Poe)");
  // an edit of the place alone is an edit: the earlier version is kept
  n.sha256 = "aaa";
  const out = Testify.edit(c, "T2", { where: "12 Elm Street", who: "" }, { now: new Date("2026-05-04T10:00:00Z") });
  assert.deepStrictEqual([out.note.where, out.note.who, out.note.sha256], ["12 Elm Street", undefined, ""]);
  assert.deepStrictEqual(out.note.history[0], { editedAt: "2026-05-04T10:00:00.000Z", sha256: "aaa", before: { text: n.text, files: [], at: "2026-05-02T21:15", where: "12 Elm St", who: ["Dana Reyes", "Sam Poe"] } });
  assert.strictEqual(Testify.edit(c, "T2", { at: "nonsense" }).unchanged, true);   // an unreadable date keeps the one it had
  assert.strictEqual(Testify.check(out.note, "zzz").state, "edited");
  out.note.sha256 = "bbb";
  assert.strictEqual(Testify.check(out.note, "zzz").state, "changed");
  assert.strictEqual(Testify.check(plain, "").state, "ok");
  // the printable log
  const log = Testify.logHtml({ ...c, caseInfo: { plaintiff: "A", defendant: "B" } }, Testify.filter(c), { person: "Reyes", labelOf: u => u });
  assert.match(log, /<h1>Notes log<\/h1><p>A v\. B<\/p><p>2 notes, all dates, involving Reyes\./);
  assert.match(log, /<td>T2<\/td><td>2026-05-02 21:15<\/td><td>He came to the door again #landlord<br><em>Where:<\/em> 12 Elm Street<\/td>/);
  assert.match(log, /Edited 1 time/);
});

test("the incident journal moves into Testify: same words, time, place, people and files, with its old id and fingerprint", () => {
  const c = {
    testify: [{ id: "T1", text: "An earlier note", createdAt: "2026-04-01T10:00:00.000Z", files: [], source: "computer", sha256: "t1", history: [], sent: {} }],
    journal: [
      { id: "J2", at: "2026-05-03T09:00", recordedAt: "2026-05-03T14:05:00.000Z", text: "Second", where: "", who: [], exhibits: [], source: "phone", sha256: "h2", history: [] },
      { id: "J1", at: "2026-05-02T21:15", recordedAt: "2026-05-03T01:20:00.000Z", text: "He came to the door", where: "12 Elm St", who: ["Dana Reyes"], exhibits: ["ex-1"], source: "computer", sha256: "h1",
        history: [{ editedAt: "2026-05-03T02:00:00.000Z", sha256: "h0", before: { at: "2026-05-02T21:00", text: "He came", where: "", who: [], exhibits: [] } }] },
      null, { id: "J3", text: "  " }
    ],
    timeline: [{ date: "2026-05-02", event: "He came to the door [Journal J1]", journal: "J1" }],
    civilProtection: { incidents: ["J1", "J2"] }
  };
  assert.strictEqual(Testify.takeJournal(c), 2);
  assert.strictEqual(c.journal, undefined);
  const [, a, b] = c.testify;
  assert.deepStrictEqual([a.id, a.journal, a.text, a.at, a.where, a.who, a.files, a.createdAt, a.source, a.sha256], ["T2", "J1", "He came to the door", "2026-05-02T21:15", "12 Elm St", ["Dana Reyes"], ["ex-1"], "2026-05-03T01:20:00.000Z", "computer", ""]);
  assert.deepStrictEqual(a.moved, { from: "journal", id: "J1", sha256: "h1", recordedAt: "2026-05-03T01:20:00.000Z" });
  assert.deepStrictEqual(a.history, [{ editedAt: "2026-05-03T02:00:00.000Z", sha256: "h0", before: { text: "He came", files: [], at: "2026-05-02T21:00" } }]);
  assert.deepStrictEqual([b.id, b.journal, b.source, b.where, b.who], ["T3", "J2", "phone", undefined, undefined]);
  // what pointed at an entry points at its note; the old id still finds it; a fact made from it is known
  assert.strictEqual(c.timeline[0].testify, "T2");
  assert.strictEqual(a.sent.fact, true);
  assert.deepStrictEqual(c.civilProtection.incidents, ["T2", "T3"]);
  assert.strictEqual(Testify.find(c, "J1"), a);
  assert.strictEqual(Testify.find(c, "j2"), b);
  assert.deepStrictEqual(Testify.filter(c, { query: "J1" }).map(n => n.id), ["T2"]);
  assert.match(Testify.logHtml(c, [a]), /in the journal: h1/);
  // once: nothing to move the second time, and a case without a journal is left alone
  assert.strictEqual(Testify.takeJournal(c), 0);
  assert.strictEqual(c.testify.length, 3);
  const none = {};
  assert.strictEqual(Testify.takeJournal(none), 0);
  assert.deepStrictEqual(none, {});
});
