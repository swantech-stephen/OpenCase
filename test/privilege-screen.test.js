// Privilege screen (#203): flags from wording and from counsel, weak hints alone don't flag, decisions stick
const test = require("node:test");
const assert = require("node:assert");
const PrivilegeScreen = require("../modules/privilege-screen");
const ProductionExport = require("../modules/production-export");

const page = text => ({ rawText: text });
const caseWith = exhibits => ({
  exhibits,
  people: [{ id: "p1", name: "Ann Lawyer", role: "Counsel", contact: "ann@lawfirm.test", aliases: [] }]
});

test("flags privilege wording and counsel, not a draft alone, strongest first", () => {
  const c = caseWith([
    { id: "Exhibit 1", pages: [page("Repair invoice for the roof."), page("Draft only.")] },
    { id: "Exhibit 2", pages: [page("Rent ledger"), page("PRIVILEGED & CONFIDENTIAL — attorney-client communication. Legal advice follows.")] },
    { id: "Exhibit 3", pages: [page("Forwarding the lease.")], metadata: [{ fields: { author: "Me", recipients: "ann@lawfirm.test" } }] }
  ]);
  const flags = PrivilegeScreen.screen(c);
  assert.deepStrictEqual(flags.map(f => f.label), ["Exhibit 2", "Exhibit 3"]);
  assert.deepStrictEqual(flags[0].pages, [2]);
  assert.match(PrivilegeScreen.describe(flags[0]), /“attorney-client” \(Pg 2\); “privileged” \(Pg 2\); “legal advice” \(Pg 2\)/);
  assert.match(flags[0].snippets[0].text, /attorney-client/);
  assert.match(flags[1].reasons[0].label, /counsel Ann Lawyer \(sender or recipient\)/);
  assert.strictEqual(PrivilegeScreen.basisFor(flags[0]), "Attorney-client privilege");
});

test("withholding, redacting and clearing decide a flag; new reasons reopen a cleared one", () => {
  const c = caseWith([
    { id: "Exhibit 1", pages: [page("Attorney work product.")] },
    { id: "Exhibit 2", pages: [page("Email to Ann Lawyer about the lease")] }
  ]);
  let [a, b] = PrivilegeScreen.screen(c);
  ProductionExport.setPrivilege(a.ex, { basis: PrivilegeScreen.basisFor(a) });
  PrivilegeScreen.clear(b.ex, b);
  assert.deepStrictEqual(PrivilegeScreen.screen(c).map(f => f.status), ["withheld", "cleared"]);
  assert.strictEqual(PrivilegeScreen.unreviewed(c).length, 0);
  c.exhibits[1].pages.push(page("This is privileged."));
  assert.deepStrictEqual(PrivilegeScreen.unreviewed(c).map(f => f.label), ["Exhibit 2"]);
  PrivilegeScreen.reopen(c.exhibits[0]);
  assert.strictEqual(ProductionExport.privilegeOf(c.exhibits[0]), null);
  assert.deepStrictEqual(PrivilegeScreen.unreviewed(c, [c.exhibits[0]]).map(f => f.label), ["Exhibit 1"]);
});
