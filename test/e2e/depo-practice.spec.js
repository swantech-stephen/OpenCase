// Deposition practice (issue #347): from a person in People, the (fake) lawyer asks, the person answers, one answer
// draws a form objection, and the review flags a conflict with the record. Saved apart from real transcripts.
const { test, expect, openApp } = require("./helpers");

test("practice a deposition and review the answers", async ({ page }) => {
  await openApp(page);
  let n = 0;
  await page.route(/localhost:1234/, async route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const body = JSON.parse(route.request().postData() || "{}");
    const review = body.response_format.json_schema.name === "depo_review";
    const reply = review
      ? { summary: "One answer conflicts with the receipt.", findings: [{ turn: 1, kind: "conflict", note: "The receipt says $500.", earlier: "Ann Lee paid $500 on March 1.", cite: "#[Exhibit 1, Pg 1]" }] }
      : { question: ["How much did you pay Mr. Ray?", "When did you pay him?"][n++] || "Anything else?", topic: "payment", done: false };
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\ndata: [DONE]\n\n` });
  });
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "plaintiff";
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { plaintiff: "Ann Lee", defendant: "Bob Ray" });
    caseData.people = [{ id: "p1", name: "Ann Lee", role: "Party", aliases: [] }];
    caseData.documents = [{ id: "Exhibit 1", name: "receipt.pdf", tags: ["evidence"], pages: [{ rawText: "Receipt: Ann Lee paid $500 on March 1." }] }];
    saveCaseState(); renderAll();
    openPeople();
  });
  await page.getByRole("button", { name: "Practice depo" }).click();
  const box = page.locator(".depo-practice");
  await box.getByRole("button", { name: "Start practice" }).click();
  await expect(box.locator(".dp-q").first()).toContainText("How much did you pay Mr. Ray?");
  await box.locator('[data-dp="answer"]').fill("About $800.");
  await box.locator('[data-dp="objection"]').selectOption("form");
  await box.getByRole("button", { name: "Answer", exact: true }).click();
  await expect(box.locator(".dp-q").nth(1)).toContainText("When did you pay him?");
  await expect(box.locator(".dp-obj")).toContainText("Objection, form");
  await box.locator('[data-dp="answer"]').fill("March 1.");
  await box.getByRole("button", { name: "Answer", exact: true }).click();
  await box.getByRole("button", { name: "End and review" }).click();
  await expect(box.locator(".dp-conflict")).toContainText("The receipt says $500.");
  await expect(box.locator(".dp-conflict")).toContainText("#[Exhibit 1, Pg 1]");
  const saved = await page.evaluate(() => ({ s: caseData.depoPractice[0], depos: Depositions.transcripts(caseData).length }));
  expect(saved.s.turns[0].a).toBe("About $800.");
  expect(saved.s.turns[0].objection).toBe("form");
  expect(saved.depos).toBe(0);
  const listed = await page.evaluate(() => AgentTools.get("practice_deposition").run({ action: "list" }, { fail: e => ({ error: e }) }));
  expect(listed.result.sessions[0].reviewed).toBe(true);
});
