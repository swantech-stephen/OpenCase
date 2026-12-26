const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/testimony");

test("a chat message that tells what happened is kept; a request is not", () => {
  assert.equal(T.looksLikeTestimony("My landlord changed the locks on May 3 while I was at work."), true);
  assert.equal(T.looksLikeTestimony("He told me I had until Friday, then texted me that he never said that."), true);
  assert.equal(T.looksLikeTestimony("Draft a motion to compel for the second set of requests"), false);
  assert.equal(T.looksLikeTestimony("What is a request for admission?"), false);
  assert.equal(T.looksLikeTestimony("ok"), false);
  assert.equal(T.looksLikeTestimony("What did I say about the roof leaking?"), false);
  // A question can carry facts, and those are the person's account
  assert.equal(T.looksLikeTestimony("Can you help? My landlord kept my $1,200 deposit after I moved out on June 30."), true);
});

test("record keeps the words exactly, once, with the date and where it was said", () => {
  const c = {};
  const text = "My landlord changed the locks on May 3 while I was at work.\nI called him twice.";
  const e = T.record(c, text, { at: Date.UTC(2026, 4, 4), ref: "chat" });
  assert.equal(e.text, text);
  assert.equal(e.source, "chat");
  assert.equal(T.record(c, "my landlord changed the locks on May 3, while I was at work. I called him twice!"), null, "the same words again aren't kept twice");
  assert.equal(T.record(c, "Draft a letter to the landlord"), null);
  assert.ok(T.record(c, "Draft a letter to the landlord", { source: "typed", force: true }));
  assert.equal(c.testimony.length, 2);
});

test("the interview's answers show with the question each answered, read live", () => {
  const c = { interview: { turns: [
    { role: "q", text: "What happened?", at: 1 },
    { role: "a", text: "He shoved me at the mailbox.", at: 2 },
    { role: "q", text: "When was that?", at: 3 },
    { role: "a", text: "(Skipped. Please ask about something else.)", at: 4 },
    { role: "q", text: "Who saw it?", at: 5 },
    { role: "a", text: "My neighbor Rosa.", at: 6 }
  ] } };
  T.record(c, "I typed this one myself about the mailbox.", { source: "typed", force: true, at: 4 });
  const all = T.all(c);
  assert.deepEqual(all.map(s => s.text), ["He shoved me at the mailbox.", "I typed this one myself about the mailbox.", "My neighbor Rosa."]);
  assert.equal(all[2].question, "Who saw it?");
  assert.equal(T.edit(c, all[0].id, "x").error.includes("interview"), true);
  assert.deepEqual(T.edit(c, all[1].id, "Edited words"), { ok: true });
  assert.equal(T.all(c)[1].text, "Edited words");
});

test("case memory: an agent's note waits for Keep; a person's note is kept", () => {
  const c = {};
  const a = T.addNote(c, "Exhibit 10's texts are from the second phone", { by: "agent", source: "chat, Dec 16" }).note;
  assert.equal(a.status, "pending");
  assert.equal(T.kept(c).length, 0);
  assert.equal(T.addNote(c, "exhibit 10's texts are from the second phone.", { by: "agent" }).duplicate, true);
  T.setNote(c, a.id, { status: "kept" });
  assert.equal(T.kept(c).length, 1);
  const b = T.addNote(c, "The property manager is the landlord's brother").note;
  assert.equal(b.status, "kept");
  assert.equal(T.addNote(c, " ").error, "Write the note first.");
  assert.deepEqual(T.removeNote(c, b.id), { ok: true });
  assert.deepEqual(T.counts(c), { statements: 0, notes: 1, pending: 0 });
});

test("search finds statements and notes by their words", () => {
  const c = {};
  T.record(c, "The roof leaked into my bedroom every time it rained in March.", { at: 1 });
  T.record(c, "I paid the rent by check on the first of every month.", { at: 2 });
  T.addNote(c, "Rent checks are in the blue folder");
  const r = T.search(c, "rent check");
  assert.equal(r.statements.length, 1);
  assert.match(r.statements[0].text, /paid the rent/);
  assert.equal(r.notes.length, 1);
  assert.equal(T.search(c, "").statements[0].text.startsWith("I paid"), true, "newest first without a query");
});

