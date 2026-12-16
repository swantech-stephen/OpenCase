// Pretrial order (#477): the window shows what's ready and what's missing, a fix button opens the right tool,
// the draft marks what's missing, and the agent tool reports the same.
const { test, expect, openApp } = require("./helpers");

test("pretrial order: readiness, fix buttons, the draft and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.counts = [{ id: "c1", title: "Breach of contract", answer: "Denied. Affirmative defenses: Failure to mitigate." }];
    caseData.people = [{ id: "p1", name: "Ann Witness", role: "Witness" }];
    caseData.clerkCalendarEvents = [{ title: "Proposed pretrial order due", date: "2099-08-01", type: "Deadline" }];
    saveCaseState(); renderAll();
    openPretrialOrder();
  });
  const dlg = page.locator("dialog[open] .pto");
  await expect(dlg).toContainText("Proposed pretrial order due");
  await expect(dlg.locator(".is-ready")).toHaveCount(5);
  await expect(dlg.locator(".is-missing")).toHaveCount(3);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft pretrial order" }).click();
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Pretrial Order");
  const body = JSON.stringify(draft);
  expect(body).toContain("Breach of contract");
  expect(body).toContain("Failure to mitigate");
  expect(body).toContain("Ann Witness");
  expect(body).toContain("[To complete: facts both sides agree on");

  await page.keyboard.press("Escape");   // the draft opens in the editor
  await page.evaluate(() => { openPretrialOrder(); });
  await page.locator("dialog[open] .pto").last().getByRole("button", { name: "Stipulations" }).click();
  await expect(page.locator("dialog[open] .stip")).toBeVisible();
  await page.keyboard.press("Escape");

  const r = await page.evaluate(() => AgentTools.get("pretrial_order").run({}, {}));
  expect(r.result.missing.map(m => m.section)).toEqual(["Stipulated facts", "Contested issues of fact", "Exhibits"]);
  expect(r.result.deadline.date).toBe("2099-08-01");
});
