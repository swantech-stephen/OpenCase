// Case board (#132): claims and their elements, connecting evidence by dragging, proof status, the proof chart,
// and the agent's suggested links
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUpCase = page => page.evaluate(() => {
  startEmptyCase();
  caseData.partyRole = "PLAINTIFF";
  caseData.counts = [{ id: "c1", title: "Breach of contract", description: "They failed to pay rent.", answer: "", servedBy: "PLAINTIFF" }];
  caseData.timeline = [
    { date: "2026-01-02", event: "The parties signed the lease.", status: "Admitted", servedBy: "PLAINTIFF" },
    { date: "2026-03-01", event: "Defendant stopped paying rent.", status: "Denied", servedBy: "PLAINTIFF" }
  ];
  renderAll();
});

test("build a claim's proof on the board and read it in the proof chart", async ({ page }) => {
  await openApp(page);
  await setUpCase(page);
  await page.evaluate(() => openCaseBoard());
  const board = page.locator("#caseBoard");
  await board.getByRole("button", { name: "Add every claim with its usual elements" }).click();
  await expect(board.locator(".board-card.type-element")).toHaveCount(4);
  await expect(board.locator(".board-card.type-element.status-none")).toHaveCount(4);

  // Add both facts from the palette, then drag a connection from the admitted one to "A valid contract existed"
  await board.getByRole("button", { name: "Add to board" }).click();
  await board.locator(".board-palette-group", { hasText: "Facts" }).getByRole("button", { name: "Add all" }).click();
  await expect(board.locator(".board-card.type-event")).toHaveCount(2);
  await expect(board.locator(".board-progress")).toHaveCount(0);
  await expect(board.locator(".board-stage.is-arranging")).toHaveCount(0);   // cards have landed
  const fact = board.locator(".board-card.type-event", { hasText: "signed the lease" });
  const element = board.locator(".board-card.type-element", { hasText: "A valid contract existed" });
  const handle = await fact.locator(".board-connect").boundingBox();
  const target = await element.locator(".board-card-title").boundingBox();
  await page.mouse.move(handle.x + 9, handle.y + 9);
  await page.mouse.down();
  await page.mouse.move(target.x + 20, target.y + 5, { steps: 8 });
  await page.mouse.up();
  await page.locator(".board-link-menu").getByRole("menuitem", { name: /^proves/ }).click();
  await expect(element).toHaveClass(/status-admitted/);
  await expect(board.locator(".board-link-label")).toHaveText([/proves/]);

  // The denied fact on "They breached it" makes it disputed
  await page.evaluate(() => {
    const b = CaseBoard.boardOf(caseData);
    const denied = b.cards.find(c => c.type === "event" && CaseBoard.describe(caseData, c).title.includes("stopped"));
    const el = b.cards.find(c => c.type === "element" && CaseBoard.describe(caseData, c).title === "They breached it");
    CaseBoard.connect(caseData, denied.id, el.id, "proves");
    renderCaseBoard();
  });
  await expect(board.locator(".board-card.type-element", { hasText: "They breached it" })).toHaveClass(/status-disputed/);

  // Saved with the case, and shown in the proof chart
  expect(await page.evaluate(() => caseData.board.links.filter(l => l.type === "proves").length)).toBe(2);
  await board.getByRole("tab", { name: "Proof chart" }).click();
  const rows = board.locator(".board-chart-table tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Admitted");
  await expect(rows.nth(0)).toContainText("Fact 1");
  await expect(rows.nth(2)).toContainText("Disputed");
  await expect(rows.nth(3)).toContainText("No proof yet");
  await expect(board.locator(".board-chart-count h3")).toContainText("3 to shore up");

  await page.keyboard.press("Escape");
  await expect(board).toBeHidden();
});

test("Agent mode adds elements and suggests links the user accepts", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await setUpCase(page);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => {
    if (toolResults === 0) return sse.toolCalls([["get_case_board", {}]]);
    if (toolResults === 1) return sse.toolCalls([["add_claim_elements", { count: "Count 1" }]]);
    if (toolResults === 2) return sse.toolCalls([["link_board_items", { confirmed: false, links: [{ from: "Fact 1", to: "Count 1 element 1", type: "proves", note: "The signed lease is the contract." }] }]]);
    return sse.text("Count 1 element 1 is admitted once you accept the link; the rest need proof.");
  };
  await page.fill("#chatInput", "Pin down what proves my claims");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Added 4 elements to Count 1 on the case board/,
    /^Suggested on the case board: Fact 1 \(2026-01-02\) proves Count 1 element 1/
  ]);

  // A suggestion doesn't count until accepted
  await page.evaluate(() => openCaseBoard());
  const board = page.locator("#caseBoard");
  const element = board.locator(".board-card.type-element", { hasText: "A valid contract existed" });
  await expect(element).toHaveClass(/status-none/);
  await expect(board.locator(".board-link-label.is-proposed")).toHaveCount(1);
  await board.getByRole("button", { name: "Accept" }).click();
  await expect(element).toHaveClass(/status-admitted/);
  await expect(board.locator(".board-link-label.is-proposed")).toHaveCount(0);
});

