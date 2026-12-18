// Will or estate dispute (#1039): estate, will, time to contest, accounting, concerns, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("estate dispute: contest time, overdue inventory, concerns, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openEstateDispute(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Will or estate dispute" });
  const field = k => dialog.locator(`[data-esd-field="${k}"]`);
  const [notice, inv] = await page.evaluate(() => [-10, -3].map(n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)));
  for (const [k, v] of [["decedent", "Ann Lee"], ["court", "Probate Court"], ["noticeOn", notice]]) { await field(k).fill(v); await field(k).press("Tab"); }
  await expect(dialog.locator("h4").nth(1)).toContainText("enter your state's days");
  await field("contestDays").fill("30"); await field("contestDays").press("Tab");
  await expect(dialog.locator("h4").nth(1)).toContainText("ends");
  await field("inventoryDue").fill(inv); await field("inventoryDue").press("Tab");
  await expect(dialog.locator("h4").nth(2)).toContainText("inventory overdue");
  await dialog.getByLabel("What happened").fill("Caregiver arranged the lawyer");
  await dialog.getByLabel("What happened").press("Enter");
  await expect(dialog.locator(".esd-list")).toContainText("K1");
  await expect(dialog.locator(".esd-warn")).toContainText("A will contest usually needs");
  await dialog.getByLabel("Estate documents").setInputFiles({ name: "will.txt", mimeType: "text/plain", buffer: Buffer.from("last will") });
  await expect(dialog.locator(".esd-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.estateDispute).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for the will and records" }).click();
  await expect(page.getByText("Drafted \"Request for the will, inventory and accounting\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("estate_dispute");
    const r = await T.run({ set: { inventoryFiled: true }, draft: "objection" }, ctx);
    return { late: r.result.analysis.inventoryLate, drafted: r.result.drafted, bad: (await T.run({ add_concern: { kind: "greed", note: "x" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "estate-dispute").map(e => e.id) };
  });
  expect(out).toEqual({ late: false, drafted: "Outline: estate objection or claim", bad: expect.stringMatching(/kind is one of/), deadlines: ["esd-contest"] });
});
