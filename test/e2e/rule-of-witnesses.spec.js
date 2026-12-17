// The rule of witnesses (#740): statuses from People, an essential expert, the script, a violation, the draft,
// and the sequester_witnesses tool.
const { test, expect, openApp } = require("./helpers");

test("rule of witnesses: statuses, essential expert, script, violation, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.ruleOfWitnesses;
    caseData.caseInfo.jurisdiction = "US";
    caseData.people = [{ id: "rw-a", name: "Pat Party", role: "Party" }, { id: "rw-b", name: "Walt Witness", role: "Witness" }, { id: "rw-e", name: "Dr. Ella Expert", role: "Expert" }];
  });

  page.evaluate(() => { openRuleOfWitnesses(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Exclude witnesses from the courtroom" });
  await expect(dialog.locator(".rw-sum")).toContainText("2 excluded · 1 may stay");
  await dialog.locator('[data-rw-person="rw-e"] [data-rw-p="status"]').selectOption("essential");
  await dialog.locator('[data-rw-person="rw-e"] [data-rw-p="reason"]').fill("she must hear the testimony to give her opinion");
  await dialog.locator('[data-rw-person="rw-e"] [data-rw-p="reason"]').dispatchEvent("change");
  await expect(dialog.locator(".rw-script").first()).toContainText("We ask that Dr. Ella Expert be allowed to remain, because she must hear the testimony");
  await dialog.locator('[data-rw="invokedBy"]').selectOption("us");
  await expect(dialog.locator(".rw-warn")).toContainText("Tell Walt Witness the rule is in effect");
  await dialog.locator("[data-rw-new]").fill("Their witness sat in the gallery during my testimony");
  await dialog.locator("[data-rw-add]").click();
  await expect(dialog.locator('[data-rw-v="V1"] textarea')).toHaveValue("Their witness sat in the gallery during my testimony");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the written request" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to Exclude Witnesses"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to Exclude Witnesses").html)).toContain("Walt Witness");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("sequester_witnesses").run({ people: [{ id: "rw-b", toldOn: "2099-03-01" }] }, ctx);
    return { told: r.result.people.find(p => p.id === "rw-b").toldOn, invokedBy: r.result.invokedBy };
  });
  expect(out).toEqual({ told: "2099-03-01", invokedBy: "us" });
});
