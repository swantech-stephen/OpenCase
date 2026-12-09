// Certificate of service (#123): generated as a filing, and its date recorded on the requests it covers
const { test, expect, openApp } = require("./helpers");

test("a certificate of service for our interrogatories records their served date", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.interrogatories?.length === 6);

  await page.evaluate(() => { generateCourtDocument("certificate-of-service"); });
  const form = page.locator("dialog.app-dialog", { hasText: "What was served" });
  await form.locator("#tpl-input-served").selectOption("Our interrogatories");
  await form.locator("#tpl-input-servedOn").fill("2026-07-06");
  await form.locator("#tpl-input-method").selectOption({ index: 1 });
  await form.getByRole("button", { name: /Create|Generate/ }).click();

  const confirm = page.locator("dialog.app-dialog", { hasText: "Record the service date?" });
  await expect(confirm).toContainText("Record July 6, 2026 as the served date on your 4 interrogatories without one?");
  await confirm.getByRole("button", { name: "Record date" }).click();
  await expect(page.locator("body")).toContainText("Recorded the service date on 4 interrogatories.");

  const served = await page.evaluate(() => caseData.interrogatories.map(i => i.servedOn || ""));
  expect(served).toEqual(["2026-07-06", "2026-07-06", "2026-07-06", "2026-07-06", "2026-10-14", "2026-10-14"]);
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Certificate of Service");
  expect(draft.html).toContain("Interrogatories to");
  expect(draft.html).toContain("on July 6, 2026, I served");
  expect(draft.html).toContain("Uniform Superior Court Rule 5.2");
  expect(draft.html).toContain("electronic mail, by agreement of the parties");
});
