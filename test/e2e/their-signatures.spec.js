// Signatures, oath and service (#635): their unverified, unserved interrogatory answers are flagged in the
// Discovery deficiencies window, go into the letter, and drop out once marked fixed
const { test, expect, openApp } = require("./helpers");

test("their unsigned, unverified answers are flagged and go into the letter", async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.interrogatories = [];
    caseData.documentRequests = [];
    caseData.documents = caseData.documents || [];
    caseData.documents.push({ id: "Discovery 7", name: "def-answers.pdf", tags: ["discovery"],
      pages: [{ rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST INTERROGATORIES\n\nINTERROGATORY NO. 1: Identify the roofer.\nRESPONSE: Acme Roofing, LLC.\n" }] });
    saveCaseState();
  });
  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^Discovery deficiencies/ }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Discovery deficiencies" });
  const sig = dlg.locator(".def-sig", { hasText: "Discovery 7" });
  await expect(sig).toHaveClass(/is-missing/);
  await expect(sig).toContainText("aren't verified under oath");
  await expect(sig).toContainText("O.C.G.A. § 9-11-33");
  await expect(sig).toContainText("no certificate of service");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  await dlg.getByRole("button", { name: "Draft letter" }).click();
  await expect(page.locator("#pleadingModal")).toBeVisible();
  await page.evaluate(() => closeDraftEditor());
  const letter = await page.evaluate(() => caseData.drafts.find(d => d.type === "discovery-deficiency-letter").html);
  expect(letter).toContain("Signatures, verification and service");
  expect(letter).toContain("a signed verification for the interrogatory answers");

  const tool = await page.evaluate(async () => (await AgentTools.get("check_their_signatures").run({}, {})).result);
  expect(tool.missing[0].document).toBe("Discovery 7");

  await sig.getByRole("button", { name: "They fixed it" }).click();
  await expect(sig).toHaveClass(/is-ok/);
  await expect(dlg.getByRole("button", { name: "Draft letter" })).toBeDisabled();
});
