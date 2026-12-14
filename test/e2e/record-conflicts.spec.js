// OSINT deep profile (#279): a witness's saved findings set against their deposition. Only conflicts quoted word
// for word are kept on the person; social searches and archived-copy links show; the agent tool does the same.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("check a person's findings against their deposition, keep only exact conflicts", async ({ page }) => {
  await openApp(page);
  await fakeModel(page);
  let asked = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (body.response_format?.json_schema?.name !== "record_conflicts") return route.fallback();
    asked++;
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.text(JSON.stringify({ conflicts: [
      { finding: "Finding 1", findingQuote: "owned by Dan Wolfe since 2019", statement: "Exhibit 1, Pg 1", statementQuote: "I have never owned another rental property", why: "The assessor lists him as owner of a rental." },
      { finding: "Finding 1", findingQuote: "owns a yacht", statement: "Exhibit 1, Pg 1", statementQuote: "never owned", why: "Not in the record." }
    ] })) });
  });
  await page.evaluate(() => {
    startEmptyCase();
    CaseDocs.add(caseData, { name: "depo.pdf", description: "Deposition of Dan Wolfe", pages: [{ rawText: "Q. Do you own any other rental property? A. No, I have never owned another rental property." }] }, "exhibit");
    reindexExhibits();
    CaseDocs.exhibits(caseData)[0].deposition = { witness: "Dan Wolfe" };
    const p = People.add(caseData, { name: "Dan Wolfe", role: "Witness" }).person || People.list(caseData)[0];
    PublicRecords.addFinding(p, { kind: "note", source: "Fulton County assessor", title: "12 Oak St, a 3-unit rental, owned by Dan Wolfe since 2019", url: "https://example.com/parcel/12" });
    saveCaseState();
    window.aiAvailable = true;
  });
  const id = await page.evaluate(() => People.list(caseData).find(p => p.name === "Dan Wolfe").id);
  page.evaluate(i => { openPublicRecords(i); }, id);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Research: Dan Wolfe" });
  await expect(dialog.locator(".records-links")).toContainText(["Facebook"]);
  await expect(dialog.locator(".records-saved")).toContainText("archived copies");
  await expect(dialog.locator('.records-saved a', { hasText: "archived copies" })).toHaveAttribute("href", "https://web.archive.org/web/*/https://example.com/parcel/12");

  await dialog.getByRole("button", { name: "Check against their testimony" }).click();
  await expect(dialog.locator(".records-check-note")).toContainText("1 conflict found; 1 the AI suggested couldn't be checked word for word");
  await expect(dialog.locator(".records-conflicts li")).toHaveCount(1);
  await expect(dialog.locator(".records-conflicts")).toContainText("I have never owned another rental property");
  await expect(dialog.locator(".records-conflicts")).toContainText("Fulton County assessor shows");
  if (process.env.REC_SHOT) await dialog.screenshot({ path: process.env.REC_SHOT });
  await dialog.getByRole("button", { name: "Close" }).click();

  const out = await page.evaluate(() => AgentTools.get("check_person_records").run({ person: "dan wolfe" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.step.text).toContain("0 conflicts"); // the same pair isn't added twice
  expect(asked).toBe(2);
  const none = await page.evaluate(() => AgentTools.get("check_person_records").run({ person: "Nobody" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(none.error).toContain("No one called");
});
