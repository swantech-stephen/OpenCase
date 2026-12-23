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
  // The name can be changed, and undone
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
