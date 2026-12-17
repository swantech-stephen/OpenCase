// Deposition errata (#657): from a marked transcript, enter the review period, add a correction beside the
// original line (a change of meaning is flagged), draft the sheet, and the agent's prepare_errata tool.
const { test, expect, openApp } = require("./helpers");

const TRANSCRIPT = ["12", "1   Q. Did you see the truck?", "2   A. Yes, I saw it at 3:15.", "3   Q. Was it red?", "4   A. It was red."].join("\n");

test("errata: review period, corrections by page:line, and the drafted sheet", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  const before = await page.evaluate(() => CaseDocs.exhibits(caseData).length);
  await page.setInputFiles("#fileInput", { name: "doe-depo.txt", mimeType: "text/plain", buffer: Buffer.from(TRANSCRIPT) });
  await page.waitForFunction(n => CaseDocs.exhibits(caseData).length === n + 1, before, { timeout: 20_000 });
  await page.waitForTimeout(500);
  const exId = `Exhibit ${before + 1}`;
  await page.evaluate(id => { const ex = CaseDocs.exhibits(caseData).find(e => e.id === id); ex.deposition = { witness: "Pat Doe", date: "2026-05-01" }; }, exId);

  page.evaluate(() => { openDepositions(); });
  const depo = page.locator("dialog.app-dialog", { hasText: "Depositions" });
  await depo.locator(`[data-errata="${exId}"]`).click();
  const dialog = page.locator("dialog.app-dialog", { hasText: "Errata sheet" });
  await expect(dialog.locator(".de-missing").first()).toContainText("asked for before the deposition ends");

  await dialog.locator('[data-de="reviewRequested"]').check();
  await dialog.locator('[data-de="availableOn"]').fill("2026-06-01");
  await dialog.locator('[data-de="availableOn"]').dispatchEvent("change");
  await expect(dialog.locator(".de-due")).toContainText("Jul 1, 2026");

  await dialog.locator("[data-de-ref]").fill("12:2");
  await expect(dialog.locator(".de-orig")).toHaveText("Reads: A. Yes, I saw it at 3:15.");
  await expect(dialog.locator("[data-de-change]")).toHaveValue("A. Yes, I saw it at 3:15.");
  await dialog.locator("[data-de-change]").fill("A. Yes, I saw it at 3:50.");
  await dialog.locator("[data-de-reason]").fill("Misspoke about the time");
  await dialog.getByRole("button", { name: "Add change" }).click();
  await expect(dialog.locator(".de-changes li")).toHaveCount(1);
  await expect(dialog.locator(".de-changes li")).toContainText("Reads: A. Yes, I saw it at 3:15.");
  await expect(dialog.locator(".de-flag")).toHaveText("Changes the meaning");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.getByRole("button", { name: "Draft errata sheet" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Errata: Pat Doe"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Errata: Pat Doe").html);
  expect(html).toContain("ERRATA SHEET");
  expect(html).toContain("3:50");
  expect(await page.evaluate(() => DeadlineRules.list(caseData, { now: new Date("2026-06-10T12:00:00Z") }).some(d => d.kind === "errata"))).toBe(true);
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async id => AgentTools.call("prepare_errata", { transcript: id, changes: [{ ref: "12:4", change: "A. It was maroon.", reason: "Transcription error" }] },
    { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) }), exId);
  expect(out.result.changes.map(c => c.ref)).toEqual(["12:2", "12:4"]);
  expect(out.result.changes[1].reads).toBe("A. It was red.");
});
