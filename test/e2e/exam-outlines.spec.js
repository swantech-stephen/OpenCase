// Examination outlines (#542): an outline per witness from the record, direct or cross, with check-offs,
// added and removed questions, and the agent tools
const { test, expect, openApp } = require("./helpers");

test("examination outlines: cross from the record, check off, add, remove, switch to direct, agent tools", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "Plaintiff";
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { plaintiff: "Ann Lee", defendant: "Bob Rayburn" });
    caseData.people = [{ id: "p1", name: "Bob Rayburn", role: "Party", contact: "Defendant" }, { id: "p2", name: "Carol Diaz", role: "Witness" }];
    caseData.timeline = [{ date: "2024-01-02", event: "Bob Rayburn signed the lease with Ann Lee", status: "Pending" }];
    CaseDocs.add(caseData, { name: "Lease.pdf", description: "The lease", pages: [{ rawText: "Signed by Bob Rayburn" }] }, "exhibits");
    renderAll();
  });
  const before = await page.evaluate(() => JSON.stringify(caseData));
  await page.evaluate(() => openExamOutlines());
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".eo") });
  await expect(dlg.locator(".eo-kind [data-kind=cross]")).toHaveAttribute("aria-pressed", "true");
  await expect(dlg).toContainText("On 2024-01-02, Bob Rayburn signed the lease with Ann Lee, correct?");
  await expect(dlg).toContainText("Please look at Exhibit 1, page 1");
  expect(await page.evaluate(() => JSON.stringify(caseData))).toBe(before);

  await dlg.locator("input[type=checkbox]").first().check();
  await expect(dlg.locator(".eo-count")).toContainText("1 of");
  await dlg.locator(".eo-add-text").fill("You never returned the deposit, correct?");
  await dlg.locator(".eo-add-text").press("Enter");
  await expect(dlg).toContainText("You never returned the deposit, correct?");
  const n = await dlg.locator("[data-remove]").count();
  await dlg.locator("[data-remove]").nth(1).click();
  await expect(dlg.locator("[data-remove]")).toHaveCount(n - 1);
  await page.screenshot({ path: info.outputPath("exam-outlines.png") });

  await dlg.locator(".eo-kind [data-kind=direct]").click();
  await expect(dlg).toContainText("I'm showing you what has been marked Exhibit 1. Do you recognize it?");
  await dlg.locator(".eo-person").selectOption("p2");
  await expect(dlg).toContainText("Please tell the court your name.");
  await dlg.getByRole("button", { name: "Close" }).click();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    const list = await AgentTools.get("examination_outline").run({}, ctx);
    const read = await AgentTools.get("examination_outline").run({ witness: "Bob Rayburn", kind: "cross" }, ctx);
    const edit = await AgentTools.get("edit_examination_outline").run({ witness: "Carol Diaz", add: [{ topic: "Locks", text: "Who else was there?", source: "Chronology 1" }] }, ctx);
    return { list: list.result.witnesses.map(w => w.name), read: read.result.outline, edit: edit.result.changes, saved: caseData.examOutlines.p2.added.length };
  });
  expect(r.list).toEqual(["Bob Rayburn", "Carol Diaz"]);
  expect(r.read).toContain("You never returned the deposit, correct?");
  expect(r.edit[0]).toContain("Who else was there?");
  expect(r.saved).toBe(1);
});
