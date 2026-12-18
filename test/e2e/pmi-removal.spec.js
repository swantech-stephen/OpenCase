// Remove PMI (#1009): loan, schedule dates, can ask now, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("remove PMI: schedule dates, can ask now, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPmiRemoval(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Remove PMI on a mortgage" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Servicer", "Home Loans");
  await fill("Closed on", "2020-01-15");
  await fill("Original value ($)", "400000");
  await fill("Original loan ($)", "360000");
  await fill("Rate (%)", "6");
  await expect(dialog.locator(".pmr-dates")).toContainText("2028-08-01");
  await expect(dialog.locator(".pmr-dates")).toContainText("$2,158.38");
  await fill("Balance ($)", "318000");
  await expect(dialog.locator(".pmr-dates")).toContainText("79.5%");
  await expect(dialog.locator(".pmr-dates")).toContainText("you can ask now");
  await dialog.getByLabel("Mortgage insurance documents").setInputFiles({ name: "statement.txt", mimeType: "text/plain", buffer: Buffer.from("Mortgage statement") });
  await expect(dialog.locator(".pmr-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.pmiRemoval?.servicer === "Home Loans").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: cancellation request" }).click();
  await expect(page.getByText("Drafted \"PMI cancellation request: Home Loans\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("pmi_removal");
    const r = await T.run({ set: { requestedOn: "2027-07-01" }, draft: "cfpb" }, ctx);
    return { midOn: r.result.analysis.midOn, drafted: r.result.drafted, bad: (await T.run({ set: { rate: "lots" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "pmi-removal").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ midOn: "2035-01-01", drafted: "CFPB complaint: Home Loans PMI", bad: "rate is the yearly interest rate in percent, like 6.5.", deadlines: [["pmr-auto", "2028-08-01"]] });
});
