// Testify (quick notes): write notes with #tags from the toolbar button, attach a photo, filter by tag and day,
// tick a to-do (the edit keeps history), pin, send notes on as a fact and a statement, a note that says when, where and who, import Memos
const { test, expect, openApp } = require("./helpers");

test("Testify: write, tag, attach, filter, edit, pin and send notes on", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#testifyBtn").click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".tf-empty")).toContainText("No notes yet");
  const input = dialog.locator(".tf-input");
  await input.fill("Heat out again, third day #landlord/repairs\n- [ ] call the inspector");
  await input.press("Control+Enter");
  await expect(dialog.locator(".tf-note")).toHaveCount(1);
  const png = Buffer.from((await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 40; c.height = 30;
    const g = c.getContext("2d"); g.fillStyle = "#c63"; g.fillRect(0, 0, 40, 30);
    return c.toDataURL("image/png");
  })).split(",")[1], "base64");
  await dialog.locator(".tf-input").fill("Photo of the thermostat #landlord");
  await dialog.locator(".tf-file-input").setInputFiles([{ name: "thermostat.png", mimeType: "image/png", buffer: png }]);
  await expect(dialog.locator(".tf-pending .tf-file")).toHaveText("Exhibit 1");
  await expect(dialog.locator(".tf-input")).toHaveValue("Photo of the thermostat #landlord");
  await dialog.getByRole("button", { name: "Save note" }).click();
  await expect(dialog.locator(".tf-note")).toHaveCount(2);
  const notes = await page.evaluate(() => caseData.testify);
  expect(notes[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(notes[1].files).toHaveLength(1);
  await expect(dialog.locator(".tf-note").first().locator(".tf-hash.ok")).toBeVisible();

  // Tags: the side list counts them; clicking one filters, and a parent tag includes its sub-tags
  await expect(dialog.locator(".tf-side .tf-tag")).toHaveCount(2);
  await dialog.locator(".tf-side .tf-tag[data-tag='landlord/repairs']").click();
  await expect(dialog.locator(".tf-note")).toHaveCount(1);
  await dialog.locator(".tf-clear").click();
  await dialog.locator(".tf-search").fill("thermostat");
  await expect(dialog.locator(".tf-note")).toHaveCount(1);
  await dialog.locator(".tf-search").fill("");
  await expect(dialog.locator(".tf-note")).toHaveCount(2);

  // Tick the to-do: the note is edited, its earlier text kept
  await dialog.locator(".tf-note[data-id=T1] .tf-todo input").check();
  await expect(dialog.locator(".tf-note[data-id=T1] .tf-edited")).toBeVisible();
  expect(await page.evaluate(() => caseData.testify[0].text)).toContain("- [x] call the inspector");
  expect(await page.evaluate(() => caseData.testify[0].history.length)).toBe(1);

  // Pin T1: it moves to the top
  await dialog.locator(".tf-note[data-id=T1] .tf-act[data-act=pin]").click();
  await expect(dialog.locator(".tf-note").first()).toHaveAttribute("data-id", "T1");

  // Send on
  await dialog.locator(".tf-note[data-id=T2] .tf-act[data-act=fact]").click();
  await expect(dialog.locator(".tf-note[data-id=T2] .tf-act[data-act=fact]")).toBeDisabled();
  const fact = await page.evaluate(() => caseData.timeline.find(t => t.testify === "T2"));
  expect(fact.event).toBe("Photo of the thermostat (Exhibit 1)");
  await dialog.locator(".tf-note[data-id=T2] .tf-act[data-act=statement]").click();
  expect(await page.evaluate(() => JSON.stringify(caseData.testimony || caseData.statements || ""))).toContain("Photo of the thermostat");
  await expect(dialog.locator(".tf-act[data-act=journal]")).toHaveCount(0);   // the journal is this window now

  // Memos import and the agent tool
  const r = await page.evaluate(async () => importTestifyMemos({ memos: [{ name: "memos/1", content: "From Memos #idea", createTime: "2099-01-01T10:00:00Z" }] }));
  expect(r).toEqual({ added: 1, skipped: 0 });
  expect(await page.evaluate(async () => (await importTestifyMemos({ memos: [{ name: "memos/1", content: "From Memos #idea" }] })).added)).toBe(0);
  const found = await page.evaluate(async () => AgentTools.get("search_notes").run({ tag: "landlord" }, {}));
  expect(found.result.count).toBe(2);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.evaluate(() => openTestify());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: process.env.TF_SHOT || "test-results/testify.png" });
});

