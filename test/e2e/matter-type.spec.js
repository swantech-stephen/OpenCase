// Kind of matter (#1071): a records matter hides the court tools and shows the Records menu; the guided start asks
const { test, expect, openApp } = require("./helpers");

test("a farm matter hides the court tools until shown again", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const discovery = page.locator("summary", { hasText: "Discovery & court" });
  const records = page.locator("summary", { hasText: /^Records$/ });
  await expect(discovery).toBeVisible();
  await expect(records).toBeHidden();
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(1);

  await page.evaluate(() => { openMatterType(); });
  const dlg = page.locator("dialog[open]");
  await dlg.getByText("Farm records").click();
  await dlg.getByRole("button", { name: "Save" }).click();

  await expect(page.locator("body")).toHaveAttribute("data-matter", "farm");
  await expect(discovery).toBeHidden();
  await expect(page.locator("summary", { hasText: "Motions & trial" })).toBeHidden();
  await expect(page.locator("#mockTrialBtn")).toBeHidden();
  await expect(records).toBeVisible();
  await expect(page.locator("#matterTypeLabel")).toHaveText("Farm");
  await expect(page.locator("#matterTitle")).toContainText("Farm records");
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(0);
  expect(await page.evaluate(() => buildCaseChatContext())).toContain("Farm records (not a lawsuit)");
  if (process.env.MT_SHOT) {
    await records.click();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.screenshot({ path: process.env.MT_SHOT });
    await records.click();
  }

  // Show the court tools anyway
  await page.locator("#matterTypeLabel").click();
  await dlg.getByText("Show the court tools anyway").click();
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(discovery).toBeVisible();
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(1);
  await page.evaluate(() => setShowCourtTools(false));

  // Undo puts it back to a lawsuit
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "lawsuit");
  await expect(discovery).toBeVisible();
});

test("the guided start asks what the matter is for and skips the court fields for records", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { openGuidedStart(); });
  const dlg = page.locator("dialog[open]");
  await dlg.getByRole("button", { name: "Start" }).click();
  await expect(dlg.getByText("What is this for?")).toBeVisible();
  await expect(dlg.getByText("Which side are you on?")).toBeVisible();
  await dlg.getByText("Business records").click();
  await expect(dlg.getByText("Which side are you on?")).toBeHidden();
  await dlg.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "business");
  await expect(dlg.getByRole("button", { name: "Upload records" })).toBeVisible();
});

test("an empty workspace asks what is being kept, and choosing records changes the words and the steps", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const card = page.locator("#gettingStarted");
  await expect(card.getByText("What are you keeping here?")).toBeVisible();
  const kind = id => card.locator(`.getting-started-kind[data-kind="${id}"]`);
  await expect(card.locator(".getting-started-kind")).toHaveCount(4);
  await expect(kind("lawsuit")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#workspace h2").first()).toHaveText("Case workspace", { useInnerText: true });
  await expect(card.getByText("Build your case in four steps")).toBeVisible();

  await kind("personal").focus();
  await page.keyboard.press("Enter");
  await expect(kind("personal")).toHaveAttribute("aria-pressed", "true");
  await expect(kind("personal")).toBeFocused();
  await expect(kind("lawsuit")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#workspace h2").first()).toHaveText("Records workspace", { useInnerText: true });
  await expect(card.getByText("Keep your records in one place")).toBeVisible();
  await expect(card.getByText("Build your case in four steps")).toBeHidden();
  expect(await page.evaluate(() => caseData.matterType)).toBe("personal");

  // Showing the court tools in a records matter doesn't bring both titles back
  await page.evaluate(() => setShowCourtTools(true));
  await expect(page.locator("#workspace h2").first()).toHaveText("Records workspace", { useInnerText: true });
  await page.evaluate(() => setShowCourtTools(false));

  // Undo takes the choice back, like any other change
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "lawsuit");
  await expect(kind("lawsuit")).toHaveAttribute("aria-pressed", "true");
});

