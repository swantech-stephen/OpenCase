// Need more discovery first (#726): facts linked to our requests still waiting, warnings, drafts, and the
// need_more_discovery tool.
const { test, expect, openApp } = require("./helpers");

test("rule 56(d): facts, linked requests, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  const ref = await page.evaluate(() => {
    delete caseData.sjDiscovery;
    caseData.caseInfo.jurisdiction = "US";
    const mine = SjDiscovery.ourRequests(caseData).find(r => r.waiting);
    if (mine) return mine.ref;
    caseData.interrogatories.push({ id: "sdq1", text: "Identify every inspection.", servedBy: PartySide.ourSide(caseData.partyRole), status: "Pending" });
    return "interrogatories:sdq1";
  });

  page.evaluate(() => { openSjDiscovery(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Need more discovery first" });
  await dialog.locator('[data-sd="motionServedOn"]').fill("2099-01-05");
  await dialog.locator('[data-sd="motionServedOn"]').dispatchEvent("change");
  await dialog.locator("[data-sd-new]").fill("Who inspected the barn before the escape");
  await dialog.getByRole("button", { name: "Add fact" }).click();
  const card = dialog.locator("[data-sd-fact]").first();
  await card.locator(`[data-sd-ref="${ref}"]`).check();
  await card.locator('[data-sd-f="why"]').fill("They have not answered yet.");
  await card.locator('[data-sd-f="why"]').dispatchEvent("change");
  await expect(dialog.locator(".sd-warn", { hasText: "say why this fact would show" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: /Draft the request/ }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Declaration in support of more time for discovery"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Declaration in support of more time for discovery").html);
  expect(html).toContain("Who inspected the barn");
  expect(html).toContain("not yet answered");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("need_more_discovery").run({ addFacts: [{ fact: "The feed supplier's delivery logs", plan: "Subpoena to the supplier", why: "Just learned of the supplier.", matters: "Shows when the gate was left open." }] }, ctx);
    return { n: r.result.facts.length, last: r.result.facts[1].plan };
  });
  expect(out).toEqual({ n: 2, last: "Subpoena to the supplier" });
});
