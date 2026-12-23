// The Claude Code link (#612): the plugin's MCP script calls SuperSuit's tools through the server, the open tab runs
// them with SuperSuit's own functions. Read-only until the person allows changes; a change is a History entry.
const { spawn } = require("child_process");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

// The real MCP script, spoken to over stdio like Claude Code does
function mcp(env) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "..", "claude-code-plugin", "supersuit-mcp.js")], { env: { ...process.env, ...env, HOME: "/nonexistent" } });
  let buf = "", seq = 0;
  const waiting = new Map();
  child.stdout.on("data", d => {
    buf += d;
    let at;
    while ((at = buf.indexOf("\n")) >= 0) {
      const msg = JSON.parse(buf.slice(0, at)); buf = buf.slice(at + 1);
      if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    }
  });
  const ask = (method, params) => new Promise(resolve => { const id = ++seq; waiting.set(id, resolve); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  return { ask, close: () => child.kill() };
}

test("Claude Code reads the open case through the plugin, and changes it only when allowed", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Avery Stone", defendant: "Harbor Storage LLC" };
    caseData.exhibits = [{ id: "Exhibit 1", userDescription: "Lease", pages: [{ rawText: "STORAGE LEASE. Unit 14." }, { rawText: "Tenant must be given 30 days written notice before any sale." }] }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  const token = await page.evaluate(async () => (await (await fetch("/api/bridge/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json()).token);
  expect(token).toBeTruthy();
  // the settings under the project's earlier name still work
  const client = mcp({ OPENCASE_URL: test.info().project.use.baseURL, OPENCASE_TOKEN: token });
  try {
    expect((await client.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "1" } })).result.serverInfo.name).toBe("supersuit");
    // Link off: only the status tool, and it says how to connect
    let list = (await client.ask("tools/list")).result.tools.map(t => t.name);
    expect(list).toEqual(["supersuit_status"]);
    expect((await client.ask("tools/call", { name: "supersuit_status", arguments: {} })).result.content[0].text).toMatch(/no tab is connected/);

    // The person turns the link on in the Claude Code dialog (Settings menu); the app bar then shows it's on
    await page.locator("#settingsMenu > summary").click();
    await page.locator("#claudeCodeButton").click();
    await page.locator("#claudeCodeOn").check();
    await expect(page.locator("#claudeCodeButton")).toHaveText("Claude Code: on");
    await expect(page.locator("#claudeCodeStatus")).toBeVisible();
    await expect(page.locator("#claudeCodeBox .cc-state")).toContainText("can read the case");
    list = (await client.ask("tools/list")).result.tools.map(t => t.name);
    expect(list).toContain("get_case_overview");
    expect(list).not.toContain("add_timeline_event");
    const overview = await client.ask("tools/call", { name: "get_case_overview", arguments: {} });
    expect(overview.result.content[0].text).toContain("Harbor Storage LLC");
    // Documents as resources (#618): the list, one page, and the whole document
    const resources = (await client.ask("resources/list")).result.resources;
    const lease = resources.find(r => r.name === "Exhibit 1");
    expect(lease.uri).toBe("supersuit://document/Exhibit%201");
    expect(lease.description).toContain("2 pages");
    const pg2 = (await client.ask("resources/read", { uri: "supersuit://document/Exhibit%201/page/2" })).result.contents[0];
    expect(pg2.text).toContain("Exhibit 1, Pg 2");
    expect(pg2.text).toContain("30 days written notice");
    expect(pg2.text).not.toContain("Unit 14");
    const whole = (await client.ask("resources/read", { uri: lease.uri })).result.contents[0].text;
    expect(whole).toContain("Unit 14");
    expect(whole).toContain("30 days written notice");
    expect((await client.ask("resources/read", { uri: "supersuit://document/Exhibit%209" })).error.message).toMatch(/no document called Exhibit 9/);
    expect((await client.ask("resources/templates/list")).result.resourceTemplates[0].uriTemplate).toContain("{page}");

    const refused = await client.ask("tools/call", { name: "add_timeline_event", arguments: { date: "Mar 3, 2026", event: "The unit was emptied." } });
    expect(refused.result.isError).toBe(true);

    // Changes allowed: the edit goes through the tab and into History
    await page.locator("#claudeCodeEdits").check();
    await expect.poll(async () => (await client.ask("tools/list")).result.tools.map(t => t.name)).toContain("add_timeline_event");
    const added = await client.ask("tools/call", { name: "add_timeline_event", arguments: { date: "Mar 3, 2026", event: "The unit was emptied without notice." } });
    expect(added.result.isError).toBeFalsy();
    await expect.poll(() => page.evaluate(() => caseData.timeline.some(e => /emptied without notice/.test(e.event)))).toBe(true);
    await expect(page.locator("#claudeCodeBox .cc-call", { hasText: "add_timeline_event" })).toHaveClass(/is-done/);
    const history = await page.evaluate(() => (caseHistory && caseHistory.entries || []).map(e => e.label).join(" | "));
    expect(history).toMatch(/Claude Code: add timeline event/);
    if (process.env.SHOT) await page.locator(".app-dialog").screenshot({ path: process.env.SHOT });

    // Off again: Claude Code is told how to reconnect
    await page.locator("#claudeCodeOn").uncheck();
    const off = await client.ask("tools/call", { name: "get_case_overview", arguments: {} });
    expect(off.result.isError).toBe(true);
    expect(off.result.content[0].text).toMatch(/isn't connected/);
  } finally {
    client.close();
  }
});

test("a wrong link token is refused", async ({ page }) => {
  await openApp(page);
  const client = mcp({ SUPERSUIT_URL: test.info().project.use.baseURL, SUPERSUIT_TOKEN: "not-a-token" });
  try {
    const r = await client.ask("tools/call", { name: "supersuit_status", arguments: {} });
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/not valid/);
  } finally { client.close(); }
});

test("another host gets a short list and reaches the rest with find_tools and call_tool; a call that changes nothing leaves no History entry (#1326)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Avery Stone", defendant: "Harbor Storage LLC" };
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  const token = await page.evaluate(async () => (await (await fetch("/api/bridge/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json()).token);
  const client = mcp({ SUPERSUIT_URL: test.info().project.use.baseURL, SUPERSUIT_TOKEN: token });
  try {
    const hello = await client.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "another-host", version: "1" } });
    expect(hello.result.instructions).toContain("find_tools");
    await page.evaluate(() => { setClaudeCodeEdits(true); setClaudeCodeLink(true); });
    await expect.poll(async () => (await client.ask("tools/list")).result.tools.length).toBeGreaterThan(3);
    const list = (await client.ask("tools/list")).result.tools;
    const names = list.map(t => t.name);
    expect(names.length).toBeLessThan(20);
    expect(names).toEqual(expect.arrayContaining(["supersuit_status", "get_case_overview", "read_pages", "find_tools", "call_tool"]));
    expect(names).not.toContain("add_timeline_event");
    expect(JSON.stringify(list).length).toBeLessThan(12000);

    // Finding a tool by what it does, then running it
    const found = JSON.parse((await client.ask("tools/call", { name: "find_tools", arguments: { query: "add a fact to the chronology" } })).result.content[0].text);
    const add = found.find(t => t.name === "add_timeline_event");
    expect(add.changes_the_case).toBe(true);
    expect(Object.keys(add.arguments)).toEqual(expect.arrayContaining(["date", "event"]));
    const added = await client.ask("tools/call", { name: "call_tool", arguments: { name: "add_timeline_event", arguments: { date: "Mar 3, 2026", event: "The unit was emptied without notice." } } });
    expect(added.result.isError).toBeFalsy();
    await expect.poll(() => page.evaluate(() => caseData.timeline.some(e => /emptied without notice/.test(e.event)))).toBe(true);
    expect((await client.ask("tools/call", { name: "find_tools", arguments: { query: "zzzz qqqq" } })).result.isError).toBe(true);
    expect((await client.ask("tools/call", { name: "call_tool", arguments: {} })).result.content[0].text).toMatch(/Give the tool's name/);
    expect((await client.ask("tools/call", { name: "call_tool", arguments: { name: "no_such_tool" } })).result.content[0].text).toMatch(/no tool called no_such_tool/);

    // A tool that only looks makes an empty holder in the case: that is no change, so no History entry and nothing left
    const entries = () => page.evaluate(() => (caseHistory && caseHistory.entries || []).length);
    const before = await entries();
    const looked = await client.ask("tools/call", { name: "call_tool", arguments: { name: "jury_view", arguments: {} } });
    expect(looked.result.isError).toBeFalsy();
    const failed = await client.ask("tools/call", { name: "call_tool", arguments: { name: "mark_spoliation_item", arguments: {} } });
    expect(failed.result.isError).toBe(true);
    // ...and a left-out argument is named, not shown as "undefined"
    expect(failed.result.content[0].text).toContain("No item (not given).");
    expect(failed.result.content[0].text).toMatch(/An argument was left out\. This tool takes: /);
    expect(failed.result.content[0].text).not.toContain("undefined");
    const builtin = await client.ask("tools/call", { name: "read_case_items", arguments: {} });
    expect(builtin.result.content[0].text).toContain("Unknown section");
    expect(builtin.result.content[0].text).toContain("(not given)");
    expect(builtin.result.content[0].text).toContain("This tool takes: section");
    expect(builtin.result.content[0].text).not.toContain("undefined");
    expect(await page.evaluate(() => ["juryView", "spoliation", "preservationLetters"].filter(k => k in caseData))).toEqual([]);
    expect(await entries()).toBe(before);
    expect(await page.evaluate(() => (caseHistory.entries || []).map(e => e.label).join(" | "))).not.toMatch(/jury view|spoliation/);

    // An argument the tool doesn't have is named, not dropped without a word
    const extra = await client.ask("tools/call", { name: "call_tool", arguments: { name: "add_timeline_event", arguments: { date: "Mar 4, 2026", event: "A second fact.", page: 2 } } });
    expect(extra.result.content[0].text).toMatch(/page isn't an argument of this tool, so it was left out\. This tool takes: date, event, exhibits\./);
    // The status names the case without the "Sample" chip's text
    await page.evaluate(() => { caseData.isSample = true; renderMatterHeader(); setClaudeCodeEdits(true); });
    await expect.poll(async () => (await client.ask("tools/call", { name: "supersuit_status", arguments: {} })).result.content[0].text).toContain("Open case: Avery Stone v. Harbor Storage LLC. ");

    // The tab reloads: the link comes back by itself, and the next call isn't lost to the old tab's poll
    await page.reload();
    await page.waitForFunction(() => window.caseStateLoaded === true);
    const t0 = Date.now();
    const after = await client.ask("tools/call", { name: "get_case_overview", arguments: {} });
    expect(after.result.content[0].text).toContain("Harbor Storage LLC");
    expect(Date.now() - t0).toBeLessThan(15000);
  } finally {
    client.close();
    await page.evaluate(() => setClaudeCodeLink(false));
  }
});
