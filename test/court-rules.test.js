const test = require("node:test");
const assert = require("node:assert");
const CR = require("../modules/court-rules");

const LR = `LR 7.1 Motions. (D) Briefs. Absent prior permission of the Court, briefs filed in support of a motion shall not exceed twenty-five (25) pages. Reply briefs shall not exceed fifteen (15) pages. LR 5.1 Form. All documents shall be double-spaced and printed in Times New Roman 14-point type. Every discovery motion must include a certificate of conference stating that counsel conferred in good faith.`;

test("suggest: limits by filing type, font, size, spacing, required certificate, each with its sentence", () => {
  const rules = CR.suggest(LR, "Local Rules");
  const by = k => rules.filter(r => r.kind === k);
  assert.deepEqual(by("pages").map(r => [r.max, r.filingType]), [[25, "brief"], [15, "reply"]]);
  assert.equal(by("font")[0].value, "Times New Roman");
  assert.equal(by("fontSize")[0].min, 14);
  assert.equal(by("spacing")[0].value, "double");
  assert.equal(by("requires")[0].value, "Certificate of conference");
  assert.equal(by("requires")[0].filingType, "discovery");
  assert.match(by("pages")[1].quote, /Reply briefs/);
  assert.equal(by("pages")[0].source, "Local Rules");
});

test("counting leaves out caption, signature and certificate; pages estimated from spacing", () => {
  const text = "IN THE COURT\nDoe v. Acme\nMOTION TO COMPEL\n\nMOTION TO COMPEL\n\nOne two three four five.\n\nRespectfully submitted,\nJane Doe\n\nCERTIFICATE OF SERVICE\nI served it.";
  const body = CR.countableText(text, "Motion to Compel");
  assert.equal(body, "One two three four five.");
  assert.equal(CR.wordCount(body), 5);
  const long = Array.from({ length: 60 }, () => "x".repeat(300)).join("\n");
  assert.ok(CR.estimatePages(long, { spacing: 2 }) > CR.estimatePages(long, { spacing: 1 }));
  assert.equal(CR.estimatePages("", {}), 0);
});

test("check: applies rules by filing type and reports each", () => {
  const c = {};
  CR.add(c, { kind: "pages", max: 2, filingType: "motion" });
  CR.add(c, { kind: "pages", max: 1, filingType: "reply" });
  CR.add(c, { kind: "font", value: "Times New Roman" });
  CR.add(c, { kind: "spacing", value: "double" });
  CR.add(c, { kind: "requires", value: "Certificate of conference", filingType: "discovery" });
  assert.equal(CR.add(c, { kind: "pages" }).error, "Enter the limit.");
  const para = "word ".repeat(150).trim();
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.6;"><p>MOTION TO COMPEL</p>${Array.from({ length: 12 }, () => `<p>${para}</p>`).join("")}<p>Respectfully submitted,</p></div>`;
  const r = CR.check(CR.list(c), { type: "motion", title: "Motion to Compel", html });
  assert.deepEqual(r.results.map(x => x.rule.id), ["CR1", "CR3", "CR4", "CR5"]);
  assert.equal(r.counts.words, 1800);
  const byId = id => r.results.find(x => x.rule.id === id);
  assert.equal(byId("CR1").ok, false);
  assert.equal(byId("CR3").ok, true);
  assert.equal(byId("CR4").ok, false);
  assert.equal(byId("CR5").ok, false);
  assert.equal(r.failed, 3);
  assert.ok(CR.remove(c, "CR2"));
});
