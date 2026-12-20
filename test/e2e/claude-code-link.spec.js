// The Claude Code link (#612): the plugin's MCP script calls SuperSuit's tools through the server, the open tab runs
// them with SuperSuit's own functions. Read-only until the person allows changes; a change is a History entry.
const { spawn } = require("child_process");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

// The real MCP script, spoken to over stdio like Claude Code does
function mcp(env) {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "..", "claude-code-plugin", "opencase-mcp.js")], { env: { ...process.env, ...env, HOME: "/nonexistent" } });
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
  const client = mcp({ OPENCASE_URL: test.info().project.use.baseURL, OPENCASE_TOKEN: token });
  try {
    expect((await client.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result.serverInfo.name).toBe("opencase");
    // Link off: only the status tool, and it says how to connect
    let list = (await client.ask("tools/list")).result.tools.map(t => t.name);
    expect(list).toEqual(["opencase_status"]);
    expect((await client.ask("tools/call", { name: "opencase_status", arguments: {} })).result.content[0].text).toMatch(/no tab is connected/);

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
    expect(lease.uri).toBe("opencase://document/Exhibit%201");
    expect(lease.description).toContain("2 pages");
    const pg2 = (await client.ask("resources/read", { uri: "opencase://document/Exhibit%201/page/2" })).result.contents[0];
    expect(pg2.text).toContain("Exhibit 1, Pg 2");
    expect(pg2.text).toContain("30 days written notice");
    expect(pg2.text).not.toContain("Unit 14");
    const whole = (await client.ask("resources/read", { uri: lease.uri })).result.contents[0].text;
    expect(whole).toContain("Unit 14");
    expect(whole).toContain("30 days written notice");
    expect((await client.ask("resources/read", { uri: "opencase://document/Exhibit%209" })).error.message).toMatch(/no document called Exhibit 9/);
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
  const client = mcp({ OPENCASE_URL: test.info().project.use.baseURL, OPENCASE_TOKEN: "not-a-token" });
  try {
    const r = await client.ask("tools/call", { name: "opencase_status", arguments: {} });
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/not valid/);
  } finally { client.close(); }
});
