// Depose by video or phone (#716): add from Take a deposition, terms, refused → motion, checklist, drafts, and the
// remote_deposition tool.
const { test, expect, openApp } = require("./helpers");

test("remote deposition: terms, stipulation, motion, checklist, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.remoteDepos;
    caseData.depoNotices = [{ id: "DN1", deponent: "Pat Lee", kind: "party", date: "2099-02-10", time: "10:00", method: "stenographic", status: "Noticed", topics: [], documents: [] }];
  });

  page.evaluate(() => { openRemoteDepo(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Depose by video or phone" });
  await dialog.locator("[data-rd-from]").selectOption("DN1");
  await expect(dialog.locator('[data-rd="date"]')).toHaveValue("2099-02-10");
  await dialog.locator('[data-rd="timeZone"]').fill("Eastern");
  await dialog.locator('[data-rd="timeZone"]').dispatchEvent("change");
  await dialog.locator('[data-rd="recording"]').selectOption("video");
  await expect(dialog.locator(".rd-warn", { hasText: "stenographic only" })).toBeVisible();
  await dialog.locator('[data-rd="agreement"]').selectOption("refused");
  await expect(dialog.locator('[data-rd="motionFiledOn"]')).toBeVisible();
  await dialog.locator('[data-rd-done="link"]').check();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion for remote deposition: Pat Lee"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for remote deposition: Pat Lee").html);
  expect(html).toContain("2099-02-10 at 10:00 Eastern");
  expect(html).toContain("video recorded by the officer");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("remote_deposition").run({ id: "RD1", agreement: "agreed", draft: "stipulation" }, ctx);
    return { agreed: r.result.depo.agreement, done: r.result.dayChecklist.filter(x => x.done).map(x => x.key), drafted: r.result.drafted.title };
  });
  expect(out).toEqual({ agreed: "agreed", done: ["link"], drafted: "Stipulation for remote deposition: Pat Lee" });
});