test("the context block puts kept notes first and the statements that fit the question, under the cap", () => {
  const c = {};
  for (let i = 0; i < 40; i++) T.record(c, `On day ${i} I saw the neighbor's dog in my yard and I told him about it.`, { at: i + 1 });
  T.record(c, "My landlord changed the locks on May 3 while I was at work.", { at: 100 });
  T.addNote(c, "The landlord's brother manages the building");
  const block = T.contextBlock(c, { query: "when were the locks changed", budget: 600 });
  assert.ok(block.length <= 900, `block is ${block.length} characters`);
  assert.match(block, /^CASE MEMORY/);
  assert.match(block, /brother manages/);
  const told = block.split("WHAT THE USER HAS ALREADY TOLD YOU")[1];
  assert.match(told.split("\n")[1], /changed the locks/, "the statement that fits comes first");
  assert.match(block, /more statements, read them with read_my_statements/);
  assert.equal(T.contextBlock({}), "");
});

test("the sheet text lists every statement with its date and source", () => {
  const c = { interview: { turns: [{ role: "q", text: "What happened?", at: new Date(2026, 0, 2, 12).getTime() }, { role: "a", text: "He shoved me.", at: new Date(2026, 0, 2, 12).getTime() }] } };
  T.record(c, "I called the police on January 3.", { at: new Date(2026, 0, 3, 12).getTime() });
  const s = T.sheetText(c);
  assert.match(s, /1\. 2026-01-02 · Case interview\n   Question: What happened\?\n   He shoved me\./);
  assert.match(s, /2\. 2026-01-03 · Chat\n   I called the police on January 3\./);
});

test("reading adds nothing to the case", () => {
  const c = { timeline: [] };
  T.all(c); T.search(c, "x"); T.contextBlock(c, { query: "x" }); T.counts(c); T.sheetText(c);
  assert.deepEqual(Object.keys(c), ["timeline"]);
});

test("Testify notes are statements too: read live, not the archived, empty or already-sent ones", () => {
  const c = { testimony: [{ id: "st1", text: "The locks were changed on May 3.", source: "typed", at: Date.parse("2026-05-04"), ref: "Testify T2" }],
    testify: [
      { id: "T1", text: "Dale texted that the heat would be fixed Friday.", createdAt: "2026-04-02T15:00:00.000Z", at: "2026-04-01T09:30", where: "Unit 4", who: ["Dale"] },
      { id: "T2", text: "Locks changed.", createdAt: "2026-05-03T15:00:00.000Z" },
      { id: "T3", text: "Old note", createdAt: "2026-01-01T00:00:00.000Z", archived: true },
      { id: "T4", text: "  ", files: ["u1"], createdAt: "2026-01-02T00:00:00.000Z" }] };
  const before = JSON.stringify(c);
  const all = T.all(c);
  assert.deepEqual(all.map(s => s.id), ["tf-T1", "st1"]);
  assert.equal(all[0].source, "testify");
  assert.equal(all[0].note, "T1");
  assert.equal(all[0].text, "Dale texted that the heat would be fixed Friday.\n(Where: Unit 4. Who was there: Dale)");
  assert.equal(new Date(all[0].at).toISOString().slice(0, 10), "2026-04-01");
  assert.equal(JSON.stringify(c), before);                       // reading changes nothing
  assert.equal(T.all({}).length, 0);
  assert.match(T.contextBlock(c, { query: "heat" }), /\(2026-04-01, Testify\) Dale texted that the heat/);
  assert.equal(T.search(c, "heat").statements[0].id, "tf-T1");
  assert.equal(T.counts(c).statements, 2);
  assert.match(T.edit(c, "tf-T1", "x").error, /change it in Testify/);
  assert.match(T.remove(c, "tf-T1").error, /in Testify/);
});

test("a statement's day is the day where the person is, not UTC's", () => {
  const evening = new Date(2026, 4, 12, 21, 30).getTime();   // 9:30 pm local on May 12
  assert.equal(T.dayOf(evening), "2026-05-12");
  assert.equal(T.dayOf(0), "");
});
