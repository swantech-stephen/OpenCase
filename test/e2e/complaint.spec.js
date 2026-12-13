// Ingesting the complaint, and reading an answer that responds by paragraph number
const { test, expect, openApp, fakeModel } = require("./helpers");

const COMPLAINT = `IN THE STATE COURT OF FULTON COUNTY, STATE OF GEORGIA
JANE ROE, Plaintiff, v. ACME ROOFING, LLC, Defendant.
COMPLAINT
PARTIES
1. Plaintiff Jane Roe is a resident of Fulton County, Georgia.
2. Defendant Acme Roofing, LLC is a Georgia limited liability company.
FACTS
3. On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home.
4. On March 9, 2026, Plaintiff paid Defendant a deposit of $5,000.
5. On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.
COUNT I - BREACH OF CONTRACT
6. Plaintiff restates paragraphs 1 through 5.
7. Defendant breached the contract by installing the roof without flashing.
`;
const ANSWER = `DEFENDANT'S ANSWER
Defendant admits the allegations contained in Paragraph 3 of the Complaint.
Defendant is without knowledge sufficient to form a belief as to Paragraph 4 and therefore denies it.
Defendant denies the allegations contained in Paragraph 5 of the Complaint.
`;

test("upload the complaint, ingest it, then read an answer that responds by paragraph", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => { caseData.partyRole = "PLAINTIFF"; caseData.timeline = []; caseData.counts = []; renderAll(); });

  // Upload as evidence, then change its category to Complaint
  await page.setInputFiles("#fileInput", { name: "complaint.txt", mimeType: "text/plain", buffer: Buffer.from(COMPLAINT) });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"] .doc-tag-standard');
  await page.selectOption("dialog select", "complaint");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  const card = page.locator('#documentList .exhibit-card[data-ref-kind="complaint"]');
  await expect(card).toContainText("Complaint");

  // Ingest: the review lists the count and the three facts, copied word for word
  await card.getByRole("button", { name: "Ingest" }).click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("Build the case from the complaint");
  await expect(dialog).toContainText("Breach of Contract");
  await expect(dialog).toContainText("Complaint ¶3");
  await expect(dialog).toContainText("On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.");
  await page.screenshot({ path: "test-results/complaint-review.png" });
  await dialog.getByRole("button", { name: "Apply selected" }).click();
  await page.waitForTimeout(500);

  const built = await page.evaluate(() => ({
    facts: caseData.timeline.map(t => [t.complaintParagraph, t.date, t.requestSource, t.servedBy]),
    counts: caseData.counts.map(c => c.title)
  }));
  expect(built.facts).toEqual([
    [3, "2026-03-08", "Complaint, Pg 1", "PLAINTIFF"],
    [4, "2026-03-09", "Complaint, Pg 1", "PLAINTIFF"],
    [5, "2026-04-02", "Complaint, Pg 1", "PLAINTIFF"]
  ]);
  expect(built.counts).toEqual(["Breach of Contract"]);
  await expect(page.locator(".item-sources").first()).toContainText("Complaint, Pg 1");

  // The answer: the model's reply adds nothing, so every change comes from the paragraph numbers
  model.requests.length = 0;
  await page.setInputFiles("#fileInput", { name: "answer.txt", mimeType: "text/plain", buffer: Buffer.from(ANSWER) });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"] .doc-tag-standard');
  await page.selectOption("dialog select", "answer");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  // Moving it to the answer reads it straight away
  await expect(page.locator("dialog[open]")).toContainText("Complaint ¶5", { timeout: 20_000 });
  await page.locator("dialog[open]").getByRole("button", { name: /Apply/ }).click();
  await page.waitForTimeout(500);
  const answered = await page.evaluate(() => caseData.timeline.map(t => [t.complaintParagraph, t.status, t.responseSource]));
  expect(answered).toEqual([[3, "Admitted", "Answer, Pg 1"], [4, "Denied", "Answer, Pg 1"], [5, "Denied", "Answer, Pg 1"]]);

  // Find response on a fact the answer only responds to by number: a subagent looks, with the answer's line for
  // that paragraph as a lead it must confirm
  await page.evaluate(() => { caseData.timeline[2].response = ""; caseData.timeline[2].status = "Pending"; delete caseData.timeline[2].responseSource; renderAll(); });
  await page.waitForTimeout(300);
  const asked = [];
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    if (!body.tools) return route.fallback();
    asked.push(body.messages[1].content);
    const done = body.messages.filter(m => m.role === "tool").length;
    const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    const steps = [
      call("read_pages", { document: "Answer", pages: [1] }),
      call("give_response", { found: true, response: "Defendant denies the allegations contained in Paragraph 5 of the Complaint.", status: "Denied", page: "Answer, Pg 1", reason: "Paragraph 5 is this fact." })
    ];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(steps[Math.min(done, 1)]) });
  });
  await page.locator(".find-response-btn").first().click(); // newest first: the last fact is at the top
  const found = page.locator(".find-response.is-found");
  await expect(found).toContainText("Defendant denies the allegations contained in Paragraph 5 of the Complaint.", { timeout: 15_000 });
  await expect(found).toContainText("Answer, Pg 1");
  expect(asked.length, "a subagent looked").toBeGreaterThan(0);
  expect(asked[0]).toContain("A lead, not an answer");
  expect(asked[0]).toContain("Complaint ¶5");
  // Accepting links the answer page to the fact
  await found.getByRole("button", { name: "Accept" }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => caseData.timeline[2].event)).toBe("On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling. #[Answer, Pg 1]");
});
