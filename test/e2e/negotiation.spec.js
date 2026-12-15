// Negotiation practice (#362): the AI plays the other side, never sees the walk-away point, and reviews the talk.
const { test, expect, openApp } = require("./helpers");

test("practice a settlement talk and review it", async ({ page }) => {
  const requests = [];
  await page.route(/localhost:1234/, async route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const body = JSON.parse(route.request().postData() || "{}");
    requests.push(body);
    const name = body.response_format && body.response_format.json_schema && body.response_format.json_schema.name;
    const replies = [
      { reply: "My client might pay $8,000 to make this go away.", offer: 8000, outcome: "continue" },
      { reply: "Your damages lack receipts. $12,000 is our best.", offer: 12000, outcome: "continue" }
    ];
    const content = name === "negotiation_review"
      ? { summary: "You held firm early.", worked: ["Anchoring at $50,000"], gave_away: ["Dropping $10,000 without a reason"], evidence: ["The repair invoice"], next_time: ["Ask why before moving"] }
      : replies[Math.min(requests.filter(r => r.response_format?.json_schema?.name === "negotiation_reply").length - 1, 1)];
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(content) } }] })}\n\ndata: [DONE]\n\n` });
  });
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { caseData.partyRole = "PLAINTIFF"; caseData.caseInfo.plaintiff = "Ann Lee"; caseData.caseInfo.defendant = "Bob Ray"; });

  page.evaluate(() => { openNegotiation(); });
  const dlg = page.locator(".app-dialog", { hasText: "Practice negotiating" });
  await dlg.locator('[name="opening"]').fill("$50,000");
  await dlg.locator('[name="walkAway"]').fill("$31,234");
  await dlg.getByRole("button", { name: "Start the talk" }).click();
  await expect(dlg.locator(".neg-turn.is-them").first()).toContainText("$8,000");

  await dlg.locator('[name="say"]').fill("We'd take $40,000.");
  await dlg.getByRole("button", { name: "Say it" }).click();
  await expect(dlg.locator(".neg-turn.is-them")).toHaveCount(2);
  await expect(dlg.locator(".neg-turn.is-you .neg-offer")).toContainText("$40,000.00");
  await expect(dlg.locator(".neg-stats")).toContainText("Gap now $28,000.00");

  await dlg.getByRole("button", { name: "End and review" }).click();
  await expect(dlg.locator(".neg-review")).toContainText("Dropping $10,000 without a reason");
  if (process.env.NEG_SHOT) await dlg.screenshot({ path: process.env.NEG_SHOT });

  // The other side's prompts never held the walk-away point; the review's did
  const replyReqs = requests.filter(r => r.response_format?.json_schema?.name === "negotiation_reply");
  expect(replyReqs.length).toBe(2);
  expect(replyReqs.every(r => !JSON.stringify(r.messages).includes("31,234"))).toBe(true);
  expect(JSON.stringify(requests.find(r => r.response_format?.json_schema?.name === "negotiation_review").messages)).toContain("$31,234.00");

  // Saved with the case; the agent tool reads it back
  const out = await page.evaluate(async () => JSON.stringify((await AgentTools.get("practice_negotiation").run({ action: "list" }, { caseData, fail: e => ({ error: e }) })).result));
  expect(out).toContain("$40,000.00");
  await dlg.getByRole("button", { name: "← All talks" }).click();
  await expect(dlg.locator(".neg-past li")).toHaveCount(1);
});
