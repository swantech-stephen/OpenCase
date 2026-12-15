// Import from other tools (#320): a PACER docket page and a contacts CSV with a preview, then a folder whose
// sub-folders become tags, with a file already in the case left unticked
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

const DOCKET = `<html><body><table><tr><th>Date Filed</th><th>#</th><th>Docket Text</th></tr>
<tr><td>01/05/2099</td><td><a href="#">1</a></td><td>COMPLAINT against Bob Ray.</td></tr>
<tr><td>02/10/2099</td><td>7</td><td>MOTION to Dismiss by Bob Ray.</td></tr></table></body></html>`;

test("import a docket, contacts and a folder with a preview first", async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oc-import-"));
  fs.writeFileSync(path.join(dir, "docket.html"), DOCKET);
  fs.writeFileSync(path.join(dir, "contacts.csv"), "First Name,Last Name,Email,Type\nAnn,Lee,ann@example.com,Witness\nBob,Ray,,Defendant\n");
  const folder = path.join(dir, "Case files");
  fs.mkdirSync(path.join(folder, "Medical", "Bills"), { recursive: true });
  fs.writeFileSync(path.join(folder, "Medical", "Bills", "bill.txt"), "Hospital bill $1,200");
  fs.writeFileSync(path.join(folder, "notes.txt"), "Notes from the site visit");
  fs.writeFileSync(path.join(folder, ".DS_Store"), "x");

  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.people = [{ id: "p1", name: "Bob Ray", role: "Party", aliases: [] }];
    renderAll();
  });
  // notes.txt is already in the case, so it starts unticked
  await page.locator("#fileInput").setInputFiles(path.join(folder, "notes.txt"));
  await expect.poll(() => page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(1);

  await page.evaluate(() => openCaseImport());
  const ci = page.locator("dialog[open] .case-import");
  await expect(ci.getByRole("button", { name: "Add the ticked files" })).toBeHidden();
  await ci.locator("#ciFilesInput").setInputFiles([path.join(dir, "docket.html"), path.join(dir, "contacts.csv")]);
  await expect(ci.locator("#ciFilesPreview")).toContainText("2 docket entries");
  await expect(ci.locator("#ciFilesPreview")).toContainText("2 contacts, 1 already in the case");
  await expect(ci.locator("#ciFilesPreview .ci-dupe")).toHaveCount(1);
  // Nothing has changed yet
  expect(await page.evaluate(() => (caseData.clerkCalendarEvents || []).length)).toBe(0);
  await ci.getByRole("button", { name: "Add the ticked rows" }).click();
  await expect(ci.locator(".ci-status")).toHaveText("Added 3.");
  const after = await page.evaluate(() => ({
    people: caseData.people.map(p => p.name), cal: caseData.clerkCalendarEvents.map(e => e.date), reviewed: caseData.docketWatch.entries.every(e => e.reviewed)
  }));
  expect(after).toEqual({ people: ["Bob Ray", "Ann Lee"], cal: ["2099-01-05", "2099-02-10"], reviewed: true });

  await ci.locator("#ciFolderInput").setInputFiles(folder);
  const rows = ci.locator("#ciFolderPreview tbody tr");
  await expect(rows).toHaveCount(2); // .DS_Store skipped
  await expect(ci.locator("#ciFolderPreview")).toContainText("#Medical");
  await expect(ci.locator("#ciFolderPreview .ci-dupe")).toContainText("notes.txt");
  await ci.getByRole("button", { name: "Add the ticked files" }).click();
  await expect(ci.locator(".ci-status")).toHaveText("Added 1 exhibit.");
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData).map(x => ({ name: x.name, tags: CaseDocs.customTags(x) })));
  expect(ex.length).toBe(2);
  expect(ex[1].tags).toEqual(["Medical", "Bills"]);
  fs.rmSync(dir, { recursive: true, force: true });
});
