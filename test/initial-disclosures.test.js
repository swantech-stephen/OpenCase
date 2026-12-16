const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/initial-disclosures");
const T = require("../modules/doc-templates");
const ProSe = require("../modules/pro-se-guide");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" },
  people: [
    { id: "p1", name: "Ann Lee", role: "Party", contact: "12 Elm St", notes: "What happened on May 3" },
    { id: "p2", name: "Carol Diaz", role: "Witness", contact: "" },
    { id: "p3", name: "Dan Law", role: "Counsel" }
  ],
  timeline: [{ date: "2025-05-03", event: "Carol Diaz saw the crash" }],
  documents: [
    { uid: "d1", tags: ["evidence"], name: "texts with Bob.pdf", batesStart: "PLTF-000001", batesEnd: "PLTF-000010", pages: [] },
    { uid: "d2", tags: ["evidence", "Medical"], name: "ER visit.pdf", batesStart: "PLTF-000011", batesEnd: "PLTF-000020", pages: [] },
    { uid: "d3", tags: ["evidence"], name: "scan.pdf", pages: [] }
  ],
  damages: { lines: [{ id: "l1", category: "Medical expenses", description: "ER visit", amount: 125000, date: "2025-05-03", cite: "Exhibit 2" }], interest: { rate: 0 } }
});

test("people are parties, witnesses and experts, with what they know", () => {
  const p = D.peopleList(base());
  assert.deepStrictEqual(p.map(x => x.name), ["Ann Lee", "Carol Diaz"]);
  assert.strictEqual(p[0].subjects, "What happened on May 3");
  assert.match(p[1].subjects, /2025-05-03: Carol Diaz saw the crash/);
});

test("documents are grouped by their tag or a guess from the name, with Bates ranges", () => {
  const d = D.documentList(base());
  assert.deepStrictEqual(d.map(x => x.category), ["Medical", "Text messages", "Other documents"]);
  assert.strictEqual(d[1].bates, "PLTF-000001 through PLTF-000010");
  assert.deepStrictEqual(d[2].items, ["Exhibit 3 (scan.pdf)"]);
});

test("the template drafts every section, with placeholders where the case has nothing", () => {
  const c = base();
  const ctx = { activeRole: "Plaintiff", activeParty: "Ann Lee", opposingRole: "Defendant", opposingParty: "Bob Ray", plaintiff: "Ann Lee", defendant: "Bob Ray", info: { courtType: "U.S. District Court" }, jurisdiction: { id: "US" } };
  const chrome = { courtHeader: () => "", caption: () => "", titleBlock: t => `<h1>${t}</h1>`, signatureBlock: () => "", certificateOfService: () => "" };
  const html = T.render(T.get("initial-disclosures"), ctx, { inputs: {}, disclosures: D.build(c) }, chrome);
  assert.match(html, /INITIAL DISCLOSURES/);
  assert.match(html, /Carol Diaz<\/strong> \(witness\)\. Contact: \[address and telephone number\]/);
  assert.match(html, /Medical<\/strong> \(1 item, Bates PLTF-000011 through PLTF-000020\)/);
  assert.match(html, /Medical expenses<\/strong>: \$1,250\.00/);
  assert.match(html, /not aware of any insurance agreement/);
  const empty = T.render(T.get("initial-disclosures"), ctx, { inputs: { insurance: "Acme Mutual, policy 123, $100,000" }, disclosures: D.build({}) }, chrome);
  assert.match(empty, /\[name, address and telephone number/);
  assert.match(empty, /Acme Mutual, policy 123/);
});

test("after drafting, new people and documents raise a supplement reminder", () => {
  const c = base();
  assert.strictEqual(D.whatsNew(c), null);
  D.record(c, { now: new Date("2025-06-01T12:00:00Z") });
  assert.strictEqual(D.whatsNew(c).any, false);
  c.people.push({ id: "p4", name: "Eve Moss", role: "Witness" });
  c.documents.push({ uid: "d4", tags: ["evidence"], name: "photo.jpg", pages: [] });
  const fresh = D.whatsNew(c);
  assert.deepStrictEqual(fresh.people, ["Eve Moss"]);
  assert.deepStrictEqual(fresh.documents, ["Exhibit 4 (photo.jpg)"]);
  const step = ProSe.nextSteps(c, { limit: 0 }).find(s => s.id === "supplement-disclosures");
  assert.ok(step, "next steps include the reminder");
  assert.match(step.detail, /1 person \(Eve Moss\) and 1 document \(Exhibit 4 \(photo\.jpg\)\)/);
  assert.strictEqual(step.action.arg, "initial-disclosures");
});
