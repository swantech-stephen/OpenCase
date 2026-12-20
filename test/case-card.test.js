const test = require("node:test");
const assert = require("node:assert");
const CaseCard = require("../modules/case-card");
const CA = require("../modules/companion-apps");

const caseData = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Ann Lee", defendant: "Acme Corp", caseNumber: "26-CV-0180", judge: "Hon. R. Diaz", county: "Cobb", courtType: "Superior Court",
    filingParty: "SELF", filerPhone: "(770) 555-0100", filerEmail: "ann@example.com", serveOnName: "Jo Park, Esq., Counsel for Defendant", serveOnAddress: "1 Main St, Atlanta, GA 30303 (404) 555-0199 jo@park.example" },
  clerkCalendarEvents: [
    { date: "2026-05-01", time: "9:00 AM", title: "Motion hearing", type: "hearing", location: "Courtroom 4B, 70 Haynes St, Marietta, GA" },
    { date: "2025-01-01", title: "Old status conference", type: "hearing" }
  ],
  people: [{ id: "p1", name: "Sam Witness", role: "Witness", contact: "sam@example.com 678-555-0111" }, { id: "p2", name: "Maybe Person", role: "Other", proposed: true }]
});

test("build: the who, where and when for the phone (#1168)", () => {
  const c = CaseCard.build(caseData(), { now: new Date("2026-04-01T12:00:00Z") });
  assert.equal(c.caseTitle, "Ann Lee v. Acme Corp");
  assert.equal(c.caseNumber, "26-CV-0180");
  assert.equal(c.court, "Superior Court, Cobb County");
  assert.equal(c.judge, "Hon. R. Diaz");
  const me = c.sides.find(s => s.mine);
  assert.deepEqual([me.role, me.name, me.phone, me.email, me.lawyer], ["Plaintiff", "Ann Lee", "(770) 555-0100", "ann@example.com", null]);
  const them = c.sides.find(s => !s.mine);
  assert.equal(them.lawyer.name, "Jo Park");
  assert.equal(them.lawyer.phone, "(404) 555-0199");
  assert.equal(them.lawyer.email, "jo@park.example");
  assert.doesNotMatch(them.lawyer.address, /555|@/);
  assert.deepEqual(c.dates.map(d => [d.date, d.title, d.place]), [["2026-05-01", "Motion hearing", "Courtroom 4B, 70 Haynes St, Marietta, GA"]]);
  assert.deepEqual(c.people.map(p => [p.name, p.phone, p.email]), [["Sam Witness", "678-555-0111", "sam@example.com"]]);
});

test("cleanCard keeps only plain, checked values", () => {
  const raw = CaseCard.build(caseData(), { now: new Date("2026-04-01T12:00:00Z") });
  const clean = CA.cleanConfig("card", raw);
  assert.deepEqual(clean, raw);
  const bad = CA.cleanCard({ caseTitle: "X v. Y", sides: [{ role: "Plaintiff", name: "X", phone: "javascript:alert(1)", email: "not an email", lawyer: { name: "L", email: "a@b.co", phone: "12" } }], dates: [{ date: "soon", title: "T" }, { date: "2026-01-02", title: "Ok" }], sentAt: "yesterday" });
  assert.equal(bad.sides[0].phone, "");
  assert.equal(bad.sides[0].email, "");
  assert.equal(bad.sides[0].lawyer.phone, "");
  assert.equal(bad.sides[0].lawyer.email, "a@b.co");
  assert.deepEqual(bad.dates.map(d => d.title), ["Ok"]);
  assert.equal(bad.sentAt, "");
  assert.deepEqual(CA.cleanCard({}), {});
});

test("the Case card app sends nothing and never goes to a helper", () => {
  const app = CA.find("card");
  assert.ok(app.noHelper && app.config);
  assert.ok(CA.cleanItem("card", { kind: "note", text: "hi" }, []).error);
  assert.ok(CA.scripts().includes("companion-card.js"));
  assert.ok(CA.hubApps().includes("card"));
});
