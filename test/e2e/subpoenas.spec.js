// Subpoenas (#319): draft one, record its service and the notice, file what's produced as tagged evidence
const { test, expect, openApp } = require("./helpers");

test("add a subpoena, serve it, log notice and file produced records tagged with it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1", court: "Superior Court" });
    renderAll();
    openSubpoenas();
  });
  const sp = page.locator("dialog[open] .sp");
  const form = sp.locator(".sp-new .sp-form");
  await form.locator("[name=recipient]").fill("First Bank");
  await form.locator("[name=items]").fill("1. Statements for account ending 1234, Jan-Jun 2025\n2. Wire records");
  await form.locator("[name=dueOn]").fill("2099-02-01");
  await form.getByRole("button", { name: "Add subpoena" }).click();
  const entry = sp.locator(".sp-entry").first();
  await expect(entry).toContainText("SP1");
  await expect(entry.locator(".sp-badge")).toHaveText("Not served yet");

  // Draft opens in a new window with the items
  const [draft] = await Promise.all([page.waitForEvent("popup"), entry.getByRole("button", { name: "Draft" }).click()]);
  await expect(draft.locator("h1")).toContainText("Subpoena to produce documents");
  await expect(draft.locator("ol li")).toHaveCount(2);
  await expect(draft.locator(".sp-note")).toContainText("use your court's form");
  await draft.close();

  await entry.getByRole("button", { name: "Record service" }).click();
  await entry.locator(".sp-serve-form [name=on]").fill("2026-01-10");
  await entry.getByRole("button", { name: "Save service" }).click();
  await expect(sp.locator(".sp-entry").first().locator(".sp-badge")).toContainText("Served 2026-01-10");
  await sp.locator(".sp-entry").first().getByRole("button", { name: "Log notice to parties" }).click();
  await expect(sp.locator(".sp-entry").first()).toContainText("notice logged");

  await sp.locator(".sp-entry").first().locator(".sp-files").setInputFiles({ name: "statements.txt", mimeType: "text/plain", buffer: Buffer.from("Statement for account 1234") });
  await expect(sp.locator(".sp-entry").first().locator(".sp-badge")).toHaveText("1 record produced");

  const state = await page.evaluate(() => ({
    service: caseData.service.map(e => [e.kind, e.party, e.on]),
    notice: (caseData.correspondence || []).map(c => c.topic),
    tags: CaseDocs.exhibits(caseData).map(x => (x.tags || []).join(","))
  }));
  expect(state.service).toEqual([["subpoena", "First Bank", "2026-01-10"]]);
  expect(state.notice[0]).toContain("Notice of subpoena SP1 to First Bank");
  expect(state.tags.join(" ")).toContain("Subpoena SP1");
});
