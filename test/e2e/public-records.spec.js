// Public records research (#217): from an LLC's People card, find other lawsuits and its registered agent,
// save both with their sources, capture a page as a dated exhibit, and the agent's lookup tool
const { test, expect, openApp } = require("./helpers");
const WEB = `http://127.0.0.1:${(Number(process.env.E2E_PORT) || 8799) + 5}`;

test("public records: research an LLC from People and save findings with sources", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { People.add(caseData, { name: "Acme Rentals LLC", role: "Organization" }); saveCaseState(); });

  page.evaluate(() => { openPeople(); });
  const people = page.locator("dialog.app-dialog", { hasText: "Make witness list" });
  await people.getByRole("button", { name: "Research" }).click();

  const dialog = page.locator("dialog.app-dialog", { hasText: "Research: Acme Rentals LLC" });
  const dockets = dialog.locator('[data-out="dockets"]');
  await expect(dockets).toContainText("Doe v. Acme Rentals LLC, No. 1:24-cv-00123 (N.D. Ga., filed 2024-03-01)");
  await expect(dockets).toContainText("3 found, the 2 most recent shown");
  await dockets.getByRole("button", { name: "Save to Acme Rentals LLC" }).first().click();
  await expect(dockets.locator(".records-done")).toHaveCount(1);

  await dialog.locator('[data-run="companies"]').click();
  const companies = dialog.locator('[data-out="companies"]');
  await expect(companies).toContainText("Registered agent: Registered Agents Inc, 5 Agent Way, Atlanta, GA.");
  await companies.getByRole("button", { name: "Save to Acme Rentals LLC" }).click();

  await expect(dialog.locator(".records-links")).toContainText(["Secretary of State business search in Georgia"]);

  await dialog.locator(".records-manual summary").click();
  await dialog.locator('[data-manual="title"]').fill("Landlord's public post");
  await dialog.locator('[data-manual="url"]').fill(`${WEB}/post`);
  await dialog.getByRole("button", { name: "Save finding" }).click();
  const saved = dialog.locator(".records-saved li");
  await expect(saved).toHaveCount(3);
  await saved.nth(2).getByRole("button", { name: "Capture page" }).click();
  await expect(saved.nth(2)).toContainText(/captured as Exhibit \d+/);

  const records = await page.evaluate(() => People.list(caseData).find(p => p.name === "Acme Rentals LLC").records);
  expect(records.map(r => [r.kind, r.source])).toEqual([["case", "CourtListener"], ["company", "OpenCorporates"], ["note", "Entered by hand"]]);
  expect(records[0].url).toBe("https://www.courtlistener.com/docket/111/doe-v-acme-rentals-llc/");
  expect(records.every(r => /^\d{4}-\d{2}-\d{2}T/.test(r.at))).toBe(true);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(people.getByRole("button", { name: "Research (3)" })).toBeVisible();

  // The agent's lookup tool
  const out = await page.evaluate(() => executeChatTool("search_public_records", { name: "Acme Rentals LLC" }));
  expect(out.federalCases).toContain("3 federal cases on CourtListener");
  expect(out.companies[0].detail).toContain("Registered agent: Registered Agents Inc");
});
