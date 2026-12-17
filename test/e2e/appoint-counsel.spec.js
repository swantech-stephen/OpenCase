// Ask for a volunteer lawyer (#710): places to try, reasons, contacts, the drafted motion, and the request_counsel tool.
const { test, expect, openApp } = require("./helpers");

test("appoint counsel: reasons, contacts, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; delete caseData.counselRequest; delete caseData.feeWaiver; });

  page.evaluate(() => { openAppointCounsel(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Ask for a volunteer lawyer" });
  await expect(dialog.locator(".ac-places li", { hasText: "lawhelp.org" })).toBeVisible();
  await dialog.locator('[data-ac-reason="facts"]').check();
  await dialog.locator('[data-ac-new="who"]').fill("County Legal Aid");
  await dialog.locator('[data-ac-new="on"]').fill("2026-11-02");
  await dialog.locator('[data-ac-new="answer"]').selectOption("ineligible");
  await dialog.locator("[data-ac-add]").click();
  await expect(dialog.locator(".ac-contacts li", { hasText: "County Legal Aid" })).toBeVisible();
  await expect(dialog.locator(".ac-warn", { hasText: "you have 1 with an answer" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion for appointment of counsel"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for appointment of counsel").html)).toContain("County Legal Aid (legal aid office), 2026-11-02: not eligible.");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("request_counsel").run({ addContacts: [{ who: "Bar referral", kind: "referral", answer: "cost" }], reasons: ["facts", "experts"] }, ctx);
    return { n: r.result.contacts.length, reasons: r.result.reasons, places: r.result.placesToTry.length };
  });
  expect(out).toEqual({ n: 2, reasons: ["facts", "experts"], places: 5 });
});
