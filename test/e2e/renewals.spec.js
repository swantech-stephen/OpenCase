// Dates and renewals (#1071): a records matter's start card and deadline box point to them; a lease adds its notice
// date to the deadline list, and a yearly license moves to its next date when renewed
const { test, expect, openApp } = require("./helpers");

test("dates and renewals feed the deadline list, and the records start card points to them", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const card = page.locator("#gettingStarted");
  await expect(card.getByText("Build your case in four steps")).toBeVisible();
  await expect(card.getByText("Keep your records in one place")).toBeHidden();
  await page.evaluate(() => { MatterType.set(caseData, "farm"); applyMatterType(); renderAll(); });
  await expect(card.getByText("Keep your records in one place")).toBeVisible();
  await expect(card.getByText("Build your case in four steps")).toBeHidden();
  await expect(card.getByText("Business dispute (represented)")).toBeHidden();
  await expect(page.locator("#deadlinesTitle").getByText("Coming up")).toBeVisible();
  await expect(page.locator("#deadlinesTitle").getByText("Deadlines")).toBeHidden();
  await expect(page.locator("#deadlinesList")).toContainText("Nothing coming up");
  await expect(card.getByRole("button", { name: "Fields and animals" })).toBeVisible();
  await page.evaluate(() => { MatterType.set(caseData, "business"); applyMatterType(); });
  await expect(card.getByRole("button", { name: "Fields and animals" })).toBeHidden();
  await expect(card.getByRole("button", { name: "Equipment and property" })).toBeVisible();
  await page.evaluate(() => { MatterType.set(caseData, "farm"); applyMatterType(); });

  await card.getByRole("button", { name: "Dates and renewals" }).click();
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".rn-empty")).toBeVisible();
  // A lease: ends in 90 days, 60 days' notice
  const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  await dlg.locator("[data-rn-kind]").selectOption("lease");
  await expect(dlg.locator("[data-rn-notice]")).toHaveValue("60");
  await dlg.locator("[data-rn-add]").click();
  await expect(dlg.locator("[role=alert]")).toContainText("Give it a name");
  await dlg.locator("[data-rn-title]").fill("Barn lease");
  await dlg.locator("[data-rn-due]").fill(inDays(70));
  await dlg.locator("[data-rn-who]").fill("Smith Farms");
  await dlg.locator("[data-rn-add]").click();
  await expect(dlg.locator(".rn-list li")).toHaveCount(1);
  await expect(dlg.locator(".rn-list li")).toContainText("notice by");
  // A yearly license due soon
  await dlg.locator("[data-rn-kind]").selectOption("license");
  await expect(dlg.locator("[data-rn-every]")).toHaveValue("12");
  await dlg.locator("[data-rn-title]").fill("Pesticide applicator license");
  await dlg.locator("[data-rn-number]").fill("PA-1234");
  await dlg.locator("[data-rn-due]").fill(inDays(5));
  await dlg.locator("[data-rn-add]").click();
  await expect(dlg.locator(".rn-list li")).toHaveCount(2);
  if (process.env.RN_SHOT) await dlg.screenshot({ path: process.env.RN_SHOT });

  const list = page.locator("#deadlinesList");
  await expect(list).toContainText("Renew: Pesticide applicator license (PA-1234)");
  await expect(list).toContainText("Last day to give notice: Barn lease");
  await expect(list).toContainText("Lease renews or ends: Barn lease");
  await expect(page.locator("#deadlineBanner")).toContainText("Renew: Pesticide applicator license");

  // Renewed: next year, and the banner moves on
  await dlg.locator(".rn-list li", { hasText: "Pesticide" }).getByRole("button", { name: "Renewed" }).click();
  const due = await page.evaluate(() => caseData.renewals.find(r => r.title.startsWith("Pesticide")).due);
  expect(due).toBe(await page.evaluate(d => Renewals.addMonths(d, 12), inDays(5)));
  await expect(page.locator("#deadlineBanner")).not.toContainText("Pesticide");

  // The agent tool reads the same list
  const read = await page.evaluate(async () => (await AgentTools.get("renewals").run({}, { claimEdit: () => null, fail: e => ({ error: e }) })).result.items.length);
  expect(read).toBe(2);
});
