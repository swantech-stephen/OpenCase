// Bitten by a dog (#1060): the bite, owner, rabies, visits, costs, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("dog bite: bite, owner, rabies, visits, costs, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDogBite(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Bitten by a dog" });
  await expect(dialog.locator(".dgb-warn")).toContainText("rabies shots");
  await dialog.getByLabel("Date of the bite").fill("2099-02-20"); await dialog.getByLabel("Date of the bite").blur();
  for (const [l, v] of [["Dog's name", "Bruno"], ["Owner", "Pat Lee"], ["Owner's insurance company", "Acme Mutual"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await expect(dialog.locator(".dgb-flag")).toContainText("2099-03-02");
  await dialog.getByLabel("Dog's rabies shots").selectOption("current");
  await expect(dialog.locator(".dgb-warn")).not.toContainText("rabies shots");
  await dialog.getByLabel("Visit date").fill("2099-02-20");
  await dialog.getByLabel("Visit or treatment").fill("ER: 4 stitches");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".dgb-list")).toContainText("2099-02-20 · ER: 4 stitches");
  for (const [l, v] of [["Medical bills ($)", "1850"], ["Lost pay ($)", "600"]]) { await dialog.getByLabel(l).fill(v); await dialog.getByLabel(l).blur(); }
  await expect(dialog.locator(".dgb-total")).toContainText("$2,450.00");
  await dialog.getByLabel("Dog bite documents").setInputFiles({ name: "wound-day1.txt", mimeType: "text/plain", buffer: Buffer.from("photo") });
  await expect(dialog.locator(".dgb-docs")).toContainText("Documents:");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand letter" }).click();
  await expect(page.getByText('Drafted "Dog bite demand: Acme Mutual"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("dog_bite");
    const r = await T.run({ set: { fileBy: "2101-02-20" }, add_visit: { on: "2099-02-27", what: "Stitches out" }, draft: "notice" }, ctx);
    return { total: r.result.analysis.total, visits: r.result.record.visits.length, drafted: r.result.drafted, bad: (await T.run({ set: { rabies: "maybe" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "dog-bite").map(e => e.id) };
  });
  expect(out).toEqual({ total: 245000, visits: 2, drafted: "Notice of dog bite claim: Pat Lee", bad: "rabies is one of unknown, current, observation, not-current.", deadlines: ["dog-file-by"] });
});
