// Suggest connections on a case board card: the card's #[…] tags are linked first, then the AI must answer for
// every other card, in batches run as subagents side by side, with a bubble over each card being worked on.
// The model is a scripted fake.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.timeline = [
    { date: "2026-03-01", event: "Defendant stopped paying rent. #[Exhibit 1, Pg 1]", status: "Denied", servedBy: "PLAINTIFF" },
    { date: "2026-03-05", event: "Plaintiff sent a demand letter.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "2026-03-09", event: "Defendant moved out.", status: "Pending", servedBy: "PLAINTIFF" },
    { date: "2026-03-12", event: "The landlord changed the locks.", status: "Pending", servedBy: "PLAINTIFF" }
  ];
  caseData.documents = [
    { id: "Exhibit 1", category: "evidence", description: "Bank statement", pages: [{ rawText: "No rent payment in March." }] },
    { id: "Exhibit 2", category: "evidence", description: "Demand letter", pages: [{ rawText: "Pay within 10 days." }] }
  ];
  normalizeCaseData();
  caseData.timeline.forEach(e => CaseBoard.addCard(caseData, "event", CaseBoard.uidOf(e, "ev")));
  CaseDocs.exhibits(caseData).forEach(ex => CaseBoard.addCard(caseData, "exhibit", CaseBoard.uidOf(ex, "ex")));
  saveCaseState(); renderAll();
  setAgentLimits({ ...agentLimits(), subagents: 10, parallel: 2 });
  BoardSuggest.BATCH = 2;
};

test("suggest connections: tags first, then every card answered by subagents", async ({ page }) => {
  await fakeModel(page);
  const asked = [];
  let inFlight = 0, maxInFlight = 0;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    const cards = [...body.messages[1].content.matchAll(/^- (.+?) \[/gm)].map(m => m[1]);
    asked.push(cards);
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 700));
    inFlight--;
    // Skip Fact 4 the first time it is asked, so the run has to ask again
    const skip = cards.includes("Fact 4") && asked.filter(a => a.includes("Fact 4")).length === 1;
    const decisions = cards.filter(c => !(skip && c === "Fact 4")).map(c => (
      c === "Exhibit 2" ? { card: c, connect: true, direction: "to", type: "supports", pages: "1", reason: "The letter shows the demand" }
        : c === "Fact 2" ? { card: c, connect: true, direction: "from", type: "related", pages: "", reason: "The demand followed the missed rent" }
          : { card: c, connect: false, direction: "from", type: "related", pages: "", reason: "No link" }));
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ decisions }) }]) });
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.evaluate(() => openCaseBoard());
  const board = page.locator("#caseBoard");
  const fact1 = board.locator(".board-card.type-event", { hasText: "stopped paying rent" });
  await fact1.getByRole("button", { name: "Suggest connections" }).click();

  // The tag is linked straight away, as an accepted link citing page 1
  await expect(fact1.locator(".board-bubble")).toContainText("Linked 1 from #tags");
  // Subagents' bubbles appear over the cards they are checking
  await expect(board.locator(".board-bubble", { hasText: "Subagent 1 · vs Fact 1" }).first()).toBeVisible();
  await expect(fact1.locator(".board-bubble")).toContainText("Done.", { timeout: 15_000 });
  await expect(fact1.locator(".board-bubble")).toContainText("2 suggestions");

  const links = await page.evaluate(() => { const b = CaseBoard.boardOf(caseData); const name = id => CaseBoard.describe(caseData, b.cards.find(c => c.id === id)).label.replace(/ \(.*/, ""); return b.links.map(l => `${name(l.from)} -${l.type}-> ${name(l.to)}${l.proposed ? " ?" : ""}${l.pages ? ` p${l.pages.join(",")}` : ""}`).sort(); });
  expect(links).toEqual(["Exhibit 1 -supports-> Fact 1 p1", "Exhibit 2 -supports-> Fact 1 ? p1", "Fact 1 -related-> Fact 2 ?"]);
  // Every other card was asked about, two at a time; Fact 4 was skipped once and asked again
  expect(asked.flat().sort()).toEqual(["Exhibit 2", "Fact 2", "Fact 3", "Fact 4", "Fact 4"]);
  expect(asked.every(a => a.length <= 2)).toBe(true);
  expect(maxInFlight).toBe(2);
  await expect(board.locator(".board-link-label", { hasText: "supports ?" })).toHaveCount(1);
  await fact1.getByRole("button", { name: "Close" }).click();
  await expect(fact1.locator(".board-bubble")).toHaveCount(0);
});
