// Run with: npm test
// Prompt building, reply mapping, duplicate checks and the interrogatory limit for AI-drafted discovery,
// with a mocked AI provider. No network, no real keys.
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/discovery-ai");
const P = require("../modules/ai-providers");

function sampleCase() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Magnolia Landscaping LLC", defendant: "Crestview Commons Partners" },
    counts: [
      { id: "cnt-1", title: "Breach of Contract (Unpaid Invoices)", description: "Defendant failed to pay five invoices.", answer: "Denied. Failure of consideration." },
      { id: "cnt-2", title: "Unjust Enrichment", description: "Defendant kept the benefit of the work.", answer: "" }
    ],
    timeline: [
      { date: "Mar 3, 2026", event: "The parties signed a Landscaping Services Agreement. #[Exhibit 1, Pg 1]", status: "Admitted", response: "" },
      { date: "", event: "", status: "Pending", response: "" },
      { date: "Apr 30, 2026", event: "Plaintiff issued Invoice #1042 for $9,700.", status: "Denied", response: "Answer, Pg 1: lacks knowledge" },
      "Defendant terminated the Agreement without notice."
    ],
    exhibits: [
      { id: "Exhibit 1", description: "Signed Landscaping Services Agreement dated March 3, 2026.", userDescription: "", relevance: "Shows the payment terms.", pages: [{ imageBase64: "data:image/png;base64,SECRETPIXELS", rawText: "full page text" }] },
      { id: "Exhibit 2", description: "Pending AI analysis...", pages: [{ imageBase64: "data:image/png;base64,MOREPIXELS" }] },
      { id: "Exhibit 3", description: "Invoice #1042 dated April 30, 2026.", userDescription: "Invoice for April mowing and mulch.", relevance: "" }
    ],
    interrogatories: [],
    documentRequests: []
  };
}

const reply = (items) => ({ items });
const item = (text, targetType = "count", targetNumber = 1, reason = "Because.") => ({ text, targetType, targetNumber, reason });

// --- Prompt building ---------------------------------------------------------------------------

test("the context holds counts with answers, numbered facts with statuses, and exhibit descriptions", () => {
  const ctx = D.buildContext(sampleCase());
  assert.equal(ctx.ourRole, "Plaintiff");
  assert.equal(ctx.opposingRole, "Defendant");
  assert.equal(ctx.opposingName, "Crestview Commons Partners");
  assert.deepEqual(ctx.counts.map(c => c.number), [1, 2]);
  assert.equal(ctx.counts[0].answer, "Denied. Failure of consideration.");
  // The blank timeline item is skipped, so numbering matches the requests for admission
  assert.deepEqual(ctx.facts.map(f => [f.number, f.status]), [[1, "Admitted"], [2, "Denied"], [3, "Pending"]]);
  assert.equal(ctx.facts[2].event, "Defendant terminated the Agreement without notice.");
});

test("exhibits use the user's description first and skip ones still waiting for analysis", () => {
  const ctx = D.buildContext(sampleCase());
  assert.deepEqual(ctx.exhibits.map(e => e.id), ["Exhibit 1", "Exhibit 3"]);
  assert.equal(ctx.exhibits[1].description, "Invoice for April mowing and mulch.");
});

test("the messages never contain page images or page text", () => {
  const messages = D.buildMessages({ kind: "interrogatories", ctx: D.buildContext(sampleCase()), existing: [], count: 8 });
  const all = JSON.stringify(messages);
  assert.ok(!all.includes("SECRETPIXELS"));
  assert.ok(!all.includes("MOREPIXELS"));
  assert.ok(!all.includes("base64"));
  assert.ok(!all.includes("full page text"));
  assert.ok(all.includes("Signed Landscaping Services Agreement"));
  assert.equal(messages[0].role, "system");
  assert.equal(messages[1].role, "user");
});

