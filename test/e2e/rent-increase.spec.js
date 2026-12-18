// Rent increase notice (#998): notice, rent, lease, cap, repair request, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("rent increase: notice, short notice, mid-lease, retaliation, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openRentIncrease(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Rent increase notice" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Landlord or manager", "Oak Street Rentals");
  await fill("Current rent ($/month)", "1500");
  await fill("New rent ($/month)", "1800");
  await expect(dialog.locator(".rin-total")).toContainText("$300.00 a month (20%), $3,600.00 a year");
  await fill("Notice received", "2099-11-01");
  await fill("Takes effect", "2099-12-01");
  await fill("Notice required (days)", "60");
  await expect(dialog.locator(".rin-warn")).toContainText("can't take effect before about 2099-12-31");
  await dialog.locator('select[data-rin="leaseKind"]').selectOption("fixed");
  await fill("Lease ends", "2100-03-31");
  await expect(dialog.locator(".rin-warn")).toContainText("before your lease ends");
  await dialog.getByLabel("Request date").fill("2099-10-01");
  await dialog.getByLabel("What you asked for or reported").fill("Asked to fix the heater");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".rin-list")).toContainText("close to the notice");
  await expect(dialog.locator(".rin-warn")).toContainText("possible retaliation");
  await dialog.getByLabel("Rent increase documents").setInputFiles({ name: "notice.txt", mimeType: "text/plain", buffer: Buffer.from("Notice of rent increase") });
  await expect(dialog.locator(".rin-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.rentIncrease?.landlord === "Oak Street Rentals").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: letter to the landlord" }).click();
  await expect(page.getByText("Drafted \"Rent increase: letter to Oak Street Rentals\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("rent_increase");
    const r = await T.run({ set: { capped: "yes", capPct: 10 }, add_complaint: { date: "2099-08-01", what: "Reported mold" }, draft: "board" }, ctx);
    return { over: r.result.analysis.overCap, requests: r.result.record.complaints.length, drafted: r.result.drafted, bad: (await T.run({ set: { capped: "maybe" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "rent-increase").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ over: true, requests: 2, drafted: "Rent increase: complaint to the rent board", bad: "capped is one of no, yes, unsure.",
    deadlines: [["rin-earliest", "2099-12-31"], ["rin-effective", "2099-12-01"], ["rin-lease", "2100-03-31"]] });
});
