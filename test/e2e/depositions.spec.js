// Depositions (#128): mark an uploaded transcript, search it, quote lines into the chronology with a
// "Hedgehog Dep. 42:1–2" citation, draft an outline, and the agent's deposition tools
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const TRANSCRIPT = [
  "41", "1   Q. Where were you on April 6?", "2   A. In my garden on Meadow Lane.", "3   Q. What did you see?",
  "42", "1   A. The wolf huffed and", "2   puffed at the straw house.", "3   Q. And then?", "4   A. The straw house fell down."
].join("\n");

async function withTranscript(page) {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  const before = await page.evaluate(() => CaseDocs.exhibits(caseData).length);
  await page.setInputFiles("#fileInput", { name: "hedgehog-depo.txt", mimeType: "text/plain", buffer: Buffer.from(TRANSCRIPT) });
  await page.waitForFunction(n => CaseDocs.exhibits(caseData).length === n + 1, before, { timeout: 20_000 });
  await page.waitForTimeout(500);
  return `Exhibit ${before + 1}`;
}

test("mark a transcript, search, quote into the chronology and draft an outline", async ({ page }) => {
  const exId = await withTranscript(page);
  await page.evaluate(() => { People.add(caseData, { name: "Ulric Wolfe", role: "Party", aliases: ["Defendant", "wolf"] }); });

  page.evaluate(() => { openDepositions(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Depositions" });
  await dialog.locator("[data-mark-exhibit]").selectOption(exId);
  await dialog.locator("[data-mark-witness]").fill("Hazel Hedgehog");
  await dialog.locator("[data-mark-date]").fill("2026-05-01");
  await dialog.getByRole("button", { name: "Mark as transcript" }).click();
  await expect(dialog.locator(".depo-transcripts")).toContainText("pages 41–42, 7 lines");

  await dialog.locator("[data-query]").fill("straw house");
  await expect(dialog.locator(".depo-hits li")).toHaveCount(2);
  await dialog.locator(".depo-hits button", { hasText: "Hedgehog Dep. 42:2" }).click();
  await expect(dialog.locator("[data-q-from]")).toHaveValue("42:2");
  await dialog.locator("[data-q-from]").fill("42:1");
  await dialog.locator("[data-q-to]").fill("42:2");
  await expect(dialog.locator(".depo-preview")).toHaveText("“A. The wolf huffed and puffed at the straw house.” (Hedgehog Dep. 42:1–2)");
  await dialog.getByRole("button", { name: "Add to chronology" }).click();
  const fact = await page.evaluate(() => caseData.timeline[caseData.timeline.length - 1]);
  expect(fact.date).toBe("May 1, 2026");
  expect(fact.event).toBe(`“A. The wolf huffed and puffed at the straw house.” (Hedgehog Dep. 42:1–2) #[${exId}, Pg 1]`);

  await dialog.locator("[data-outline-person]").selectOption({ label: "Ulric Wolfe" });
  await dialog.getByRole("button", { name: "Draft outline" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.type === "deposition-outline"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.type === "deposition-outline").html);
  expect(html).toContain("DEPOSITION OUTLINE: ULRIC WOLFE");
  expect(html).toContain("Pin down (denied)");
  expect(html).toContain("Hedgehog Dep. 42:1");
});

test("agent marks the transcript, quotes testimony and drafts an outline", async ({ page }) => {
  const model = await fakeModel(page);
  const exId = await withTranscript(page);
  await page.evaluate(() => { People.add(caseData, { name: "Ulric Wolfe", role: "Party" }); });
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = n => [
    sse.toolCalls([["mark_transcript", { exhibitId: exId, witness: "Hazel Hedgehog", date: "2026-05-01" }]]),
    sse.toolCalls([["quote_deposition", { exhibitId: exId, from: "42:4", date: "Apr 6, 2026" }]]),
    sse.toolCalls([["draft_deposition_outline", { person: "Ulric Wolfe", topics: [{ topic: "Whether he blew on the straw house", source: "Hedgehog Dep. 42:1–2", questions: ["Did you blow on the house?"] }] }]]),
    sse.text("Done.")
  ][n];
  await page.fill("#chatInput", "use Hazel's deposition");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    `Marked ${exId} as Hazel Hedgehog's deposition (7 lines)`,
    /^Quoted Hedgehog Dep\. 42:4 in the chronology \(Fact \d+\)/,
    "Drafted a deposition outline for Ulric Wolfe with 1 further topic"
  ].map(t => typeof t === "string" ? new RegExp(`^${t.replace(/[()]/g, "\\$&")}`) : t));
  expect(await page.evaluate(() => caseData.timeline[caseData.timeline.length - 1].event)).toMatch(/^“A\. The straw house fell down\.” \(Hedgehog Dep\. 42:4\)/);
  expect(await page.evaluate(() => caseData.drafts.find(d => d.type === "deposition-outline").html)).toContain("Did you blow on the house?");
  expect(model.requests.find(r => !r.response_format).tools.map(t => t.function.name)).toContain("search_depositions");
});
