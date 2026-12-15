// Watch web pages (issue #363): a watched page keeps a version only when its text changes, shows what changed,
// notes when the page is taken down, turns a version into an exhibit, and the agent tool reads the changes.
const { test, expect, openApp } = require("./helpers");

test("watch a page: versions, what changed, taken down, add as exhibit", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  const replies = [
    { status: 200, text: "Truck for sale. Runs great. $4,000." },
    { status: 200, text: "Truck for sale. Runs great. $4,000." },
    { status: 200, text: "Truck SOLD. Never had any problems with it." },
    { status: 404, text: "" }
  ];
  let n = 0;
  await page.route(/\/api\/watch\/check$/, route => {
    const r = replies[Math.min(n++, replies.length - 1)];
    const at = new Date(Date.UTC(2026, 11, 1 + n)).toISOString();
    const html = `<html><head><title>Listing</title></head><body><p>${r.text}</p></body></html>`;
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      at, url: "https://example.com/listing", finalUrl: "https://example.com/listing", ip: "93.184.216.34",
      status: r.status, contentType: "text/html", sha256: String(n).repeat(64), title: "Listing", text: r.text,
      html: r.status < 400 ? Buffer.from(html).toString("base64") : undefined
    }) });
  });

  page.evaluate(() => { openPageWatch(); });
  const dlg = page.locator(".app-dialog", { hasText: "Watch web pages" });
  await dlg.locator('input[name="url"]').fill("https://example.com/listing");
  await dlg.locator('input[name="label"]').fill("Their truck listing");
  await dlg.getByRole("button", { name: "Watch this page" }).click();
  const item = dlg.locator(".page-watch-item");
  await expect(item).toContainText("1 version kept");

  // Same text: no new version
  await item.getByRole("button", { name: "Check now" }).click();
  await expect(page.locator("#toastRegion")).toContainText("hasn't changed");
  await expect(item).toContainText("1 version kept");

  // Changed text: a second version, with what changed
  await item.getByRole("button", { name: "Check now" }).click();
  await expect(item).toContainText("2 versions kept");
  await expect(item.locator(".page-watch-badge")).toContainText("Changed");
  const v2 = item.locator(".page-watch-version").first();
  await v2.locator("summary", { hasText: "What changed" }).click();
  await expect(v2.locator(".page-watch-diff ins").first()).toContainText("SOLD");

  // Taken down: the last copy stays
  await item.getByRole("button", { name: "Check now" }).click();
  await expect(item.locator(".page-watch-badge")).toContainText("Gone since");
  await expect(item).toContainText("2 versions kept");

  // Add the first version as an exhibit
  await item.locator(".page-watch-version").last().getByRole("button", { name: "Add as exhibit" }).click();
  await expect(item.locator(".page-watch-version").last()).toContainText("Added as");
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData).find(e => e.pageWatch));
  expect(ex.pageWatch.url).toBe("https://example.com/listing");
  expect(ex.pageWatch.sha256).toBe("1".repeat(64));

  // The agent tool reads what changed
  const out = await page.evaluate(async () => {
    const w = caseData.pageWatches[0];
    const r = await AgentTools.get("watch_web_page").run({ action: "changes", id: w.id }, { caseData, claimEdit: () => true, fail: e => ({ error: e }) });
    return JSON.stringify(r.result || r);
  });
  expect(out).toContain("SOLD");
});
