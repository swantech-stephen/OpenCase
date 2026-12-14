// Jury selection (issue #281): questions (standard and from the mock trial), a seat chart with answers and notes,
// strikes with reasons, Batson warnings, the CSV sheet, and the agent tools calling the same functions
const { test, expect, openApp } = require("./helpers");

test("seat chart: add questions, record answers and strikes, see warnings, download the sheet", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.mockTrials = [{ id: "t1", debrief: { weak: [{ text: "No receipt for the roof repair", n: 4 }], gaps: [], unsure: [] } }];
    saveCaseState();
    openJurySelection();
  });
  const dlg = page.locator(".app-dialog", { hasText: "Jury selection" });
  await expect(dlg.locator(".js-seat")).toHaveCount(12);
  await dlg.locator("[data-js-seats]").fill("8");
  await dlg.locator("[data-js-seats]").dispatchEvent("change");
  await expect(dlg.locator(".js-seat")).toHaveCount(8);

  await dlg.getByRole("button", { name: "Add standard questions" }).click();
  await expect(dlg.locator(".js-note")).toHaveText("Added 5 standard questions.");
  await dlg.getByRole("button", { name: "Add from mock trial" }).click();
  await expect(dlg.locator(".js-questions ol li")).toHaveCount(6);
  await expect(dlg.locator(".js-questions")).toContainText("No receipt for the roof repair");

  const seat = n => dlg.locator(`.js-seat[data-seat="${n}"]`);
  await seat(1).getByLabel("Name for seat 1").fill("Pat Doe");
  await seat(1).getByLabel("Name for seat 1").dispatchEvent("change");
  await seat(1).locator("summary").click();
  await seat(1).locator('[data-js-answer="q2"]').fill("Sued a contractor in 2019");
  await seat(1).locator('[data-js-answer="q2"]').dispatchEvent("change");
  await seat(1).getByLabel("Strike for seat 1").selectOption("us");
  await expect(dlg.locator(".js-warnings")).toContainText("Seat 1 (Pat Doe): no reason written down");
  await seat(1).getByLabel("Strike reason for seat 1").fill("He is a man");
  await seat(1).getByLabel("Strike reason for seat 1").dispatchEvent("change");
  await expect(dlg.locator(".js-warnings .js-error")).toContainText("unlawful (Batson)");
  await seat(1).getByLabel("Strike reason for seat 1").fill("Sued a contractor over the same kind of repair (Q2)");
  await seat(1).getByLabel("Strike reason for seat 1").dispatchEvent("change");
  await expect(dlg.locator(".js-warnings")).toHaveCount(0);
  await expect(dlg.locator(".js-used")).toContainText("Ours: 1 of 3");
  if (process.env.JURY_SHOT) await dlg.screenshot({ path: process.env.JURY_SHOT });

  const [download] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "Download sheet" }).click()]);
  const csv = require("fs").readFileSync(await download.path(), "utf8");
  expect(csv).toContain('"1","Pat Doe","","","Sued a contractor in 2019"');
  expect(csv).toContain('"Our strike","Sued a contractor over the same kind of repair (Q2)"');
  await dlg.getByRole("button", { name: "Close" }).click();

  // The agent's tools work on the same chart
  await page.evaluate(() => { window.__ctx = { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }; });
  const r = await page.evaluate(() => AgentTools.get("record_juror").run({ seat: 3, name: "Lee", strike: "us", reason: "gut feeling" }, window.__ctx));
  expect(r.result.warnings.join(" ")).toContain('"gut feeling" alone is a weak reason');
  const added = await page.evaluate(() => AgentTools.get("add_voir_dire_questions").run({ standard: true, questions: [{ text: "Has anyone owned rental property?" }] }, window.__ctx));
  expect(added.result.added).toHaveLength(1);
  const status = await page.evaluate(() => AgentTools.get("jury_selection_status").run({}, {}));
  expect(status.result.questions).toHaveLength(7);
  expect(status.result.jurors.find(j => j.seat === 3).strike).toBe("Our strike");
});