test("the prompt carries the role, the count answers, fact statuses and the number requested", () => {
  const [system, user] = D.buildMessages({ kind: "interrogatories", ctx: D.buildContext(sampleCase()), existing: [], count: 7 });
  assert.match(system.content, /at most 7 interrogatories/);
  assert.match(system.content, /lettered subparts/);
  assert.match(user.content, /WE REPRESENT THE PLAINTIFF \(Magnolia Landscaping LLC\)/);
  assert.match(user.content, /1\. Breach of Contract \(Unpaid Invoices\): Defendant failed to pay five invoices\.\n\s+Answer or defense: Denied\. Failure of consideration\./);
  assert.match(user.content, /2\. \[Apr 30, 2026\] Plaintiff issued Invoice #1042 for \$9,700\. \(Denied; note: Answer, Pg 1: lacks knowledge\)/);
  assert.match(user.content, /Answer or defense: \(none yet\)/);
});

test("a defendant is told who the other side is", () => {
  const data = sampleCase();
  data.partyRole = "DEFENDANT";
  const ctx = D.buildContext(data);
  assert.equal(ctx.ourName, "Crestview Commons Partners");
  const [system, user] = D.buildMessages({ kind: "documentRequests", ctx, existing: [], count: 5 });
  assert.match(user.content, /WE REPRESENT THE DEFENDANT/);
  assert.match(user.content, /THE OTHER SIDE IS THE PLAINTIFF/);
  assert.match(system.content, /requests for production of documents/);
  assert.match(system.content, /at most 5 requests for production/);
  assert.ok(!/lettered subparts/.test(system.content));
});

test("existing items are listed so the AI can avoid them", () => {
  const messages = D.buildMessages({ kind: "interrogatories", ctx: D.buildContext(sampleCase()), existing: ["Identify every witness to the signing."], count: 5 });
  assert.match(messages[0].content, /Do not repeat/);
  assert.match(messages[1].content, /ALREADY DRAFTED[^]*1\. Identify every witness to the signing\./);
});

test("an empty case is recognised so no request is sent", () => {
  assert.equal(D.isEmptyContext(D.buildContext({ counts: [], timeline: [], exhibits: [] })), true);
  assert.equal(D.isEmptyContext(D.buildContext(sampleCase())), false);
});

// --- Schema ------------------------------------------------------------------------------------

test("the schema is strict and asks for text, target and reason on every item", () => {
  const rog = D.buildSchema("interrogatories");
  const rfp = D.buildSchema("documentRequests");
  assert.notEqual(rog.json_schema.name, rfp.json_schema.name);
  const itemSchema = rog.json_schema.schema.properties.items.items;
  assert.deepEqual(itemSchema.required, ["text", "targetType", "targetNumber", "reason"]);
  assert.deepEqual(itemSchema.properties.targetType.enum, ["count", "fact", "exhibit", "general"]);
  assert.equal(itemSchema.additionalProperties, false);
  assert.equal(rog.json_schema.strict, true);
});

test("the provider layer accepts the schema for every provider", () => {
  const format = D.buildSchema("interrogatories");
  Object.keys(P.PROVIDERS).forEach(id => {
    assert.doesNotThrow(() => JSON.stringify(P.buildRequest(id, { model: "m", baseUrl: "http://localhost:1/v1" }, "key", { messages: [{ role: "user", content: "hi" }], temperature: 0.4, response_format: format })), id);
  });
});

// --- Mapping replies ---------------------------------------------------------------------------

test("each proposal is tied to the count, fact or exhibit it targets", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([
    item("State every fact supporting your contention that consideration failed.", "count", 1, "Their defense to Count 1."),
    item("Explain the basis for denying that Invoice #1042 was issued.", "fact", 2, "Fact 2 was denied."),
    item("Identify who prepared the invoice for the April work.", "exhibit", 3, "Exhibit 3 is the invoice.")
  ]), { kind: "interrogatories", ctx });
  assert.deepEqual(out.items.map(i => i.targetLabel), [
    "Count 1: Breach of Contract (Unpaid Invoices)",
    "Fact 2: Plaintiff issued Invoice #1042 for $9,700.",
    "Exhibit 3"
  ]);
  assert.equal(out.items[0].reason, "Their defense to Count 1.");
  assert.deepEqual(out.items.map(i => i.id), ["draft-1", "draft-2", "draft-3"]);
});

