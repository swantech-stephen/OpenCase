// Objections to the jury charge (#735): record a refused request, paste the court's wording and see the missing
// element flagged, add an objection, the script, the draft, and the instruction_objections tool.
const { test, expect, openApp } = require("./helpers");

test("objections to the jury charge: request ruling, wording check, objection, script, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.instructionObjections;
    caseData.caseInfo.jurisdiction = "US";
    caseData.counts = [{ id: "c-io", title: "Negligence" }];
    caseData.board = undefined;
    CaseBoard.addElement(caseData, "c-io", "the defendant owed a duty of care");
    CaseBoard.addElement(caseData, "c-io", "the plaintiff suffered damages");
  });

  page.evaluate(() => { openInstructionObjections(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Objections to the jury charge" });
  const card = dialog.locator('[data-io-req="1"]');
  await expect(card).toContainText("Get a ruling");
  await card.locator('[data-io-r="status"]').selectOption("modified");
  await card.locator('[data-io-r="courtText"]').fill("The defendant owed the plaintiff a duty of care.");
  await card.locator('[data-io-r="courtText"]').dispatchEvent("change");
  await expect(dialog.locator('[data-io-req="1"] .io-flags')).toContainText("leave out: the plaintiff suffered damages");
  await dialog.locator('[data-io-req="1"] [data-io-r="grounds"]').fill("The charge omits damages, an element the plaintiff must prove.");
  await dialog.locator('[data-io-req="1"] [data-io-r="grounds"]').dispatchEvent("change");
  await dialog.locator("[data-io-new]").fill("comparative fault");
  await dialog.locator("[data-io-add]").click();
  await expect(dialog.locator('[data-io-obj="IO1"]')).toContainText("Object, with grounds");
  await expect(dialog.locator(".io-script")).toContainText("The charge omits damages, an element the plaintiff must prove.");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the written objections" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Objections to the Jury Charge"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Objections to the Jury Charge").html)).toContain("Fed. R. Civ. P. 51");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("instruction_objections").run({ requests: [{ no: 1, raisedOn: "2099-03-01" }], addObjections: [{ charge: "sudden emergency", problem: "evidence", grounds: "No emergency was shown.", raisedOn: "2099-03-01" }] }, ctx);
    return { req: r.result.review.find(x => x.ref === "request:1").status, n: r.result.objections.length };
  });
  expect(out).toEqual({ req: "preserved", n: 2 });
});
