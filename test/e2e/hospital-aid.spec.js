// Hospital financial assistance (#1020): eligibility, bills, early collection flagged, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("hospital aid: eligibility, early collection flagged, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openHospitalAid(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Hospital financial assistance" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Hospital", "St Mary");
  await dialog.getByLabel("Hospital type").selectOption("yes");
  await fill("Free care up to (% of poverty line)", "200");
  await fill("Discount up to (%)", "400");
  await fill("People in household", "3");
  await fill("Yearly household income ($)", "40000");
  await expect(dialog.locator(".hfa-total")).toContainText("150%");
  await expect(dialog.locator(".hfa-total")).toContainText("within free care");
  await dialog.getByLabel("Bill date").fill("2026-06-01");
  await dialog.getByLabel("Amount billed").fill("8000");
  await dialog.locator('[data-hfa-act="bill"]').click();
  await expect(dialog.locator(".hfa-next").first()).toContainText("apply by 2027-01-27");
  await dialog.locator("#hfaColDate").fill("2026-08-01");
  await dialog.getByLabel("What happened").selectOption("report");
  await dialog.getByLabel("By", { exact: true }).fill("ABC Collections");
  await dialog.locator('[data-hfa-act="collection"]').click();
  await expect(dialog.locator(".hfa-list").nth(1)).toContainText("too early");
  await dialog.getByLabel("Hospital documents").setInputFiles({ name: "bill.txt", mimeType: "text/plain", buffer: Buffer.from("Bill") });
  await expect(dialog.locator(".hfa-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.hospitalAid?.hospital === "St Mary").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: pause collection" }).click();
  await expect(page.getByText("Drafted \"Request to pause collection: St Mary\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("hospital_aid");
    const r = await T.run({ set: { appliedOn: "2099-01-02", decision: "partial", decidedOn: "2099-02-01" }, draft: "appeal" }, ctx);
    return { likely: r.result.analysis.likely, drafted: r.result.drafted, bad: (await T.run({ add_collection: { date: "2099-01-01", action: "yell" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "hospital-aid").map(e => e.id) };
  });
  expect(out).toEqual({ likely: "full", drafted: "Financial assistance appeal: St Mary", bad: expect.stringMatching(/action is one of/), deadlines: [] });
});
