// Deposition designations (#565): add ranges by page:line, a counter, an objection with a sustained ruling,
// the merged designation list and the reading script drafts, and the agent tools.
const { test, expect, openApp } = require("./helpers");

test("designate deposition testimony, rule on an objection, draft the list and the script, and the agent tools", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const sheet = (n, rows) => `${n}\n` + rows.map((r, i) => `${i + 1}   ${r}`).join("\n");
    CaseDocs.add(caseData, { name: "Hedgehog deposition", userDescription: "Transcript", pages: [
      { rawText: sheet(41, ["Q. Where were you on April 6?", "A. In my garden on Meadow Lane.", "Q. What did you see?"]) },
      { rawText: sheet(42, ["A. The wolf huffed and", "puffed at the straw house.", "Q. And then?", "A. The straw house fell down.", "Q. Did you call anyone?", "A. No."]) }
    ] }, "exhibit");
    CaseDocs.exhibits(caseData)[0].deposition = { witness: "Hazel Hedgehog", date: "2026-05-01" };
    saveCaseState(); renderAll();
    openDepoDesignations();
  });
  const dlg = page.locator("dialog[open] .depo-designations");
  await expect(dlg).toBeVisible();
  const add = async (from, to, purpose, by = "ours") => {
    await dlg.locator('[data-dd-add] [name="from"]').fill(from);
    await dlg.locator('[data-dd-add] [name="to"]').fill(to);
    await dlg.locator('[data-dd-add] [name="by"]').selectOption(by);
    await dlg.locator('[data-dd-add] [name="purpose"]').fill(purpose);
    await dlg.locator('[data-dd-add] [name="purpose"]').press("Enter");
  };
  await add("41:1", "41:2", "Where she was");
  await expect(dlg.locator(".dd-note")).toContainText("Hedgehog Dep. 41:1–2");
  await add("41:3", "42:2", "What she saw");
  await add("42:3", "42:4", "The house fell");
  await add("42:5", "42:6", "Completeness", "theirs");
  await add("90:1", "", "bad");
  await expect(dlg.locator('[role="alert"]')).toContainText("no lines");
  await expect(dlg.locator(".dd-item")).toHaveCount(4);
  const fell = dlg.locator(".dd-item").nth(2);
  await fell.locator("[data-dd-objection]").fill("Hearsay");
  await fell.locator("[data-dd-objection]").blur();
  await fell.locator("[data-dd-ruling]").selectOption("sustained");
  await expect(dlg.locator(".dd-item.is-struck")).toHaveCount(1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await dlg.getByRole("button", { name: "Draft our designations" }).click();
  const list = await page.evaluate(() => caseData.drafts[0]);
  expect(list.title).toBe("Deposition Designations");
  expect(list.html).toContain("41:1–42:4");          // three touching ranges merged into one row
  expect(list.html).toContain("Hearsay");
  expect(list.html).toContain("sustained");
  await page.keyboard.press("Escape");
  await dlg.getByRole("button", { name: "Draft reading script" }).click();
  const script = await page.evaluate(() => caseData.drafts[0]);
  expect(script.title).toBe("Reading script: Hazel Hedgehog");
  expect(script.html).toContain("1. Hedgehog Dep. 41:1–42:2");
  expect(script.html).toContain("2. Hedgehog Dep. 42:5–6</strong> (Defendant");
  expect(script.html).not.toContain("fell down");
  await page.keyboard.press("Escape");

  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].id);
  const listed = await page.evaluate(() => AgentTools.get("list_depo_designations").run({}, {}));
  expect(listed.result.transcripts[0].script.map(s => s.cite)).toEqual(["Hedgehog Dep. 41:1–42:2", "Hedgehog Dep. 42:5–6"]);
  const added = await page.evaluate(ex => AgentTools.get("designate_deposition").run({ exhibit: ex, from: "42:6", purpose: "No call" }, { claimEdit: () => null, fail: e => ({ error: e }) }), ex);
  expect(added.result.cite).toBe("Hedgehog Dep. 42:6");
  const ruled = await page.evaluate(id => AgentTools.get("designate_deposition").run({ id, ruling: "overruled" }, { claimEdit: () => null, fail: e => ({ error: e }) }), added.result.added.id);
  expect(ruled.result.updated.ruling).toBe("overruled");
});
