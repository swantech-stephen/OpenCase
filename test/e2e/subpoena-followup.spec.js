// Subpoena follow-up (#759): an ignored subpoena gets a Follow up button, the steps, a letter and a motion to compel
const { test, expect, openApp } = require("./helpers");

test("follow up on an ignored subpoena", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.subpoenas = []; caseData.drafts = [];
    caseData.service = [{ id: "SV9", on: "2020-01-04" }];
    const { subpoena } = Subpoenas.add(caseData, { recipient: "First Bank", kind: "documents", items: "Statements 2025\nWire records", dueOn: "2020-01-25" });
    subpoena.serviceId = "SV9";
    renderAll(); openSubpoenas();
  });
  const list = page.locator("dialog.app-dialog .sp-entry", { hasText: "First Bank" });
  await list.getByRole("button", { name: "Follow up" }).click();
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".subpoena-followup") });
  await expect(dlg.locator(".sf-head")).toContainText("No response");
  await expect(dlg.locator(".sf-steps li")).toHaveCount(4);
  await dlg.locator('[data-sf="letterOn"]').fill("2020-02-02");
  await dlg.locator('[data-sf="letterOn"]').dispatchEvent("change");
  await expect(dlg.locator(".sf-steps li.is-done")).toHaveCount(1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the letter" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.type === "letter"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.type === "letter").html)).toContain("Wire records");
  const r = await page.evaluate(async () => AgentTools.get("subpoena_followup").run({ id: "SP1", draft: "motion" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.state).toBe("ignored");
  expect(r.result.drafted).toContain("Motion to Compel First Bank");
  const list2 = await page.evaluate(async () => AgentTools.get("subpoena_followup").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(list2.result.needing[0].id).toBe("SP1");
});
