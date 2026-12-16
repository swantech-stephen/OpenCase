// Ask the judge to reconsider (#532): ruling → grounds tied to the record → deadline and appeal note → motion drafted
const { test, expect, openApp } = require("./helpers");

test("reconsideration: ruling, grounds with cites, deadline, motion and order drafted", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "GA" };
    CaseDocs.add(caseData, { name: "RFP 4.pdf", pages: [{ rawText: "Request 4: all texts" }] }, "exhibit");
    renderAll();
    openReconsideration();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".rc") });
  await dlg.locator("[name=newKind]").selectOption("new-trial");
  await dlg.getByRole("button", { name: "Start a motion" }).click();
  const card = dlg.locator(".rc-card").first();
  await card.locator("[name=title]").fill("Final Judgment");
  await card.locator("[name=title]").dispatchEvent("change");
  await card.locator("[name=date]").fill("2027-06-01");
  await card.locator("[name=date]").dispatchEvent("change");
  await card.locator("[name=quote]").fill("Plaintiff never asked for the texts.");
  await card.locator("[name=quote]").dispatchEvent("change");
  await expect(card.locator(".rc-deadline")).toContainText("File by 2027-07-01");
  await expect(card.locator(".rc-appeal")).toContainText("5-6-38");
  await card.locator("[name=gkind]").selectOption("trial-error");
  await expect(card.locator(".rc-ask")).toContainText("transcript cite");
  await card.locator("[name=gtext]").fill("The court excluded the texts Plaintiff asked for in Request 4.");
  await card.locator("[name=gcites]").fill("Exhibit 1; Tr. 12:4-9");
  await card.getByRole("button", { name: "Add ground" }).click();
  await expect(card.locator(".rc-grounds li")).toHaveCount(1);
  await expect(card.locator(".rc-ok")).toBeVisible();
  await page.screenshot({ path: info.outputPath("reconsideration.png") });
  await card.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "reconsideration");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("MOTION FOR NEW TRIAL");
  expect(html).toContain("Plaintiff never asked for the texts.");
  expect(html).toContain("Exhibit 1; Tr. 12:4-9");
  await expect(dlg).toBeHidden();
  await page.evaluate(() => openReconsideration());
  await page.locator("dialog.app-dialog .rc-card").first().getByRole("button", { name: "Draft a proposed order" }).click();
  await page.waitForFunction(() => caseData.drafts[0].type === "reconsideration-order");
  const due = await page.evaluate(() => DeadlineRules.list(caseData, { now: "2027-06-02" }).find(e => e.kind === "reconsideration").due);
  expect(due).toBe("2027-07-01");
  const r = await page.evaluate(async () => AgentTools.get("draft_reconsideration").run({ kind: "relief", rulingTitle: "Default Judgment", rulingDate: "2026-05-01", grounds: [{ kind: "void", text: "Never served.", cites: ["Exhibit 1"] }], draft: true }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.motion.id).toBe("RC2");
  expect(r.result.drafted[0]).toContain("Relief from Judgment");
});