test("exhibit tags are left out of a fact's label", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([item("Identify who signed for Defendant.", "fact", 1)]), { kind: "interrogatories", ctx });
  assert.equal(out.items[0].targetLabel, "Fact 1: The parties signed a Landscaping Services Agreement.");
});

test("a target that isn't in the case becomes the case as a whole", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([
    item("Identify each person with knowledge of the Agreement.", "count", 9),
    item("Describe every payment made under the Agreement.", "invoice", 1),
    item("Identify all insurance that applies.", "general", 0)
  ]), { kind: "interrogatories", ctx });
  assert.deepEqual(out.items.map(i => [i.targetType, i.targetNumber, i.targetLabel]), [
    ["general", null, "The case as a whole"],
    ["general", null, "The case as a whole"],
    ["general", null, "The case as a whole"]
  ]);
});

test("items without text and replies that aren't lists are dropped", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([item("   "), { reason: "no text" }, null, item("Identify every witness to the termination.", "fact", 3)]), { kind: "interrogatories", ctx });
  assert.equal(out.items.length, 1);
  assert.equal(out.invalid, 3);
  assert.deepEqual(D.normalizeReply(null, { kind: "interrogatories", ctx }).items, []);
  assert.deepEqual(D.normalizeReply({ items: "nope" }, { kind: "interrogatories", ctx }).items, []);
});

test("whitespace is tidied and the reason is cut to one short line", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([item("Identify   every\nwitness.", "count", 1, "x".repeat(500))]), { kind: "interrogatories", ctx });
  assert.equal(out.items[0].text, "Identify every witness.");
  assert.ok(out.items[0].reason.length <= 200);
});

// --- Duplicates --------------------------------------------------------------------------------

test("a proposal that repeats an existing item is left out and counted", () => {
  const ctx = D.buildContext(sampleCase());
  const existing = ["Identify all persons known to Defendant who have personal knowledge of the Agreement."];
  const out = D.normalizeReply(reply([
    item("Identify all persons known to Defendant who have personal knowledge of the Agreement.", "general", 0),
    item("Identify every person known to the Defendant with personal knowledge of the Agreement.", "general", 0),
    item("State the basis for denying Invoice #1042.", "fact", 2)
  ]), { kind: "interrogatories", ctx, existing });
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].text, "State the basis for denying Invoice #1042.");
  assert.equal(out.duplicates.length, 2);
  assert.equal(out.duplicates[0].of, existing[0]);
});

test("a proposal that repeats an earlier proposal in the same reply is left out", () => {
  const ctx = D.buildContext(sampleCase());
  const out = D.normalizeReply(reply([
    item("Describe all efforts you made to pay Invoice #1042.", "fact", 2),
    item("Describe all efforts you made to pay Invoice #1042", "fact", 2)
  ]), { kind: "interrogatories", ctx });
  assert.equal(out.items.length, 1);
  assert.equal(out.duplicates.length, 1);
});

test("different questions on the same subject are not treated as duplicates", () => {
  assert.ok(D.similarity("Identify every person who attended the March 3 meeting.", "State the date and amount of every payment made on Invoice #1042.") < D.DUPLICATE_SIMILARITY);
  assert.ok(D.similarity("State all facts supporting your denial of Count 1.", "Identify all documents supporting your denial of Count 1.") < D.DUPLICATE_SIMILARITY);
  assert.equal(D.similarity("", "anything"), 0);
});

