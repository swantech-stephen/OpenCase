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
  await expect(rows).toHaveCount(6);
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
