// Hearing prep (issue #272): pick a hearing on the court calendar, build the argument / likely questions / exhibits
// cards, keep only citations that point at something in the case, save them, print them; the agent tool does the same
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const CARDS = {
  argument: { headline: "The wolf admitted entering the straw house", points: [
    { point: "The photo shows the house blown down", cites: ["#[Exhibit 1, Pg 1]"] },
    { point: "A made-up citation", cites: ["#[Exhibit 99, Pg 4]"] }
  ], ask: "Deny the motion to dismiss" },
  questions: [{ question: "Why is this trespass?", answer: "He entered without permission #[Exhibit 1, Pg 1]", cites: [] }],
  exhibits: [{ ref: "Exhibit 1", why: "The straw house photo" }],
  reminders: ["Bring three copies"]
};

test("hearing prep builds cards for a calendar hearing, drops a bad citation, saves and the agent tool reuses it", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  let asked = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "hearing_cards") {
      asked++;
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(CARDS)) });
    }
    return route.fallback();
  });
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.clerkCalendarEvents = [{ title: "Hearing on Motion to Dismiss", date: "2099-05-04", time: "9:00 AM", type: "Hearing", location: "Courtroom 3" }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  });

  await page.evaluate(() => { openHearingPrep(); });
  const dlg = page.locator(".app-dialog", { hasText: "Hearing prep" });
  await expect(dlg.locator("[data-hp-hearing]")).toContainText("Hearing on Motion to Dismiss");
  await dlg.locator("[data-hp-build]").click();
  await expect(dlg.locator(".hp-card")).toHaveCount(3);
  await expect(dlg.locator(".hp-headline")).toHaveText("The wolf admitted entering the straw house");
  await expect(dlg.locator(".hp-ask")).toContainText("Deny the motion to dismiss");
  await expect(dlg).toContainText("Why is this trespass?");
  await expect(dlg.locator(".hp-exhibits")).toContainText("Exhibit 1");
  await expect(dlg.locator(".hp-note")).toContainText("1 citation that pointed at nothing in the case was left out");
  await expect(dlg).not.toContainText("Exhibit 99");
  if (process.env.HEARING_SHOT) await dlg.screenshot({ path: process.env.HEARING_SHOT });

  const saved = await page.evaluate(() => Object.values(caseData.hearingPrep || {}));
  expect(saved).toHaveLength(1);
  expect(saved[0].cards.dropped).toBe(1);
  await dlg.getByRole("button", { name: "Close" }).click();

  // The agent tool calls the same function
  const out = await page.evaluate(() => AgentTools.get("prepare_hearing").run({ hearing: "dismiss" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.step.text).toContain("Hearing on Motion to Dismiss");
  expect(out.result.argument.points).toHaveLength(2);
  expect(asked).toBe(2);
  const none = await page.evaluate(() => AgentTools.get("prepare_hearing").run({ hearing: "trial" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(none.error).toContain("No hearing matches");
});
