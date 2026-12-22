const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/agent-tool-router");

const mk = (name, description) => ({ type: "function", function: { name, description, parameters: { type: "object", properties: {} } } });
const tools = [
  ...R.CORE.map(n => mk(n, `Reads part of the case (${n}).`)),
  mk("redact_personal_info", "Blacks out social security numbers, birth dates and account numbers on the pages."),
  mk("draft_motion", "Drafts a motion from the case: to compel, to dismiss, for summary judgment."),
  mk("draft_deposition_outline", "Writes an outline of questions for a deposition of a witness."),
  mk("link_exhibits_to_request", "Links exhibits to a request for production."),
  ...Array.from({ length: 60 }, (_, i) => mk(`other_tool_${i}`, `Does unrelated thing number ${i}.`))
];
const names = tools.map(t => t.function.name);
const skills = [{ label: "Hide private numbers", description: "Find and black out identifiers before filing", tools: ["redact_personal_info"], prompt: "Find personal info and redact it." }];

test("a request is offered the core, the tools that match it, and find_tools", () => {
  const p = R.pick({ text: "black out the social security numbers before I file", tools, skills, max: 14 });
  assert.ok(p.names.includes("redact_personal_info"));
  assert.ok(p.names.includes("search_case") && p.names.includes("read_pages"));
  assert.ok(!p.names.includes("draft_deposition_outline"));
  assert.ok(p.names.length <= 14);
  assert.equal(p.tools[p.tools.length - 1].function.name, "find_tools");
  assert.equal(p.hidden, tools.length - p.names.length);
});

test("a tool named in the message, a skill's own prompt, and 'continue' after a request all bring their tools", () => {
  assert.ok(R.pick({ text: "use draft_motion for this", tools, max: 12 }).names.includes("draft_motion"));
  assert.ok(R.pick({ text: "Find personal info and redact it.", tools, skills, max: 12 }).names.includes("redact_personal_info"));
  assert.ok(R.pick({ text: "continue", recent: ["write a deposition outline for Bob"], tools, max: 12 }).names.includes("draft_deposition_outline"));
  assert.ok(R.pick({ text: "hello", tools, max: 12, must: ["link_exhibits_to_request"] }).names.includes("link_exhibits_to_request"));
});

test("unlimited, or a list that already fits, offers everything and no find_tools", () => {
  const all = R.pick({ text: "anything", tools, max: Infinity });
  assert.equal(all.names.length, tools.length);
  assert.equal(all.hidden, 0);
  assert.ok(!all.tools.some(t => t.function.name === "find_tools"));
  assert.equal(R.pick({ text: "x", tools: tools.slice(0, 5), max: 16 }).names.length, 5);
});

test("find_tools finds a tool from a few words, using the skill's wording too", () => {
  assert.equal(R.search("write a motion to compel", tools, skills, 3)[0].name, "draft_motion");
  assert.equal(R.search("hide private identifiers", tools, skills, 3)[0].name, "redact_personal_info");
  assert.equal(R.search("zebra xylophone", tools, skills).length, 0);
});

test("instruction lines about tools that aren't offered are left out", () => {
  const lines = ["Be careful.", "5. Use draft_motion to draft.", "6. Use redact_personal_info or draft_motion as needed.", "- other_tool_3: does a thing"];
  assert.deepEqual(R.guideFor(lines, ["redact_personal_info", "search_case"], names), ["Be careful.", "6. Use redact_personal_info or draft_motion as needed."]);
  assert.deepEqual(R.guideFor(lines, names, names), lines);
});

test("a misspelled tool name is repaired only when it's clear which tool is meant", () => {
  assert.equal(R.repairName("getExhibit", names), "get_exhibit");
  assert.equal(R.repairName("functions.draft_motion", names), "draft_motion");
  assert.equal(R.repairName("draft_motions", names), "draft_motion");
  assert.equal(R.repairName("other_tool_", names), null);
  assert.equal(R.repairName("banana", names), null);
  assert.ok(R.nearest("draft_a_motion", names).includes("draft_motion"));
});

test("tool calls written as text are read; ordinary JSON in an answer is not", () => {
  const one = R.textToolCalls('Sure.\n```json\n{"name": "get_exhibit", "arguments": {"exhibit": "3"}}\n```', names);
  assert.equal(one.length, 1);
  assert.equal(one[0].function.name, "get_exhibit");
  assert.deepEqual(JSON.parse(one[0].function.arguments), { exhibit: "3" });
  assert.equal(R.textToolCalls('<tool_call>{"tool": "searchCase", "args": {"query": "roof"}}</tool_call>', names)[0].function.name, "search_case");
  assert.equal(R.textToolCalls('<think>{"name":"get_exhibit"}</think>The answer is {"total": 5}.', names).length, 0);
  assert.equal(R.textToolCalls('{"name": "Bob", "arguments": "none"}', names).length, 0);
  assert.equal(R.textToolCalls('{"tool_calls": [{"function": {"name": "read_pages", "arguments": "{\\"document\\": \\"Answer\\"}"}}]}', names)[0].function.name, "read_pages");
});

