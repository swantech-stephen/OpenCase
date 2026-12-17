// Preserve the record (#733): rulings from the live trial log sorted by what they need, an offer of proof started
// from a sustained objection, its script and written offer, the Live trial button, and the offer_of_proof tool.
const { test, expect, openApp } = require("./helpers");

test("preserve the record: review, offer of proof, script, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.offersOfProof;
    caseData.trialNotes = [];
    const p = People.add(caseData, { name: "Sam Witness", role: "Witness" }).person;
    LiveTrial.logObjection(caseData, { objection: "hearsay", by: "them", ruling: "sustained", witness: p.id, now: new Date("2099-03-01T10:00:00Z") });
    LiveTrial.logObjection(caseData, { objection: "relevance", by: "us", ruling: "pending", now: new Date("2099-03-01T11:00:00Z") });
  });

  page.evaluate(() => { openOffersOfProof(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Preserve the record" });
  await expect(dialog.locator(".op-row .op-chip")).toHaveText(["Needs an offer of proof", "Get a ruling"]);
  await dialog.getByRole("button", { name: "Make an offer of proof" }).click();
  await expect(dialog.locator('[data-op="witness"] option:checked')).toHaveText("Sam Witness");
  for (const [k, v] of [["question", "What did the manager say?"], ["answer", "he knew the floor was wet"], ["relevance", "notice of the wet floor"], ["admissible", "it's a party's own statement, not hearsay"]]) {
    await dialog.locator(`[data-op="${k}"]`).fill(v);
    await dialog.locator(`[data-op="${k}"]`).dispatchEvent("change");
  }
  await expect(dialog.locator(".op-script")).toContainText("Sam Witness would testify that he knew the floor was wet.");
  await expect(dialog.locator(".op-row .op-chip").first()).toHaveText("Offer of proof made");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the written offer" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Offer of proof: Sam Witness"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.evaluate(() => openLiveTrial());
  await page.locator('#liveTrial [data-act="preserve"]').click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Preserve the record" })).toBeVisible();
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); closeLiveTrial(); });

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("offer_of_proof").run({ kind: "exhibit", exhibit: "P-7", answer: "the repair log", draft: true }, ctx);
    return { id: r.result.current.id, drafted: r.result.drafted.title, needs: r.result.counts["needs-ruling"] };
  });
  expect(out).toEqual({ id: "OP2", drafted: "Offer of proof: Exhibit P-7", needs: 1 });
});