test("Build with agent: the agent links, notes and arranges while the board is open", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await setUpCase(page);
  await page.evaluate(() => openCaseBoard());
  const board = page.locator("#caseBoard");
  let prompt = "";
  model.script = (toolResults, body) => {
    prompt = body.messages.find(m => m.role === "user" && /case board/.test(m.content))?.content || prompt;
    if (toolResults === 0) return sse.toolCalls([["get_case_board", {}]]);
    if (toolResults === 1) return sse.toolCalls([["add_claim_elements", { count: "Count 1" }]]);
    if (toolResults === 2) return sse.toolCalls([["link_board_items", { confirmed: true, links: [
      { from: "Fact 1", to: "Count 1 element 1", type: "proves", note: "Admitted: the lease was signed." },
      { from: "Fact 2", to: "Count 1 element 3", type: "proves", note: "Rent stopped in March." },
      { from: "Fact 9", to: "Count 1 element 3", type: "proves" }
    ] }]]);
    if (toolResults === 3) return sse.toolCalls([["add_board_note", { text: "Find the bank records for March rent.", connect_to: "Count 1 element 3", type: "supports" }], ["arrange_board", { layout: "claims" }]]);
    return sse.text("Element 1 is admitted; the breach is disputed (the fact is denied); performance and damages need proof.");
  };
  await board.getByRole("button", { name: "Build with agent" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });
  expect(prompt).toContain("Build out the case board");

  // Done while the board stayed open: accepted links, statuses, the note, the chat's steps
  await expect(board).toBeVisible();
  await expect(board.locator(".board-card.type-element", { hasText: "A valid contract existed" })).toHaveClass(/status-admitted/);
  await expect(board.locator(".board-card.type-element", { hasText: "They breached it" })).toHaveClass(/status-disputed/);
  await expect(board.locator(".board-link-label.is-proposed")).toHaveCount(0);
  await expect(board.locator(".board-card.type-note")).toContainText("bank records");
  await expect(page.locator("#chatMessages .chat-step")).toHaveText([
    /^Added 4 elements to Count 1/,
    /^Linked on the case board: Fact 1 \(2026-01-02\) proves Count 1 element 1; Fact 2 \(2026-03-01\) proves Count 1 element 3$/,
    /^Added a note to the case board on Count 1 element 3: Find the bank records/,
    /^Arranged the case board \(By claim\): no crossing lines$/
  ]);
});

test("the agent cites exhibit pages and interrogatory answers; the board's page button opens the page", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await setUpCase(page);
  await page.setInputFiles("#fileInput", [require("./helpers").fixture("medical.pdf")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1 && CaseDocs.exhibits(caseData)[0].pages.length === 2, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    caseData.interrogatories = [{ id: "i1", text: "State the date you last paid rent.", response: "February 1, 2026.", servedBy: "PLAINTIFF", status: "Answered" }];
    renderAll();
  });
  await page.evaluate(() => openCaseBoard());
  const board = page.locator("#caseBoard");
  const results = [];
  model.script = (toolResults, body) => {
    body.messages.slice(-1).filter(m => m.role === "tool").forEach(m => results.push(JSON.parse(m.content)));
    if (toolResults === 0) return sse.toolCalls([["get_case_board", {}]]);
    if (toolResults === 1) return sse.toolCalls([["add_claim_elements", { count: "Count 1" }]]);
    if (toolResults === 2) return sse.toolCalls([["link_board_items", { confirmed: true, links: [
      { from: "Exhibit 1, Pg 2", to: "Count 1 element 4", type: "proves", note: "Page 2 shows the bill." },
      { from: "Our Interrogatory 1", to: "Count 1 element 3", type: "proves", note: "They swore they last paid in February." },
      { from: "Exhibit 1", to: "Count 1 element 3", type: "supports", pages: [7] }
    ] }]]);
    return sse.text("Linked.");
  };
  await board.getByRole("button", { name: "Build with agent" }).click();
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  // The agent saw the interrogatory's answer and the exhibit's page count; a page that doesn't exist was refused
  const items = results[0].items;
  expect(items.find(i => i.ref === "Our Interrogatory 1").response).toBe("February 1, 2026.");
  expect(items.find(i => i.ref === "Exhibit 1").pages).toBe(2);
  expect(results[2].results.map(r => r.status)).toEqual(["added", "added", "error"]);
  await expect(page.locator("#chatMessages .chat-step").last()).toHaveText(/^Linked on the case board: Exhibit 1, Pg 2 proves Count 1 element 4; Our Interrogatory 1 proves Count 1 element 3/);

  const pagesBtn = board.locator(".board-link-pages");
  await expect(pagesBtn).toHaveText("Pg 2");
  await pagesBtn.click();
  await expect(page.locator("dialog.page-viewer")).toBeVisible();
  await expect(page.locator("dialog.page-viewer")).toContainText(/2 of 2|Pg 2|Page 2/);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.page-viewer")).toHaveCount(0);

  await board.getByRole("tab", { name: "Proof chart" }).click();
  await expect(board.locator(".board-chart-table")).toContainText("Exhibit 1, Pg 2:");
  await expect(board.locator(".board-chart-table")).toContainText("Our Interrogatory 1: State the date you last paid rent. Answer: February 1, 2026.");
});