test("a long result is cut with a note, and the same call a third time is caught", () => {
  const cut = R.clipResult({ text: "x".repeat(50000) }, 1000);
  assert.ok(cut.length < 1200 && /cut: \d+ more characters/.test(cut));
  assert.equal(R.clipResult({ ok: true }), '{"ok":true}');
  const seen = new Map();
  const call = { function: { name: "get_exhibit", arguments: '{"exhibit": "3"}' } };
  assert.equal(R.sameCall(seen, call), false);
  assert.equal(R.sameCall(seen, { function: { name: "get_exhibit", arguments: '{"exhibit":"3"}' } }), false);
  assert.equal(R.sameCall(seen, call), true);
  assert.equal(R.sameCall(seen, { function: { name: "get_exhibit", arguments: '{"exhibit": "4"}' } }), false);
});

const schema = { type: "object", properties: {
  exhibit_id: { type: "string", description: "The exhibit" }, pages: { type: "array", items: { type: "integer" } },
  accept: { type: "boolean" }, kind: { type: "string", enum: ["admissions", "interrogatories"] }, fact: { type: "integer" },
  names: { type: "array", items: { type: "string" } },
  tasks: { type: "array", items: { type: "object", properties: { title: { type: "string" } } } }
}, required: ["exhibit_id", "kind"] };

test("arguments a small model got nearly right are mended against the schema", () => {
  const r = R.repairArgs(schema, JSON.stringify({ exhibitId: 3, pages: "2", accept: "yes", Kind: "Admissions", fact: "No. 4", names: "Ann, Bob", tasks: '[{"Title":"a"}]', other: 1 }));
  assert.deepEqual(r.args, { exhibit_id: "3", pages: [2], accept: true, kind: "admissions", fact: 4, names: ["Ann", "Bob"], tasks: [{ title: "a" }], other: 1 });
  assert.ok(r.fixed.includes("exhibitId: read as exhibit_id"));
  assert.deepEqual(r.missing, []);
});

test("good arguments are left alone, and missing required ones are named with what they are for", () => {
  const good = { exhibit_id: "Exhibit 3", kind: "admissions", pages: [1, 2], accept: false };
  const r = R.repairArgs(schema, good);
  assert.deepEqual(r.args, good);
  assert.deepEqual(r.fixed, []);
  assert.deepEqual(R.repairArgs(schema, "{}").missing, ["exhibit_id (The exhibit)", "kind"]);
  // Text that isn't a number, an unknown option and unreadable JSON are passed through for the tool to answer
  assert.equal(R.repairArgs(schema, { exhibit_id: "x", kind: "nonsense", fact: "the second one" }).args.fact, "the second one");
  assert.equal(R.repairArgs(schema, { exhibit_id: "x", kind: "nonsense" }).args.kind, "nonsense");
  assert.equal(R.repairArgs(schema, "{not json").args, "{not json");
  // A parameter isn't renamed onto one that was also given
  assert.deepEqual(R.repairArgs(schema, { exhibit_id: "a", exhibitId: "b", kind: "admissions" }).args, { exhibit_id: "a", exhibitId: "b", kind: "admissions" });
});

test("a message that fits a skill brings that skill's tools even when many tools share its words", () => {
  // Twenty tools all about witnesses crowd the word matches; the "Find people" skill still wins on its label
  const crowd = Array.from({ length: 20 }, (_, i) => mk(`witness_tool_${i}`, `Witness witnesses witness list number ${i}.`));
  const all = [...tools, mk("get_people", "Lists the people in the case."), mk("propose_people", "Proposes people the documents name."), ...crowd];
  const sk = [
    ...skills,
    { label: "Find people", description: "Finds the witnesses, counsel and others the documents name, with what they know.", tools: ["get_people", "propose_people"] },
    ...crowd.map((t, i) => ({ label: `Report ${i}`, description: "Lists witnesses for the pretrial order.", tools: [t.function.name] }))
  ];
  const p = R.pick({ text: "find the witnesses", tools: all, skills: sk, max: 16 });
  assert.ok(p.names.includes("get_people") && p.names.includes("propose_people"), p.names.join(", "));
  assert.ok(p.names.includes("search_case"), "the core keeps its room");
  assert.deepEqual(R.skillMatches("find the witnesses", sk).map(m => m.skill.label), ["Find people"]);
  assert.deepEqual(R.skillMatches("nothing like it zzz", sk), []);
});

