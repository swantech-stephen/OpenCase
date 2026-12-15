// Exhibit foundations (issue #346): pick a witness and the hearsay route for a text-message exhibit, see the gaps
// close and the questions fill in, then the agent's tool reads the same thing.
const { test, expect, openApp } = require("./helpers");

test("lay the foundation for a messages exhibit", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { jurisdiction: "US" });
    caseData.people = [{ id: "p1", name: "Ann Lee", role: "Party" }, { id: "p2", name: "Bob Ray", role: "Party" }];
    caseData.documents = [
      { id: "Exhibit 1", name: "texts.pdf", tags: ["evidence"], userDescription: "Texts with Bob Ray", messageImport: { source: "iMessage" }, pages: [{ rawText: "Bob Ray: I'll pay you Friday" }] },
      { id: "Exhibit 2", name: "photo.jpg", tags: ["evidence"], pages: [{ rawText: "" }] }
    ];
    saveCaseState(); renderAll();
  });
  await page.locator("summary", { hasText: /^Motions & trial$/ }).click();
  await page.getByRole("button", { name: /Exhibit foundations/ }).click();
  const box = page.locator(".exhibit-foundation");
  await expect(box.locator('[data-ef="type"]')).toHaveValue("messages");
  await expect(box.locator(".ef-gaps")).toBeVisible();
  await box.locator('[data-ef="witness"]').selectOption("p1");
  await box.locator('input[name="ef-hearsay"][value="party"]').check();
  await expect(box.locator(".ef-questions")).toContainText("Exhibit 1");
  await expect(box.locator(".ef-rule").first()).toContainText("Fed. R. Evid.");
  const saved = await page.evaluate(() => caseData.documents[0].foundation);
  expect(saved.witness).toBe("p1");
  expect(saved.hearsay).toBe("party");
  await box.locator('[data-ef-pick="Exhibit 2"]').click();
  await expect(box.locator('[data-ef="type"]')).toHaveValue("photo");
  const tool = await page.evaluate(() => AgentTools.get("exhibit_foundation").run({}, { fail: e => ({ error: e }) }));
  expect(tool.result.exhibits.length).toBe(2);
});
