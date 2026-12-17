// Notes from the jury (#739): add a note, its suggestions, propose an answer, record the court's answer and an
// objection, the script, the filing, and the jury_notes tool.
const { test, expect, openApp } = require("./helpers");

test("jury notes: add, suggestions, answers, objection, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.juryNotes; });

  page.evaluate(() => { openJuryNotes(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Notes from the jury" });
  await dialog.locator("[data-jn-new]").fill("What does proximate cause mean?");
  await dialog.locator("[data-jn-time]").fill("14:10");
  await dialog.locator("[data-jn-add]").click();
  const card = dialog.locator('[data-jn="JN1"]');
  await expect(card).toContainText("Propose an answer");
  await expect(card.locator(".jn-sug")).toContainText("refer the jury back to the instruction");
  await card.locator('[data-jn-f="ours"]').fill("Refer the jury to the instruction on proximate cause.");
  await card.locator('[data-jn-f="ours"]').dispatchEvent("change");
  await dialog.locator('[data-jn="JN1"] [data-jn-f="court"]').fill("It means the main cause.");
  await dialog.locator('[data-jn="JN1"] [data-jn-f="court"]').dispatchEvent("change");
  await dialog.locator('[data-jn="JN1"] [data-jn-f="objection"]').fill("it departs from the pattern instruction");
  await dialog.locator('[data-jn="JN1"] [data-jn-f="objection"]').dispatchEvent("change");
  await expect(dialog.locator('[data-jn="JN1"] .jn-chip')).toHaveText("Put the objection on the record");
  await dialog.locator('[data-jn="JN1"] summary').click();
  await expect(dialog.locator('[data-jn="JN1"] .jn-script')).toContainText("We object to the Court's proposed answer");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the filing for the record" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed Responses to Jury Notes"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("jury_notes").run({ add: [{ text: "We cannot agree", time: "16:00" }], edit: [{ id: "JN1", objectedOn: "2099-03-02" }] }, ctx);
    return r.result.notes.map(n => [n.id, n.kind, n.status]);
  });
  expect(out).toEqual(expect.arrayContaining([["JN1", "question", "objected"], ["JN2", "deadlock", "needs-answer"]]));
});