test("a result too long to send keeps its shape: long lists are cut to their first items, and it says which", () => {
  const big = {
    total: 1500,
    events: Array.from({ length: 1500 }, (_, i) => ({ number: i + 1, date: "2026-01-02", event: `Fact ${i + 1}: the adjuster inspected the roof and wrote a report.` })),
    people: Array.from({ length: 40 }, (_, i) => ({ name: `Person ${i}` })),
    note: "short"
  };
  const fit = R.fitResult(big, 14000);
  assert.ok(JSON.stringify(fit).length <= 14000 + 400, String(JSON.stringify(fit).length));
  assert.ok(JSON.stringify({ ...fit, cut: undefined }).length <= 14000);
  assert.equal(fit.total, 1500);
  assert.equal(fit.note, "short");
  assert.equal(fit.people.length, 40);                       // the small list is whole
  assert.ok(fit.events.length > 50 && fit.events.length < 1500);
  assert.equal(fit.events[0].number, 1);
  assert.match(fit.cut[0], new RegExp(`^events: the first ${fit.events.length} of 1500 are shown\\.$`));
  assert.match(fit.cut[fit.cut.length - 1], /too long to send whole/);
  assert.equal(big.events.length, 1500);                     // the tool's own result is left alone
  // What the model is sent is whole JSON
  assert.deepEqual(JSON.parse(R.clipResult(big, 14000)), fit);

  // Two long lists, a list inside an object, a long text and a bare list
  const two = R.fitResult({ a: Array.from({ length: 300 }, (_, i) => `item number ${i} `.repeat(4)), b: { rows: Array.from({ length: 300 }, (_, i) => ({ i, text: "word ".repeat(12) })) }, text: "x".repeat(30000) }, 8000);
  assert.ok(JSON.stringify({ ...two, cut: undefined }).length <= 8000, String(JSON.stringify(two).length));
  assert.ok(two.a.length >= 1 && two.b.rows.length >= 1 && /cut: \d+ more characters/.test(two.text));
  assert.equal(two.cut.length, 4);
  assert.ok(two.cut.some(n => /^b\.rows: the first \d+ of 300 are shown/.test(n)));
  const list = R.fitResult(Array.from({ length: 2000 }, (_, i) => ({ i, text: "word ".repeat(10) })), 5000);
  assert.ok(list.items.length > 10 && /^items: the first \d+ of 2000/.test(list.cut[0]));

  // Fits already, or isn't a list or object: unchanged
  const small = { ok: true, items: [1, 2, 3] };
  assert.equal(R.fitResult(small, 14000), small);
  assert.equal(R.fitResult("x".repeat(99999), 100), "x".repeat(99999));
  assert.equal(R.fitResult(null), null);
});

test("a long list comes a page at a time, says how to get the next, and narrows by words", () => {
  const rows = Array.from({ length: 95 }, (_, i) => ({ label: `Request ${i + 1}`, text: i % 10 === 3 ? "the roof estimate" : "the lease" }));
  const first = R.page(rows, {}, { limit: 30, tool: "list_things", noun: "requests" });
  assert.equal(first.rows.length, 30);
  assert.deepEqual(first.info, { total: 95, from: 1, shown: 30, more: "65 more requests: call list_things again with from: 31, or narrow the list with a query." });
  // Following "from" reaches every row once, and the last page says nothing more
  let from = 1, seen = [], info;
  for (let guard = 0; guard < 10; guard++) {
    const p = R.page(rows, { from }, { limit: 30, tool: "list_things" });
    seen = seen.concat(p.rows.map(r => r.label));
    info = p.info;
    const m = /from: (\d+)/.exec(p.info.more || "");
    if (!m) break;
    from = Number(m[1]);
  }
  assert.equal(seen.length, 95);
  assert.equal(new Set(seen).size, 95);
  assert.equal(info.more, undefined);
  assert.equal(info.shown, 5);
  // Words: all of them, in any case; the count of matches comes with it
  const q = R.page(rows, { query: "ROOF estimate", limit: 4 }, { tool: "list_things", noun: "requests", text: r => `${r.label} ${r.text}` });
  assert.equal(q.info.matched, 10);
  assert.equal(q.rows.length, 4);
  assert.ok(q.rows.every(r => r.text === "the roof estimate"));
  assert.match(q.info.more, /^6 more requests: call list_things again with from: 5 and the same query\.$/);
  // A short list is just the list
  assert.deepEqual(R.page(rows.slice(0, 3), {}, {}).info, { total: 3 });
  // Odd arguments don't break it
  assert.equal(R.page(rows, { from: "abc", limit: -4 }, { limit: 30 }).rows.length, 30);
  assert.equal(R.page(rows, { limit: 5000 }, { max: 40 }).rows.length, 40);
  assert.deepEqual(R.page(null, {}, {}), { rows: [], info: { total: 0 } });
  assert.equal(R.page(rows, { from: 500 }, {}).rows.length, 0);
});
