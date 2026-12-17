// Disability access (#902): the place, an entry, the law and dates, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("disability access: place, history, law, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openDisabilityAccess(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Disability access" });
  const set = async (k, v) => { const i = dialog.locator(`[data-dax="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-dax="placeKind"]').selectOption("government");
  await set("place", "County Clerk's Office");
  await set("state", "GA");
  await set("firstOn", "2020-01-10");
  await dialog.locator('[data-dax="need"]').selectOption("barrier");
  await set("measurements", "Two 7-inch steps, no ramp");
  await expect(dialog.getByText("ADA Title II", { exact: true })).toBeVisible();
  await dialog.getByLabel("Date", { exact: true }).fill("2020-01-12");
  await dialog.getByLabel("What happened").selectOption("denied");
  await dialog.getByLabel("What they said").fill("No budget for a ramp");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".dax-dates")).toContainText("2020-07-10");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: request" }).click();
  await expect(page.getByText('Drafted "Disability access request"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("disability_access", { add_events: [{ date: "2099-02-01", kind: "denied" }], draft: "complaint" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, by: r.result.dates.complaintBy, dl: DeadlineRules.list(caseData, { now: "2099-02-02" }).some(d => d.id === "dax-complaint") };
  });
  expect(out).toEqual({ drafted: "Disability access complaint summary", by: "2099-07-31", dl: true });
});
