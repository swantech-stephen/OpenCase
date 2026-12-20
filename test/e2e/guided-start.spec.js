// Guided start: a new user sets up the case step by step, uploads the complaint, then takes the tour
const { test, expect, openApp } = require("./helpers");

const COMPLAINT = `IN THE STATE COURT OF FULTON COUNTY, STATE OF GEORGIA
JANE ROE, Plaintiff, v. ACME ROOFING, LLC, Defendant.
COMPLAINT
FACTS
1. On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home.
2. On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.
COUNT I - BREACH OF CONTRACT
3. Defendant breached the contract by installing the roof without flashing.
`;

test("guided start: the notice, the case details, the complaint, AI and the tour", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); });
  const start = page.locator("#gettingStarted");
  await expect(start).toBeVisible();
  await start.getByRole("button", { name: "Guided start" }).click();

  const dialog = page.locator("dialog.app-dialog");
  await expect(dialog.getByText("nothing in it is legal advice")).toBeVisible();
  await expect(dialog.getByText("licensed attorney")).toBeVisible();
  await dialog.getByRole("button", { name: "Start" }).click();

  // Your case
  await dialog.getByText("The case was started against me").click();
  await dialog.getByLabel("Plaintiff (as written on the papers)").fill("Jane Roe");
  await dialog.getByLabel("Defendant (as written on the papers)").fill("Acme Roofing, LLC");
  await dialog.getByLabel("State of the court").selectOption("GA");
  await dialog.getByLabel("County", { exact: true }).fill("Fulton");
  await dialog.getByRole("button", { name: "Next" }).click();
  const info = await page.evaluate(() => ({ role: caseData.partyRole, ...caseData.caseInfo }));
  expect(info).toMatchObject({ role: "DEFENDANT", plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC", jurisdiction: "GA", county: "Fulton" });

  // Your papers: the upload is marked as the complaint, and it can be read straight away
  await dialog.locator('[data-file="complaint"]').setInputFiles({ name: "complaint.txt", mimeType: "text/plain", buffer: Buffer.from(COMPLAINT) });
  await expect(dialog.getByText("1 file added.")).toBeVisible();
  expect(await page.evaluate(() => CaseDocs.complaint(caseData)?.pages?.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => CaseDocs.ofKind(caseData, "exhibit").length)).toBe(0);
  await expect(dialog.getByRole("button", { name: "Read the complaint into facts and counts" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("guided-papers.png") });

  // AI (optional), then done
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText("SuperSuit works without AI.")).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "Show me around" }).click();
  await expect(dialog).toHaveCount(0);

  // The tour: one stop at a time, with an outlined part of the screen
  const bubble = page.locator(".guided-tour-bubble");
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText("Documents");
  await expect(page.locator("#sidebar-left.guided-tour-target")).toHaveCount(1);
  await bubble.getByRole("button", { name: "Next" }).click();
  await expect(bubble).toContainText("Your case, in sections");
  await bubble.getByRole("button", { name: "Back" }).click();
  await expect(bubble).toContainText("Documents");
  await page.keyboard.press("Escape");
  await expect(bubble).toHaveCount(0);
  await expect(page.locator(".guided-tour-target")).toHaveCount(0);

  // The getting-started card is gone now the case has content, and the guide is still in the Case menu
  await expect(start).toBeHidden();
  await page.locator("summary", { hasText: "Case" }).first().click();
  await expect(page.getByRole("button", { name: /Guided start/ })).toBeVisible();
});

test("the Tour button replays the tour any time, and its last stop points back at the button", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Tour", exact: true }).click();
  const bubble = page.locator(".guided-tour-bubble");
  await expect(bubble).toContainText("Documents");
  for (let i = 0; i < 12 && !(await bubble.textContent()).includes("Take the tour again"); i++) await bubble.getByRole("button", { name: "Next" }).click();
  await expect(bubble).toContainText("Take the tour again");
  await expect(page.locator("#tourBtn.guided-tour-target")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(bubble).toHaveCount(0);
  // Also in the Case menu
  await page.locator("summary", { hasText: "Case" }).first().click();
  await page.getByRole("button", { name: /Tour of the screen/ }).click();
  await expect(bubble).toContainText("Documents");
});
