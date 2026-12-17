const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../modules/sealing");

const caseWith = () => ({ documents: [
  { id: "Exhibit 1", name: "medical.pdf", tags: ["evidence"], production: { confidentiality: "confidential" }, pages: [{ rawText: "Visit notes." }] },
  { id: "Exhibit 2", name: "bank.pdf", tags: ["evidence"], pages: [{ rawText: "x" }, { rawText: "SSN 123-45-6789 on file." }] },
  { id: "Exhibit 3", name: "photo.jpg", tags: ["evidence"], pages: [{ rawText: "A porch." }] }
], drafts: [] });

test("needs lists designated documents and pages with personal info", () => {
  const c = caseWith();
  const n = S.needs(c);
  assert.deepEqual(n.map(x => x.id), ["Exhibit 1", "Exhibit 2"]);
  assert.equal(n[0].designated[0].by, "us");
  assert.deepEqual(n[1].pii, [{ kind: "ssn", label: "Social Security number", pages: [2] }]);
  assert.match(S.reasonText(n[0]), /designated confidential by us/);
  assert.match(S.reasonText(n[1]), /Social Security numbers on page 2/);
  assert.deepEqual(S.needs(c, { ids: ["Exhibit 2"] }).map(x => x.id), ["Exhibit 2"]);
});

test("a draft citing a private exhibit warns until its request is granted", () => {
  const c = caseWith();
  const html = "<p>See Ex. 2 and Exhibit 3.</p>";
  assert.deepEqual(S.warnings(c, html).map(w => w.id), ["Exhibit 2"]);
  const r = S.add(c, { exhibits: ["Exhibit 2"], mode: "redact", today: "2026-12-01" });
  assert.equal(r.id, "seal1");
  assert.equal(S.warnings(c, html)[0].request.status, "draft");
  S.setStatus(c, r.id, "granted", { today: "2026-12-10" });
  assert.deepEqual(S.warnings(c, html), []);
  assert.equal(c.sealing[0].ruledOn, "2026-12-10");
  assert.equal(S.setStatus(c, r.id, "bogus"), null);
  S.remove(c, r.id);
  assert.equal(S.warnings(c, html).length, 1);
});

test("the motion names the rule for the court and each exhibit's reason", () => {
  const items = [{ id: "Exhibit 1", name: "medical.pdf", why: "designated confidential by us under the protective order", designated: [{}] }];
  const seal = S.motionParagraphs({ mode: "seal", items, law: "GA", movant: "Plaintiff" }).join(" ");
  assert.match(seal, /under seal, under Uniform Superior Court Rule 21/);
  assert.match(seal, /Designated confidential by us/);
  assert.match(seal, /protective order entered in this case/);
  const red = S.motionParagraphs({ mode: "redact", items, law: "US" }).join(" ");
  assert.match(red, /redacted copies.*Fed\. R\. Civ\. P\. 5\.2\(a\)/);
});
