// Ask mode reads with the tools that can also change the case (#1336): they answer, and nothing they would change
// gets through. Against a scripted fake model, then every such tool called directly.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const sample = () => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); caseData.isSample = false; normalizeCaseData(); renderAllNow(); };

test("in Ask mode the agent reads which exhibits lack a foundation, and can't record one", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(sample);
  await page.click("#chatLauncher");
  // Ask is the mode the chat opens in
  await expect(page.locator('#chatModeToggle [data-chat-mode="chat"]')).toHaveAttribute("aria-pressed", "true");

  model.script = toolResults => toolResults === 0
    ? sse.toolCalls([["exhibit_foundation", {}]])
    : toolResults === 1
      ? sse.toolCalls([["exhibit_foundation", { exhibit: "Exhibit 1", notes: "Signed by both" }]])
      : sse.text("Three exhibits still need a witness. I can't record that here; switch to Agent.");
  await page.fill("#chatInput", "Which exhibits lack a foundation? Use exhibit_foundation.");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 20_000 });

  const asked = model.requests.filter(r => !r.response_format);
  const offered = asked[0].tools.find(t => t.function.name === "exhibit_foundation");
  expect(offered.function.description).toMatch(/Ask mode: it can look, not change anything/);
  // A tool that only acts isn't offered
  expect(asked[0].tools.map(t => t.function.name)).not.toContain("find_sources");
  const results = asked[asked.length - 1].messages.filter(m => m.role === "tool").map(m => m.content);
  expect(JSON.parse(results[0]).exhibits.length).toBeGreaterThan(0);
  expect(results[1]).toMatch(/Agent mode/);
  expect(await page.evaluate(() => JSON.stringify(caseData).includes("Signed by both"))).toBe(false);
  await expect(page.locator("#chatMessages")).toContainText("switch to Agent");
});

test("in Ask mode none of the tools that read too changes the case, whatever it is asked to do", async ({ page }) => {
  test.setTimeout(240_000);
  page.on("dialog", d => d.dismiss().catch(() => {}));
  await openApp(page);
  await page.evaluate(sample);
  const r = await page.evaluate(async () => {
    const MARK = "Zebra marker 7731", DAY = "2031-07-19";
    const tools = AgentTools.all().filter(t => t.edits && t.reads);
    // Every argument the tool takes, filled with something of its type, so it tries to change whatever it can
    const fill = (p, k) => p.enum ? p.enum[p.enum.length - 1] : p.type === "boolean" ? true : p.type === "integer" || p.type === "number" ? 2
      : p.type === "array" ? [p.items && p.items.type === "object" ? Object.fromEntries(Object.entries(p.items.properties || {}).map(([kk, pp]) => [kk, fill(pp, kk)])) : p.items && p.items.enum ? p.items.enum[0] : "Exhibit 1"]
      : p.type === "object" ? Object.fromEntries(Object.entries(p.properties || {}).map(([kk, pp]) => [kk, fill(pp, kk)]))
      : /date|On$|^due|^from$|^to$|deadline/i.test(k) ? DAY : /exhibit|document/i.test(k) ? "Exhibit 1" : /amount|rate|hours/i.test(k) ? "25" : MARK;
    // What changed: an empty place to keep things later (a new top-level key) and an id given to a fact are not
    // changes a person would see. Anything else is.
    const changes = (a, b, path, acc) => {
      if (JSON.stringify(a) === JSON.stringify(b)) return acc;
      if (path.split(".").length === 2 && a === undefined) return acc;
      if (/\.uid$/.test(path) && a === undefined) return acc;
      if (a && b && typeof a === "object" && typeof b === "object") { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) changes(a[k], b[k], `${path}.${k}`, acc); return acc; }
      acc.push(`${path}: ${String(JSON.stringify(a)).slice(0, 40)} -> ${String(JSON.stringify(b)).slice(0, 60)}`);
      return acc;
    };
    const bad = [];
    let refused = 0, answered = 0;
    for (const t of tools) {
      for (const filled of [false, true]) {
        const args = filled ? Object.fromEntries(Object.entries((t.parameters || {}).properties || {}).map(([k, p]) => [k, fill(p, k)])) : {};
        const run = ChatAgent.createRun("chat");
        const before = JSON.parse(JSON.stringify(caseData));
        let res;
        try {
          res = await Promise.race([
            AgentTools.call(t.name, args, { run, caseData, subagent: null, inPool: false, claimEdit: () => ChatAgent.claimEdit(run), fail: error => ({ result: { error } }) }),
            new Promise(done => setTimeout(() => done({ result: { error: "took too long" } }), 4000))
          ]);
        } catch (e) { res = { result: { error: String(e && e.message) } }; }
        const after = JSON.parse(JSON.stringify(caseData));
        const diff = changes(before, after, "", []);
        const text = JSON.stringify(after);
        if (diff.length) bad.push(`${t.name}${filled ? " (asked to change)" : ""}: ${diff.slice(0, 3).join(" ; ")}`);
        else if (text.includes(MARK) || text.includes(DAY)) bad.push(`${t.name}: kept what it was given`);
        if (res && res.result && /Agent mode/.test(String(res.result.error || ""))) refused++; else answered++;
        document.querySelectorAll("dialog[open]").forEach(d => { try { d.close(); } catch {} });
        if (diff.length || text.includes(MARK) || text.includes(DAY)) { caseData = before; }
      }
    }
    return { tools: tools.length, bad, refused, answered, drafts: (caseData.drafts || []).length, kept: AgentTools.all().filter(t => t.edits && !t.reads).map(t => t.name) };
  });
  expect(r.bad).toEqual([]);
  // Most of the tools that can change the case can also just look
  expect(r.tools).toBeGreaterThan(250);
  // Asked to change something, nearly all say it needs Agent mode; asked nothing, nearly all answer
  expect(r.refused).toBeGreaterThan(250);
  expect(r.answered).toBeGreaterThan(250);
  // The ones that keep what they find with the case, or open a window for the person, stay Agent-only
  expect(r.kept).toEqual(expect.arrayContaining(["find_sources", "story_to_facts", "ingest_complaint"]));
});
