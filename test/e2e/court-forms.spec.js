// Court forms (#311): add a fillable PDF, see it filled from the case, type the rest, save the draft and the filled PDF,
// and have the chat agent's tool read the same form
const { PDFDocument } = require("pdf-lib");
const { test, expect, openApp } = require("./helpers");

async function blankForm() {
  const d = await PDFDocument.create();
  const page = d.addPage();
  const f = d.getForm();
  let y = 740;
  for (const name of ["Plaintiff", "Defendant", "Case Number", "County", "Hearing time"]) { f.createTextField(name).addToPage(page, { x: 50, y, height: 20 }); y -= 40; }
  f.createCheckBox("Jury demanded").addToPage(page, { x: 50, y });
  return Buffer.from(await d.save());
}

test("fill a court form from the case and save the filled PDF", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "2099-CV-7", county: "Fulton", filingParty: "SELF" });
    renderAll();
    openCourtForms();
  });
  const cf = page.locator("dialog[open] .cf");
  await cf.locator("#cfFileInput").setInputFiles({ name: "Summons.pdf", mimeType: "application/pdf", buffer: await blankForm() });
  await expect(cf.locator(".cf-status")).toHaveText("Added Summons.");
  const ed = cf.locator(".cf-editor");
  await expect(ed.locator(".field-hint")).toContainText("4 filled from the case, 1 left to fill in");
  await expect(ed.locator('[data-field="Plaintiff"]')).toHaveValue("Ann Lee");
  await expect(ed.locator('[data-field="Case Number"]')).toHaveValue("2099-CV-7");
  await ed.locator('[data-field="Hearing time"]').fill("9:00 AM");
  await ed.locator('[data-field="Jury demanded"]').check();
  await ed.locator('[data-cf="save"]').click();
  await expect(cf.locator(".cf-status")).toHaveText("Draft saved.");
  expect(await page.evaluate(() => caseData.courtForms[0].values)).toEqual({ "Hearing time": "9:00 AM", "Jury demanded": true });

  const [download] = await Promise.all([page.waitForEvent("download"), cf.locator('.cf-editor [data-cf="pdf"]').click()]);
  expect(download.suggestedFilename()).toBe("Summons (filled).pdf");
  const filled = (await PDFDocument.load(require("fs").readFileSync(await download.path()))).getForm();
  expect(filled.getTextField("Plaintiff").getText()).toBe("Ann Lee");
  expect(filled.getTextField("Hearing time").getText()).toBe("9:00 AM");
  expect(filled.getCheckBox("Jury demanded").isChecked()).toBe(true);

  // The agent's tool reads the same form and saves into the same draft
  const out = await page.evaluate(async () => {
    const tool = AgentTools.get("fill_court_form");
    const ctx = { caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    const read = await tool.run({ form: "summons" }, ctx);
    const saved = await tool.run({ form: "Summons", values: { "Hearing time": "10:30 AM" } }, ctx);
    return { blank: read.result.fields.filter(f => f.from === "blank").map(f => f.name), saved: saved.result, value: caseData.courtForms[0].values["Hearing time"] };
  });
  expect(out.blank).toEqual([]);
  expect(out.value).toBe("10:30 AM");

  // A form without a link can't be checked for a newer version, and Remove takes it out
  await expect(cf.locator(".cf-card")).toContainText("No link saved");
  await cf.locator('.cf-card [data-cf="remove"]').click();
  await expect(cf.locator(".cf-card")).toHaveCount(0);
});
