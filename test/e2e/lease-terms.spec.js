// Lease key terms (#1190): read the lease, check each term against its quote and page, confirm, fill the renter
// tools, see the calendar dates, and ask what the lease says; the agent tool does the same
const { test, expect, openApp } = require("./helpers");

const P1 = "RESIDENTIAL LEASE AGREEMENT\nThis Lease is made between Hilltop Properties LLC (\"Landlord\") and Jordan Rivera (\"Tenant\").\n1. PREMISES. Landlord rents to Tenant the dwelling located at 412 Oak Street, Apt 3, Springfield for use as a residence.\n2. TERM. The term begins on August 1, 2026 and ends on July 31, 2027.\n3. RENT. Tenant shall pay monthly rent of $1,450.00, due on or before the 1st day of each month.\n4. LATE FEE. If rent is not paid by the 5th, Tenant shall pay a late fee of $75.";
const P2 = "5. SECURITY DEPOSIT. Tenant has paid a security deposit of $1,450.00.\n6. REPAIRS. Landlord shall maintain the plumbing, heating and electrical systems in good repair.\n7. ENTRY. Landlord may enter the premises with 24 hours notice, except in an emergency.\n8. PETS. No pets are allowed without Landlord's written consent.\n9. END OF TERM. Either party may end this Lease at the end of the term by giving sixty (60) days written notice. If neither does, the Lease continues month-to-month.";

test("read a lease, fix a term, confirm, fill the renter tools and ask", async ({ page }) => {
  await openApp(page);
  await page.evaluate(([a, b]) => {
    startEmptyCase();
    window.aiAvailable = false;
    CaseDocs.add(caseData, { name: "photos.pdf", pages: [{ rawText: "Kitchen ceiling leak photo" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "lease.pdf", description: "Signed lease", pages: [{ rawText: a }, { rawText: b }] }, "exhibit");
    reindexExhibits(); renderAll();
    caseData.leaseBreak = { landlord: "Typed By Me" };
    openLeaseTerms();
  }, [P1, P2]);
  const dlg = page.locator("dialog.app-dialog", { hasText: "My lease" });
  await expect(dlg.locator("[data-lt-pick]")).toHaveValue("1");
  await dlg.getByRole("button", { name: "Read the lease" }).click();
  await expect(dlg.getByLabel("Rent", { exact: true })).toHaveValue("1450.00");
  await expect(dlg.getByLabel("Ends")).toHaveValue("2027-07-31");
  await expect(dlg.getByLabel("Notice to end (days)")).toHaveValue("60");
  await expect(dlg.locator(".lt-table tr", { hasText: "Security deposit" }).locator(".lt-quote")).toContainText("Exhibit 2, Pg 2");
  await dlg.getByLabel("Tenant", { exact: true }).fill("Jordan A. Rivera");
  await dlg.getByLabel("Tenant", { exact: true }).blur();
  await expect.poll(() => page.evaluate(() => caseData.leaseTerms.terms.tenant.value)).toBe("Jordan A. Rivera");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  await dlg.getByRole("button", { name: "Confirm these terms" }).click();
  await expect(dlg.locator(".lt-ok")).toContainText("Confirmed");
  await expect(dlg.getByLabel("Rent", { exact: true })).toHaveAttribute("readonly", "");
  await expect(dlg.locator(".lt-fill li")).toHaveCount(5);
  await dlg.getByRole("button", { name: "Fill 5 tools" }).click();
  await expect(page.getByText(/Filled Breaking a lease early/)).toBeVisible();
  const got = await page.evaluate(() => ({ lb: LeaseBreak.read(caseData), dep: SecurityDeposit.read(caseData).amount, entry: LandlordEntry.read(caseData).noticeHours, dl: DeadlineRules.computeAll ? null : null }));
  expect(got.lb.landlord).toBe("Typed By Me");
  expect(got.lb.leaseEnd).toBe("2027-07-31");
  expect(got.dep).toBe(145000);
  expect(got.entry).toBe(24);
  await expect(dlg.locator(".lt-fill")).toContainText("already have these terms");

  await dlg.locator("[data-lt-q]").fill("can I have a cat");
  await dlg.locator("[data-lt-q]").press("Enter");
  await expect(dlg.locator(".lt-answers li").first()).toContainText("No pets are allowed");
  if (process.env.SHOT2) await dlg.screenshot({ path: process.env.SHOT2 });

  const r = await page.evaluate(async () => {
    const ctx = { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("lease_terms");
    const show = await t.run({ action: "show" }, ctx);
    const ask = await t.run({ action: "ask", question: "late fee" }, ctx);
    const set = await t.run({ action: "set", term: "rent", value: "1500" }, ctx);
    return { rent: show.result.lease.terms.rent.value, ask: ask.result.found[0].quote, setErr: set.error };
  });
  expect(r.rent).toBe("$1,450.00");
  expect(r.ask).toContain("late fee of $75");
  expect(r.setErr).toContain("Undo");
});