test("requests for production are checked the same way", () => {
  const ctx = D.buildContext(sampleCase());
  const existing = ["All invoices, receipts and payment records for the landscaping work."];
  const out = D.normalizeReply(reply([
    item("All invoices, receipts, and payment records for the landscaping work.", "general", 0),
    item("All emails between your property manager and any employee of Plaintiff about the quality of the work.", "fact", 3)
  ]), { kind: "documentRequests", ctx, existing });
  assert.equal(out.items.length, 1);
  assert.match(out.items[0].text, /^All emails/);
});

test("no more than the requested number of new items are kept", () => {
  const ctx = D.buildContext(sampleCase());
  const many = Array.from({ length: 6 }, (_, i) => item(`Identify the person who prepared invoice number ${i + 100} for unique reason ${"zyxwvu"[i]}${i}.`, "general", 0));
  const out = D.normalizeReply(reply(many), { kind: "interrogatories", ctx, max: 4 });
  assert.equal(out.items.length, 4);
});

// --- The limit ---------------------------------------------------------------------------------

test("the interrogatory limit defaults to 25 and can be set per case", () => {
  const data = sampleCase();
  assert.equal(D.limitFor(data, "interrogatories"), 25);
  D.setLimit(data, "interrogatories", "50");
  assert.equal(D.limitFor(data, "interrogatories"), 50);
  D.setLimit(data, "interrogatories", "abc");
  assert.equal(D.limitFor(data, "interrogatories"), 25);
  D.setLimit(data, "interrogatories", -3);
  assert.equal(D.limitFor(data, "interrogatories"), 25);
  D.setLimit(data, "interrogatories", 1.5);
  assert.equal(D.limitFor(data, "interrogatories"), 25);
});

test("requests for production have no limit", () => {
  const data = sampleCase();
  assert.equal(D.limitFor(data, "documentRequests"), null);
  D.setLimit(data, "documentRequests", 5);
  assert.equal(D.limitFor(data, "documentRequests"), null);
  const status = D.capStatus({ existing: ["a", "b"], adding: ["c"], limit: null });
  assert.equal(status.over, false);
  assert.equal(status.remaining, null);
});

test("lettered subparts each count toward the limit", () => {
  assert.equal(D.weight("Identify every witness."), 1);
  assert.equal(D.weight("For each payment, state (a) the date, (b) the amount, and (c) the method."), 3);
  assert.equal(D.weight("See paragraph (a) of the Agreement."), 1);
  assert.equal(D.weight("State (a) the date and (A) the time."), 1);
});

test("the status says when the set would go over the limit", () => {
  const existing = Array.from({ length: 20 }, (_, i) => `Question ${i}`);
  assert.deepEqual(D.capStatus({ existing, adding: ["a", "b", "c", "d", "e"], limit: 25 }), { limit: 25, used: 20, adding: 5, total: 25, over: false, remaining: 5 });
  const over = D.capStatus({ existing, adding: ["a", "b", "c", "d", "e", "f"], limit: 25 });
  assert.equal(over.over, true);
  assert.equal(over.total, 26);
  // Subparts count: one question with three parts adds three, so 3 + 3 more questions is 6
  assert.equal(D.capStatus({ existing, adding: ["Describe (a) x, (b) y, (c) z.", "b", "c", "d"], limit: 25 }).total, 26);
  assert.equal(D.capStatus({ existing, adding: [], limit: 15 }).remaining, 0);
});

test("the number asked for fits the room left under the limit", () => {
  const ten = Array.from({ length: 10 }, (_, i) => `Q${i}`);
  assert.equal(D.proposalCount("interrogatories", [], 25), 12);
  assert.equal(D.proposalCount("interrogatories", ten, 25), 12);
  assert.equal(D.proposalCount("interrogatories", ten, 15), 5);
  assert.equal(D.proposalCount("interrogatories", ten, 12), 2);
  assert.equal(D.proposalCount("interrogatories", ten, 10), 5);   // at the limit: a few, flagged in the review
  assert.equal(D.proposalCount("documentRequests", ten, null), 10);
});

