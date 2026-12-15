// Witness statements (#364): questions from the case, answers to paragraphs (as given and tidied by the AI),
// sent/signed with the signed copy attached, and the declaration draft.
const { test, expect, openApp, fixture } = require("./helpers");

test("interview a witness, draft paragraphs, make the declaration and attach the signed copy", async ({ page }) => {
  test.setTimeout(90_000);
  await page.route(/localhost:1234/, async route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const content = { paragraphs: [{ text: "On May 2, 2026, I saw a white truck back into the fence.", answers: [3] }] };
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(content) } }] })}\n\ndata: [DONE]\n\n` });
  });
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => {
    caseData.people = [{ id: "p1", name: "Carol Diaz", role: "Witness", organization: "", contact: "", aliases: [], notes: "", proposed: false }];
    caseData.timeline = [{ date: "2026-05-02", event: "Carol Diaz saw the truck hit the fence", status: "Undisputed" }];
    saveCaseState(); renderAll();
  });

  page.evaluate(() => { openPeople(); });
  const people = page.locator(".app-dialog", { hasText: "People" });
  await people.getByRole("button", { name: "Statement" }).click();
  const dlg = page.locator(".app-dialog", { hasText: "Witness statement: Carol Diaz" });
  const q3 = dlg.locator('[data-q="2"]');
  await expect(q3).toContainText("saw the truck hit the fence");
  await expect(q3.locator(".ws-links")).toContainText("Fact 1");
  await q3.locator("textarea").fill("I saw a white truck back into the fence on May 2.");
  await dlg.locator("[data-new-q]").fill("What time was it?");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dlg.locator(".ws-questions > li")).toHaveCount(5);

  await dlg.getByRole("button", { name: "Use the answers as paragraphs" }).click();
  await expect(dlg.locator('[data-para="0"]')).toHaveValue("I saw a white truck back into the fence on May 2.");
  await dlg.getByRole("button", { name: /Tidy into paragraphs/ }).click();
  await expect(dlg.locator('[data-para="0"]')).toHaveValue("On May 2, 2026, I saw a white truck back into the fence.");
  await expect(dlg.locator(".ws-paragraphs .ws-links")).toContainText("Fact 1");
  await expect(dlg.locator(".ws-sworn")).toContainText("Closing line");

  await dlg.getByRole("button", { name: "Mark sent" }).click();
  await expect(dlg.locator(".ws-badge")).toContainText("Sent");
  await dlg.locator("[data-signed]").setInputFiles(fixture("medical.pdf"));
  await expect(dlg.locator(".ws-badge")).toContainText("Signed", { timeout: 20_000 });
  const st = await page.evaluate(() => caseData.statements[0]);
  expect(st.status).toBe("signed");
  expect(st.signedExhibit).toMatch(/^Exhibit/);

  if (process.env.WS_SHOT) await dlg.screenshot({ path: process.env.WS_SHOT });
  await dlg.getByRole("button", { name: "Make the declaration" }).click();
  const draft = await page.evaluate(() => caseData.drafts.find(d => /Declaration of Carol Diaz/.test(d.title)));
  expect(draft.html).toContain("I, Carol Diaz, declare as follows:");
  expect(draft.html).toContain("2. On May 2, 2026, I saw a white truck back into the fence.");
  expect(draft.html).toContain("true and correct");

  // The agent tool reads it back
  const out = await page.evaluate(async () => JSON.stringify((await AgentTools.get("witness_statement").run({ action: "read", person: "carol" }, { caseData, claimEdit: () => null, fail: e => ({ error: e }) })).result));
  expect(out).toContain("white truck");
  expect(out).toContain('"status":"signed"');
});
