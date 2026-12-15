// Appeal (#317): the notice of appeal deadline, the record on appeal with R. numbers, record citations and the brief
const { test, expect, openApp } = require("./helpers");

test("set the judgment date, build the record, cite R. pages and check the brief", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1", jurisdiction: "US" });
    CaseDocs.add(caseData, { name: "Order granting summary judgment", pages: [{ textExtract: "ORDER page 1" }, { textExtract: "ORDER page 2" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "Hearing transcript", pages: [{ textExtract: "T1" }, { textExtract: "T2" }, { textExtract: "T3" }] }, "exhibit");
    renderAll();
    openAppeal();
  });
  const ap = page.locator("dialog[open] .ap");
  await ap.locator('[data-f="judgmentOn"]').fill("2099-03-02");
  await ap.locator('[data-f="judgmentOn"]').dispatchEvent("change");
  await expect(ap.locator(".ap-due")).toContainText("Due");
  await expect(ap.locator(".ap-due")).toContainText("Fed. R. App. P. 4(a)(1)(A)");

  // The order whole, then transcript pages 2-3
  const rows = ap.locator(".ap-docs tr[data-i]");
  await rows.nth(0).locator(".ap-pick").check();
  await rows.nth(1).locator(".ap-pick").check();
  await rows.nth(1).locator(".ap-pages").fill("2-3");
  await ap.getByRole("button", { name: "Update the record" }).click();
  await expect(ap.locator(".ap-record li")).toHaveCount(2);
  await expect(ap.locator(".ap-record li").nth(1)).toContainText("R. 3–4");
  await expect(ap.locator("h3", { hasText: "Record on appeal" })).toContainText("4 pages");

  // Reorder: the transcript first
  await ap.locator(".ap-record li").nth(1).locator(".ap-up").click();
  await expect(ap.locator(".ap-record li").first()).toContainText("Exhibit 2");
  expect(await page.evaluate(() => ExhibitRef.resolve(caseData, "R. 1"))).toEqual({ kind: "exhibit", index: 1, page: 1 });

  // The brief: an uncited fact and a citation past the record are flagged
  await ap.locator('[data-sec="facts"]').fill("The defendant signed the lease on May 1 and paid nothing after that at all.");
  await ap.locator('[data-sec="argument"]').fill("Reverse. R. 9.");
  await ap.getByRole("button", { name: "Check the brief" }).click();
  await expect(ap).toContainText("Citations past the end of the record: R. 9");
  await expect(ap).toContainText("Facts with no record citation");
  await expect(ap.locator("h3", { hasText: "Brief" })).toContainText("of 13,000");

  // Printing the record gives the index and the numbered pages
  const [rec] = await Promise.all([page.waitForEvent("popup"), ap.getByRole("button", { name: "Print the record with its index" }).click()]);
  await expect(rec.locator(".record-index tbody tr")).toHaveCount(2);
  await expect(rec.locator(".record-num")).toHaveText(["R. 1", "R. 2", "R. 3", "R. 4"]);
  await rec.close();

  // It's in Deadlines
  await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
  const list = await page.evaluate(() => DeadlineRules.list(caseData).map(d => d.title));
  expect(list).toContain("Notice of appeal");
});
