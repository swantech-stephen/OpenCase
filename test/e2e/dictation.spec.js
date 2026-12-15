// Dictation and Tell your story (issue #352): the microphone button beside a focused text box records, the server
// transcribes, the words land at the cursor; the story is split into facts that are only added once ticked.
const { test, expect, openApp } = require("./helpers");

test("dictate into Tell your story and add the facts it finds", async ({ page }) => {
  // A microphone that records "a clip", and a transcription service that hears a sentence
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
    window.MediaRecorder = class { constructor() { this.mimeType = "audio/webm"; } start() {} stop() { this.ondataavailable({ data: new Blob(["clip"], { type: "audio/webm" }) }); this.onstop(); } };
  });
  let heard = null;
  await page.route("**/api/transcribe/status", route => route.fulfill({ json: { available: true } }));
  await page.route("**/api/dictate**", async route => { heard = route.request().postData(); await route.fulfill({ json: { text: "on march 3 2025 i paid bob $500 in cash" } }); });
  await page.route(/localhost:1234/, async route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const reply = { facts: [
      { date: "2025-03-03", event: "I paid Bob $500 in cash.", quote: "I paid bob $500 in cash" },
      { date: "2025-03-04", event: "Bob said he never got it.", quote: "words nobody said" }
    ] };
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(reply) } }] })}\n\ndata: [DONE]\n\n` });
  });
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); saveCaseState(); renderAll(); });
  await page.locator("summary", { hasText: /^Case$/ }).click();
  await page.getByRole("button", { name: /Tell your story/ }).click();
  const box = page.locator(".tell-story-text");
  await expect(box).toBeFocused();
  const mic = page.locator("#dictateBtn");
  await expect(mic).toBeVisible();
  await mic.click();
  await expect(mic).toHaveAttribute("aria-pressed", "true");
  await mic.click();
  await expect(box).toHaveValue("On march 3 2025 i paid bob $500 in cash");
  expect(heard).toBe("clip");

  await page.getByRole("button", { name: "Split into facts" }).click();
  const facts = page.locator(".tell-story-facts li");
  await expect(facts).toHaveCount(1);   // the fact quoting words that weren't said is dropped
  await expect(facts.first()).toContainText("2025-03-03 I paid Bob $500 in cash.");
  await page.getByRole("button", { name: "Add ticked facts" }).click();
  expect(await page.evaluate(() => caseData.timeline.map(e => [e.date, e.event]))).toEqual([["2025-03-03", "I paid Bob $500 in cash."]]);

  // The mic hides when nothing dictatable has the focus
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await expect(mic).toBeHidden();
});
