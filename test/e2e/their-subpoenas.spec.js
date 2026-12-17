// Their subpoenas (#656): add one from the Discovery menu, see the flags and the deadline to object, drop a flag,
// draft the motion to quash with its proposed order, mark a produced record, and the agent's tool.
const { test, expect, openApp } = require("./helpers");

test("their subpoenas: flags, deadline, motion to quash and production", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  await page.evaluate(() => { openTheirSubpoenas(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Their subpoenas" });
  await dialog.locator('[data-ts="recipient"]').fill("First Forest Bank");
  await dialog.locator('[data-ts="items"]').fill("Any and all records for Plaintiff\nStatements for joint accounts held with Plaintiff's spouse");
  await dialog.locator('[data-ts="noticedOn"]').fill("2026-06-01");
  await dialog.locator('[data-ts="complyOn"]').fill("2026-06-08");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  const item = dialog.locator(".ts-item").first();
  await expect(item.locator(".ts-meta")).toContainText("object by Jun 8, 2026");
  await expect(item.locator(".ts-flags label")).toHaveCount(3);
  await expect(item.locator(".ts-flags")).toContainText("reasonable time");
  await item.locator('[data-flag="others-1"]').uncheck();
  await expect.poll(() => page.evaluate(() => TheirSubpoenas.kept(caseData, TheirSubpoenas.find(caseData, "TS1")).length)).toBe(2);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator(".ts-item").first().getByRole("button", { name: "Draft motion to quash" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed order (First Forest Bank subpoena)"));
  const motion = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to quash (First Forest Bank)").html);
  expect(motion).toContain("MOTION TO QUASH SUBPOENA TO FIRST FOREST BANK");
  expect(motion).toContain("Any and all records");
  expect(motion).not.toContain("other people's records");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  await dialog.locator(".ts-item").first().getByRole("button", { name: "Mark as produced" }).click();
  await expect(dialog.locator(".ts-item").first().locator(".ts-meta")).toContainText("1 produced");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).some(ex => CaseDocs.customTags(ex).includes("Their subpoena TS1")))).toBe(true);

  const out = await page.evaluate(async () => AgentTools.call("review_their_subpoena", { recipient: "Dr. Owl", items: ["All treatment records"], noticedOn: "2026-06-01", complyOn: "2026-06-30" },
    { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.id).toBe("TS2");
  expect(out.result.objectBy).toBe("2026-06-15");
  expect(out.result.flags.some(f => f.ground === "medical privacy")).toBe(true);
});
