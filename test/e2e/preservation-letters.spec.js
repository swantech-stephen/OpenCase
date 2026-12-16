// Preservation letters (#500): draft one from the chronology's kinds of evidence, print it, mark it sent (logged in
// Correspondence), and the agent tool drafts one too.
const { test, expect, openApp } = require("./helpers");

test("drafts a preservation letter from the chronology and logs sending it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC" };
    caseData.timeline = [
      { date: "2025-03-02", event: "Store camera filmed the fall near aisle 4" },
      { date: "2025-03-05", event: "Manager texted me about it" }
    ];
    renderAll();
    openPreservationLetters();
  });
  const dlg = page.locator(".pvl");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[name="cat"][value="video"]')).toBeChecked();
  await expect(dlg.locator('[name="cat"][value="messages"]')).toBeChecked();
  await expect(dlg.locator('[name="cat"][value="vehicle"]')).not.toBeChecked();
  await expect(dlg.locator('[name="dateFrom"]')).toHaveValue("2025-03-02");
  await dlg.locator('[name="recipient"]').fill("Acme Grocery");
  await dlg.locator('[name="role"]').selectOption("third");
  await dlg.locator(".pvl-save").click();
  await expect(dlg.locator(".pvl-entry .pvl-head")).toContainText("PL1 Acme Grocery");
  await expect(dlg.locator(".pvl-badge")).toHaveText("Draft");
  const [popup] = await Promise.all([page.waitForEvent("popup"), dlg.locator(".pvl-letter").click()]);
  await expect(popup.locator("body")).toContainText("Surveillance and security camera footage");
  await expect(popup.locator("body")).toContainText("March 2, 2025 through March 5, 2025");
  await expect(popup.locator("body")).not.toContainText("<strong>");
  await popup.close();
  await dlg.locator(".pvl-sent").click();
  await expect(dlg.locator(".pvl-badge")).toContainText("Sent");
  const logged = await page.evaluate(() => Correspondence.list(caseData).map(e => e.topic));
  expect(logged).toEqual(["Preservation letter PL1"]);
  await page.screenshot({ path: test.info().outputPath("preservation.png") });

  const out = await page.evaluate(async () => {
    const tool = AgentTools.get("add_preservation_letter");
    return tool.run({ recipient: "Defendant's insurer", role: "insurer", categories: ["vehicle"] }, { claimEdit: () => null, fail: e => ({ error: e }) });
  });
  expect(out.result.id).toBe("PL2");
});
