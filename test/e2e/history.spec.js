// Undo and History (issue #94)
const { test, expect, openApp, readFixture, fakeModel, sse } = require("./helpers");

const settle = page => page.waitForTimeout(900); // the browser copy (and History) is saved shortly after a change

test("Undo, Ctrl+Z and History restore earlier versions, and survive a reload", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);
  await settle(page);
  await expect(page.locator("#undoBtn")).toBeDisabled();

  // Delete Exhibit 2, then undo it with the button
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="1"] .btn-danger:has-text("Delete")');
  await page.locator("dialog").getByRole("button", { name: "Delete exhibit", exact: true }).click();
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).map(d => d.id))).toEqual(["Exhibit 1"]);
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", "Undo deleting Exhibit 2 (Ctrl+Z)");
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).map(d => d.id))).toEqual(["Exhibit 1", "Exhibit 2"]);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].pages[0].rawText)).toBe("flat exhibit text about the roof leak");

  // Delete a chronology event, undo with Ctrl+Z
  await page.click('#timelineList .timeline-item[data-timeline-index="0"] button[title="Delete"]');
  await page.locator("dialog").getByRole("button", { name: "Delete event", exact: true }).click();
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(0);
  await page.locator("body").press("Control+z");
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);

  // History lists the versions after a reload, and restores one
  await openApp(page);
  await page.evaluate(() => { openCaseHistory(); });
  const rows = page.locator("dialog[open] .case-history-row");
  await expect(rows.first()).toContainText("before an undo");
  await expect(page.locator("dialog[open]")).toContainText("before deleting chronology event 1");
  await expect(page.locator("dialog[open]")).toContainText("before deleting Exhibit 2");
  await page.locator("dialog[open] .case-history-row", { hasText: "before deleting chronology event 1" }).getByRole("button", { name: "Restore" }).click();
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);
});

test("an agent run is one step, with Undo the agent's changes in the chat", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);
  await settle(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = n => n === 0
    ? sse.toolCalls([["tag_document", { exhibitId: "Exhibit 1", tag: "Damages" }], ["add_timeline_event", { date: "May 1, 2026", event: "Invoice paid", exhibits: [] }]])
    : sse.text("Tagged and added the event.");
  await page.fill("#chatInput", "Tag exhibit 1 and add the payment.");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  expect(await page.evaluate(() => [CaseDocs.customTags(CaseDocs.exhibits(caseData)[0]), caseData.timeline.length])).toEqual([["Damages"], 2]);

  await page.getByRole("button", { name: "Undo the agent's changes" }).click();
  await settle(page);
  expect(await page.evaluate(() => [CaseDocs.customTags(CaseDocs.exhibits(caseData)[0]), caseData.timeline.length])).toEqual([[], 1]);
  // The chat thread stays, steps included
  await expect(page.locator("#chatMessages .chat-step").first()).toContainText("Tagged Exhibit 1");
});

test("page images of a deleted exhibit stay stored while History needs them", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 300; c.height = 400;
    const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 300, 400);
    window.__img = c.toDataURL("image/png");
    CaseDocs.add(caseData, { id: "x", pages: [{ rawText: "photo page", imageBase64: __img }] }, "exhibit");
    CaseDocs.reindex(caseData); renderAll();
  });
  await settle(page);
  const imageKeys = () => page.evaluate(async () => (await idbKeyval.keys()).filter(k => String(k).startsWith(`${caseStorageKey}:opencase-image:`)).length);
  expect(await imageKeys()).toBe(1);

  await page.evaluate(() => removeItem("exhibits", 0));
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(0);
  expect(await imageKeys(), "kept for History").toBe(1);

  await openApp(page); // History and the image come back from this browser's storage
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0]?.pages[0].imageBase64.length)).toBeGreaterThan(2048);
});

