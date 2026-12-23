// Start with your papers (#1370): pick files on an empty records matter, see them sorted, keep a date found on one
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

test("papers picked from the empty workspace are sorted by kind, and a ticked date goes to Dates and renewals", async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "papers-"));
  const year = new Date().getFullYear() + 1;
  const write = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const files = [
    write("feed-receipt.txt", "Feed & Seed Co. Receipt. 3 bags of layer feed. Total $58.20. Paid by card. Thank you for your purchase."),
    write("stand-permit.txt", `Roadside stand permit, number 4471, issued to the holder. This permit expires on June 30, ${year}.`),
    write("summons.txt", "IN THE MAGISTRATE COURT OF HALL COUNTY. Plaintiff v. Defendant. Civil Action No. 26-77. COMES NOW the plaintiff and respectfully requests relief.")
  ];
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); setMatterType("farm"); });
  await expect(page.locator("#startWithPapersBtn")).toBeVisible();

  const chooser = page.waitForEvent("filechooser");
  await page.locator("#startWithPapersBtn").click();
  await (await chooser).setFiles(files);

  const dlg = page.locator("dialog[open]", { hasText: "What is in your papers" });
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await expect(dlg.locator(".paper-sort-group h3")).toContainText(["Court papers", "Receipts", "Licenses, permits and registrations"]);
  await expect(dlg.locator(".paper-sort-court")).toContainText("Some of these are court papers");
  await expect(dlg.locator(".paper-sort-date")).toHaveCount(1);
  await expect(dlg.locator(".paper-sort-date")).toContainText(`June 30, ${year}`);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Nothing is kept until the button is pressed
  expect(await page.evaluate(() => Renewals.list(caseData).length)).toBe(0);
  await dlg.getByRole("button", { name: "Add the ticked dates to Dates and renewals" }).click();
  const kept = await page.evaluate(() => Renewals.list(caseData).map(r => ({ due: r.due, kind: r.kind, tied: !!r.exhibitUid })));
  expect(kept).toEqual([{ due: `${year}-06-30`, kind: "permit", tied: true }]);

  // The court paper's offer turns the matter into a lawsuit
  await dlg.getByRole("button", { name: "Make this matter a lawsuit" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "lawsuit");
  await expect(dlg.locator(".paper-sort-court")).toHaveCount(0);
  await dlg.getByRole("button", { name: "Done" }).click();

  // A later, ordinary upload does not open the window again
  await page.setInputFiles("#fileInput", write("note.txt", "A plain note about the weather on the day of the market, nothing else."));
  await expect(page.locator(".exhibit-card, .document-card, [data-exhibit-index]").first()).toBeVisible();
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 4);
  await expect(page.locator("dialog[open]", { hasText: "What is in your papers" })).toHaveCount(0);

  // The agent's tool gives the same sorting
  const got = await page.evaluate(async () => (await AgentTools.get("sort_papers").run({}, {})).result);
  expect(got.documents).toBe(4);
  expect(got.groups.map(g => g.kind)).toContain("Receipts");
});

test("a first pile dropped on an empty records matter is shown sorted; one file, a later pile, or a lawsuit's, is not", async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pile-"));
  const write = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const pile = ["a", "b", "c"].map(n => write(`${n}.txt`, `Receipt ${n}. Total $12.00. Paid by card. Thank you for your purchase.`));
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); setMatterType("personal"); });
  const dlg = page.locator("dialog[open]", { hasText: "What is in your papers" });

  await page.setInputFiles("#fileInput", pile);
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await expect(dlg.locator(".paper-sort-group li")).toHaveCount(3);
  await dlg.getByRole("button", { name: "Done" }).click();

  await page.setInputFiles("#fileInput", ["d", "e", "f"].map(n => write(`${n}.txt`, `Invoice ${n}. Bill to the farm. Amount due $40.00 on receipt.`)));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 6);
  await expect(dlg).toHaveCount(0);

  await page.evaluate(() => { startEmptyCase(); setMatterType("personal"); });
  await page.setInputFiles("#fileInput", write("one.txt", "A single plain note about the weather on market day, nothing more."));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1);
  await expect(dlg).toHaveCount(0);

  // A lawsuit's first upload waits for the button
  await page.evaluate(() => { startEmptyCase(); });
  expect(await page.evaluate(() => MatterType.isCourt(caseData))).toBe(true);
  await page.setInputFiles("#fileInput", pile);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 3);
  await expect(dlg).toHaveCount(0);
});
