// The document list: old saved cases, uploads, the Page buttons, categories and custom tags (issues #82, #81, #76)
const { test, expect, openApp, fixture, readFixture, cards } = require("./helpers");

test("a case saved by an older version opens in the tagged-documents shape", async ({ page }) => {
  await openApp(page);
  // Stored as the old app did: { caseData, cloudSyncHash, cloudSyncedAt }, with three separate lists
  await page.evaluate(async legacy => {
    await idbKeyval.set(caseStorageKey, { caseData: legacy, cloudSyncHash: null, cloudSyncedAt: null });
  }, readFixture("legacy-case.json"));
  await openApp(page);

  const state = await page.evaluate(() => ({
    keys: Object.keys(caseData),
    docs: caseData.documents.map(d => `${d.id}:${d.tags.join("/")}:${d.pages.length}:${d.pages.map(p => p.pageLabel).join(",")}`),
    flatPage: caseData.documents[1].pages[0]?.rawText,
    answerReadAt: CaseDocs.answer(caseData)?.readAt,
    discDesc: CaseDocs.discovery(caseData)[0]?.userDescription,
  }));
  expect(state.keys, "old lists removed").not.toEqual(expect.arrayContaining(["exhibits"]));
  expect(state.keys).not.toContain("answer");
  expect(state.keys).not.toContain("discoveryFiles");
  expect(state.docs, "documents migrated with tags and labels").toEqual([
    "Exhibit 1:evidence:2:Exhibit 1, Pg 1,Exhibit 1, Pg 2",
    "Exhibit 2:evidence:1:Exhibit 2, Pg 1",
    "Answer:answer:1:Answer, Pg 1",
    "Discovery 1:discovery:1:Discovery 1, Pg 1",
  ]);
  expect(state.flatPage, "old flat exhibit kept its text").toBe("flat exhibit text about the roof leak");
  expect(state.answerReadAt).toBe("2026-03-01T10:00:00Z");
  expect(state.discDesc).toBe("First interrogatories");

  expect(await cards(page), "four cards shown").toHaveLength(4);
  await expect(page.locator("#documentList .bates-toolbar-bar")).toHaveCount(1);
  const bates = await page.$$eval('#documentList .exhibit-card[data-ref-kind="exhibit"] .page-card .badge-bates', els => els.map(e => e.textContent.trim()));
  expect(bates, "Bates numbers on exhibit pages").toEqual(["PLTF-000001", "PLTF-000002", "PLTF-000003"]);

  // Every exhibit tag written before the move still points at the right page
  const targets = [];
  for (const i of [0, 1, 2, 3]) {
    await page.evaluate(() => document.querySelectorAll(".action-highlight").forEach(e => e.classList.remove("action-highlight")));
    await page.click(`button.exhibit-tag >> nth=${i}`);
    await page.waitForTimeout(700);
    targets.push(await page.$$eval(".action-highlight", els => els.map(e => (e.closest(".exhibit-card") || e).dataset.refKind + ":" + (e.dataset.refPage ?? "card")).join(",")));
  }
  expect(targets, "old exhibit tags still resolve").toEqual(["exhibit:1", "exhibit:card", "answer:0", "discovery:0"]);

  // The browser copy is saved in the new shape
  await page.waitForTimeout(800);
  const stored = await page.evaluate(async () => { const s = await idbKeyval.get(caseStorageKey); return { keys: Object.keys(s.caseData), n: s.caseData.documents?.length }; });
  expect(stored.n, "browser copy re-saved in the new shape").toBe(4);
  expect(stored.keys).not.toContain("exhibits");

  // The page viewer opens a page of each kind
  for (const [sel, title] of [['[data-page-view="exhibit:1:0"]', "Exhibit 2"], ['[data-page-view="answer:0:0"]', "Answer"], ['[data-page-view="discovery:0:0"]', "Discovery 1"]]) {
    await page.click(sel);
    await expect(page.locator("dialog[open]"), `page viewer opens ${title}`).toContainText(title);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
});

test("uploads, Page buttons, categories, custom tags, filters and export", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await expect(page.locator("#documentList")).toContainText("No documents yet");

  // Import an old case file (three lists) with the import button
  await page.setInputFiles("#importJsonInput", fixture("legacy-case.json"));
  await expect.poll(() => cards(page), { message: "imported old case file" }).toHaveLength(4);

  // A two-page PDF and a text file both become evidence, with their text extracted
  await page.setInputFiles("#fileInput", [fixture("medical.pdf"), fixture("notes.txt")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 4, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  const up = await page.evaluate(() => CaseDocs.exhibits(caseData).slice(2).map(d => `${d.id}:${d.tags.join("/")}:${d.pages.length}:${(d.pages[1]?.rawText || d.pages[0]?.rawText || "").slice(0, 40)}`));
  expect(up[0]).toMatch(/^Exhibit 3:evidence:2:Medical record page two/);
  expect(up[1]).toMatch(/^Exhibit 4:evidence:1:Witness notes/);

  // Make answer.pdf the answer with the category chip: its pages join the existing answer
  await page.setInputFiles("#fileInput", fixture("answer.pdf"));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 5, null, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="4"] .doc-tag-standard');
  expect(await page.$$eval("dialog select option", os => os.map(o => o.textContent))).toEqual(["The other side's answer (add its pages to the answer)", "Discovery", "The complaint"]);
  await page.selectOption("dialog select", "answer");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.waitForTimeout(800);
  const ans = await page.evaluate(() => ({ pages: CaseDocs.answer(caseData).pages.map(p => p.pageLabel), n: caseData.documents.length, last: CaseDocs.answer(caseData).pages[1].rawText.slice(0, 30), bates: CaseDocs.answer(caseData).pages[1].batesNumber }));
  expect(ans.pages).toEqual(["Answer, Pg 1", "Answer, Pg 2"]);
  expect(ans.n).toBe(6);
  expect(ans.last).toMatch(/^DEFENDANT ANSWER/);
  expect(ans.bates, "answer pages get no Bates number").toBeUndefined();

  // Move Exhibit 4 (the notes) to discovery, then add pages to it with its Page button
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="3"] .doc-tag-standard');
  await page.selectOption("dialog select", "discovery");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.waitForTimeout(600);
  const chooseVia = async (selector, file) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(selector)]);
    await chooser.setFiles(file);
  };
  await chooseVia('#documentList .exhibit-card[data-ref-kind="discovery"][data-ref-index="1"] button:has-text("Page")', fixture("medical.pdf"));
  await page.waitForFunction(() => CaseDocs.discovery(caseData)[1]?.pages.length === 3, null, { timeout: 20_000 });
  expect(await page.evaluate(() => CaseDocs.discovery(caseData).map(d => `${d.id}:${d.pages.map(p => p.pageLabel).join(",")}`)))
    .toEqual(["Discovery 1:Discovery 1, Pg 1", "Discovery 2:Discovery 2, Pg 1,Discovery 2, Pg 2,Discovery 2, Pg 3"]);
  await chooseVia('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="0"] button:has-text("Page")', fixture("notes.txt"));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0].pages.length === 3, null, { timeout: 20_000 });
  await chooseVia('#documentList .exhibit-card[data-ref-kind="answer"] button:has-text("Page")', fixture("notes.txt"));
  await page.waitForFunction(() => CaseDocs.answer(caseData).pages.length === 3, null, { timeout: 20_000 });

  // Reorder exhibits and delete one; the rest are renumbered
  await page.waitForTimeout(500);
  await page.evaluate(() => moveExhibitGroup(2, -1));
  await page.waitForTimeout(400);
  const order = await page.evaluate(() => CaseDocs.exhibits(caseData).map(d => `${d.id}:${(d.userDescription || d.description || "").slice(0, 14)}`));
  expect(order[1]).toContain("PDF Document");
  expect(order[2]).toContain("Old flat");
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="1"] .btn-danger:has-text("Delete")');
  await page.locator("dialog").getByRole("button", { name: "Delete exhibit", exact: true }).click();
  await expect.poll(() => page.evaluate(() => CaseDocs.exhibits(caseData).map(d => d.id))).toEqual(["Exhibit 1", "Exhibit 2"]);

  // Edit and save a discovery document's notes
  await page.evaluate(() => editItem("discoveryFiles", 0));
  await page.fill("#edit-disc-userDesc", "Edited rogs description");
  await page.click("#documentList .is-editing .btn-primary");
  await expect.poll(() => page.evaluate(() => CaseDocs.discovery(caseData)[0].userDescription)).toBe("Edited rogs description");

  // Custom tags, typed on a card; an existing tag's spelling is reused, a category name is refused
  const card = (kind, index) => `#documentList .exhibit-card[data-ref-kind="${kind}"]${index === undefined ? "" : `[data-ref-index="${index}"]`}`;
  const addTag = async (selector, name) => {
    await page.click(`${selector} .doc-tag-add`);
    await page.fill(`${selector} .doc-tag-input`, name);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
  };
  await addTag(card("exhibit", 0), "Key evidence");
  await addTag(card("answer"), "key EVIDENCE");
  await addTag(card("discovery", 1), "Medical");
  await addTag(card("exhibit", 1), "Discovery");
  await expect(page.locator("body")).toContainText("is a category");
  expect(await page.evaluate(() => caseData.documents.map(d => d.id + "=" + d.tags.join("/")).sort()))
    .toEqual(["Answer=answer/Key evidence", "Discovery 1=discovery", "Discovery 2=discovery/Medical", "Exhibit 1=evidence/Key evidence", "Exhibit 2=evidence"]);

  // Escape cancels an add
  await page.click(`${card("exhibit", 1)} .doc-tag-add`);
  await page.fill("#documentList .doc-tag-input", "Nope");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => caseData.documents.some(d => d.tags.includes("Nope")))).toBe(false);

  // Filter by tag, from the toolbar and from a chip
  const shown = async () => (await cards(page)).map(c => c.split("[")[0]);
  expect(await page.$$eval("#documentToolbar .doc-tag-filter", els => els.map(e => e.textContent))).toEqual(["Key evidence (2)", "Medical (1)"]);
  await page.click("#documentToolbar .doc-tag-filter >> text=Key evidence");
  await expect.poll(shown).toEqual(["exhibit:Exhibit 1", "answer:Answer"]);
  await page.click("#documentToolbar >> text=All (");
  await page.click(`${card("discovery")} .doc-tag-name >> text=Medical`);
  await expect.poll(shown).toEqual(["discovery:Discovery 2"]);
  // Jumping to a document the filter hides clears the filter
  await page.evaluate(() => goToExhibitRef("Answer, Pg 2"));
  await expect.poll(() => page.evaluate(() => documentView.filter)).toBe("all");

  // Sort by tag
  await page.selectOption("#documentToolbar select", "tag");
  await expect.poll(shown).toEqual(["exhibit:Exhibit 1", "answer:Answer", "discovery:Discovery 2", "exhibit:Exhibit 2", "discovery:Discovery 1"]);
  await page.selectOption("#documentToolbar select", "category");

  // × removes a tag
  await page.click(`${card("answer")} .doc-tag-remove`);
  await expect.poll(() => page.evaluate(() => CaseDocs.answer(caseData).tags.join("/"))).toBe("answer");

  // Manage tags: rename Medical to Key evidence (a merge), recolor, delete
  await addTag(card("exhibit", 1), "Temp");
  await page.click("#documentToolbar >> text=Manage tags");
  await page.waitForSelector("dialog .tag-manager");
  expect(await page.$$eval("dialog .tag-manager-row", rs => rs.map(r => r.dataset.original + ":" + r.querySelector(".tag-manager-count").textContent)))
    .toEqual(["Key evidence:1 document", "Medical:1 document", "Temp:1 document"]);
  await page.fill('dialog .tag-manager-row[data-original="Medical"] .tag-manager-name', "key evidence");
  await page.selectOption('dialog .tag-manager-row[data-original="Key evidence"] .tag-manager-color', "red");
  await page.check('dialog .tag-manager-row[data-original="Temp"] .tag-manager-delete input');
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForTimeout(500);
  const afterManager = await page.evaluate(() => ({ tags: caseData.documents.map(d => d.id + "=" + d.tags.join("/")).sort(), defs: caseData.documentTags }));
  expect(afterManager.tags).toEqual(["Answer=answer", "Discovery 1=discovery", "Discovery 2=discovery/Key evidence", "Exhibit 1=evidence/Key evidence", "Exhibit 2=evidence"]);
  expect(afterManager.defs).toEqual([{ name: "Key evidence", color: "red" }]);

  // Search finds tags and the text of an uploaded PDF
  const search = q => page.evaluate(q => CaseSearch.search(caseData, q).groups.filter(g => g.total).map(g => g.id + ":" + g.total), q);
  expect(await search("key evidence")).toEqual(["exhibits:1", "discoveryFiles:1"]);
  expect(await search("invoice 7781")).toContain("discoveryFiles:1");

  // Export: the new shape with tags and tag colors, without the old lists
  const exported = await page.evaluate(() => { const d = exportCaseJSON(true); return JSON.parse(decodeURIComponent(d.slice(d.indexOf(",") + 1))); });
  expect(exported.documents).toHaveLength(5);
  expect(exported.documentTags[0].color).toBe("red");
  expect(exported).not.toHaveProperty("exhibits");
  expect(typeof exported.caseHash).toBe("string");
});
