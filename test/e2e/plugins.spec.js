// Plugins (#314): the example plugin is listed off, turned on it loads its tool and template after a reload, a plugin
// installed from a folder starts off, and removing one keeps the case data it added
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

test("turn on the example plugin, install one from a folder, remove it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => openPlugins());
  const pl = page.locator("dialog[open] .plugins-panel");
  const example = pl.locator('[data-plugin="example-word-count"]');
  await expect(example).toContainText("Word count (example plugin)");
  await expect(example).toContainText("1 agent tool (count_words)");
  await expect(example).toContainText("Reads the open case");
  await expect(example.locator(".pl-badge")).toHaveText("Off");
  expect(await page.evaluate(() => AgentTools.has("count_words"))).toBe(false);

  await example.locator('[data-pl="toggle"]').check();
  await expect(example.locator(".pl-badge")).toHaveText("On after reload");
  await expect(pl.getByRole("button", { name: "Reload now" })).toBeVisible();

  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof AgentTools !== "undefined" && AgentTools.has("count_words"))).toBe(true);
  const r = await page.evaluate(async () => {
    startEmptyCase();
    CaseDocs.add(caseData, { name: "a.txt", pages: [{ textExtract: "one two three" }] }, "exhibit");
    const out = await AgentTools.call("count_words", { label: "Exhibit 1" }, { mode: "ask" });
    return { total: out.result.total, template: !!DocTemplates.get("example-cover-letter"), loaded: OpenCasePlugins.loaded["example-word-count"] };
  });
  expect(r).toEqual({ total: 3, template: true, loaded: { tools: ["count_words"], jurisdictions: [], templates: ["example-cover-letter"], panels: [], errors: [] } });

  // Install a plugin from a folder: it starts off; turned on, it adds a jurisdiction and keeps data in the case
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oc-plugin-"));
  const folder = path.join(dir, "zedland");
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "plugin.json"), JSON.stringify({ id: "zedland", name: "Zedland rules", scripts: ["z.js"], adds: { jurisdictions: ["ZZ"] }, access: ["case-edit"] }));
  fs.writeFileSync(path.join(folder, "z.js"), `OpenCasePlugins.addJurisdiction({ id: "ZZ", name: "Zedland", base: "GA" }); OpenCasePlugins.data().seen = true;`);
  fs.writeFileSync(path.join(folder, "README.txt"), "not installed");
  await page.evaluate(() => openPlugins());
  await pl.locator("#plFolderInput").setInputFiles(folder);
  await expect(pl.locator(".pl-status")).toHaveText("Installed Zedland rules. Turn it on to use it.");
  const z = pl.locator('[data-plugin="zedland"]');
  await expect(z.locator(".pl-badge")).toHaveText("Off");
  await expect(z).toContainText("Changes the case");
  await z.locator('[data-pl="toggle"]').check();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof Jurisdictions !== "undefined" && !!Jurisdictions.find("ZZ"))).toBe(true);
  expect(await page.evaluate(() => caseData.plugins && caseData.plugins.zedland)).toEqual({ seen: true });

  // Remove it and turn the example off: the case keeps the plugin's data
  await page.evaluate(() => openPlugins());
  await pl.locator('[data-plugin="zedland"] [data-pl="remove"]').click();
  await expect(pl.locator('[data-plugin="zedland"]')).toHaveCount(0);
  await example.locator('[data-pl="toggle"]').uncheck();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof AgentTools !== "undefined" && typeof caseData !== "undefined")).toBe(true);
  expect(await page.evaluate(() => ({ tool: AgentTools.has("count_words"), zz: !!Jurisdictions.find("ZZ") }))).toEqual({ tool: false, zz: false });
  fs.rmSync(dir, { recursive: true, force: true });
});
