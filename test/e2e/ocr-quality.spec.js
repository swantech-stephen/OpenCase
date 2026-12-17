// Poorly read pages (#616): a garbled scan is listed, re-read by a model that sees images, compared, used and undone.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const CLEAN = "The lease required thirty days written notice before any lockout, and no notice was given to the tenant at any time before the locks were changed.";
const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function start(page) {
  const model = await fakeModel(page);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    asked.push(body);
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ text: CLEAN })) });
  });
  await openApp(page);
  await page.evaluate(([img, CLEAN]) => {
    startEmptyCase();
    caseData.exhibits = [
      { id: "Exhibit 1", name: "lease-scan.pdf", pages: [
        { imageBase64: img, rawText: "Th3 1ea5e r3qu!r3d th!rty d@ys wr!tt3n n0t!c3 b3f0r3 @ny l0ck0ut ~~ ## %% |||", sourceFile: "lease-scan.pdf (Pg 1)" },
        { imageBase64: img, rawText: CLEAN, sourceFile: "lease-scan.pdf (Pg 2)" }
      ] },
      { id: "Exhibit 2", name: "photo.jpg", pages: [{ imageBase64: img, rawText: "" }] }
    ];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  }, [IMG, CLEAN]);
  return { model, asked };
}

test("a garbled scan is re-read, compared, used and undone; a photo isn't listed", async ({ page }) => {
  const { asked } = await start(page);
  await page.locator(".menu-item", { hasText: "Poorly read pages" }).evaluate(b => b.click());
  const box = page.locator("#ocrQualityBox");
  await expect(box.locator(".ocrq-page")).toHaveCount(1);
  await expect(box.locator(".ocrq-page")).toContainText("Pg 1");
  await box.getByRole("button", { name: "Re-read this page" }).click();
  await expect(box.locator(".ocrq-compare")).toContainText("thirty days written notice");
  // The page's picture went to the model
  const sent = asked.find(b => JSON.stringify(b.messages).includes("image_url"));
  expect(sent).toBeTruthy();
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  await box.getByRole("button", { name: "Use the new text" }).click();
  await expect.poll(() => page.evaluate(() => CaseDocs.all(caseData).find(d => d.name === "lease-scan.pdf").pages[0].rawText)).toBe(CLEAN);
  await expect(box.locator(".ocrq-page")).toHaveCount(0);
  await box.locator(".ocrq-done summary").click();
  await box.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => page.evaluate(() => CaseDocs.all(caseData).find(d => d.name === "lease-scan.pdf").pages[0].rawText)).toContain("Th3 1ea5e");
  await expect(box.locator(".ocrq-page")).toHaveCount(1);
});

test("the agent tools list poorly read pages and re-read them as suggestions", async ({ page }) => {
  await start(page);
  const ctx = "({ claimEdit: () => null, fail: error => ({ result: { error } }) })";
  const found = await page.evaluate(async c => (await AgentTools.call("find_poorly_read_pages", {}, eval(c))).result, ctx);
  expect(found.total).toBe(1);
  expect(found.pages[0]).toMatchObject({ page: 1, waitingSuggestion: false });
  const r = await page.evaluate(async c => (await AgentTools.call("reread_pages", { document: "lease-scan" }, eval(c))).result, ctx);
  expect(r.reread).toHaveLength(1);
  expect(r.reread[0].accepted).toBe(false);
  // Waiting for the person: the old text is still there
  expect(await page.evaluate(() => CaseDocs.all(caseData).find(d => d.name === "lease-scan.pdf").pages[0].rawText)).toContain("Th3 1ea5e");
  expect(await page.evaluate(() => !!CaseDocs.all(caseData).find(d => d.name === "lease-scan.pdf").pages[0].rereadSuggestion)).toBe(true);
  const missing = await page.evaluate(async c => (await AgentTools.call("reread_pages", { document: "Exhibit 99" }, eval(c))).result, ctx);
  expect(missing.error).toContain("No document called Exhibit 99");
});
