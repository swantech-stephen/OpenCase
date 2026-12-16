// Discovery from the gaps (#576)
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-board");
const G = require("../modules/discovery-gaps");

function makeCase({ jurisdiction = "georgia", ours = 0 } = {}) {
  const c = {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray", jurisdiction },
    counts: [{ id: "cnt1", title: "Breach of contract", servedBy: "PLAINTIFF" }],
    timeline: [{ date: "2025-03-03", event: "Bob Ray signed the lease on March 3, 2025.", status: "Admitted", servedBy: "PLAINTIFF" }],
    interrogatories: Array.from({ length: ours }, (_, i) => ({ id: `i${i}`, text: `Question ${i}`, response: "", servedBy: "PLAINTIFF" })),
    documentRequests: []
  };
  const proven = B.addElement(c, "cnt1", "A valid contract existed").element;
  const gap = B.addElement(c, "cnt1", "Defendant failed to return the deposit").element;
  const fact = B.addCard(c, "event", B.uidOf(c.timeline[0], "ev"));
  B.connect(c, fact.id, B.addCard(c, "element", proven.id).id, "proves");
  return { c, gap, proven };
}

test("only the elements nothing proves are gaps, each with its board reference", () => {
  const { c, gap } = makeCase();
  const list = G.gaps(c);
  assert.deepEqual(list.map(g => [g.id, g.ref, g.text, g.status]), [[gap.id, "Count 1 element 2", "Defendant failed to return the deposit", "none"]]);
});

test("the court's limit and what we've used are counted; no known cap is null", () => {
  const { c } = makeCase({ ours: 23 });
  const lim = G.limits(c);
  assert.deepEqual([lim.interrogatory.limit, lim.interrogatory.used, lim.interrogatory.left], [25, 23, 2]);
  assert.match(lim.interrogatory.cite, /9-11-33/);
  assert.equal(lim.rfp.left, null);
  assert.equal(lim.rfa.used, 1);
});

test("template suggestions need no AI: one of each kind, worded from the element", () => {
  const { c, gap } = makeCase();
  const added = G.suggestTemplates(c);
  assert.deepEqual(added.map(s => s.kind), ["rfa", "interrogatory", "rfp"]);
  assert.ok(added.every(s => s.elementId === gap.id && s.status === "pending" && s.source === "template"));
  assert.equal(added[0].text, "Defendant failed to return the deposit.");
  assert.match(added[1].text, /^If you do not admit that Defendant failed to return the deposit, state every fact/);
  assert.equal(G.suggestTemplates(c).length, 0, "the same suggestions aren't made twice");
});

test("the model's suggestions are checked: known element and kind, no numbering or 'Admit that', no repeats", () => {
  const { c } = makeCase();
  c.documentRequests.push({ id: "r1", text: "All bank records for the deposit account.", response: "", servedBy: "PLAINTIFF" });
  const out = G.clean({ suggestions: [
    { element: "count 1 element 2", kind: "rfa", text: "Admit that Defendant kept the $1,200 deposit after March 31, 2025", why: "pins it" },
    { element: "Count 1 element 2", kind: "interrogatory", text: "Interrogatory No. 4: Identify every deduction you took from the deposit.", why: "" },
    { element: "Count 1 element 2", kind: "rfp", text: "All bank records for the deposit account.", why: "already served" },
    { element: "Count 9 element 1", kind: "rfp", text: "All emails about the lease and the deposit.", why: "no such element" },
    { element: "Count 1 element 2", kind: "deposition", text: "Depose Bob Ray about the deposit.", why: "not a kind" }
  ] }, c);
  assert.deepEqual(out.map(s => [s.kind, s.text]), [
    ["rfa", "Defendant kept the $1,200 deposit after March 31, 2025."],
    ["interrogatory", "Identify every deduction you took from the deposit."]
  ]);
});

test("the request names the gaps, the facts and the requests left", () => {
  const { c } = makeCase({ ours: 20 });
  const m = G.messages(c, G.gaps(c), { facts: ["Bob Ray signed the lease on March 3, 2025."], otherSide: "Defendant (Bob Ray)" });
  assert.match(m[0].content, /interrogatories: 5 left of 25 \(O\.C\.G\.A\. § 9-11-33\)/);
  assert.match(m[0].content, /no legal advice/);
  assert.match(m[1].content, /Count 1 element 2 \(Count 1: Breach of contract\): Defendant failed to return the deposit \[nothing proves it yet\]/);
  assert.match(m[1].content, /Bob Ray signed the lease/);
});

test("accepting adds the request to our discovery, linked to the element; it shows as asked until answered", () => {
  const { c, gap } = makeCase();
  const [rfa, rog, rfp] = G.suggestTemplates(c);
  assert.ok(!G.accept(c, rog.id).error);
  assert.ok(!G.accept(c, rfp.id).error);
  assert.ok(!G.accept(c, rfa.id).error);
  assert.equal(c.interrogatories.length, 1);
  assert.equal(c.interrogatories[0].servedBy, "PLAINTIFF");
  assert.equal(c.interrogatories[0].forElement, gap.id);
  assert.equal(c.documentRequests.length, 1);
  assert.equal(c.timeline.at(-1).event, "Defendant failed to return the deposit.");
  assert.equal(c.timeline.at(-1).fromGap, gap.id);
  assert.equal(G.pending(c).length, 0);

  let row = B.proofChart(c)[0].elements[1];
  assert.equal(row.status, "none");
  assert.equal(row.asked.length, 3);
  assert.match(B.gapAdvice(row), /Asked in discovery \(3\); waiting for their response/);

  // Their answer comes in: the interrogatory now counts as support; an admission makes the element admitted
  c.interrogatories[0].response = "Defendant kept $400 for cleaning.";
  row = B.proofChart(c)[0].elements[1];
  assert.equal(row.status, "supported");
  assert.equal(row.discovery.length, 1);
  c.timeline.at(-1).status = "Admitted";
  assert.equal(B.proofChart(c)[0].elements[1].status, "admitted");
});

test("accepting stops at the court's limit, and dismissing keeps it out", () => {
  const { c } = makeCase({ ours: 25 });
  const s = G.suggestTemplates(c);
  const rog = s.find(x => x.kind === "interrogatory");
  assert.match(G.accept(c, rog.id).error, /limit of 25 interrogatories \(O\.C\.G\.A\. § 9-11-33\) is reached/);
  assert.equal(c.interrogatories.length, 25);
  assert.equal(G.dismiss(c, rog.id), true);
  assert.equal(G.pending(c).length, 2);
  assert.equal(G.suggestTemplates(c).length, 0);
});
