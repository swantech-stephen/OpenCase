// New uploads go to the AI only when "Run AI on new uploads" is on (#105); otherwise the document's button runs it
const { test, expect, openApp, fixture, fakeModel } = require("./helpers");

test("uploads wait for Analyze unless auto-run is on", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.waitForFunction(() => window.aiAvailable === true, null, { timeout: 10_000 });

  await page.setInputFiles("#fileInput", fixture("medical.pdf"));
  await expect(page.locator("body")).toContainText("Choose Analyze on the exhibit when you want the AI to read it");
  expect(model.requests.length).toBe(0);
  const card = page.locator('.exhibit-card[data-ref-index="0"]');
  await card.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect.poll(() => model.requests.length).toBeGreaterThan(0);
  await expect(card.getByRole("button", { name: "Re-analyze" })).toBeVisible({ timeout: 15_000 });

  // Turn auto-run on in AI settings: the next upload is analyzed straight away
  await page.evaluate(() => { openAiSettings(); });
  await page.check("#aiAutoRun");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  expect(await page.evaluate(() => aiAutoRunEnabled())).toBe(true);
  const before = model.requests.length;
  await page.setInputFiles("#fileInput", fixture("notes.txt"));
  await expect.poll(() => model.requests.length, { timeout: 15_000 }).toBeGreaterThan(before);
});

test("with auto-run on, an uploaded discovery document opens the Ingest review, and denials are read as denials", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); setAiAutoRun(true); });
  await page.waitForFunction(() => window.aiAvailable === true, null, { timeout: 10_000 });
  const { sse } = require("./helpers");
  model.script = () => sse.text('{"items": []}');
  const text = [
    "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION",
    "REQUEST NO. 1: Admit that you blew the straw house down.",
    "RESPONSE: Not admitted.",
    "REQUEST NO. 2: Admit that the straw was dry.",
    "RESPONSE: Objection, vague. Subject to and without waiving said objection, admitted.",
    "REQUEST NO. 3: Admit that you ate the porridge.",
    "RESPONSE: Defendant does not admit this request."
  ].join("\n");
  page.evaluate(t => handleFiles([new File([t], "rfa-responses.txt", { type: "text/plain" })], "discovery"), text);
  const review = page.locator("dialog.app-dialog", { hasText: "Ingest Discovery 1" });
  await expect(review).toBeVisible({ timeout: 15_000 });
  await review.getByRole("button", { name: "Add selected" }).click();
  await page.waitForFunction(() => caseData.timeline.length === 3);
  expect(await page.evaluate(() => caseData.timeline.map(t => t.status))).toEqual(["Denied", "Admitted", "Denied"]);
});

test("Ingest on our filed responses fills in their requests, matched by number when the requests aren't repeated", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.interrogatories.push(
      { id: "a", text: "State your full name.", servedBy: "DEFENDANT", status: "Pending", response: "" },
      { id: "b", text: "Identify your witnesses.", servedBy: "DEFENDANT", status: "Pending", response: "Draft answer" }
    );
    caseData.timeline.push({ date: "", event: "Admit that you signed the lease.", servedBy: "DEFENDANT", status: "Pending" });
  });
  await page.waitForFunction(() => window.aiAvailable === true, null, { timeout: 10_000 });
  const { sse } = require("./helpers");
  model.script = () => sse.text('{"items": []}');
  const text = [
    "PLAINTIFF JOHN SMITH'S RESPONSES TO DEFENDANT'S FIRST DISCOVERY REQUESTS",
    "RESPONSE TO INTERROGATORY NO. 1: John Smith.",
    "RESPONSE TO INTERROGATORY NO. 2: Jane Doe.",
    "RESPONSE TO REQUEST FOR ADMISSION NO. 1: Not admitted."
  ].join("\n");
  await page.evaluate(t => handleFiles([new File([t], "our-responses.txt", { type: "text/plain" })], "discovery"), text);
  await page.getByRole("button", { name: "Ingest", exact: false }).first().click();
  const review = page.locator("dialog.app-dialog", { hasText: "Ingest Discovery 1" });
  await expect(review).toBeVisible({ timeout: 15_000 });
  await expect(review).toContainText('a different response: "Draft answer"');
  await review.getByRole("button", { name: "Add selected" }).click();
  await page.waitForFunction(() => caseData.timeline[0].status === "Denied");
  expect(await page.evaluate(() => [caseData.interrogatories.map(i => i.response), caseData.interrogatories.length, caseData.timeline.length]))
    .toEqual([["John Smith.", "Jane Doe."], 2, 1]);
});
