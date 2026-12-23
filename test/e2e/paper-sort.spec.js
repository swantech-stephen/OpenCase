// Start with your papers (#1370): pick files on an empty records matter, see them sorted, keep a date found on one
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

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

test("the AI names three papers and offers their amounts; the ticked ones are kept and Undo takes them back", async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "named-"));
  const write = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const pile = [
    write("a.txt", "Feed & Seed Co. Receipt. March 3, 2026. 3 bags of layer feed. Total $58.20. Paid by card. Thank you for your purchase."),
    write("b.txt", "Valley Tractor. Invoice 2291. Bill to the farm. March 9, 2026. Amount due $412.75 on receipt."),
    write("c.txt", "Dear neighbor, the creek fence is down again and the cows got out twice this week. Sincerely, Francis Brown.")
  ];
  await openApp(page);
  await fakeModel(page);
  let asked = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!(body.response_format && body.response_format.json_schema && body.response_format.json_schema.name === "paper_name")) return route.fallback();
    asked++;
    const text = body.messages[1].content;
    const reply = /Feed & Seed/.test(text) ? { title: "Feed & Seed Co. receipt for layer feed", date: "2026-03-03", payee: "Feed & Seed Co", amount: "58.20", kind: "receipt" }
      // The model makes up a total that isn't on the invoice: the amount is dropped, the name stays
      : /Valley Tractor/.test(text) ? { title: "Valley Tractor invoice 2291", date: "2026-03-09", payee: "Valley Tractor", amount: "999.99", kind: "invoice" }
      : { title: "Letter from Francis Brown about the creek fence", date: "", payee: "", amount: "", kind: "none" };
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify(reply)) });
  });
  await page.evaluate(() => { startEmptyCase(); setMatterType("farm"); window.aiAvailable = true; });
  await page.setInputFiles("#fileInput", pile);
  const dlg = page.locator("dialog[open]", { hasText: "What is in your papers" });
  await expect(dlg).toBeVisible({ timeout: 30000 });

  await dlg.getByRole("button", { name: "Name and read these with AI" }).click();
  await expect(dlg.locator("[data-name]")).toHaveCount(3);
  await expect(dlg.locator("[data-money]")).toHaveCount(1);
  await expect(dlg).toContainText("Letter from Francis Brown about the creek fence");
  await expect(dlg.locator(".paper-sort-ai", { hasText: "Money" })).toContainText("$58.20");
  expect(asked).toBe(3);   // one short request per paper
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Nothing is kept yet; untick the letter's name, then keep
  const state = () => page.evaluate(() => ({ names: CaseDocs.exhibits(caseData).map(e => e.userDescription || ""), lines: Payments.state(caseData).lines.map(l => [l.description, l.amount, l.kind, l.cite, l.date]) }));
  expect(await state()).toEqual({ names: ["", "", ""], lines: [] });
  const letter = await page.evaluate(() => CaseDocs.exhibits(caseData).findIndex(e => /creek fence/.test(DocKinds.textOf(e))));
  await dlg.locator(`[data-name="${letter}"]`).uncheck();
  await dlg.getByRole("button", { name: "Keep the ticked names and amounts" }).click();
  const kept = await state();
  expect(kept.names.filter(Boolean).sort()).toEqual(["Feed & Seed Co. receipt for layer feed", "Valley Tractor invoice 2291"]);
  expect(kept.names[letter]).toBe("");
  expect(kept.lines).toEqual([["Feed & Seed Co: Feed & Seed Co. receipt for layer feed", 5820, "receipt", expect.stringMatching(/^Exhibit \d, Pg 1$/), "2026-03-03"]]);
  await expect(dlg.getByRole("button", { name: "Keep the ticked names and amounts" })).toBeDisabled();
  await dlg.getByRole("button", { name: "Done" }).click();

  // One Undo takes the names and the money line back
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", /naming papers with the AI/);
  await page.locator("#undoBtn").click();
  await expect.poll(state).toEqual({ names: ["", "", ""], lines: [] });
});

test("with no AI connected the window offers no AI button and sends nothing", async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "noai-"));
  const pile = ["a", "b", "c"].map(n => { const f = path.join(dir, `${n}.txt`); fs.writeFileSync(f, `Receipt ${n}. Total $12.00. Paid by card. Thank you for your purchase.`); return f; });
  let asked = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, route => { asked++; return route.abort(); });
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); setMatterType("personal"); window.aiAvailable = false; });
  await page.setInputFiles("#fileInput", pile);
  const dlg = page.locator("dialog[open]", { hasText: "What is in your papers" });
  await expect(dlg).toBeVisible({ timeout: 30000 });
  await expect(dlg.getByRole("button", { name: "Name and read these with AI" })).toHaveCount(0);
  expect(asked).toBe(0);
});
