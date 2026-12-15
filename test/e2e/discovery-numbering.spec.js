// Discovery numbers (#112): a request keeps the number it was served with, gaps and repeats are flagged, and
// the number can be set by hand
const { test, expect, openApp } = require("./helpers");

test("served numbers are kept, gaps are flagged and a number can be set by hand", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    const theirs = (text, number) => ({ id: newDiscoveryId(), text, response: "", servedBy: "DEFENDANT", status: "Pending", ...(number ? { number } : {}) });
    caseData.documentRequests = [theirs("Produce the lease.", 1), theirs("Produce the invoices.", 3), theirs("Produce the photos.")];
    renderAll();
  });
  const list = page.locator("#documentRequestsList");
  await expect(list).toContainText("Request No. 3");
  await expect(list).toContainText("Request No. 4");
  await expect(list.locator(".discovery-numbering-warning")).toContainText("Their requests for production: No. 2 is missing.");

  // Set the hand-typed one to No. 2: the warning goes
  await page.evaluate(() => { editingState = { category: "documentRequests", index: 2 }; refreshDiscoverySet("documentRequests"); });
  await page.fill("#edit-dsc-number", "2");
  await list.locator("button", { hasText: "Save" }).click();
  expect(await page.evaluate(() => caseData.documentRequests[2].number)).toBe(2);
  await expect(list.locator(".discovery-numbering-warning")).toHaveCount(0);
  expect(await page.evaluate(() => DiscoveryResponse.entries(caseData, "documentRequests").map(e => e.number))).toEqual([1, 3, 2]);
});

test("deleting a request names it by its side and the number shown on it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    const item = (text, servedBy, number) => ({ id: newDiscoveryId(), text, response: "", servedBy, status: "Pending", ...(number ? { number } : {}) });
    caseData.documentRequests = [item("Our lease request.", "PLAINTIFF"), item("Their invoices request.", "DEFENDANT", 7)];
    renderAll();
  });
  await page.evaluate(() => { confirmRemoveDiscoveryItem("documentRequests", 1); });
  await expect(page.getByText("Delete their Request No. 7?")).toBeVisible();
});
