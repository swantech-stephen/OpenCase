const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/counsel");

const base = () => ({ partyRole: "PLAINTIFF", caseInfo: { plaintiff: "Pat Doe", defendant: "Acme LLC", filingParty: "SELF", counselName: "",
  filerAddress: "1 Elm St", serveOnName: "Rory Sky, Esq., Counsel for Defendant", serveOnAddress: "2 Oak Ave" } });

test("current reads the case's details before any notice", () => {
  const c = base();
  assert.equal(C.current(c, "ours").proSe, true);
  assert.equal(C.current(c, "theirs").name, "Rory Sky");
});

test("our new lawyer's appearance is drafted, then filing it updates the filer and signature block", () => {
  const c = base();
  const e = C.record(c, { side: "ours", kind: "appearance", name: "Lee Park", bar: "123", firm: "Park Law", address: "9 Main St", email: "lee@park.test", effective: "2026-11-02" });
  assert.equal(e.status, "drafted");
  assert.equal(c.caseInfo.filingParty, "SELF");
  C.markFiled(c, e.id);
  assert.equal(c.caseInfo.filingParty, "REPRESENTED");
  assert.equal(c.caseInfo.counselName, "Lee Park");
  assert.equal(c.caseInfo.filerAddress, "9 Main St");
  const p = C.noticeParagraphs(e, { party: "Pat Doe", role: "Plaintiff", law: "GA" }).join(" ");
  assert.match(p, /Lee Park \(Bar No\. 123\) of Park Law enters an appearance as counsel for Plaintiff Pat Doe in this action under Uniform Superior Court Rule 4\.2/);
  assert.equal(C.title(e), "NOTICE OF APPEARANCE OF COUNSEL");
  // Withdrawal with no one new: back to pro se, prior named
  const w = C.record(c, { side: "ours", kind: "withdrawal", effective: "2026-12-01" });
  assert.equal(w.proSe, true);
  assert.equal(w.prior, "Lee Park, Park Law");
  C.markFiled(c, w.id);
  assert.equal(c.caseInfo.filingParty, "SELF");
  assert.equal(c.caseInfo.counselName, "");
  assert.match(C.noticeParagraphs(w, { party: "Pat Doe", role: "Plaintiff" }).join(" "), /Lee Park, Park Law gives notice of withdrawal.*represent themselves/);
  assert.equal(C.on(c, "ours", "2026-11-15").name, "Lee Park");
  assert.equal(C.on(c, "ours", "2026-12-05").proSe, true);
  assert.equal(C.on(c, "ours", "2026-10-01"), null);
});

test("their new lawyer updates who we serve right away", () => {
  const c = base();
  const e = C.record(c, { side: "theirs", kind: "substitution", name: "Kim Vale", firm: "Vale LLP", address: "5 Pine Rd" });
  assert.equal(e.status, "filed");
  assert.equal(e.prior, "Rory Sky");
  assert.equal(c.caseInfo.serveOnName, "Kim Vale, Esq., Counsel for Defendant");
  assert.equal(c.caseInfo.serveOnAddress, "Vale LLP\n5 Pine Rd");
  C.record(c, { side: "theirs", kind: "withdrawal" });
  assert.equal(c.caseInfo.serveOnName, "Acme LLC, Defendant (unrepresented)");
});
