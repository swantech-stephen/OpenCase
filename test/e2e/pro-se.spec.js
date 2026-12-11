// Guided path for people representing themselves (issue #221): Next steps reads the case, puts their unanswered
// requests for admission first with a button to draft the responses, explains legal terms and each section, and keeps
// checklist ticks with the case.
const { test, expect, openApp } = require("./helpers");

test("Next steps, term explanations, section help and checklists", async ({ page }) => {
  await openApp(page);
  const panel = page.locator("#nextStepsSection");
  await expect(panel.locator(".next-step")).toHaveCount(3);
  await expect(panel.locator(".next-step").first()).toContainText("Fill in the case details");

  await page.evaluate(() => {
    caseData.partyRole = "plaintiff";
    caseData.caseInfo = { ...caseData.caseInfo, filingParty: FILING_PARTY.SELF, jurisdiction: "GA", caseNumber: "26-CV-1", plaintiff: "Pat Lee", defendant: "Acme Repair" };
    const soon = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    caseData.timeline = [{ date: "2026-01-02", event: "Car dropped off", text: "Admit the car was dropped off on January 2.", servedBy: "defendant", servedOn: soon, status: "" }];
    saveCaseState(); renderAll();
  });
  await expect(panel).toHaveClass(/is-self/);
  const first = panel.locator(".next-step").first();
  await expect(first).toHaveClass(/is-urgent/);
  await expect(first).toContainText("request for admission");
  await expect(first.locator("abbr.legal-term", { hasText: "deemed admitted" })).toHaveAttribute("title", /Treated as true/);
  await expect(first.getByRole("button", { name: "Draft my responses" })).toBeVisible();
  await expect(panel).toContainText("not legal advice");

  // "?" on a section heading opens its explainer
  await page.evaluate(() => setWorkspaceTab("chronology"));
  const help = page.locator("#chronologyTitle .section-help-btn");
  await help.click();
  await expect(page.locator("#chronologyTitle + .section-help")).toContainText("What happened, in date order");
  await expect(help).toHaveAttribute("aria-expanded", "true");
  await page.evaluate(() => setWorkspaceTab("overview"));

  // A checklist keeps its ticks with the case
  await panel.getByRole("button", { name: "I was served with a lawsuit" }).click();
  const list = page.locator(".app-dialog", { hasText: "I was served with a lawsuit" });
  await expect(list).toContainText("O.C.G.A. § 9-11-12(a)");
  await list.locator("input[data-i='0']").check();
  await list.getByRole("button", { name: "Close" }).click();
  await panel.getByRole("button", { name: "Where to get help" }).click();
  const helpDlg = page.locator(".app-dialog", { hasText: "Where to get help" });
  await expect(helpDlg.getByRole("link", { name: "Georgia Legal Aid" })).toHaveAttribute("href", "https://www.georgialegalaid.org/");
  await helpDlg.getByRole("button", { name: "Close" }).click();

  // Hide sticks across a reload, and so does the tick
  await panel.getByRole("button", { name: "Hide" }).click();
  await expect(panel.locator(".next-step")).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => JSON.stringify((await idbKeyval.get(caseStorageKey)).caseData.proSeChecks))).toBe('{"served":{"0":true}}');
  await page.reload();
  await page.waitForFunction(() => window.caseData && caseData.caseInfo && caseData.caseInfo.caseNumber === "26-CV-1");
  await expect(panel.getByRole("button", { name: "Show" })).toBeVisible();
  await panel.getByRole("button", { name: "Show" }).click();
  await panel.getByRole("button", { name: "I was served with a lawsuit" }).click();
  await expect(page.locator(".app-dialog", { hasText: "I was served with a lawsuit" }).locator("input[data-i='0']")).toBeChecked();
});
