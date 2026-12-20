// Text message screenshots (#1187): read two overlapping screenshots into a thread, set who sent each message,
// confirm, make the numbered message exhibit, and the agent tool.
const { test, expect, openApp } = require("./helpers");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("text screenshots: read, set sides, join the overlap, confirm, make the exhibit", async ({ page }) => {
  await openApp(page);
  await page.evaluate(png => {
    CaseDocs.add(caseData, { name: "Screenshot_0302.png", pages: [{ imageBase64: png, rawText: "Landlord\nMon, Mar 2, 2026 at 9:15 PM\nThe heater is out again\nI will send someone Friday to look at it\nDelivered" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "Screenshot_0306.png", pages: [{ imageBase64: png, rawText: "I will send someone Friday to look at it\nFri, Mar 6, 2026 at 6:40 PM\nNobody came today." }] }, "exhibit");
    saveCaseState();
  }, PNG);

  page.evaluate(() => { openTextShots(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Text message screenshots" });
  await expect(dialog.locator("[data-ts-cand]")).toHaveCount(2);
  await dialog.locator("[data-ts-newcontact]").fill("Landlord");
  await dialog.locator("[data-ts-start]").click();
  const shots = dialog.locator(".ts-shot");
  await expect(shots).toHaveCount(2);
  // The text reader drops "Landlord" as the header? No: it keeps it as a line; remove it
  const first = shots.nth(0);
  await expect(first.locator(".ts-msg")).toHaveCount(3);
  await first.locator('[data-ts-del="0"]').click();
  await expect(first.locator(".ts-msg")).toHaveCount(2);
  // Confirm needs the sides
  await first.locator("[data-ts-confirm]").click();
  await expect(page.locator(".toast, .notification, [role=status]").filter({ hasText: "Set who sent each message" }).first()).toBeVisible();
  const setSide = async (shot, i, v) => { await shot.locator(`[data-ts-msg="${i}"] [data-k="side"]`).selectOption(v); };
  await setSide(first, 0, "me");
  await setSide(shots.nth(0), 1, "them");
  await shots.nth(0).locator("[data-ts-confirm]").click();
  await expect(shots.nth(0)).toHaveClass(/is-confirmed/);
  await setSide(shots.nth(1), 0, "them");
  await setSide(shots.nth(1), 1, "me");
  await shots.nth(1).locator("[data-ts-confirm]").click();
  await expect(shots.nth(1)).toHaveClass(/is-confirmed/);
  await expect(dialog.locator(".ts-join")).toContainText("1 message also on the next screenshot");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-ts-make]").click();
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).some(x => x.messageImport?.kind === "screenshots"));
  const ex = await page.evaluate(() => { const x = CaseDocs.exhibits(caseData).find(e => e.messageImport?.kind === "screenshots"); return { id: x.id, count: x.messageImport.count, text: x.pages.map(p => p.rawText).join("\n---\n") }; });
  expect(ex.count).toBe(3);
  expect(ex.text).toContain("#1 9:15 PM  Me: The heater is out again  (Exhibit 1)");
  expect(ex.text).toContain("#3 6:40 PM  Me: Nobody came today.  (Exhibit 2)");
  await expect(dialog.locator("[data-ts-make]")).toContainText(`Update ${ex.id}`);
  await dialog.getByRole("button", { name: "Close" }).click();

  const out = await page.evaluate(async () => (await AgentTools.call("text_screenshots", { action: "thread", search: "heater" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.messages).toEqual([expect.objectContaining({ sender: "Me", text: "The heater is out again", date: "2026-03-02", screenshot: "Exhibit 1" })]);
  expect(out.unconfirmedScreenshots).toBe(0);
});
