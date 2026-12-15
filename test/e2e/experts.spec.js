// Experts (#318): record their expert with opinions linked to a claim element, set disclosure dates that show in
// Deadlines, link the opinions on the case board, and print a prep card with earlier testimony from the case file
const { test, expect, openApp } = require("./helpers");

test("record an expert, set disclosure dates, link opinions on the board and print a prep card", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray" });
    caseData.counts = [{ id: "c1", title: "Negligence", text: "Negligence", answer: "", status: "Pending" }];
    CaseBoard.addElement(caseData, "c1", "The breach caused the injury");
    CaseDocs.add(caseData, { name: "moss-report.pdf", description: "Moss report", pages: [{ rawText: "Report of Dr. Kay Moss" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "moss-depo.pdf", description: "Moss deposition", pages: [{ rawText: "Q. State your name. A. Kay Moss." }] }, "exhibit");
    CaseDocs.exhibits(caseData)[1].deposition = { witness: "Kay Moss", date: "2023-02-02" };
    renderAll();
    openExperts();
  });
  const xp = page.locator("dialog[open] .xp");
  await xp.locator(".xp-deadlines [name=ours]").fill("2099-03-01");
  await xp.locator(".xp-deadlines [name=theirs]").fill("2099-04-01");
  await xp.locator(".xp-deadlines [name=source]").fill("Scheduling order, para. 4");
  await xp.locator(".xp-deadlines [name=source]").blur();

  const form = xp.locator(".xp-new .xp-form");
  await form.locator("[name=name]").fill("Kay Moss");
  await form.locator("[name=side]").selectOption("theirs");
  await form.locator("[name=field]").fill("Orthopedics");
  await form.locator("[name=report]").selectOption({ index: 1 });
  await form.locator(".xp-op-text").fill("The injury predates the crash");
  await form.locator(".xp-op-els").selectOption({ index: 0 });
  await form.locator("[name=reliedOn]").fill("MRI from 2021\nPolice report");
  await form.getByRole("button", { name: "Add expert" }).click();
  const entry = xp.locator(".xp-entry").filter({ hasText: "Kay Moss" });
  await expect(entry).toContainText("1 opinion");
  await expect(entry).toContainText("report Exhibit 1");

  await entry.getByRole("button", { name: "Link opinions on the case board" }).click();
  const link = await page.evaluate(() => caseData.board.links.find(l => l.type === "contradicts"));
  expect(link.note).toContain("predates the crash");

  const titles = await page.evaluate(() => DeadlineRules.list(caseData).filter(d => d.kind === "expert").map(d => `${d.title}|${d.rule}`));
  expect(titles).toEqual(["Our expert disclosures|Scheduling order, para. 4", "Their expert disclosures due|Scheduling order, para. 4"]);

  const [prep] = await Promise.all([page.waitForEvent("popup"), entry.getByRole("button", { name: "Prep card" }).click()]);
  await expect(prep.locator("h1")).toHaveText("Kay Moss");
  await expect(prep.locator("body")).toContainText("Goes to: Count 1 element 1: The breach caused the injury");
  await expect(prep.locator("body")).toContainText("Transcript Exhibit 2 (2023-02-02)");
  await expect(prep.locator("body")).toContainText("MRI from 2021");
});
