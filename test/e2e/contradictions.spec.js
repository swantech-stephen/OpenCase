// Contradiction finder (issue #214): a planted contradiction between an interrogatory answer and an exhibit is
// found and cited; an invented one is left out; it goes to the case board and a deposition outline. The model is a
// scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const planted = () => {
  startEmptyCase();
  caseData.partyRole = "plaintiff";
  caseData.interrogatories = [{ id: "int1", number: 4, servedBy: "PLAINTIFF", text: "State when you first received the repair invoice.", response: "Defendant never received any invoice from Plaintiff." }];
  caseData.documents = [{ id: "Exhibit 1", category: "evidence", description: "Email from Dan Jones", pages: [{ rawText: "From: Dan Jones\nThanks, I got your invoice on March 3 and I'm reviewing it." }] }];
  caseData.people = [{ id: "p1", name: "Dan Jones", role: "Party" }];
  normalizeCaseData(); saveCaseState(); renderAll();
};
const finding = { a: { cite: "Our Interrogatory 4", quote: "never received any invoice" }, b: { cite: "Exhibit 1, Pg 1", quote: "I got your invoice on March 3" }, why: "He swears he never got the invoice; his own email says he got it March 3.", witness: "Dan Jones" };

test("find a planted contradiction, put it on the board and in a deposition outline", async ({ page }) => {
  await fakeModel(page);
  let asked = null;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    asked = JSON.parse(route.request().postData());
    const invented = { a: { cite: "Our Interrogatory 4", quote: "paid in full" }, b: { cite: "Exhibit 1, Pg 1", quote: "reviewing it" }, why: "invented" };
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ findings: [finding, invented] }) }]) });
  });
  await openApp(page);
  await page.evaluate(planted);

  await page.evaluate(() => { openContradictions(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Contradictions" });
  await dialog.getByRole("button", { name: "Find contradictions" }).click();
  await expect(dialog.locator(".contradiction")).toHaveCount(1);
  await expect(dialog).toContainText("Found 1 new contradiction. Left out 1");
  await expect(dialog.locator(".contradiction")).toContainText("“never received any invoice”");
  await expect(dialog.locator(".contradiction")).toContainText("“I got your invoice on March 3”");
  expect(asked.messages[1].content).toContain("[Our Interrogatory 4] (their answer)");
  expect(asked.messages[1].content).toContain("[Exhibit 1, Pg 1]");

  await dialog.getByRole("button", { name: "Put on case board" }).click();
  await expect(dialog.getByRole("button", { name: "On the case board" })).toBeDisabled();
  const link = await page.evaluate(() => { const b = CaseBoard.boardOf(caseData); const l = b.links[0]; return { type: l.type, note: l.note, pages: l.pages, from: CaseBoard.describe(caseData, b.cards.find(c => c.id === l.from)).label, to: CaseBoard.describe(caseData, b.cards.find(c => c.id === l.to)).label }; });
  expect(link).toEqual({ type: "contradicts", note: finding.why, pages: [1], from: "Exhibit 1", to: "Our Interrogatory 4" });

  await dialog.getByLabel("Deposition outline for").selectOption("p1");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Done" }).click();
  const outline = await page.evaluate(() => Depositions.outlineHtml(caseData, caseData.people[0], Contradictions.outlineTopics(caseData, caseData.people[0])));
  expect(outline).toContain("You said “never received any invoice” (Our Interrogatory 4)");

  // Saved with the case
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => window.caseData && Array.isArray(caseData.contradictions));
  expect(await page.evaluate(() => caseData.contradictions.map(f => [f.a.cite, f.b.cite, f.outlinePerson]))).toEqual([["Our Interrogatory 4", "Exhibit 1, Pg 1", "p1"]]);
});

test("the agent records a contradiction only when its quotes are in the case", async ({ page }) => {
  const model = await fakeModel(page);
  model.script = n => n === 0
    ? sse.toolCalls([["record_contradictions", { findings: [{ ...finding, on_board: true }, { ...finding, a: { cite: "Our Interrogatory 4", quote: "made up words" } }] }]])
    : sse.text("Recorded one contradiction.");
  await openApp(page);
  await page.evaluate(planted);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  await page.locator("#chatInput").fill("Find contradictions");
  await page.locator("#chatInput").press("Enter");
  await expect(page.locator("#chatMessages .chat-step", { hasText: "Recorded 1 contradiction: Our Interrogatory 4 vs Exhibit 1, Pg 1" })).toBeVisible();
  expect(await page.evaluate(() => [caseData.contradictions.length, CaseBoard.boardOf(caseData).links[0]?.type])).toEqual([1, "contradicts"]);
});
