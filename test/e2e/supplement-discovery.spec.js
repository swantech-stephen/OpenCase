// Update my discovery answers (#758): a promised answer and a new witness are flagged, the update is written, the
// supplemental response drafted, then logged as served
const { test, expect, openApp } = require("./helpers");

test("supplement discovery answers", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "Plaintiff";
    caseData.interrogatories = [
      { servedBy: "Defendant", number: 1, text: "Identify every person with knowledge of the facts.", response: "Jane Doe." },
      { servedBy: "Defendant", number: 2, text: "State each item of damages.", response: "Investigation is continuing; Plaintiff will supplement." }
    ];
    caseData.people = [];
    People.add(caseData, { name: "Jane Doe", role: "Witness" });
    SupplementDiscovery.markAnswered(caseData, "interrogatories", "2026-05-01");
    People.add(caseData, { name: "Pat Lee", role: "Witness" });
    caseData.drafts = [];
    renderAll(); openSupplementDiscovery();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".supplement-discovery") });
  await expect(dlg.locator(".sd-item", { hasText: "Interrogatory No. 2" })).toContainText("will supplement");
  const rog1 = dlg.locator(".sd-item", { hasText: "Interrogatory No. 1" });
  await expect(rog1).toContainText("Pat Lee (Witness)");
  await expect(dlg.locator(".sd-warn")).toContainText("Pat Lee");
  await rog1.getByRole("button", { name: "Add these to the update" }).click();
  await expect(dlg.locator('[data-sd-update="interrogatories"][data-sd-n="1"]')).toHaveValue(/Pat Lee/);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: /Draft the supplemental response \(1\)/ }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.type === "supplemental-response"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.type === "supplemental-response").html);
  expect(html).toContain("INTERROGATORY NO. 1");
  expect(html).not.toContain("INTERROGATORY NO. 2");
  await page.keyboard.press("Escape").catch(() => {});
  const r = await page.evaluate(async () => AgentTools.get("supplement_discovery").run(
    { updates: [{ kind: "interrogatories", number: 2, text: "Fence repair $3,400." }], servedOn: "2027-01-05" },
    { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.served[0].items.length).toBe(2);
  expect(r.result.promised.length).toBe(0);
  expect(r.result.undisclosed.length).toBe(0);
});
