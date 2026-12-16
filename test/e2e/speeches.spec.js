// Opening statement and closing argument (#543): built from the record, the closing skips exhibits that were not
// admitted, the target length and reading time, the optional AI rewording, and the agent tools
const { test, expect, openApp, sse } = require("./helpers");

test("opening and closing: build from the record, skip excluded exhibits, reword, agent tools", async ({ page }, info) => {
  await page.route(/localhost:1234\/v1\/chat\/completions/, route => route.fulfill({ status: 200, contentType: "text/event-stream",
    body: sse.chunks([{ content: JSON.stringify({ speech: "Good morning. You will see P-1 (The signed lease). I will ask for [the amount]." }) }]) }));
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "Plaintiff";
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { plaintiff: "Ann Lee", defendant: "Bob Rayburn" });
    caseData.counts = [{ id: "c1", title: "Breach of contract", description: "", answer: "", servedBy: "PLAINTIFF" }];
    caseData.people = [{ id: "p1", name: "Carol Diaz", role: "Witness", notes: "She saw the locks changed" }];
    caseData.timeline = [{ date: "2024-01-02", event: "The parties signed the lease", status: "Admitted" }];
    CaseDocs.add(caseData, { name: "Lease.pdf", description: "The signed lease", pages: [{ rawText: "lease" }] }, "exhibits");
    CaseDocs.add(caseData, { name: "Photo.jpg", description: "Photo of the new lock", pages: [{ rawText: "lock" }] }, "exhibits");
    const [x1, x2] = CaseDocs.exhibits(caseData);
    const e1 = CaseBoard.addElement(caseData, "c1", "A contract existed"), e2 = CaseBoard.addElement(caseData, "c1", "They breached it");
    CaseBoard.connect(caseData, CaseBoard.addCard(caseData, "exhibit", CaseBoard.uidOf(x1, "ex")).id, e1.card.id, "proves");
    CaseBoard.connect(caseData, CaseBoard.addCard(caseData, "exhibit", CaseBoard.uidOf(x2, "ex")).id, e2.card.id, "proves");
    caseData.trialExhibits = [ProductionExport.keyOf(x1), ProductionExport.keyOf(x2)];
    Presentation.record(caseData, ProductionExport.keyOf(x1), "admitted");
    Presentation.record(caseData, ProductionExport.keyOf(x2), "excluded");
    saveCaseState(); renderAll();
    openSpeeches();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".sp") });
  await dlg.locator(".sp-target").fill("4");
  await dlg.locator(".sp-target").press("Enter");
  await expect(dlg).toBeVisible();
  await dlg.locator(".sp-build").click();
  await expect(dlg.locator(".sp-text")).toHaveValue(/On 2024-01-02, the parties signed the lease\./);
  await expect(dlg.locator(".sp-meter")).toContainText("target 4 min");

  await dlg.getByRole("tab", { name: "Closing argument" }).click();
  await dlg.locator(".sp-build").click();
  await expect(dlg.locator(".sp-skipped")).toContainText("P-2 (excluded)");
  await expect(dlg.locator(".sp-text")).toHaveValue(/P-1 shows it/);
  expect(await dlg.locator(".sp-text").inputValue()).not.toContain("P-2 shows it");
  await page.screenshot({ path: info.outputPath("speeches.png") });

  await dlg.getByRole("tab", { name: "Opening statement" }).click();
  await dlg.locator(".sp-reword").click();
  await expect(dlg.locator(".sp-text")).toHaveValue(/^Good morning\./);
  await dlg.locator(".sp-time").click();
  await expect(dlg.locator(".sp-clock")).toContainText("0:0");
  await dlg.locator(".sp-time").click();
  await dlg.getByRole("button", { name: "Close" }).click();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    const read = await AgentTools.get("opening_closing").run({ kind: "opening" }, ctx);
    const fresh = await AgentTools.get("opening_closing").run({ kind: "closing", fresh: true }, ctx);
    const saved = await AgentTools.get("write_opening_closing").run({ kind: "closing", text: "My own closing.", target: 6 }, ctx);
    return { read: read.result.text, skipped: fresh.result.skipped, saved: Speeches.state(caseData).closing };
  });
  expect(r.read).toMatch(/^Good morning/);
  expect(r.skipped).toEqual([{ label: "P-2", status: "excluded" }]);
  expect(r.saved).toEqual({ text: "My own closing.", target: 6 });
});