// #1366: the words around a records matter are records words; a lawsuit's are unchanged
test("a records matter's menus, search box, filters and chat chips use records words", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  const seen = () => page.evaluate(() => {
    const shown = sel => [...document.querySelectorAll(sel)].filter(el => el.offsetParent).map(el => el.textContent.trim());
    return { menus: shown("#workspace details.menu > summary"), search: shown(".toolbar-search-text"), filters: shown(".document-filter .side-filter-btn"), bates: shown(".bates-toolbar-bar, .badge-bates").length };
  });
  expect(await seen()).toEqual({ menus: ["New document", "Documents", "Matter", "Records", "File", "Demos"], search: ["Search tools and your records…"], filters: ["All (6)"], bates: 0 });
  // The menus hold no court tools, and the help under Documents doesn't speak of evidence
  await page.locator("#workspace details.menu > summary", { hasText: "Matter" }).click();
  const items = await page.evaluate(() => [...document.querySelectorAll("#workspace details.menu[open] .menu-item-title")].filter(el => el.offsetParent).map(el => el.textContent.trim()));
  expect(items).toContain("Dates I can't make");
  for (const court of ["Damages", "Settlement", "Witness statements", "Check against filings", "Time limits to file"]) expect(items).not.toContain(court);
  await page.keyboard.press("Escape");
  await page.locator("#sidebar-left .panel-help summary").click();
  await expect(page.locator("#sidebar-left .panel-help .panel-hint:visible")).toHaveText(/search every word of it later/);
  // The chat's chips are the records ones
  await page.evaluate(() => { window.aiAvailable = true; openChatWidget(); setChatMode("agent"); });
  const chips = () => page.evaluate(() => [...document.querySelectorAll("#agentSkillChips .chat-chip")].filter(el => el.offsetParent).map(el => el.textContent.trim()));
  await expect.poll(chips).toContain("Records overview");
  expect(await chips()).not.toContain("Match evidence to their RFPs");
  // The name can be changed, and undone. History keeps one step per save, so the sample's own save comes first;
  // a rename before it would share its step, and Undo would take both back.
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", /loading the sample/);
  await page.evaluate(() => { setMatterName("Green Acres"); });
  await expect(page.locator("#matterTitle")).toContainText("Green Acres");
  await expect(page).toHaveTitle("Green Acres – SuperSuit");
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", /naming this matter/);
  await page.locator("#undoBtn").click();
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");

  // A lawsuit reads as it always has
  await page.evaluate(() => { loadSampleMatter("piper"); });
  await page.locator("dialog[open]").getByRole("button", { name: "Load sample" }).click();
  await expect(page.locator("#matterTitle")).toContainText("Piper");
  const suit = await seen();
  expect(suit.menus).toEqual(["New document", "Evidence", "Case", "Discovery & court", "Motions & trial", "File", "Demos"]);
  expect(suit.search).toEqual(["Search tools and your case…"]);
  expect(suit.filters).toEqual(["All (6)", "Evidence (6)", "Answer (0)", "Discovery (0)", "Complaint (0)"]);
  expect(suit.bates).toBeGreaterThan(0);
  expect(await chips()).toContain("Match evidence to their RFPs");
  expect(await chips()).not.toContain("Records overview");
});

test("a records matter shows documents and its own next steps; switching to a lawsuit brings the exhibit labels back", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); });
  await page.setInputFiles("#fileInput", { name: "feed-receipt.txt", mimeType: "text/plain", buffer: Buffer.from("Feed & Seed Co. Receipt. Total $58.20. Paid by card.") });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1);
  const badge = page.locator("#documentList .exhibit-badge").first();
  await expect(badge).toHaveText("Exhibit 1");

  await page.evaluate(() => { setMatterType("farm"); });
  await expect(badge).toHaveText("Document 1");
  await expect(page.locator("#documentList .doc-tag-standard").first()).toContainText("Paper");
  await expect(page.locator("#documentList .page-card-head strong").first()).toContainText("Document 1, Pg 1");
  const steps = page.locator("#nextStepsList");
  await expect(steps).toContainText("Keeping your records.");
  await expect(steps).toContainText("Add the dates that come around");
  await expect(steps).not.toContainText("case details");
  await expect(steps).not.toContainText("served with a lawsuit");
  await expect(steps).toContainText("not legal, tax or financial advice");
  // Nothing stored changed
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].id)).toBe("Exhibit 1");
  // A step's button opens its window
  await steps.getByRole("button", { name: "Dates and renewals" }).first().click();
  await expect(page.locator("dialog[open]")).toContainText("renewals");
  await page.locator("dialog[open]").getByRole("button", { name: /Close|Done/ }).first().click();

  await page.evaluate(() => { setMatterType("lawsuit"); });
  await expect(badge).toHaveText("Exhibit 1");
  await expect(page.locator("#documentList .doc-tag-standard").first()).toContainText("Evidence");
  await expect(steps).toContainText("Fill in the case details");
});