test("Testify is the journal: a note says when, where and who; old journal entries come over; the log prints", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  // no separate journal in the menus
  expect(await page.evaluate(() => [...document.querySelectorAll("button.menu-item")].filter(b => /journal/i.test(b.querySelector(".menu-item-title")?.textContent || "")).length)).toBe(0);
  expect(await page.evaluate(() => typeof window.openIncidentJournal)).toBe("undefined");

  // a case saved with the old journal: its entries become notes when it is opened
  await page.evaluate(() => {
    caseData.journal = [{ id: "J1", at: "2026-05-02T21:15", recordedAt: "2026-05-03T01:20:00.000Z", text: "He came to the door again", where: "12 Elm St", who: ["Dana Reyes"], exhibits: [], source: "computer", sha256: "a".repeat(64), history: [] }];
    caseData.timeline.push({ date: "2026-05-02", event: "He came to the door again [Journal J1]", journal: "J1", status: "Pending", response: "" });
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.locator("#testifyBtn").click();
  const dialog = page.locator("dialog[open]");
  const moved = dialog.locator(".tf-note[data-id=T1]");
  await expect(moved.locator(".tf-body")).toHaveText("He came to the door again");
  await expect(moved.locator(".tf-meta")).toHaveText("Happened 2026-05-02 21:15 · Where: 12 Elm St · Who was there: Dana Reyes");
  await expect(moved.locator(".tf-id")).toHaveText(["T1", "J1"]);
  await expect(moved.locator(".tf-hash.ok")).toBeVisible();
  await expect(moved.locator(".tf-act[data-act=fact]")).toBeDisabled();   // it was already in the chronology
  const kept = await page.evaluate(() => { const n = caseData.testify[0]; return [caseData.journal, n.moved.sha256.length, n.sha256.length, caseData.timeline.at(-1).testify]; });
  expect(kept).toEqual([undefined, 64, 64, "T1"]);

  // a new note with when, where and who
  await dialog.locator(".tf-input").fill("Forty texts in an hour #harassment");
  await dialog.locator(".tf-more summary").click();
  await dialog.locator(".tf-more [name=at]").fill("2026-05-04T08:30");
  await dialog.locator(".tf-more [name=where]").fill("At work");
  await dialog.locator(".tf-more [name=who]").fill("Sam Poe, Dana Reyes");
  await dialog.locator(".tf-add").click();
  const fresh = dialog.locator(".tf-note[data-id=T2]");
  await expect(fresh.locator(".tf-meta")).toHaveText("Happened 2026-05-04 08:30 · Where: At work · Who was there: Sam Poe, Dana Reyes");
  expect(await page.evaluate(() => { const n = Testify.find(caseData, "T2"); return [n.at, n.where, n.who, n.sha256.length]; })).toEqual(["2026-05-04T08:30", "At work", ["Sam Poe", "Dana Reyes"], 64]);
  if (process.env.TJ_SHOT) await page.screenshot({ path: process.env.TJ_SHOT });

  // edit where; the earlier version is kept
  await fresh.locator(".tf-act[data-act=edit]").click();
  await dialog.locator(".tf-note.editing [name=where]").fill("At the office");
  await dialog.locator(".tf-save-edit").click();
  await expect(dialog.locator(".tf-note[data-id=T2] .tf-meta")).toContainText("Where: At the office");
  await expect(dialog.locator(".tf-note[data-id=T2] .tf-edited")).toBeVisible();
  expect(await page.evaluate(() => Testify.find(caseData, "T2").history[0].before.where)).toBe("At work");

  // search by a person or a place, and by dates
  await dialog.locator(".tf-search").fill("poe");
  await expect(dialog.locator(".tf-note")).toHaveCount(1);
  await dialog.locator(".tf-search").fill("");
  await expect(dialog.locator(".tf-note")).toHaveCount(2);
  await dialog.locator(".tf-to").fill("2026-05-03");
  await expect(dialog.locator(".tf-note")).toHaveCount(1);
  await expect(dialog.locator(".tf-note")).toHaveAttribute("data-id", "T1");
  await dialog.locator(".tf-to").fill("");

  // the fact says where and who
  await dialog.locator(".tf-note[data-id=T2] .tf-act[data-act=fact]").click();
  expect(await page.evaluate(() => caseData.timeline.find(t => t.testify === "T2").event)).toBe("Forty texts in an hour (at At the office; present: Sam Poe, Dana Reyes)");

  // the printable log
  const html = await page.evaluate(() => {
    let out = ""; const real = window.open;
    window.open = () => ({ document: { write: t => { out += t; }, close() {} } });
    printTestifyLog({}); window.open = real; return out;
  });
  expect(html).toContain("<h1>Notes log</h1>");
  expect(html).toContain("<td>T1<br>J1</td><td>2026-05-02 21:15</td>");
  expect(html).toContain("in the journal: " + "a".repeat(64));
  expect(html).toContain("<em>Present:</em> Sam Poe, Dana Reyes");

  // the agent: the journal's questions go to the notes tools
  const got = await page.evaluate(async () => {
    const ctx = { claimEdit: () => "", fail: e => ({ error: e }) };
    const added = await AgentTools.get("add_note").run({ text: "Came by again at night", at: "2026-05-06T23:10", where: "12 Elm St", who: ["Dana Reyes"] }, ctx);
    const bad = await AgentTools.get("add_note").run({ text: "x", exhibits: ["Exhibit 99"] }, ctx);
    const found = await AgentTools.get("search_notes").run({ person: "reyes", from: "2026-05-06" }, {});
    return { id: added.result.id, bad: bad.error, found: found.result.notes.map(n => [n.id, n.where]), tools: ["list_journal", "add_journal_entry", "journal_to_chronology"].map(t => !!AgentTools.get(t)) };
  });
  expect(got).toEqual({ id: "T3", bad: "No Exhibit 99 in the case.", found: [["T3", "12 Elm St"]], tools: [false, false, false] });
});
