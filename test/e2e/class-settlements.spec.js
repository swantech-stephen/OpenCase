// Class action settlements (#901): add a notice, choose, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("class settlements: notice, choice, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openClassSettlements(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Class action settlements" });
  await dialog.getByLabel("Settlement name").fill("Acme data breach");
  await dialog.getByLabel("Claim deadline").fill("2099-05-01");
  await dialog.getByLabel("Opt-out deadline").fill("2099-03-01");
  await dialog.getByRole("button", { name: "Add settlement" }).click();
  const card = dialog.locator(".cls-card", { hasText: "Acme data breach" });
  await expect(card.locator(".cls-status")).toContainText("Opt out by 2099-03-01");
  await expect(card.getByText("You keep the right to sue on your own")).toBeVisible();
  await card.getByLabel("Your choice").selectOption("optout");
  await expect(card.locator("p.cls-means")).toContainText("You keep the right to sue on your own");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await card.getByRole("button", { name: "Draft: opt-out" }).click();
  await expect(page.getByText('Drafted "Request for exclusion: Acme data breach"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("class_settlements", { add: [{ name: "Bank fee settlement", objectBy: "2099-04-01", choice: "object" }] }, { claimEdit: () => null, fail: e => ({ error: e }) });
    const id = r.result.settlements.find(s => s.name === "Bank fee settlement").id;
    const d = await AgentTools.call("class_settlements", { draft: { id, which: "objection", reasons: "Fees too high" } }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { n: r.result.settlements.length, drafted: d.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-02-01" }).some(x => x.id === `cls-${id}-object`) };
  });
  expect(out).toEqual({ n: 2, drafted: "Objection to settlement: Bank fee settlement", dl: true });
});
