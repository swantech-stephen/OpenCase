// Record a routine (#579): record three button presses on one exhibit, save the routine with "the document" in
// place of the exhibit, and replay it on another exhibit from Work the case and from the agent tool: same changes.
const { test, expect, openApp } = require("./helpers");

test("record three steps, save them as a routine, and replay it on other exhibits", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("opencase.routines"); loadRoutines();
    startEmptyCase();
    const pg = t => ({ rawText: t });
    caseData.documents = [
      { id: "Exhibit 1", tags: ["evidence"], pages: [pg("Photo of the cracked windshield.")] },
      { id: "Exhibit 2", tags: ["evidence"], pages: [pg("Photo of the dented door.")] },
      { id: "Exhibit 3", tags: ["evidence"], pages: [pg("Receipt for repairs, card ending 4242.")] }
    ];
    normalizeCaseData(); saveCaseState(); renderAll();
    void openPlaybooks();
  });
  await page.locator("dialog[open] .playbooks").getByRole("button", { name: "Record a routine" }).click();
  const bar = page.locator("#routineBar");
  await expect(bar).toContainText("Press the buttons you want to repeat");

  // Three presses on Exhibit 1: two tags and the personal-information scan
  await page.evaluate(() => { addDocumentTag("exhibit", 0, "photos"); addDocumentTag("exhibit", 0, "damages"); findPersonalInfo(); });
  await expect(bar).toContainText("3 steps");
  await bar.getByRole("button", { name: "Stop and review" }).click();
  const review = page.locator("dialog[open] .routine-review");
  await expect(review.locator(".routine-steps li")).toHaveCount(3);
  await expect(review.locator(".routine-steps li").first()).toContainText('Tag the document "photos"');
  await review.locator("[data-name]").fill("New evidence routine");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.locator("dialog[open]").getByRole("button", { name: "Save routine" }).click();
  await expect(bar).toHaveCount(0);

  // Replay on Exhibit 2 from Work the case
  await page.evaluate(() => { void openPlaybooks(); });
  const card = page.locator('dialog[open] [data-pb="routine-new-evidence-routine"]');
  await expect(card).toContainText("Your recorded routine: 3 steps, on the document.");
  await card.locator('select[data-slot="document"]').selectOption("Exhibit 2");
  await card.getByRole("button", { name: "Run" }).click();
  await expect(card.locator(".pb-step.is-done")).toHaveCount(3);
  const tags = await page.evaluate(() => CaseDocs.exhibits(caseData).map(e => (e.tags || []).filter(t => t !== "evidence")));
  expect(tags).toEqual([["photos", "damages"], ["photos", "damages"], []]);
  await page.keyboard.press("Escape");

  // From the chat's tool, by name, on Exhibit 3; the agent's own presses aren't recorded (nothing is recording)
  const out = await page.evaluate(() => AgentTools.get("run_playbook").run({ playbook: "my new evidence routine", document: "Exhibit 3" },
    { claimEdit: () => null, fail: e => ({ error: e }), inPool: false }));
  expect(out.error).toBeUndefined();
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[2].tags.filter(t => t !== "evidence"))).toEqual(["photos", "damages"]);

  // Saved in this browser: still there after a reload
  await page.reload();
  expect(await page.evaluate(() => Playbooks.find("new evidence routine").steps.length)).toBe(3);
});