test("a records matter's windows say document and your records; a lawsuit's, and the court tools, keep exhibit (#1380)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  const money = async () => {
    await page.evaluate(() => { openPayments(); });
    const dlg = page.locator("dialog[open]").last();
    await expect(dlg).toContainText(/Find in (documents|exhibits)/);
    const text = await dlg.innerText();
    const options = await dlg.locator("option").allTextContents();
    await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
    return { text, options: options.join(" | ") };
  };
  const farm = await money();
  expect(farm.text).toContain("Find in documents");
  expect(farm.text).not.toMatch(/exhibit/i);
  expect(farm.options).toContain("Document 1");
  expect(farm.options).not.toMatch(/exhibit/i);
  // Nothing stored changed: the document is still Exhibit 1 in the matter
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].id)).toBe("Exhibit 1");

  await page.evaluate(() => { openCaseHistory(); });
  await expect(page.locator("dialog[open]").last()).toContainText("Earlier versions of these records in this browser.");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // The agent's reply reads the same way (#1379); what the person typed, and what is stored, don't change
  await page.evaluate(() => {
    caseData.chatMessages = [{ role: "user", text: "what is in exhibit 1?", timestamp: "2026-12-01T10:00:00Z" },
      { role: "assistant", text: "**Exhibit 1** is the feed receipt. See #[Exhibit 1, Pg 1]; an exhibit like it is Exhibit 2.", timestamp: "2026-12-01T10:00:05Z" }];
    openChatWidget(); renderCaseChat();
  });
  await expect(page.locator(".chat-msg-assistant .chat-msg-content").last()).toHaveText("Document 1 is the feed receipt. See #[Document 1, Pg 1]; a document like it is Document 2.");
  await expect(page.locator(".chat-msg-user .chat-msg-content").last()).toHaveText("what is in exhibit 1?");
  expect(await page.evaluate(() => caseData.chatMessages[1].text)).toContain("#[Exhibit 1, Pg 1]");
  expect(await page.evaluate(() => MatterType.contextLine(caseData))).toContain("when they say Document 3 they mean Exhibit 3");

  // With the court tools showing, a lawsuit's words come back
  await page.evaluate(() => setShowCourtTools(true));
  expect((await money()).text).toContain("Find in exhibits");
  await page.evaluate(() => setShowCourtTools(false));
  expect((await money()).text).toContain("Find in documents");

  // And a lawsuit reads as it always has
  await page.evaluate(() => { loadSampleMatter("piper"); });
  await page.locator("dialog[open]").getByRole("button", { name: "Load sample" }).click();
  await expect(page.locator("#matterTitle")).toContainText("Piper");
  const suit = await money();
  expect(suit.text).toContain("Find in exhibits");
  expect(suit.options).toContain("Exhibit 1");
});