test("expand a card to read its full text, open an exhibit page and jump to what it connects to", async ({ page }) => {
  await openApp(page);
  await setUpCase(page);
  await page.evaluate(() => {
    caseData.timeline[0].event = "The parties signed the lease. " + "It ran for twelve months at $1,500 a month and required notice before any rent change. ".repeat(3) + "END-OF-FACT";
    caseData.documents = [{ id: "Exhibit 1", tags: ["evidence"], userDescription: "The signed lease", relevance: "Shows the contract", pages: [
      { sourceFile: "lease.pdf", pageLabel: "Page 1", rawText: "Lease page one", imageBase64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==" }, { sourceFile: "lease.pdf", pageLabel: "Page 2", rawText: "Lease page two" }] }];
    CaseDocs.migrate(caseData);
    const b = CaseBoard.boardOf(caseData);
    const fact = CaseBoard.addCard(caseData, "event", CaseBoard.uidOf(caseData.timeline[0], "ev"), { x: 40, y: 40 });
    const ex = CaseBoard.addCard(caseData, "exhibit", CaseBoard.uidOf(CaseDocs.exhibits(caseData)[0], "ex"), { x: 700, y: 40 });
    CaseBoard.connect(caseData, ex.id, fact.id, "supports", { note: "Signed by both parties", pages: [2] });
    b.view = { x: 0, y: 0, zoom: 1 };
    renderAll();
    openCaseBoard();
  });
  const board = page.locator("#caseBoard");
  const fact = board.locator(".board-card.type-event");
  await expect(fact).not.toContainText("END-OF-FACT");   // clipped while collapsed
  // A collapsed exhibit card shows its first page
  await expect(board.locator(".board-card.type-exhibit img.board-cover")).toHaveAttribute("src", /^blob:/);

  // Expand: the full fact, the response, and its connection to the exhibit with the pages and the reason
  await fact.getByRole("button", { name: "Expand card" }).click();
  await expect(fact).toHaveClass(/is-expanded/);
  await expect(fact).toContainText("END-OF-FACT");
  await expect(fact.locator("dt")).toHaveText(["Date", "Fact", "Their response"]);
  await expect(fact.locator(".board-more-conns li")).toHaveCount(1);
  await expect(fact.locator(".board-more-conns")).toContainText("Exhibit 1, Pg 2");
  await expect(fact.locator(".board-more-conns")).toContainText("Signed by both parties");
  expect(await page.evaluate(() => caseData.board.cards.find(c => c.type === "event").expanded)).toBe(true);
  // The evidence behind the fact: the exhibit page its link cites, as a thumbnail that opens the viewer
  await expect(fact.locator(".board-thumb figcaption")).toHaveText(["Exhibit 1, Pg 2"]);
  await fact.locator(".board-thumb .page-text").click();
  await expect(page.locator("dialog.page-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.page-viewer")).toHaveCount(0);

  // Jump to the exhibit; expand it with Enter; its page buttons open the page viewer
  await fact.locator(".board-more-conn").click();
  const exhibit = board.locator(".board-card.type-exhibit");
  await expect(exhibit).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(exhibit).toHaveClass(/is-expanded/);
  await expect(exhibit.locator("dt")).toHaveText(["Description", "Relevance", "File"]);
  // Every page as a thumbnail (the image, or the page's text), the cited page marked; the View and page buttons open the viewer
  await expect(exhibit.locator(".board-thumb figcaption")).toHaveText(["Pg 1", "Pg 2"]);
  await expect(exhibit.locator(".board-thumb img.page-thumb")).toHaveAttribute("src", /^blob:/);
  await expect(exhibit.locator(".board-thumb.is-cited")).toHaveCount(1);
  await expect(exhibit.locator(".board-thumb.is-cited figcaption")).toHaveText("Pg 2");
  await exhibit.getByRole("button", { name: "View Pg 2" }).click();
  await expect(page.locator("dialog.page-viewer")).toBeVisible();
  await expect(page.locator("dialog.page-viewer")).toContainText("Lease page two");
  await expect(page.locator("dialog.page-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.page-viewer")).toHaveCount(0);
  await expect(board).toBeVisible();

  // Collapse all, then Expand all, from the toolbar
  await board.getByRole("button", { name: "Collapse all" }).click();
  await expect(board.locator(".board-card.is-expanded")).toHaveCount(0);
  await board.getByRole("button", { name: "Expand all" }).click();
  await expect(board.locator(".board-card.is-expanded")).toHaveCount(2);

  // Double-click collapses one; "Show in the case" closes the board and highlights the fact in the chronology
  await exhibit.locator(".board-card-head").dblclick();
  await expect(exhibit).not.toHaveClass(/is-expanded/);
  await fact.getByRole("button", { name: "Show in the case" }).click();
  await expect(board).toBeHidden();
  await expect(page.locator("#timelineList .timeline-item.action-highlight")).toContainText("END-OF-FACT");
});

test("big boards: search dims the rest, focus reaches two steps, the minimap pans, views are saved (#172)", async ({ page }) => {
  await openApp(page);
  await setUpCase(page);
  const ids = await page.evaluate(() => {
    const B = CaseBoard;
    const { card: el } = B.addElement(caseData, "c1", "Rent was due on the first");
    const fact = B.addCard(caseData, "event", B.uidOf(caseData.timeline[1], "ev"));
    const lease = B.addCard(caseData, "event", B.uidOf(caseData.timeline[0], "ev"));
    B.connect(caseData, fact.id, el.id, "proves");
    B.connect(caseData, lease.id, fact.id, "supports");
    for (let i = 0; i < 30; i++) B.addNote(caseData, `Open question ${i}`);
    B.autoLayout(caseData, "best");
    saveCaseState();
    return { el: el.id, fact: fact.id, lease: lease.id };
  });
  await page.evaluate(() => openCaseBoard("board"));
  const board = page.locator("#caseBoard");
  const total = await board.locator(".board-card").count();

  // Search: the matches stay bright, everything else dims, Enter pans to a match
  await board.getByRole("searchbox", { name: "Search the board" }).fill("stopped paying");
  await expect(board.locator(".board-search-count")).toHaveText("1 match");
  await expect(board.locator(".board-card.is-match")).toHaveCount(1);
  await expect(board.locator(`.board-card[data-card="${ids.fact}"]`)).toHaveClass(/is-match/);
  await expect(board.locator(".board-stage")).toHaveClass(/is-searching/);
  await board.getByRole("searchbox", { name: "Search the board" }).press("Enter");
  await expect(board.locator(`.board-card[data-card="${ids.fact}"]`)).toBeInViewport();
  await expect(board.locator(".board-minimap .mm-card.is-match")).toHaveCount(1);

  // Focus on the element: one step shows the fact and the claim, two steps adds the lease behind the fact
  await board.getByRole("searchbox", { name: "Search the board" }).fill("");
  await expect(board.locator(".board-card.is-match")).toHaveCount(0);
  await board.locator(`.board-card[data-card="${ids.el}"]`).getByRole("button", { name: "Focus on this card" }).click();
  await expect(board.locator(`.board-card[data-card="${ids.lease}"]`)).toHaveCount(0);
  await expect(board.locator(`.board-card[data-card="${ids.fact}"]`)).toHaveCount(1);
  await board.getByRole("combobox", { name: "How far out from the focus card to show" }).selectOption("2");
  await expect(board.locator(`.board-card[data-card="${ids.lease}"]`)).toHaveCount(1);
  expect(await board.locator(".board-card").count()).toBeLessThan(total);

  // Save it as a view, show everything, then open the view again
  await board.getByRole("combobox", { name: "Saved views" }).selectOption("save");
  await page.locator("#boardViewName").fill("Rent proof");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved the view “Rent proof”.")).toBeVisible();
  await board.getByRole("button", { name: "Show all" }).click();
  await expect(board.locator(".board-card")).toHaveCount(total);
  const viewId = await page.evaluate(() => caseData.board.views[0].id);
  await board.getByRole("combobox", { name: "Saved views" }).selectOption(`open:${viewId}`);
  await expect(board.locator(`.board-card[data-card="${ids.lease}"]`)).toHaveCount(1);
  expect(await board.locator(".board-card").count()).toBeLessThan(total);
  await board.getByRole("button", { name: "Show all" }).click();

  // The minimap: clicking its far corner pans the board there
  const before = await page.evaluate(() => ({ ...caseData.board.view }));
  const map = board.locator(".board-minimap");
  await expect(map.locator(".mm-view")).toHaveCount(1);
  const box = await map.boundingBox();
  await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4);
  const after = await page.evaluate(() => ({ ...caseData.board.view }));
  expect(after.x !== before.x || after.y !== before.y).toBe(true);
  expect(after.zoom).toBe(before.zoom);
});
