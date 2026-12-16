// The reply check (#556): small models' almost-right JSON is repaired when that is safe, and what isn't is
// named field by field so the model can be asked again with exactly what was wrong.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/model-json");
const R = require("../modules/ai-retry");

const ANSWERS = {
  type: "object",
  properties: {
    paragraphs: { type: "array", items: { type: "object", properties: {
      number: { type: "integer" }, response: { type: "string", enum: ["Admitted", "Denied", "Without knowledge"] },
      quote: { type: "string" }, page: { type: ["integer", "null"] } }, required: ["number", "response", "quote", "page"] } },
    notes: { type: "array", items: { type: "string" } }
  },
  required: ["paragraphs", "notes"]
};

test("schemaOf finds the schema in either response_format shape", () => {
  assert.equal(M.schemaOf({ type: "json_schema", json_schema: { name: "x", schema: ANSWERS } }), ANSWERS);
  assert.equal(M.schemaOf({ type: "json_object", schema: ANSWERS }), ANSWERS);
  assert.equal(M.schemaOf({ type: "text" }), null);
  assert.equal(M.schemaOf(null), null);
});

test("check repairs the slips small models make, without changing the words", () => {
  // As a 3B model sent it: capitalised keys, a number in quotes, lower-case enum, one object for a list,
  // the notes left out and the page as "N/A"
  const reply = { Paragraphs: { Number: "54", response: "denied", quote: "  Defendant denies the allegations contained in Paragraph 54.  ", page: "n/a" } };
  const before = JSON.stringify(reply);
  const r = M.check(reply, ANSWERS);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.value, { paragraphs: [{ number: 54, response: "Denied", quote: "Defendant denies the allegations contained in Paragraph 54.", page: null }], notes: [] });
  assert.ok(r.repairs.length >= 5, r.repairs.join("; "));
  assert.equal(JSON.stringify(reply), before, "the input is not changed");
});

test("check keeps text with line breaks exactly as written", () => {
  const r = M.check({ paragraphs: [{ number: 1, response: "Admitted", quote: "  Line one.\n  Line two. ", page: 2 }], notes: [] }, ANSWERS);
  assert.equal(r.value.paragraphs[0].quote, "  Line one.\n  Line two. ");
});

test("check names what it can't fix, and schemaNote turns that into the retry note", () => {
  const r = M.check({ paragraphs: [{ number: "fifty", response: "Partly admitted", page: 3 }] }, ANSWERS);
  assert.deepEqual(r.problems, [
    'paragraphs[0].number must be integer (got "fifty")',
    'paragraphs[0].response must be one of "Admitted", "Denied", "Without knowledge" (got "Partly admitted")',
    "paragraphs[0].quote is missing"
  ]);
  const note = M.schemaNote(r.problems);
  assert.match(note, /didn't match/);
  assert.match(note, /- paragraphs\[0\]\.quote is missing/);
});

test("anyOf picks the branch that fits, and yes/no text becomes true/false", () => {
  const S = { anyOf: [{ type: "object", properties: { found: { type: "boolean" } }, required: ["found"] }, { type: "string" }] };
  assert.deepEqual(M.check({ found: "Yes" }, S).value, { found: true });
  assert.equal(M.check("nothing", S).value, "nothing");
  assert.equal(M.check([1], S).problems.length > 0, true);
});

test("a missing required field with a default is filled; no schema means no change", () => {
  const S = { type: "object", properties: { status: { type: "string", enum: ["open", "done"], default: "open" } }, required: ["status"] };
  assert.deepEqual(M.check({}, S).value, { status: "open" });
  assert.deepEqual(M.check({ a: 1 }, null), { value: { a: 1 }, repairs: [], problems: [] });
});

test("withRetry asks again with the field-by-field note, then keeps the repaired reading", async () => {
  const seen = [];
  const out = await R.withRetry((n, messages) => {
    seen.push(messages);
    const e = new Error("didn't fit"); e.badJson = true; e.reply = "{}"; e.schemaNote = "That JSON didn't match: - x is missing"; e.fallback = { x: n };
    throw e;
  }, { messages: [{ role: "user", content: "go" }], sleep: async () => {} });
  assert.deepEqual(out, { x: 2 });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].at(-1).content, "That JSON didn't match: - x is missing");
});

test("withRetry still fails a reply that was never JSON after one more ask", async () => {
  let calls = 0;
  await assert.rejects(R.withRetry(() => { calls++; const e = new Error("bad"); e.badJson = true; throw e; }, { sleep: async () => {} }), /bad/);
  assert.equal(calls, 2);
});
