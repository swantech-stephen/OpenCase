// Lawyer consult packet (issue #349): write and reorder questions, pick exhibits, download the zip with the cited
// pages, and the agent's suggestions arrive marked as suggested.
const { test, expect, openApp } = require("./helpers");

test("build a consult packet and download it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "26-CV-1" });
    caseData.timeline = [{ date: "2025-03-01", event: "Ann paid Bob $500. #[Exhibit 1, Pg 1]", status: "Pending" }];
    caseData.documents = [{ id: "Exhibit 1", name: "receipt.pdf", tags: ["evidence"], userDescription: "Receipt", pages: [{ rawText: "Receipt for $500" }] }];
    saveCaseState(); renderAll();
  });
  await page.locator("summary", { hasText: /^Case$/ }).click();
  await page.getByRole("button", { name: /Lawyer consult packet/ }).click();
  const box = page.locator(".consult-packet-editor");
  await box.locator('[data-cp="question"]').fill("What's my deadline to answer their motion?");
  await box.locator('[data-cp="question"]').press("Enter");
  await box.locator('[data-cp="question"]').fill("Should I ask for a jury trial?");
  await box.getByRole("button", { name: "Add", exact: true }).click();
  await box.locator("[data-cq]").nth(1).locator("[data-cq-up]").click();
  await expect(box.locator(".cp-q").first()).toHaveText("Should I ask for a jury trial?");
  await expect(box.locator('[data-cp-ex="Exhibit 1"]')).toBeChecked();
  await box.locator(".cp-preview summary").click();
  await expect(box.locator(".cp-preview")).toContainText("Case No. 26-CV-1");
  await expect(box.locator(".cp-preview")).toContainText("no legal opinion");
  const download = page.waitForEvent("download");
  await box.getByRole("button", { name: "Download zip with cited pages" }).click();
  expect((await download).suggestedFilename()).toMatch(/^consultation-packet-.*\.zip$/);
  const files = await page.evaluate(() => downloadConsultPacket());
  expect(files).toEqual(["consultation-packet.html", "pages/Exhibit 1 - page 1.txt"]);
  const r = await page.evaluate(() => AgentTools.get("draft_consult_packet").run({ questions: ["Can I get my filing fee back?"] }, { claimEdit() {}, fail: e => ({ error: e }) }));
  expect(r.result.questions).toHaveLength(3);
  expect(await page.evaluate(() => caseData.consult.questions[2].drafted)).toBe(true);
});
