// Ask for a mistrial (#746): log an event, record the objection, motion and ruling, see it in Trial errors, and the
// mistrial tool (which also drafts the motion; the window's Draft button calls the same function).
const { test, expect, openApp } = require("./helpers");

test("mistrial: log, rule, draft, trial errors, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.mistrial; delete caseData.trialErrors; });

  page.evaluate(() => { openMistrial(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Ask for a mistrial" });
  await dialog.locator("[data-mi-new-kind]").selectOption("insurance");
  await expect(dialog.locator("[data-mi-remedies]")).toContainText("curative instruction");
  await dialog.locator("[data-mi-new-day]").fill("2099-03-01");
  await dialog.locator("[data-mi-new-what]").fill("Their lawyer told the jury my insurance paid for the pigs");
  await dialog.locator("[data-mi-new-who]").fill("Defense counsel in opening");
  await dialog.getByRole("button", { name: "Log it" }).click();
  const row = dialog.locator('[data-mi="M1"]');
  await expect(row).toContainText("Object and ask to be heard");
  await row.locator('[data-mi-f="objectedOn"]').fill("2099-03-01");
  await row.locator('[data-mi-f="objectedOn"]').dispatchEvent("change");
  await dialog.locator('[data-mi="M1"] [data-mi-f="motionOn"]').fill("2099-03-01");
  await dialog.locator('[data-mi="M1"] [data-mi-f="motionOn"]').dispatchEvent("change");
  await dialog.locator('[data-mi="M1"] [data-mi-f="ruling"]').selectOption("denied");
  await expect(dialog.locator('[data-mi="M1"] .mi-next')).toContainText("Denied on the record");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Trial errors for a new trial or appeal" }).click();
  const te = page.locator("dialog.app-dialog", { hasText: "Trial errors for a new trial or appeal" });
  await expect(te.locator('[data-te="mistrial:M1"]')).toContainText("Mistrial denied after mention of insurance");
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("mistrial");
    const r = await t.run({ add: { kind: "juror", what: "A juror talked to the defendant", day: "2099-03-02" } }, ctx);
    const bad = await t.run({ update: { id: "M9", ruling: "denied" } }, ctx);
    const d = await t.run({ draft: "M1" }, ctx);
    if (!JSON.stringify(caseData).includes("MOTION FOR MISTRIAL") || !d.result.drafted) return { error: "no draft" };
    return { added: r.result.added.id, status: r.result.events.find(e => e.id === "M2").status, bad: bad.error };
  });
  expect(out).toEqual({ added: "M2", status: "act-now", bad: "No event M9." });
});
