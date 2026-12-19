// Event tickets cancelled or postponed (#1061): order, change, requests, card dispute, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("event refund: order, change, requests, card dispute, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openEventRefund(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Event tickets: cancelled or postponed" });
  for (const [l, v] of [["Event", "Big Show"], ["Bought from", "TixNow"], ["Ticket price ($)", "240"], ["Fees ($)", "48.60"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await expect(dialog.locator(".evt-total")).toContainText("$288.60");
  await dialog.getByLabel("What happened").selectOption("postponed");
  await expect(dialog.getByLabel("New date")).toBeVisible();
  await expect(dialog.locator(".evt-warn")).toContainText("set time after the announcement");
  await dialog.getByLabel("Request date").fill("2027-02-21");
  await dialog.getByLabel("Asked by").selectOption("form");
  await dialog.getByLabel("What was said").fill("Offered a credit only");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".evt-list")).toContainText("Web form: Offered a credit only");
  await dialog.getByLabel("Statement showing the charge").fill("2027-02-15");
  await expect(dialog.locator(".evt-note")).toContainText("2027-04-16");
  await dialog.getByLabel("Ticket refund documents").setInputFiles({ name: "order.txt", mimeType: "text/plain", buffer: Buffer.from("Order A-55") });
  await expect(dialog.locator(".evt-docs")).toContainText("Documents:");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: card dispute" }).click();
  await expect(page.getByText('Drafted "Card dispute: Big Show"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("event_refund");
    const r = await T.run({ set: { refunded: "240", offered: "partial" }, draft: "complaint" }, ctx);
    return { owed: r.result.analysis.owed, drafted: r.result.drafted, bad: (await T.run({ set: { change: "rained" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "event-refund").map(e => e.id) };
  });
  expect(out).toEqual({ owed: 4860, drafted: "Attorney general complaint: TixNow", bad: "change is one of cancelled, postponed, moved, lineup, other.", ids: ["evt-dispute"] });
});
