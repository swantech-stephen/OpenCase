// Testify (quick notes): write notes with #tags from the toolbar button, attach a photo, filter by tag and day,
// tick a to-do (the edit keeps history), pin, send notes on as a fact, a statement and a journal entry, import Memos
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
  await dialog.locator(".tf-note[data-id=T2] .tf-act[data-act=journal]").click();
  expect(await page.evaluate(() => caseData.journal[0].exhibits.length)).toBe(1);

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
