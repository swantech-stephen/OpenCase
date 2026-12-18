// Housing voucher or public housing hearing (#1038): notice, request deadline, VAWA, points, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("housing hearing: request deadline, vague notice, points, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openHousingHearing(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Housing voucher or public housing hearing" });
  const field = k => dialog.locator(`[data-phh-field="${k}"]`);
  const notice = await page.evaluate(() => new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10));
  for (const [k, v] of [["authority", "City PHA"], ["noticeOn", notice], ["reasons", "Unreported income"]]) { await field(k).fill(v); await field(k).press("Tab"); }
  await expect(dialog.locator("h4").first()).toContainText("ask by");
  await expect(dialog.locator("h4").first()).toContainText("reasons or rule missing");
  await field("vawa").check();
  await expect(dialog.locator(".phh-warn")).toContainText("Violence Against Women Act");
  await dialog.getByLabel("The point").fill("I was in the hospital during recertification");
  await dialog.getByLabel("The point").press("Enter");
  await expect(dialog.locator(".phh-list")).toContainText("P1");
  await dialog.getByLabel("Housing hearing documents").setInputFiles({ name: "notice.txt", mimeType: "text/plain", buffer: Buffer.from("termination notice") });
  await expect(dialog.locator(".phh-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.housingHearing).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: hearing request" }).click();
  await expect(page.getByText("Drafted \"Request for informal hearing\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("housing_hearing");
    const r = await T.run({ set: { requestedOn: new Date().toISOString().slice(0, 10) }, draft: "statement" }, ctx);
    return { by: r.result.analysis.requestBy, drafted: r.result.drafted, bad: (await T.run({ set: { program: "condo" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "housing-hearing").map(e => e.id) };
  });
  expect(out).toEqual({ by: "", drafted: "Statement for housing hearing", bad: expect.stringMatching(/program is one of/), deadlines: [] });
});
