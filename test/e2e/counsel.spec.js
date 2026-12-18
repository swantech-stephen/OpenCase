// Who represents whom (#632): draft our notice of appearance, mark it filed (signature block follows), and record
// the other side's new lawyer (service and correspondence follow)
const { test, expect, openApp } = require("./helpers");

test("a new lawyer's appearance updates the case once filed; their new lawyer updates service", async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Pat Doe", defendant: "Acme LLC", filingParty: "SELF", counselName: "", serveOnName: "Rory Sky, Esq., Counsel for Defendant" });
    saveCaseState();
  });
  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^Who represents whom/ }).click();
  const box = page.locator("#counselBox");
  await expect(box.locator(".counsel-now")).toContainText("Representing yourself");
  await expect(box.locator(".counsel-now")).toContainText("Rory Sky");
  await box.locator("#counselName").fill("Lee Park");
  await box.locator("#counselBar").fill("123456");
  await box.locator("#counselFirm").fill("Park Law");
  await box.locator("#counselEmail").fill("lee@park.test");
  if (process.env.SHOT) await page.locator(".app-dialog", { hasText: "Who represents whom" }).screenshot({ path: process.env.SHOT });
  await box.getByRole("button", { name: "Draft the notice" }).click();
  await expect(page.locator("#pleadingModal")).toBeVisible();
  await page.evaluate(() => closeDraftEditor());
  const draft = await page.evaluate(() => caseData.drafts.find(d => d.type === "counsel-notice"));
  expect(draft.html).toContain("NOTICE OF APPEARANCE OF COUNSEL");
  expect(draft.html).toContain("Lee Park (Bar No. 123456) of Park Law enters an appearance as counsel for Plaintiff Pat Doe");
  expect(await page.evaluate(() => caseData.caseInfo.filingParty)).toBe("SELF");
  await box.getByRole("button", { name: "Mark filed and update the case" }).click();
  await expect(box.locator(".counsel-now")).toContainText("Lee Park, Park Law");
  expect(await page.evaluate(() => [caseData.caseInfo.filingParty, caseData.caseInfo.counselName, caseData.caseInfo.filerEmail])).toEqual(["REPRESENTED", "Lee Park", "lee@park.test"]);

  await box.locator("input[name=counselSide][value=theirs]").check();
  await box.locator("#counselKind").selectOption("substitution");
  await box.locator("#counselName").fill("Kim Vale");
  await box.locator("#counselAddress").fill("5 Pine Rd");
  await box.getByRole("button", { name: "Record it and update who we serve" }).click();
  await expect(box.locator(".counsel-hist")).toContainText("in place of Rory Sky");
  const after = await page.evaluate(() => ({ serve: caseData.caseInfo.serveOnName, log: caseData.correspondence.map(c => c.topic) }));
  expect(after.serve).toBe("Kim Vale, Esq., Counsel for Defendant");
  expect(after.log).toContain("Change of counsel");
  const tool = await page.evaluate(async () => (await AgentTools.get("draft_counsel_notice").run({}, {})).result);
  expect(tool).toEqual({ ours: "Lee Park, Park Law", theirs: "Kim Vale" });
});
