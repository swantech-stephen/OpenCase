// Court day checklist (#557): a scheduled trial lists copies from the trial exhibit list; ticks persist; print and the agent tool
const { test, expect, openApp } = require("./helpers");

test("a scheduled trial builds the checklist with copy counts, keeps ticks and prints", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", court: "Superior Court" });
    CaseDocs.add(caseData, { name: "lease.pdf", userDescription: "Lease", pages: [{ rawText: "Lease" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "photos.pdf", userDescription: "Photos", pages: [{ rawText: "Photos" }] }, "exhibit");
    TrialExhibits.set(caseData, CaseDocs.exhibits(caseData).map(ex => ProductionExport.keyOf(ex)));
    caseData.clerkCalendarEvents = [{ date: "2099-03-02", time: "09:00", title: "Bench trial", type: "Trial", location: "Courtroom 4B" }];
    renderAll();
    openCourtDay();
  });
  const cd = page.locator("dialog[open] .cd");
  await expect(cd.locator(".cd-item").first()).toContainText("Courtroom 4B");
  await expect(cd).toContainText("Arrive by 8:00 a.m. (it starts at 9:00 a.m.)");
  const p1 = cd.locator(".cd-item", { hasText: "P-1: Lease" });
  await expect(p1).toContainText("Original, plus 4 copies (the judge, the other side, the witness, you)");
  await cd.locator(".cd-item", { hasText: "Photo ID" }).locator("input").check();
  await expect(cd.locator(".cd-progress")).toContainText("1 of");
  if (process.env.SHOT) await page.locator("dialog[open]").screenshot({ path: process.env.SHOT });
  const saved = await page.evaluate(() => Object.values(caseData.courtDay)[0].checked);
  expect(saved).toEqual(["where:photo-id"]);
  await page.locator("dialog[open]").getByRole("button", { name: "Print checklist" }).click();
  const draft = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "" }));
  expect(draft.title).toContain("Court day checklist: Bench trial");
  expect(draft.html).toContain("☑ Photo ID");
});

test("the agent reads the checklist", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    caseData.clerkCalendarEvents = [{ date: "2099-01-10", time: "13:30", title: "Hearing on motion to compel", type: "Hearing" }];
    const r = await AgentTools.get("court_day_checklist").run({ hearing: "compel" }, { caseData, claimEdit: () => null, fail: e => ({ error: e }) });
    return r.result;
  });
  expect(out.ok).toBe(true);
  expect(out.arriveBy).toBe("13:00");
  expect(out.sections.map(s => s.title)).toEqual(["Where and when", "Exhibits", "Papers to bring"]);
});