// --- Adding to the case ------------------------------------------------------------------------

test("added items become discovery items on our side with no response", () => {
  const data = sampleCase();
  data.interrogatories.push({ id: "dsc-old", text: "Identify every witness to the signing.", response: "Mr. Hale" });
  let n = 0;
  const out = D.addItems(data, "interrogatories", ["  State the basis for denying Invoice #1042.  ", "Describe every payment made."], () => `dsc-new-${++n}`);
  assert.deepEqual(out, { added: 2, skipped: 0 });
  assert.deepEqual(data.interrogatories.slice(1), [
    { id: "dsc-new-1", text: "State the basis for denying Invoice #1042.", response: "", servedBy: "PLAINTIFF", status: "Pending" },
    { id: "dsc-new-2", text: "Describe every payment made.", response: "", servedBy: "PLAINTIFF", status: "Pending" }
  ]);
  assert.equal(data.interrogatories[0].response, "Mr. Hale");
  assert.deepEqual(data.documentRequests, []);
});

test("an empty edit, or an edit that now matches an existing item, is skipped", () => {
  const data = sampleCase();
  data.documentRequests.push({ id: "dsc-1", text: "All photographs of the property.", response: "" });
  let n = 0;
  const out = D.addItems(data, "documentRequests", ["   ", "All photographs of the property!", "All emails about Invoice #1042.", "All emails about Invoice #1042."], () => `id-${++n}`);
  assert.deepEqual(out, { added: 1, skipped: 3 });
  assert.equal(data.documentRequests.length, 2);
});

// --- End to end with a mocked provider ---------------------------------------------------------

test("draftItems sends one request and returns checked proposals, asking for what fits the limit", async () => {
  const data = sampleCase();
  data.interrogatories = Array.from({ length: 21 }, (_, i) => ({ id: `d${i}`, text: `Existing question number ${i} about topic ${"abcdefghijklmnopqrstu"[i]}.`, response: "" }));
  const calls = [];
  const ask = async (messages, format) => {
    calls.push({ messages, format });
    return reply([
      item("State every fact supporting your contention that consideration failed.", "count", 1),
      item("Existing question number 3 about topic d.", "general", 0),
      item("Explain why you contend Invoice #1042 was never issued.", "fact", 2)
    ]);
  };
  const out = await D.draftItems({ kind: "interrogatories", caseData: data, ask });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].format.json_schema.name, "interrogatory_draft");
  assert.match(calls[0].messages[0].content, /at most 4 interrogatories/);
  assert.equal(out.requested, 4);
  assert.equal(out.limit, 25);
  assert.equal(out.items.length, 2);
  assert.equal(out.duplicates.length, 1);
});

test("draftItems passes a provider failure up so the caller can fall back", async () => {
  const ask = async () => { throw new Error("Couldn't reach LM Studio."); };
  await assert.rejects(D.draftItems({ kind: "documentRequests", caseData: sampleCase(), ask }), /Couldn't reach LM Studio/);
});

test("a small model's loose targets and a reply sent as text are still read", () => {
  const ctx = D.buildContext(sampleCase());
  const text = 'Here you go:\n```json\n' + JSON.stringify(reply([
    item("State every fact supporting your contention that consideration failed.", "Count", "Count 1"),
    item("Explain the basis for denying that Invoice #1042 was issued.", "chronology fact", "#2"),
    item("Identify who prepared the invoice for the April work.", "Evidence", "Exhibit 3")
  ])) + '\n```';
  const out = D.normalizeReply(text, { kind: "interrogatories", ctx });
  assert.deepEqual(out.items.map(i => [i.targetType, i.targetNumber]), [["count", 1], ["fact", 2], ["exhibit", 3]]);
});