test("each version is stored on its own, History saved the old way moves over, and a large case keeps saving", async ({ page }) => {
  test.setTimeout(240_000);
  await openApp(page);
  // History as it used to be saved: every version, records and all, in one list
  await page.evaluate(async legacy => {
    const older = JSON.parse(JSON.stringify(legacy));
    older.caseInfo = { ...(older.caseInfo || {}), caseTitle: "The older version" };
    await idbKeyval.set(caseStorageKey, { caseData: legacy });
    await idbKeyval.set(caseHistoryKey(), [{ at: 1700000000000, lastChangeAt: 1700000000000, label: "renaming the case", kind: "change", hash: "abcdef1234567890", record: older }]);
  }, readFixture("legacy-case.json"));
  await openApp(page);
  await settle(page);
  const stored = () => page.evaluate(async () => {
    const index = await idbKeyval.get(caseHistoryKey());
    const keys = (await idbKeyval.keys()).filter(k => String(k).startsWith(`${caseHistoryKey()}:`));
    return { v: index && index.v, entries: (index && index.entries) || index, keys: keys.length, inMemory: caseHistory.entries.filter(e => e.record).length };
  });
  let s = await stored();
  expect(s.v).toBe(2);
  expect(s.entries.map(e => [e.label, e.key, "record" in e])).toEqual([["renaming the case", "1700000000000-abcdef12", false]]);
  expect(s.keys).toBe(1);
  expect(s.inMemory).toBe(0);
  // It still restores
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", "Undo renaming the case (Ctrl+Z)");
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => caseData.caseInfo.caseTitle)).toBe("The older version");

  // A large case (about 10 MB of page text): 16 changes. In one list that passed what the browser stores in one
  // piece and the save failed; now each save writes one version, and old ones go once they pass the size kept.
  const r = await page.evaluate(async () => {
    const text = Array.from({ length: 900 }, (_, k) => `On ${1 + k % 28} March 2025 the invoice for $${k * 11}.00 was sent to the contractor about the repair.`).join(" ");
    caseData.documents = Array.from({ length: 150 }, (_, e) => ({ id: `Exhibit ${e + 1}`, userDescription: `Letter ${e + 1}`, tags: ["Evidence"], pages: [{ rawText: `Exhibit ${e + 1}. ${text}` }] }));
    caseData.timeline = Array.from({ length: 30 }, (_, i) => ({ date: "2026-01-01", event: `Fact ${i + 1}`, status: "Pending", response: "", servedBy: "PLAINTIFF" }));
    normalizeCaseData();
    await writeCaseToBrowser();
    const errors = [];
    const times = [];
    for (let i = 0; i < 16; i++) {
      checkpointCase(`edit ${i + 1}`);
      caseData.timeline[i].event += " (changed)";
      const t = performance.now();
      try { await writeCaseToBrowser(); } catch (err) { errors.push(String(err && err.message || err)); }
      times.push(Math.round(performance.now() - t));
    }
    const index = await idbKeyval.get(caseHistoryKey());
    const keys = (await idbKeyval.keys()).filter(k => String(k).startsWith(`${caseHistoryKey()}:`));
    return { size: JSON.stringify(caseData).length, errors, slowest: Math.max(...times), entries: index.entries.length, keys: keys.length,
      total: index.entries.reduce((n, e) => n + e.bytes, 0), newest: index.entries[index.entries.length - 1].label, inMemory: caseHistory.entries.filter(e => e.record).length };
  });
  expect(r.size).toBeGreaterThan(9_000_000);
  expect(r.errors).toEqual([]);
  expect(r.keys).toBe(r.entries);
  expect(r.entries).toBeGreaterThanOrEqual(3);
  expect(r.total).toBeLessThanOrEqual(200e6);
  expect(r.newest).toBe("edit 16");
  expect(r.inMemory).toBe(0);
  expect(r.slowest).toBeLessThan(8000);

  // Undo takes the last change back, from this browser's storage after a reload
  await openApp(page);
  await settle(page);
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => [caseData.timeline[15].event, caseData.timeline[14].event])).toEqual(["Fact 16", "Fact 15 (changed)"]);

  // Clearing the case from this browser takes its versions with it
  expect(await page.evaluate(async () => { const key = caseHistoryKey(); await clearLocalCaseState(); return (await idbKeyval.keys()).filter(k => String(k).startsWith(key)).length; })).toBe(0);
});
