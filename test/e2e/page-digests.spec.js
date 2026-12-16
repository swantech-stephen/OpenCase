// Page digests (#546): written through the subagent pool by a (fake) small model, shown when the agent outlines a
// document, and found by the page_digests tool. The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("page digests: written in the background, shown when browsing, model kept on this computer", async ({ page }, info) => {
  await fakeModel(page);
  const models = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    models.push(body.model);
    const pages = String(body.messages[1].content).split(/\n\n(?=PAGE \d+)/);
    const digests = pages.map((p, i) => ({ n: i + 1, digest: /INVOICE/.test(p) ? "Acme Roofing invoice 1001 to Jane Doe, $4,500." : "Payment terms: 30 days, late fees." }));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ digests }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    CaseDocs.add(caseData, { name: "Invoice.pdf", pages: [
      { rawText: "INVOICE 1001 from Acme Roofing to Jane Doe dated March 3, 2026. Total due $4,500.00 for roof repair." },
      { rawText: "Terms: payment within thirty days of the invoice date. Late fees of 1.5% a month apply after that." }
    ] }, "exhibits");
    normalizeCaseData(); saveCaseState(); renderAll();
    openPageDigests();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".pd") });
  await expect(dlg.locator(".pd-status")).toContainText("0 of 2 pages");
  await dlg.locator("[name=model]").fill("tiny-model");
  await dlg.locator("[name=model]").blur();
  await dlg.getByRole("button", { name: "Write digests" }).click();
  await expect(dlg.locator(".pd-status")).toContainText("2 of 2 pages have a digest");
  await expect(dlg.getByRole("button", { name: "Write digests" })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("page-digests.png") });
  expect(models).toContain("tiny-model");

  const outline = await page.evaluate(() => DocBrowser.outline(caseData, "Exhibit 1"));
  expect(outline.pages[0].digest).toBe("Acme Roofing invoice 1001 to Jane Doe, $4,500.");
  const tool = await page.evaluate(() => AgentTools.get("page_digests").run({ query: "late fees" }, {}));
  expect(tool.result.hits[0].page).toBe("Exhibit 1, Pg 2");
  expect(await page.evaluate(() => NightShift.JOBS["page-digests"].label)).toBe("Page digests");
});
