// Before you send (#619): check a letter to the other side, with the built-in rules and with the model comparing it
// against the case's facts; use a rewrite and leave a sentence out.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const LETTER = "Dear Ms. Lee,\n\nThe gate code was changed on March 1, so I could not reach my unit. You people are LIARS AND CHEATS!! If you don't return my things I will press charges.\n\nSincerely,\nAvery";

test("check a letter before sending: flags, an AI flag from the case's facts, a rewrite and a cut", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  let asked = null;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format?.json_schema?.name === "letter_check") {
      asked = body.messages[1].content;
      const reply = { flags: [
        { sentence: "The gate code was changed on March 1, so I could not reach my unit.", kind: "admission", why: "Your chronology says you were locked out on February 20; March 1 contradicts it.", rewrite: "I could not reach my unit after the gate code was changed." },
        { sentence: "A sentence that isn't in the letter.", kind: "tone", why: "made up", rewrite: "" }
      ] };
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
    }
    return route.fallback();
  });
  await page.evaluate(() => {
    caseData.timeline = [{ date: "2026-02-20", event: "Avery was locked out of unit 14 when the gate code changed.", status: "Denied" }];
    saveCaseState(); renderAll();
  });

  // From the Correspondence window, like a person would
  await page.evaluate(() => { openCorrespondence(); });
  await page.getByRole("button", { name: "Check a letter before sending" }).click();
  const box = page.locator("#outgoingCheckBox");
  await expect(box).toBeVisible();

  // Built-in rules only (no AI yet)
  await page.evaluate(() => { window.aiAvailable = false; });
  await box.locator("#outgoingText").fill(LETTER);
  await box.locator("[data-oc-ai]").evaluate(el => { el.checked = false; });
  await box.getByRole("button", { name: "Check before sending" }).click();
  await expect(box.locator(".oc-flag")).toHaveCount(2);
  await expect(box.locator(".oc-flag .oc-kind")).toHaveText(["Reads as a threat", "Heated tone"]);

  // With the model: it adds the fact that contradicts the chronology; the made-up quote is dropped
  await page.evaluate(() => { window.aiAvailable = true; });
  await box.locator("[data-oc-ai]").evaluate(el => { el.disabled = false; el.checked = true; });
  await box.getByRole("button", { name: "Check before sending" }).click();
  await expect(box.locator(".oc-flag")).toHaveCount(3);
  expect(asked).toContain("locked out of unit 14");
  expect(asked).toContain("[Denied]");
  const ai = box.locator(".oc-flag", { hasText: "February 20" });
  await expect(ai.locator(".oc-src")).toHaveText("AI");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  // Use the AI's wording, and cut the threat
  await ai.getByRole("button", { name: "Use this wording" }).click();
  await box.locator(".oc-flag", { hasText: "Reads as a threat" }).getByRole("button", { name: "Leave it out" }).click();
  const text = await box.locator("#outgoingText").inputValue();
  expect(text).toContain("I could not reach my unit after the gate code was changed.");
  expect(text).not.toContain("press charges");
  await expect(ai).toHaveClass(/is-done/);
});

test("the agent tool runs the same check", async ({ page }) => {
  await openApp(page);
  const r = await page.evaluate(async () => (await AgentTools.call("check_outgoing_letter", { text: "I would accept $2,000 to settle this. My lawyer said you have no case.", compare_with_case: false }, {})).result);
  expect(r.flags.map(f => f.kind)).toEqual(["Settlement figure not marked", "Shares private notes or advice"]);
  expect(r.summary).toMatch(/2 sentences/);
});
