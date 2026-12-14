// Live trial mode (issue #280): run a trial day from one screen. Tick the witness outline, take a note, log an
// objection and its ruling, admit an exhibit; all of it is saved to the case and comes back in the day report.
const { test, expect, openApp, fixture } = require("./helpers");

test("live trial: checklist, notes, an objection and an admitted exhibit, saved to the case", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    TrialExhibits.set(caseData, CaseDocs.exhibits(caseData).map(ex => ProductionExport.keyOf(ex)));
    People.add(caseData, { name: "Dana Smith", role: "Witness" });
    caseData.timeline = [{ date: "2026-01-02", event: "Dana Smith signed the intake form", status: "Denied" }];
  });

  await page.locator("details.menu summary", { hasText: "Motions & trial" }).click();
  await page.getByRole("button", { name: /^Live trial/ }).click();
  const lt = page.locator("#liveTrial");
  await expect(lt).toBeVisible();
  await expect(lt.locator("[data-witness]")).toHaveValue(/per-/);

  // The outline as a checklist
  const row = lt.locator(".lt-outline li", { hasText: "intake form" });
  await row.locator("input").check();
  await expect(row).toHaveClass(/is-done/);
  await expect(lt.locator(".lt-progress")).toContainText("1 of");

  // A note, by Ctrl+Enter
  await lt.locator(".lt-note-input").fill("Said she never saw the invoice");
  await lt.locator(".lt-note-input").press("Control+Enter");
  await expect(lt.locator(".lt-notes li").first()).toContainText("never saw the invoice");

  // Their objection, overruled
  await lt.getByLabel("Theirs").check();
  await lt.locator("[data-obj='hearsay']").click();
  await expect(lt.locator(".lt-ruling")).toContainText("FRE 801, 802");
  await lt.getByRole("button", { name: "Overruled" }).click();
  await expect(lt.locator(".lt-notes li").first()).toContainText("Their objection: Hearsay (FRE 801, 802), overruled");

  // P-1 offered and admitted; P-2 excluded
  const p1 = lt.locator(".lt-ex", { hasText: "P-1" });
  await p1.getByRole("button", { name: "Offer" }).click();
  await lt.locator(".lt-ex", { hasText: "P-1" }).getByRole("button", { name: "Admit" }).click();
  await lt.locator(".lt-ex", { hasText: "P-2" }).getByRole("button", { name: "Exclude" }).click();
  await expect(lt.locator(".lt-ex", { hasText: "P-1" }).locator(".lt-ex-status")).toHaveText("Admitted");
  await expect(lt.locator(".lt-stat")).toHaveText("1 of 2 exhibits in evidence");

  // Saved to the case, and in the day report
  const saved = await page.evaluate(() => ({
    checks: Object.values(caseData.witnessChecks || {})[0] || [],
    notes: (caseData.trialNotes || []).map(n => n.kind),
    log: (caseData.trialLog || []).map(l => `${l.label} ${l.status}`)
  }));
  expect(saved.checks.length).toBe(1);
  expect(saved.notes).toEqual(["note", "objection"]);
  expect(saved.log).toEqual(["P-1 offered", "P-1 admitted", "P-2 excluded"]);
  const [download] = await Promise.all([page.waitForEvent("download"), lt.getByRole("button", { name: "Day report" }).click()]);
  const text = require("fs").readFileSync(await download.path(), "utf8");
  expect(text).toMatch(/P-1: admitted/);
  expect(text).toMatch(/Dana Smith[\s\S]*never saw the invoice[\s\S]*overruled/);

  // The agent logs the same way
  const viaAgent = await page.evaluate(async () => {
    const ctx = { inPool: false, claimEdit: () => null, fail: e => ({ result: { ok: false, error: e } }) };
    const r = await AgentTools.get("log_trial_event").run({ kind: "objection", objection: "leading", by: "us", ruling: "sustained", witness: "Dana" }, ctx);
    return r.result;
  });
  expect(viaAgent.logged).toBe("Our objection: Leading (FRE 611(c)), sustained");
  await expect(lt.locator(".lt-notes li").first()).toContainText("Leading");

  await page.screenshot({ path: process.env.LT_SHOT || "test-results/live-trial.png" });
  await lt.getByRole("button", { name: "Close" }).click();
  await expect(lt).toBeHidden();
});
