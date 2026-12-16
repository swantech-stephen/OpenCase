// Protective orders (#502): draft a stipulated order, check theirs, mark a designation and see the filing-under-seal
// warning for a draft that cites it
const { test, expect, openApp } = require("./helpers");

test("draft a protective order, designate a document and get the sealing warning", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    CaseDocs.add(caseData, { name: "medical-records.pdf", pages: [{ rawText: "records" }] }, "exhibit");
    CaseDocs.add(caseData, { name: "photo.jpg", pages: [{ rawText: "photo" }] }, "exhibit");
    saveCaseState(); renderAll();
    openProtectiveOrder();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Draft a stipulated order" });
  await dlg.locator('[name="cat"][value="business"]').check();
  await dlg.locator('[name="challengeDays"]').fill("10");
  await dlg.getByRole("button", { name: "Draft the order" }).click();
  const draft = await page.evaluate(() => ({ type: caseData.drafts[0].type, html: caseData.drafts[0].html, status: caseData.protectiveOrder.status }));
  expect(draft.type).toBe("protective-order");
  expect(draft.html).toContain("trade secrets");
  expect(draft.html).toContain("within 10 days");
  expect(draft.status).toBe("proposed");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // A draft that cites their designated document
  await page.evaluate(() => {
    caseData.drafts.unshift({ id: "m1", type: "motion", title: "Motion to compel", html: "<p>The records at Exhibit 1 show the injury.</p>" });
    saveCaseState();
    openProtectiveOrder();
  });
  const again = page.locator("dialog.app-dialog", { hasText: "Draft a stipulated order" });
  await again.locator('[name="theirEx"]').selectOption("Exhibit 1");
  await again.getByRole("button", { name: "Mark as designated by them" }).click();
  await expect(again.locator(".pto-list")).toContainText("theirs: Confidential");
  await expect(again.locator(".pto-seal")).toContainText("Motion to compel: Exhibit 1");

  await again.locator('[name="theirText"]').fill("All documents produced in this action shall be deemed confidential. Material may be designated Attorneys' Eyes Only. All filings shall be filed under seal.");
  await again.getByRole("button", { name: "Check it" }).click();
  await expect(again.locator(".pto-flags li")).not.toHaveCount(0);
  await expect(again.locator(".pto-flags")).toContainText("treats everything produced as confidential");
  await page.screenshot({ path: info.outputPath("protective-order.png"), fullPage: false });

  const status = await page.evaluate(() => AgentTools.get("protective_order_status").run({}, {}));
  expect(status.result.sealWarnings[0].exhibits).toEqual(["Exhibit 1"]);
  expect(status.result.theirOrderFlags.length).toBeGreaterThan(0);
});