test("what a records matter exports says Document, with the court tools or in a lawsuit it says Exhibit (#1395)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  // The tax-time packet's zip, read back: every file's text
  const packet = () => page.evaluate(async () => {
    const real = URL.createObjectURL;
    let blob = null;
    URL.createObjectURL = b => { blob = b; return real.call(URL, b); };
    const names = downloadTaxPacket(taxPacketDefaultYear());
    URL.createObjectURL = real;
    if (!blob) return { names, text: "" };
    const files = fflate.unzipSync(new Uint8Array(await blob.arrayBuffer()));
    return { names: Object.keys(files), text: Object.values(files).map(u => new TextDecoder().decode(u)).join("\n") };
  });
  const farm = await packet();
  expect(farm.names.length).toBeGreaterThan(1);
  expect(farm.text).toContain("Document 3, Pg 1");
  expect(farm.text).not.toMatch(/Exhibit \d/);
  // Copied pages read the same way; other words are left alone
  expect(await page.evaluate(() => exportDocText("Paid per Exhibit 3, Pg 1. The exhibit hall was closed."))).toBe("Paid per Document 3, Pg 1. The exhibit hall was closed.");
  expect(await page.evaluate(() => exportDocText(YearReview.text(YearReview.build(caseData, { year: taxPacketDefaultYear() }))))).toMatch(/\(Document \d, Pg 1\)/);

  // With the court tools showing, and in a lawsuit, the label stays Exhibit
  await page.evaluate(() => setShowCourtTools(true));
  expect((await packet()).text).toContain("Exhibit 3, Pg 1");
  await page.evaluate(() => setShowCourtTools(false));
  await page.evaluate(() => { loadSampleMatter("piper"); });
  await page.locator("dialog[open]").getByRole("button", { name: "Load sample" }).click();
  await expect(page.locator("#matterTitle")).toContainText("Piper");
  expect(await page.evaluate(() => exportDocText("See Exhibit 3, Pg 1"))).toBe("See Exhibit 3, Pg 1");
});

test("general windows on a records matter leave the lawsuit parts out (#1380)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  const closeTop = () => page.evaluate(() => document.querySelector("dialog[open]")?.close());

  // Night shift offers the two jobs that work on documents, not discovery, filings or the case board
  await page.evaluate(() => { openNightShift(); });
  let dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".ns-job strong")).toHaveText(["Page digests", "Index for search by meaning"]);
  await closeTop();

  // People has no witness list to make
  await page.evaluate(() => { openPeople(); });
  dlg = page.locator("dialog[open]").last();
  await expect(dlg.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Make witness list" })).toHaveCount(0);
  await dlg.getByRole("button", { name: "Close" }).click();

  // The interview goes over the records, not their answer or their discovery
  await page.evaluate(() => { openCaseInterview(); });
  dlg = page.locator("dialog[open]").last();
  const focuses = await dlg.locator("[data-focus] option").allTextContents();
  expect(focuses.some(t => /discovery|complaint/i.test(t))).toBe(false);
  expect(focuses).toContain("Money and harm");
  await closeTop();

  // Deadlines says nothing about counting under court rules; the channel has no claims to show
  await page.evaluate(() => { openDeadlines(); });
  dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("p.muted", { hasText: "Counted under" })).toBeHidden();
  await closeTop();
  await page.evaluate(() => { openCaseChannel(); });
  dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator('[data-seg="notes"]')).toHaveCount(1);
  await expect(dlg.locator('[data-seg="claims"], [data-seg="proof"]')).toHaveCount(0);
  await expect(dlg).toContainText("Private room: no pictures or private documents");
  await expect(dlg).not.toContainText("Plaintiff");
  await closeTop();
  // Find contradictions (their answers against the evidence) is out of the menus until the court tools are shown;
  // Dates I can't make stays, in plain words
  await page.evaluate(() => { openUnavailableDates(); });
  await expect(page.locator("dialog[open]").last()).toContainText("SuperSuit warns you when a date or deadline lands on one.");
  await closeTop();
  for (const fn of ["openContradictions()"]) expect(await page.locator(`button.menu-item[onclick="${fn}"]`).evaluate(el => getComputedStyle(el).display)).toBe("none");

  // A lawsuit has all of it
  await page.evaluate(() => { loadSampleMatter("piper"); });
  await page.locator("dialog[open]").getByRole("button", { name: "Load sample" }).click();
  await expect(page.locator("#matterTitle")).toContainText("Piper");
  await page.evaluate(() => { openNightShift(); });
  await expect(page.locator("dialog[open]").last().locator(".ns-job")).toHaveCount(8);
  await closeTop();
  await page.evaluate(() => { openPeople(); });
  await expect(page.locator("dialog[open]").last().getByRole("button", { name: "Make witness list" })).toBeVisible();
});
