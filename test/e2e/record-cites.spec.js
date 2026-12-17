// Record cite check (#605): each sentence citing an exhibit page is checked against that page by a subagent; a
// quote that isn't on the page isn't trusted, and a cite to a page that doesn't exist is flagged without the model.
const { test, expect, openApp, fakeModel } = require("./helpers");

test("Check record cites: supported, not supported, made-up quote and a missing page", async ({ page }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    if (!body.response_format || body.response_format.json_schema?.name !== "record_cite") return route.fallback();
    const asked = body.messages[1].content;
    const answer = /called Acme/.test(asked) ? { verdict: "supported", quote: "called Acme office about the leak", reason: "The log records the call." }
      : /refused/.test(asked) ? { verdict: "not_supported", quote: "", reason: "The page says no one came out, not that Acme refused." }
        : { verdict: "supported", quote: "Acme promised a full refund", reason: "" };
    const content = JSON.stringify(answer);
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n` });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = [{ id: "Call Log", tags: ["evidence"], pages: [{ rawText: "March 2: called Acme office about the leak." }, { rawText: "March 9: still waiting. No one from Acme came out." }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    createDraft("brief", "Brief", [
      "<p>Plaintiff called Acme about the leak on March 2. #[Exhibit 1, Pg 1]</p>",
      "<p>Acme refused to send anyone (Ex. 1 at 2).</p>",
      "<p>Acme then promised a refund (Exhibit 1, Pg 2).</p>",
      "<p>The roof was inspected in April (Exhibit 1, Pg 7).</p>"
    ].join(""));
  });
  await page.getByRole("button", { name: "Check record cites" }).click();
  const box = page.locator(".record-cite-results");
  await expect(box).toContainText("1 of 4 supported, 1 not supported, 1 cite points at nothing, 1 couldn't confirm");
  await expect(box.locator(".record-cite.is-not_supported")).toContainText("Acme refused to send anyone.");
  await expect(box.locator(".record-cite.is-bad_cite")).toContainText("has 2 pages, so there is no Pg 7");
  await expect(box.locator(".record-cite.is-unverified")).toContainText("its quote isn't on the page");
  await expect(box.locator(".record-cite.is-supported blockquote")).toHaveText("called Acme office about the leak");
  if (process.env.SHOT) await page.locator("dialog[open]").last().screenshot({ path: process.env.SHOT });
  await box.locator(".record-cite.is-not_supported").getByRole("button", { name: "Select in draft" }).click();
  await expect.poll(() => page.evaluate(() => String(window.getSelection()))).toContain("Acme refused to send anyone");
  expect(await page.evaluate(() => caseData.drafts[0].recordCiteCheck.problems)).toBe(2);
});
