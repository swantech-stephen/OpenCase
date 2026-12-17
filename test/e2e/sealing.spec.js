// File under seal or redacted (#631): private exhibits are listed, the motion is drafted and the request tracked,
// and exporting a draft that cites one asks first until the request is granted
const { test, expect, openApp } = require("./helpers");

test("draft a motion to seal, then the export warning clears once it's granted", async ({ page }) => {
  test.setTimeout(60_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData.documents = caseData.documents || [];
    caseData.documents.push(
      { id: "Exhibit 41", name: "bank-statement.pdf", tags: ["evidence"], pages: [{ rawText: "Account holder SSN 123-45-6789." }] },
      { id: "Exhibit 42", name: "porch.jpg", tags: ["evidence"], pages: [{ rawText: "Front porch." }] });
    saveCaseState();
    createDraft("motion", "Motion for Summary Judgment", "<p>As shown in Exhibit 41, the payment cleared.</p>");
  });
  await page.evaluate(() => closeDraftEditor());
  await page.evaluate(() => { openSealing(); });
  const box = page.locator("#sealingBox");
  const row = box.locator(".seal-ex", { hasText: "Exhibit 41" }).first();
  await expect(row).toContainText("Social Security numbers on page 1");
  await expect(box.locator(".seal-list").first()).not.toContainText("Exhibit 42");
  await row.locator("input[type=checkbox]").check();
  await box.locator("#sealMode").selectOption("redact");
  if (process.env.SHOT) await page.locator(".app-dialog", { hasText: "File under seal" }).screenshot({ path: process.env.SHOT });
  await box.getByRole("button", { name: "Draft the motion (1)" }).click();
  await expect(box.locator(".seal-req")).toContainText("File a redacted copy");
  const motion = await page.evaluate(() => caseData.drafts.find(d => d.type === "motion-to-seal"));
  expect(motion.title).toBe("Motion for Leave to File Redacted Exhibits");
  expect(motion.html).toContain("Social Security numbers on page 1");

  // Until it's granted, exporting the summary judgment motion asks first
  const warn = () => page.evaluate(() => {
    const div = document.createElement("div");
    div.innerHTML = caseData.drafts.find(d => d.title === "Motion for Summary Judgment").html;
    return Sealing.warnings(caseData, div.innerHTML, { terms: sealTerms() }).map(w => w.id);
  });
  expect(await warn()).toEqual(["Exhibit 41"]);
  await box.locator(".seal-req [data-seal-status]").selectOption("granted");
  await expect(box.locator(".seal-req")).toHaveClass(/is-granted/);
  expect(await warn()).toEqual([]);

  const tool = await page.evaluate(async () => (await AgentTools.get("check_sealing_needs").run({}, {})).result);
  expect(tool.exhibits.map(e => e.exhibit)).toContain("Exhibit 41");
  expect(tool.requests[0].status).toBe("Granted");
});

test("the export gate offers to ask for sealing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.documents = caseData.documents || [];
    caseData.documents.push({ id: "Exhibit 43", name: "med.pdf", tags: ["evidence"], production: { confidentiality: "confidential" }, pages: [{ rawText: "Notes." }] });
    saveCaseState();
  });
  const choice = page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = "<p>See Ex. 43.</p>"; return sealingGate(d); });
  const dlg = page.locator(".app-dialog", { hasText: "Private information in this filing" });
  await expect(dlg).toContainText("designated confidential by us");
  await dlg.getByRole("button", { name: "Continue anyway" }).click();
  expect(await choice).toBe(true);
});
