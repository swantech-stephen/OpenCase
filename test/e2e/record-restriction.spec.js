// Clear a record (#807): records, waiting periods, requests, drafts and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("record restriction: records, notes, requests, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openRecordRestriction(); });
  const d = page.locator("dialog.app-dialog .record-restriction");
  await d.locator('[data-rr="state"]').selectOption("GA");
  await d.locator('[data-rr="name"]').fill("Jane Roe");
  await d.locator('[data-rr="name"]').press("Tab");
  const add = d.locator('[data-rr-add="record"]');
  await add.locator('[name="charge"]').fill("Shoplifting");
  await add.locator('[name="caseNumber"]').fill("22-CR-9");
  await add.locator('[name="outcome"]').selectOption("convicted");
  await d.locator('[data-rr-go="record"]').click();
  await expect(d.locator(".rr-note").first()).toContainText("4 years after the sentence");
  await expect(d.locator(".rr-warn")).toContainText("the date the sentence was finished");
  await d.locator('[data-rr-rec="A1:sentenceDoneOn"]').fill("2099-01-10");
  await d.locator('[data-rr-rec="A1:sentenceDoneOn"]').press("Tab");
  await expect(d.locator(".rr-note").first()).toContainText("Earliest date to check: 2103-01-10");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator("[data-rr-to]").fill("Cobb County Solicitor");
  await d.locator('[data-rr-doc="request"]').click();
  await expect(page.getByText('Drafted "Record clearing request to Cobb County Solicitor"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("record_restriction", { add_record: { charge: "Possession", outcome: "dismissed", dispositionOn: "2024-05-01", caseNumber: "24-1" }, draft: "petition" }, ctx);
    const bad = await AgentTools.call("record_restriction", { add_record: { charge: "x", outcome: "maybe" } }, ctx);
    return { drafted: ok.result.drafted, ready: ok.result.review.find(x => x.charge === "Possession").ready, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Outline: petition to clear a record");
  expect(r.ready).toBe(true);
  expect(r.bad).toMatch(/Outcome is one of/);
});
