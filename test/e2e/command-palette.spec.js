// Ctrl+K (issue #171): run menu commands and tools by name, and search everything in the case from one box
const { test, expect, openApp } = require("./helpers");

test("Ctrl+K runs commands by name and finds people, damages and board notes in the case", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.people = [{ id: "p1", name: "Mortimer Beane", role: "Witness", organization: "", aliases: ["the bean seller"], notes: "", contact: "", proposed: false }];
    Damages.addLine(caseData, { category: "Out-of-pocket", description: "Replacement goose feed", amount: "40", date: "2026-03-02", cite: "" });
    window.__noteCard = CaseBoard.addNote(caseData, "Ask Beane about the receipt").card.id;
    caseData.documentRequests = [{ text: "All feed invoices", response: "", status: "pending", servedBy: "PLAINTIFF", number: 7 }];
    renderAll();
  });

  // A tab command
  await page.keyboard.press("Control+k");
  const input = page.locator("#commandPalette input");
  await expect(input).toBeFocused();
  await input.fill("go to disc");
  await expect(page.locator("#commandPalette .command-palette-item.is-selected")).toContainText("Go to Discovery");
  await page.keyboard.press("Enter");
  await expect(page.locator("#commandPalette")).toBeHidden();
  expect(await page.evaluate(() => currentWorkspaceTab())).toBe("discovery");

  // A menu command (Case → Damages runs the same dialog)
  await page.keyboard.press("Control+k");
  await input.fill("damages");
  await page.keyboard.press("Enter");
  await expect(page.locator(".app-dialog input[value='Replacement goose feed']")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Searching the case: people, damages and board notes are found; a request keeps its served number
  await page.keyboard.press("Control+k");
  await input.fill("bean");
  const items = page.locator("#commandPalette .command-palette-item.is-result");
  await expect(items.filter({ hasText: "Mortimer Beane" }).first()).toBeVisible();
  await expect(items.filter({ hasText: "Ask Beane about the receipt" })).toHaveCount(1);
  await input.fill("feed");
  await expect(items.filter({ hasText: "Request No. 7" })).toHaveCount(1);
  await expect(items.filter({ hasText: "Replacement goose feed" })).toHaveCount(1);

  // Picking the board note opens the case board on it
  await input.fill("receipt");
  await items.filter({ hasText: "Ask Beane" }).click();
  const noteCard = await page.evaluate(() => window.__noteCard);
  await expect(page.locator(`.board-card.is-flash`)).toHaveCount(1);
  expect(await page.locator(".board-card.is-flash").getAttribute("data-card")).toBe(noteCard);
});
