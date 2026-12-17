// Appeal a ruling now (#725): pick a ruling, the three questions, the Georgia clocks, the drafts, and the
// interlocutory_appeal tool.
const { test, expect, openApp } = require("./helpers");

test("interlocutory appeal: ruling, questions, clocks, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.interlocutory;
    caseData.caseInfo.jurisdiction = "GA";
    caseData.rulings = [{ id: "iar1", title: "Order denying motion to dismiss", kind: "order", enteredOn: "2099-03-01", grounds: [] }];
  });

  page.evaluate(() => { openInterlocutory(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Appeal a ruling now" });
  await dialog.locator('[data-ia="rulingId"]').selectOption("iar1");
  await expect(dialog.locator('[data-ia="enteredOn"]')).toHaveValue("2099-03-01");
  await expect(dialog.locator(".ia-clocks")).toContainText("2099-03-11");
  await dialog.locator('[data-ia="question"]').fill("Does the statute of repose bar the claim?");
  await dialog.locator('[data-ia="question"]').dispatchEvent("change");
  for (const k of ["controlling", "difference", "advance"]) await dialog.locator(`[data-ia-answer="${k}"]`).selectOption("yes");
  await expect(dialog.locator(".ia-fit")).toHaveText("All three met");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion to certify" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed certificate of immediate review"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for certificate of immediate review").html)).toContain("statute of repose");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("interlocutory_appeal").run({ certifiedOn: "2099-03-08", draft: "petition" }, ctx);
    return { by: r.result.dates.petitionBy, drafted: r.result.drafted.title };
  });
  expect(out).toEqual({ by: "2099-03-18", drafted: "Application for interlocutory appeal" });
});
