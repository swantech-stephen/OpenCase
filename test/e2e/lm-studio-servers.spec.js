// Several LM Studio computers: AI settings lists more servers, each with how many requests it takes at once;
// requests are spread over them, one that doesn't answer is skipped, and subagents run as many as they take together
const { test, expect, openApp } = require("./helpers");

test("more LM Studio servers: requests spread over them, a dead one is skipped, and the subagent limit is their total", async ({ page }) => {
  const hits = { main: 0, a: 0, b: 0 };
  let live = 0, peak = 0;
  const answer = (who) => async route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    hits[who]++; live++; peak = Math.max(peak, live);
    await new Promise(r => setTimeout(r, 400));
    live--;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: who } }] }) });
  };
  await page.route(/localhost:1234\//, answer("main"));
  await page.route(/192\.168\.1\.21:1234\//, answer("a"));
  await page.route(/192\.168\.1\.22:1234\//, route => { if (!route.request().url().endsWith("/models")) hits.b++; return route.abort("connectionrefused"); });
  await openApp(page);
  await page.evaluate(() => startEmptyCase());

  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator("#lmMainAtOnceRow")).toBeHidden();
  await page.click("#lmAddServer");
  await page.locator(".lm-server-url").last().fill("192.168.1.21");
  await page.locator(".lm-server-parallel").last().fill("2");
  await page.click("#lmAddServer");
  await page.locator(".lm-server-url").last().fill("192.168.1.22");
  await expect(page.locator("#lmMainAtOnceRow")).toBeVisible();
  await page.fill("#lmMainAtOnce", "1");
  await page.fill("#aiModel", "google/gemma-4-e4b");
  await page.click("#aiTest");
  await expect(page.locator("#aiTestResult")).toContainText("1 of 2 more server");
  await expect(page.locator("#aiTestResult")).toContainText("192.168.1.22:1234/v1: not reachable");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  await expect.poll(() => page.evaluate(() => lmStudioServers().list.map(s => `${s.base} ${s.parallel}`))).toEqual([
    "http://localhost:1234/v1 1", "http://192.168.1.21:1234/v1 2", "http://192.168.1.22:1234/v1 3"
  ]);
  expect(await page.evaluate(() => agentPool.limit())).toBe(6);

  // Six requests at once: the dead server is skipped, the other two take 1 and 2 at a time, and all six finish
  const who = await page.evaluate(() => Promise.all(Array.from({ length: 6 }, () =>
    lmStudioFetch("/chat/completions", { method: "POST", body: "{}" }).then(r => r.json()).then(j => j.choices[0].message.content))));
  expect(who.length).toBe(6);
  expect(hits.main).toBeGreaterThan(0);
  expect(hits.a).toBeGreaterThan(hits.main);
  expect(hits.b).toBeGreaterThan(0);   // the first requests sent there moved to the others…
  const triedDead = hits.b;
  expect(peak).toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => agentPool.limit())).toBe(3);   // the skipped server no longer counts
  await page.evaluate(() => Promise.all(Array.from({ length: 3 }, () => lmStudioFetch("/chat/completions", { method: "POST", body: "{}" }).then(r => r.text()))));
  expect(hits.b).toBe(triedDead);   // …and later ones skip it

  // Kept after a reload, rows included
  await page.reload();
  await page.waitForFunction(() => window.aiSettings && window.lmStudioServers);
  await expect.poll(() => page.evaluate(() => lmStudioServers().list.length)).toBe(3);
  await page.evaluate(() => { openAiSettings(); });
  await expect(page.locator(".lm-server-url")).toHaveCount(2);
  await expect(page.locator(".lm-server-url").first()).toHaveValue("192.168.1.21");
  await page.locator(".lm-server-remove").last().click();
  await expect(page.locator(".lm-server-url")).toHaveCount(1);
});
