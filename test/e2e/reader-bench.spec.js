// AI settings → Reader bench (#1216): read the sample papers with the text reader and the model, keep the choices,
// and the readers then skip the model where the text reader did as well.
const { test, expect, openApp, fakeModel } = require("./helpers");

test("reader bench: run with the model, keep the choices, the readers follow them", async ({ page }) => {
  const model = await fakeModel(page);
  await page.route("**/api/ai/reader-bench", route => route.fulfill({ json: { result: null } }));
  await openApp(page);
  await page.evaluate(() => { window.aiAvailable = true; openAiSettings(); });
  const bench = page.locator("#aiReaderBench");
  await bench.locator("summary").click();
  await expect(bench).toContainText("Not run on this computer yet");
  await bench.getByRole("button", { name: "Run the bench with the current model" }).click();
  await expect(bench.locator("[data-rb-status]")).toHaveText("Done.");
  // The fake model's reply holds none of the fields, so the text reader wins every row
  const rows = bench.locator(".reader-bench-table tbody tr");
  await expect(rows).toHaveCount(9);
  // Naming papers has no text reader to fall back to: it is rated, with no choice to keep (#1397)
  await expect(rows.last()).toContainText("Naming papers");
  await expect(rows.last()).toContainText("Only the model names papers");
  await expect(rows.last()).toContainText("Finds the date only");
  await expect(rows.last()).not.toContainText("Text reader");
  await expect(bench.locator(".reader-bench-table")).toContainText("Bank and card statements");
  await expect(bench.locator(".reader-bench-table")).toContainText("Court orders");
  await expect(rows.first()).toContainText("Pay stubs");
  await expect(rows.first()).toContainText("15 of 17 right");
  await expect(rows.first()).toContainText("Text reader");
  expect(model.requests.filter(r => r.response_format).length).toBeGreaterThanOrEqual(8);
  expect(await page.evaluate(() => readerUseModel("paystub"))).toBe(true);

  await bench.getByRole("button", { name: "Use these" }).click();
  await expect(bench.locator("[data-rb-status]")).toContainText("Kept");
  await expect(rows.first()).toContainText("kept: text reader");
  expect(await page.evaluate(() => readerBenchChoices())).toMatchObject({ paystub: "text", lease: "text" });
  expect(await page.evaluate(() => readerUseModel("paystub"))).toBe(false);
  if (process.env.SHOT) await bench.screenshot({ path: process.env.SHOT });

  // A pay stub read now skips the model
  const before = model.requests.length;
  const readBy = await page.evaluate(async () => {
    CaseDocs.add(caseData, { name: "Stub.pdf", pages: [{ rawText: "Earnings Statement\nEmployer: Hollow Mills\nPay Date: 03/20/2026\nGross Pay $1,290.00\nNet Pay $1,021.40" }] }, "exhibit");
    const doc = CaseDocs.exhibits(caseData).find(e => e.name === "Stub.pdf");
    const r = await readPayStub(doc);
    return r.readBy;
  });
  expect(readBy).toBe("text");
  expect(model.requests.length).toBe(before);

  await bench.getByRole("button", { name: "Ask the model for every reader" }).click();
  expect(await page.evaluate(() => readerUseModel("paystub"))).toBe(true);
});

test("finding payments asks the model for statements only when the bench kept the model for them", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  const run = () => page.evaluate(async () => {
    caseData.payments = [];
    if (!CaseDocs.exhibits(caseData).some(e => e.name === "June.pdf"))
      CaseDocs.add(caseData, { name: "June.pdf", pages: [{ rawText: "First Valley Savings Statement\nOpening Balance $500.00\nJun 3   Mobile check deposit   $275.00   775.00\n06/10 Debit card 64.18\nClosing Balance $590.82" }] }, "exhibit");
    window.aiAvailable = true;
    const r = await findPaymentsInExhibits();
    return r.added.length;
  });
  await page.evaluate(() => saveReaderBenchChoices({ statement: "text" }));
  const before = model.requests.length;
  await run();
  expect(model.requests.length).toBe(before);
  await page.evaluate(() => saveReaderBenchChoices({ statement: "model" }));
  await run();
  expect(model.requests.length).toBeGreaterThan(before);
});
