// Case channel (#1250): the channel window plays the case's own records card by card, skips with the arrow keys,
// follows the choices made in the workspace, and hides names in private room.
const { test, expect, openApp } = require("./helpers");

// From 5 pm the channel leads with "Today in the case", which moves every card after it. These tests are about
// other segments, so they run at ten in the morning of the same day (the clock is the whole browser context's,
// so the channel window has it too). Timers keep running.
const beforeFive = page => { const d = new Date(); d.setHours(10, 0, 0, 0); return page.clock.setFixedTime(d); };

test("Case channel: plays the case in its own window, follows the choices, private room hides names", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem("case-channel-prefs"); caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".cc-preview li").first()).toBeVisible();
  const lineup = await dlg.locator(".cc-preview li").count();
  expect(lineup).toBeGreaterThanOrEqual(4);
  if (process.env.CC_SHOT) await dlg.screenshot({ path: process.env.CC_SHOT });

  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(dlg.locator(".cc-status")).toHaveText("Channel window connected");
  // the top of the loop is the guide, then each segment's title card
  await expect(win.locator(".ch-guide li").first()).toBeVisible();
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  await expect(win.locator("#chTicker")).toContainText("facts in the timeline");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-title-card h1")).toBeVisible();
  // skip through: title card, then cards with a source line
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toBeVisible();
  const state = await win.evaluate(() => channelState());
  expect(state.card).toBe(0);
  if (process.env.CC_SHOT2) await win.waitForTimeout(900), await win.screenshot({ path: process.env.CC_SHOT2 });
  // pause holds the card
  await win.keyboard.press(" ");
  expect((await win.evaluate(() => channelState())).paused).toBe(true);

  // only the claims, in private room: the window follows
  await dlg.locator("[data-seg]").evaluateAll(els => els.forEach(e => { e.checked = e.dataset.seg === "claims"; }));
  await dlg.locator("[data-opt=privacy]").check();
  await expect(win.locator("#chCase")).toHaveText("This case");
  await expect.poll(() => win.evaluate(() => channelState().seg)).toBe("claims");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toContainText("Count 1");
  const text = await win.locator("body").innerText();
  expect(text).not.toMatch(/Wolfe|Porcino/);
  if (process.env.CC_SHOT3) await win.screenshot({ path: process.env.CC_SHOT3 });
  await win.close();
});

test("Case channel: the agent tool lists today's lineup", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { localStorage.removeItem("case-channel-prefs"); caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); });
  const out = await page.evaluate(() => AgentTools.get("case_channel").run({}, {}));
  expect(out.result.segments.length).toBeGreaterThanOrEqual(4);
  expect(out.step).toMatch(/Case channel: \d+ segments today/);
});

test("Case channel: a note rolling on the channel goes into the case with one press", async ({ page }) => {
  await beforeFive(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["notes", "farm"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.testify = [{ id: "N1", text: "Saw the wolf at the fence again #wolf", createdAt: "2026-04-30T10:00:00.000Z", files: [] }];
    caseData.farm = { fields: [{ id: "F1", name: "North 40" }], fieldLog: [{ id: "L1", fieldId: "F1", date: "2026-04-20", what: "planted", crop: "corn" }], animals: [], treatments: [] };
    normalizeCaseData(); saveCaseState(); renderAll(); openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const before = await page.evaluate(() => caseData.timeline.length);
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-guide")).toBeVisible();
  // find the note's card in Notes. Which segment comes first changes with the day, and the same note can also be a
  // Loose ends card ("A note not in the case yet"), which leaves the program once the note is in the case.
  const onNote = async () => (await win.locator(".ch-card", { hasText: "Saw the wolf" }).count()) && !(await win.locator(".ch-card", { hasText: "not in the case yet" }).count());
  for (let i = 0; i < 14 && !(await onNote()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card")).toContainText("Saw the wolf at the fence again");
  await win.keyboard.press("a");
  await expect(win.locator(".ch-toast")).toHaveText("Note N1 added to the chronology as Pending.");
  await expect(win.locator(".ch-in")).toHaveText("In the case ✓");
  await expect.poll(() => page.evaluate(() => caseData.timeline.length)).toBe(before + 1);
  expect(await page.evaluate(() => caseData.timeline.at(-1))).toMatchObject({ status: "Pending", testify: "N1" });
  // the farm log card: a fact citing the log
  for (let i = 0; i < 6 && !(await win.locator(".ch-card", { hasText: "North 40" }).count()); i++) await win.keyboard.press("ArrowRight");
  await win.locator("#chAdd").click();
  await expect(win.locator(".ch-toast")).toHaveText("Added to the chronology as Pending.");
  expect(await page.evaluate(() => caseData.timeline.at(-1))).toMatchObject({ channelRef: "farm:L1", event: "Farm log: planted, corn on North 40" });
  if (process.env.CC_SHOT4) await win.waitForTimeout(900), await win.screenshot({ path: process.env.CC_SHOT4 });
  await win.close();
});

test("Case channel: the guide, a live countdown to the next court date, the story's track, the crawl", async ({ page }) => {
  await beforeFive(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["coming", "story"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const d = new Date(Date.now() + 9 * 864e5), day = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    caseData.clerkCalendarEvents = [{ date: day, time: "13:30", title: "Hearing on the motion to compel", type: "hearing" }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  // choices saved before Countdown existed still get it
  expect(await page.evaluate(() => caseChannelPrefs().include)).toEqual(["coming", "story", "review", "today", "countdown", "week", "overnight", "phone", "proof", "yearsago", "money", "streak", "loose", "marked"]);
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  // pause on the guide so the checks have time
  await win.keyboard.press(" ");
  await expect(win.locator(".ch-guide li")).toHaveCount(4);
  await expect(win.locator(".ch-guide li").last()).toContainText("Loose ends");
  await expect(win.locator(".ch-guide li").first()).toContainText("Countdown");
  await expect(win.locator("#chTicker")).toContainText("Next: Hearing on the motion to compel, in 9 days");
  if (process.env.CC_SHOT5) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CC_SHOT5 });
  await win.keyboard.press("ArrowRight");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("Next court date");
  await expect(win.locator(".ch-lower")).toContainText("Up next: Coming up");
  await expect(win.locator(".ch-count div")).toHaveCount(4, { timeout: 3000 });
  await expect(win.locator(".ch-count div").first()).toContainText(/^(8|9)days$/);
  await expect(win.locator("#chUp")).toHaveText("Next: Coming up");
  if (process.env.CC_SHOT6) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CC_SHOT6 });
  for (let i = 0; i < 8 && !(await win.locator(".ch-track").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-track li.is-at")).toHaveCount(1);
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-track li.is-past")).toHaveCount(1);
  if (process.env.CC_SHOT7) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CC_SHOT7 });
  await win.close();
});

test("Case channel: a note added while the channel plays breaks in as Just in; the week ahead", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["coming", "notes", "story"], privacy: false, leads: false, cardSeconds: 30, known: CaseChannel.SEGMENTS.map(s => s.id) }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const day = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
    caseData.clerkCalendarEvents = [{ date: day(2), title: "Response due on the motion", type: "deadline" }, { date: day(5), time: "09:00", title: "Status conference", type: "hearing" }];
    caseData.testify = [{ id: "N1", text: "Gate was open at dawn", createdAt: new Date().toISOString(), files: [] }];
    normalizeCaseData(); saveCaseState(); renderAll(); openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-guide")).toBeVisible();
  for (let i = 0; i < 4 && !(await win.locator(".ch-forecast").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-forecast li")).toHaveCount(7);
  await expect(win.locator(".ch-forecast li.has-dates")).toHaveCount(2);
  await expect(win.locator(".ch-forecast li").first()).toContainText("Today");
  if (process.env.CC_SHOT8) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CC_SHOT8 });
  // a note comes in from the phone: it breaks in within a few seconds
  await page.evaluate(() => { caseData.testify.push({ id: "N2", text: "Truck parked across the drive again", createdAt: new Date().toISOString(), files: [] }); saveCaseState(); });
  await expect(win.locator(".ch-justin")).toBeVisible({ timeout: 15000 });
  await expect(win.locator(".ch-card")).toContainText("Truck parked across the drive again");
  await expect(win.locator(".ch-lower strong")).toHaveText("Just in");
  if (process.env.CC_SHOT9) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CC_SHOT9 });
  // it plays once: next goes on with the program, and the note stays in its own segment
  const count = await win.evaluate(() => channelState().count);
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-justin")).toHaveCount(0);
  expect((await win.evaluate(() => channelState())).count).toBe(count - 1);
  // and it can go into the case from its card
  for (let i = 0; i < 40 && !(await win.locator(".ch-card", { hasText: "Truck parked" }).count()); i++) await win.keyboard.press("ArrowRight");
  await win.keyboard.press("a");
  await expect(win.locator(".ch-in")).toHaveText("In the case ✓");
  await win.close();
});

test("Case channel: sound chimes between segments when turned on; dims at night unless told not to", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["claims", "open"], privacy: false, leads: false, cardSeconds: 30, known: CaseChannel.SEGMENTS.map(s => s.id) }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await expect(win.locator(".ch-guide")).toBeVisible();
  expect(await win.evaluate(() => channelState())).toMatchObject({ sound: false, night: true });
  await win.locator("#chSound").click();
  await expect(win.locator("#chSound")).toHaveText("Sound on");
  const before = await win.evaluate(() => window.channelChimes || 0);
  await win.keyboard.press("ArrowRight"); // a title card chimes
  await expect.poll(() => win.evaluate(() => window.channelChimes || 0)).toBe(before + 1);
  await win.keyboard.press("ArrowRight"); // a card doesn't
  expect(await win.evaluate(() => window.channelChimes || 0)).toBe(before + 1);
  await win.keyboard.press("s");
  await expect(win.locator("#chSound")).toHaveText("Sound off");
  // night: the class follows the hour, and the button turns it off
  const isNight = await win.evaluate(() => { const h = new Date().getHours(); return h >= 22 || h < 6; });
  await expect(win.locator("body")).toHaveClass(isNight ? /is-night/ : /channel-screen/);
  await win.locator("#chNight").click();
  await expect(win.locator("#chNight")).toHaveText("Bright all night");
  await expect(win.locator("body")).not.toHaveClass(/is-night/);
  await win.close();
});

test("Case channel in Spanish (#1261): the channel's words follow the app's language, the records don't change", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("case-channel-prefs"); localStorage.setItem("opencase-language", "es");
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.journal = [{ id: "j1", at: new Date().toISOString().slice(0, 16), text: "Fence down again on the north side" }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.locator("[data-cc=open], button").filter({ hasText: /channel window|ventana del canal/i }).first().click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-guide .ch-kicker")).toHaveText("En el canal");
  await expect(win.locator("#chTicker")).toContainText("hechos en la cronología");
  await expect(win.locator("#chPlay")).toHaveText("Pausa");
  expect(await win.evaluate(() => document.documentElement.lang)).toBe("es");
  if (process.env.CC_SHOTES) await win.waitForTimeout(900), await win.screenshot({ path: process.env.CC_SHOTES });
  // the journal entry became a Testify note when the case was opened, and plays as written
  expect(await page.evaluate(() => [caseData.journal, caseData.testify.map(n => [n.journal, n.text])])).toEqual([undefined, [["j1", "Fence down again on the north side"]]]);
  for (let i = 0; i < 80 && (await win.evaluate(() => channelState().seg)) !== "notes"; i++) await win.keyboard.press("ArrowRight");
  expect(await win.evaluate(() => channelState().seg)).toBe("notes");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card")).toContainText("Fence down again on the north side");
  await expect(win.locator("#chLower")).toContainText("Notas");
  await page.evaluate(() => localStorage.removeItem("opencase-language"));
});

test("Case channel: what a phone app sends breaks in as Just in, with its picture, and goes into the case with one press (#1266)", async ({ page }) => {
  await openApp(page);
  // a blank page-colored picture stands in for the scanned page
  await page.context().route("**/api/companion/inbox/files/**", r => r.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAADwAAABQCAIAAADKqIEEAAAAY0lEQVR4nO3OMQ0AIBAAMfy7ZGdAAjK4T5pUQNc9e5z1fSAdJi0tHSAtLR0gLS0dIC0tHSAtLR0gLS0dIC0tHSAtLR0gLS0dIC0tHSAtLR0gLS0dIC0tHSAtLR0gLS0dMDL9ABlwWr6NxbFWAAAAAElFTkSuQmCC", "base64") }));
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["phone", "notes"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.testify = [{ id: "N1", text: "Saw the wolf at the fence again", createdAt: "2026-04-30T10:00:00.000Z", files: [] }];
    normalizeCaseData(); saveCaseState(); renderAll();
    window.companionInboxLast = { items: [], files: [] };
    window.acceptedFromChannel = [];
    window.acceptCompanionItem = async id => { window.acceptedFromChannel.push(id); window.companionInboxLast = { items: [], files: [] }; return { added: 1 }; };
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-card, .ch-title-card").first()).toBeVisible();
  // the scanner sends a letter
  await page.evaluate(() => {
    window.companionInboxLast = { items: [{ id: 42, app: "scanner", kind: "scan", title: "Letter from the county", text: "", receivedAt: new Date().toISOString(), files: [420] }],
      files: [{ id: 420, type: "image/png", name: "page1.png" }] };
  });
  await expect(win.locator(".ch-justin")).toBeVisible({ timeout: 15000 });
  await expect(win.locator(".ch-card h2")).toContainText("Scanner");
  await expect(win.locator(".ch-card")).toContainText("Letter from the county");
  await expect(win.locator(".ch-img")).toHaveAttribute("src", /\/api\/companion\/inbox\/files\/420$/);
  if (process.env.CC_SHOTPH) await win.waitForTimeout(800), await win.screenshot({ path: process.env.CC_SHOTPH });
  await win.keyboard.press("a");
  await expect(win.locator(".ch-in")).toHaveText("In the case ✓");
  expect(await page.evaluate(() => window.acceptedFromChannel)).toEqual([42]);
  await win.close();
});

test("Case channel: Record a loop makes a private video and adds it to the case (#1265)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["claims", "story"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  await win.keyboard.press("r");
  const rec = win.locator("#chRecDlg");
  await expect(rec).toBeVisible();
  await expect(rec.locator("#chRecPrivate")).toBeChecked();
  expect((await win.evaluate(() => channelState())).paused).toBe(true);
  await rec.locator("#chRecLen").selectOption("120");
  await rec.getByRole("button", { name: "Start recording" }).click();
  await expect(rec.locator("#chRecStatus")).toContainText("Recording");
  await win.waitForTimeout(4000);
  if (process.env.REC_SHOT) await rec.screenshot({ path: process.env.REC_SHOT });
  await rec.getByRole("button", { name: "Stop" }).click();
  await expect(rec.getByRole("link", { name: "Save the video" })).toBeVisible();
  const r = await win.evaluate(() => channelRecording());
  expect(r.size).toBeGreaterThan(1000);
  expect(r.name).toMatch(/^Case channel \(private\) \d{4}-\d{2}-\d{2}\.webm$/);
  // a real video: 1280x720, about as long as it ran (a recorder's WebM learns its length by seeking to the end)
  const meta = await win.evaluate(url => new Promise(res => {
    const v = document.createElement("video");
    v.muted = true; v.src = url;
    v.onloadedmetadata = () => {
      const size = [v.videoWidth, v.videoHeight];
      if (Number.isFinite(v.duration)) return res({ size, duration: v.duration });
      v.ontimeupdate = () => { v.ontimeupdate = null; res({ size, duration: v.duration }); };
      v.currentTime = 1e6;
    };
    v.onerror = () => res({ error: true });
  }), r.url);
  expect(meta.size).toEqual([1280, 720]);
  expect(meta.duration).toBeGreaterThan(2.5);
  expect(meta.duration).toBeLessThan(8);
  // private room: the program it recorded hid the names
  const canvasHasNames = await win.evaluate(() => /Wolfe|Porcino/.test(document.getElementById("chRecStatus").textContent));
  expect(canvasHasNames).toBe(false);
  // into the case as a video file
  const before = await page.evaluate(() => CaseDocs.exhibits ? CaseDocs.exhibits(caseData).length : caseData.exhibits.length);
  await rec.getByRole("button", { name: "Add to the case" }).click();
  await expect(rec.locator("#chRecStatus")).toContainText("added to the case");
  await expect.poll(() => page.evaluate(() => (CaseDocs.exhibits ? CaseDocs.exhibits(caseData) : caseData.exhibits).length)).toBe(before + 1);
  const name = await page.evaluate(() => { const list = CaseDocs.exhibits ? CaseDocs.exhibits(caseData) : caseData.exhibits; const x = list[list.length - 1]; return x.fileName || x.name || x.title || ""; });
  expect(name).toMatch(/Case channel \(private\)/);
  await rec.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => win.evaluate(() => channelState().paused)).toBe(false);
  await win.close();
});

test("Case channel: the recorder paints a private program without names (#1265)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); });
  const prog = await page.evaluate(() => CaseChannel.program(caseData, { include: ["claims"], privacy: true }));
  const [win] = await Promise.all([page.waitForEvent("popup"), page.evaluate(() => { window.open("/channel", "_blank"); })]);
  await win.waitForFunction(() => window.ChannelRecord);
  const painted = await win.evaluate(p => {
    const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
    const ctx = c.getContext("2d");
    const texts = [];
    const fill = ctx.fillText.bind(ctx);
    ctx.fillText = (t, ...a) => { texts.push(String(t)); return fill(t, ...a); };
    const list = CaseChannel.playlist(p);
    list.forEach((item, i) => ChannelRecord.paint(ctx, { prog: p, item, index: i, count: list.length, t: 1, seconds: 6, images: new Map(), ui: p.ui }));
    return texts.join("\n");
  }, prog);
  expect(painted).toContain("Count 1");
  expect(painted).not.toMatch(/Wolfe|Porcino/);
  if (process.env.PAINT_SHOT) {
    const url = await win.evaluate(p => {
      const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
      const list = CaseChannel.playlist(p), i = list.findIndex(x => x.card);
      ChannelRecord.paint(c.getContext("2d"), { prog: p, item: list[i], index: i, count: list.length, t: 3, seconds: 6, images: new Map(), ui: p.ui });
      return c.toDataURL("image/png");
    }, prog);
    require("fs").writeFileSync(process.env.PAINT_SHOT, Buffer.from(url.split(",")[1], "base64"));
  }
  await win.close();
});

test("Case channel: Open in the case brings up a card's record in the workspace (#1272)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["claims", "story"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
    setWorkspaceTab("overview");
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  await page.evaluate(() => document.querySelector("dialog[open]")?.close());
  // to the second claim
  for (let i = 0; i < 60 && !(await win.evaluate(() => channelState().seg === "claims" && channelState().card === 1)); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toContainText("Count 2");
  await expect(win.locator("#chOpen")).toHaveText("Open in the case (O)");
  await win.keyboard.press("o");
  await expect(win.locator(".ch-toast")).toHaveText("Opened in the case.");
  expect((await win.evaluate(() => channelState())).paused).toBe(true);
  await expect(page.locator("#countsList .timeline-item.action-highlight")).toContainText("Count II");
  // a fact in the story opens in the chronology
  for (let i = 0; i < 60 && !(await win.evaluate(() => channelState().seg === "story" && channelState().card >= 0)); i++) await win.keyboard.press("ArrowRight");
  await win.locator("#chOpen").click();
  await expect(page.locator("#timelineList .timeline-item.action-highlight")).toBeVisible();
  if (process.env.OPEN_SHOT) await win.screenshot({ path: process.env.OPEN_SHOT });
  await win.close();
});

test("Case channel: Ask puts a question about the card in the chat, without sending it (#1274)", async ({ page }) => {
  await beforeFive(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["claims"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
    window.aiAvailable = true;
  });
  let sent = 0;
  await page.route(/\/v1\/chat\/completions/, route => { sent++; return route.abort(); });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  await page.evaluate(() => document.querySelector("dialog[open]")?.close());
  for (let i = 0; i < 10 && !(await win.evaluate(() => channelState().seg === "claims" && channelState().card === 0)); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator("#chAsk")).toHaveText("Ask (Q)");
  await win.keyboard.press("q");
  await expect(win.locator(".ch-toast")).toHaveText("The question is in the chat. Press Send to ask.");
  await expect(page.locator("#chatInput")).toHaveValue(/^Tell me about Count 1: Trespass/);
  await page.waitForTimeout(500);
  expect(sent).toBe(0);
  // with AI off it says so instead
  await page.evaluate(() => { window.aiAvailable = false; });
  await win.locator("#chAsk").click();
  await expect(win.locator(".ch-toast")).toHaveText("Turn on AI in AI settings to ask about a card.");
  await win.close();
});

test("Case channel: Today in the case opens the channel in the evening, not the morning (#1271)", async ({ page }) => {
  await openApp(page);
  const lineup = await page.evaluate(async () => {
    localStorage.removeItem("case-channel-prefs");
    Object.keys(localStorage).filter(k => k.startsWith("channel-day:")).forEach(k => localStorage.removeItem(k));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
    const morning = new Date(2026, 3, 20, 8, 30), evening = new Date(2026, 3, 20, 19, 30);
    caseChannelMarkDay(morning);
    caseData.timeline.push({ date: "2026-04-20", event: "The wolf came back with a ladder.", status: "Pending" });
    const ids = async now => (await caseChannelProgram({ now })).segments.map(s => s.id);
    return { morning: await ids(morning), evening: await ids(evening), prog: await caseChannelProgram({ now: evening }) };
  });
  expect(lineup.morning).not.toContain("today");
  expect(lineup.evening[0]).toBe("today");
  const today = lineup.prog.segments[0];
  expect(today.cards.map(c => c.heading)).toEqual(["Today in the case", "New fact: 2026-04-20"]);
  // in the window, right after the guide
  await page.clock.setFixedTime(new Date(2026, 3, 20, 19, 30));
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-guide li").first()).toContainText("Today in the case");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-title-card h1")).toHaveText("Today in the case");
  await win.keyboard.press("ArrowRight");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("New fact: 2026-04-20");
  await expect(win.locator(".ch-card")).toContainText("ladder");
  if (process.env.TODAY_SHOT) await win.waitForTimeout(800), await win.screenshot({ path: process.env.TODAY_SHOT });
  await win.close();
});

test("Case channel: Proof check shows each claim's elements and what proves them (#1279)", async ({ page }) => {
  await beforeFive(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["proof"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    CaseBoard.catalog(caseData);
    const count = caseData.counts[0];
    const el = CaseBoard.addElement(caseData, count.id, "The defendant entered the land").element;
    CaseBoard.addElement(caseData, count.id, "Without permission");
    const fact = CaseBoard.addCard(caseData, "event", caseData.timeline[0].uid);
    caseData.timeline[0].status = "Admitted";
    CaseBoard.connect(caseData, fact.id, CaseBoard.addCard(caseData, "element", el.id).id, "proves");
    saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => document.querySelector("dialog[open]")?.close());
  for (let i = 0; i < 10 && !(await win.evaluate(() => channelState().seg === "proof" && channelState().card === 0)); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toContainText("Count 1");
  await expect(win.locator(".ch-card")).toContainText("1 of 2 elements have proof");
  await expect(win.locator(".ch-meter li")).toHaveCount(2);
  await expect(win.locator(".ch-meter li.is-admitted .ch-mark")).toHaveText("Admitted");
  await expect(win.locator(".ch-meter li.is-none")).toContainText("Without permission");
  if (process.env.PROOF_SHOT) await win.waitForTimeout(600), await win.screenshot({ path: process.env.PROOF_SHOT });
  await win.keyboard.press("o");
  await expect(page.locator("#caseBoard")).toBeVisible();
  await win.close();
});

test("Case channel: Know your case asks a question, then shows its answer (#1280)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("case-channel-prefs");
    caseData = { ...createEmptyCase(), timeline: [{ date: "2026-03-02", event: "The buyer kept the deposit after the deal fell through" }] };
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  expect(await page.evaluate(() => caseChannelPrefs().include.includes("quiz"))).toBe(false);
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("[data-seg=quiz]")).not.toBeChecked();
  await dlg.locator("[data-seg]").evaluateAll(els => els.forEach(e => { e.checked = e.dataset.seg === "quiz"; }));
  await dlg.locator("[data-seg=quiz]").dispatchEvent("change");
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-title-card h1, .ch-card h2").first()).toBeVisible();
  for (let i = 0; i < 6 && !(await win.evaluate(() => channelState().seg === "quiz" && channelState().card === 0)); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("When did this happen?");
  await expect(win.locator(".ch-card")).toContainText("The buyer kept the deposit");
  await expect(win.locator(".ch-answer")).toBeHidden();
  await expect(win.locator(".ch-think")).toBeVisible();
  await expect(win.locator(".ch-answer")).toBeVisible({ timeout: 12000 });
  await expect(win.locator(".ch-answer")).toHaveText("Answer 2026-03-02");
  if (process.env.QUIZ_SHOT) await win.waitForTimeout(600), await win.screenshot({ path: process.env.QUIZ_SHOT });
  await win.close();
});

test("Case channel: Loose ends shows a fact with no source and opens it in the chronology (#1285)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["loose"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.timeline.push({ date: "2026-02-03", event: "The gate was left open overnight.", status: "Pending", response: "" });
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCaseChannel(); });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator("#chCase")).toContainText("Wolfe");
  await page.evaluate(() => document.querySelector("dialog[open]")?.close());
  const n = await page.evaluate(() => caseData.timeline.findIndex(f => /gate was left open/.test(f.event)) + 1);
  const want = async () => win.evaluate(src => channelState().seg === "loose" && channelState().source === src, `Fact ${n}`);
  for (let i = 0; i < 30 && !(await want()); i++) await win.keyboard.press("ArrowRight");
  await win.keyboard.press(" "); // pause on it
  await expect(win.locator(".ch-card h2")).toHaveText("A fact with no source");
  await expect(win.locator(".ch-card")).toContainText("gate was left open");
  if (process.env.LOOSE_SHOT) await win.waitForTimeout(700), await win.screenshot({ path: process.env.LOOSE_SHOT });
  await win.locator("#chOpen").click();
  await expect(page.locator("#timelineList .timeline-item.action-highlight")).toContainText("gate was left open");
  await win.close();
});

test("Case channel: with the schedule on, the guide shows which block is on (#1286)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("case-channel-prefs");
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator("[data-opt=schedule]").check();
  expect(await page.evaluate(() => caseChannelPrefs().schedule)).toBe(true);
  await expect(dlg.locator("[data-opt=schedule]").locator("..")).toContainText("morning show 5 am to 11 am");
  const want = await page.evaluate(() => CaseChannel.blockAt(new Date()).title);
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.keyboard.press(" ");
  await expect(win.locator(".ch-guide .ch-block")).toContainText(want);
  if (process.env.SCHED_SHOT) await win.waitForTimeout(700), await win.screenshot({ path: process.env.SCHED_SHOT });
  await win.close();
});

test("Case channel: M marks the card on screen; it's kept in the Marked list and opens from there (#1287)", async ({ page }) => {
  await beforeFive(page);
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["claims"], privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".cc-marks")).toContainText("Nothing marked yet");
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 10 && !(await win.evaluate(() => channelState().seg === "claims" && channelState().card === 1)); i++) await win.keyboard.press("ArrowRight");
  await win.keyboard.press(" ");
  await expect(win.locator("#chMark")).toHaveText("Mark (M)");
  await win.keyboard.press("m");
  await expect(win.locator(".ch-toast")).toHaveText("Marked. It's in the Marked list of the Case channel window.");
  await expect(win.locator(".ch-marked")).toHaveText("Marked ✓");
  expect(await page.evaluate(() => caseData.channelMarks.map(m => [m.seg, m.from, m.open && m.open.to]))).toEqual([["claims", "window", "claim"]]);
  await expect(dlg.locator(".cc-mark-list li")).toHaveCount(1);
  await expect(dlg.locator(".cc-mark-list li")).toContainText("Count 2");
  if (process.env.MARK_SHOT) await dlg.screenshot({ path: process.env.MARK_SHOT });
  // marked stays marked when the program is sent again
  await page.evaluate(() => caseChannelSend());
  await expect(win.locator(".ch-marked")).toHaveText("Marked ✓");
  await win.close();
  await dlg.getByRole("button", { name: "Open in the case" }).click();
  await expect(page.locator("#countsList .timeline-item.action-highlight")).toContainText("Count II");
  await page.evaluate(() => { openCaseChannel(); });
  const dlg2 = page.locator("dialog[open]").last();
  await dlg2.getByRole("button", { name: /Remove the mark/ }).click();
  await expect(dlg2.locator(".cc-marks")).toContainText("Nothing marked yet");
  expect(await page.evaluate(() => caseData.channelMarks.length)).toBe(0);
});

test("Case channel: a date 5 days away stays in the corner over other cards; it can be turned off (#1292)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("case-channel-prefs");
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    const d = new Date(Date.now() + 5 * 864e5);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    caseData.clerkCalendarEvents = [{ date: day, title: "Hearing on the motion", type: "hearing" }];
    saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator("[data-opt=corner]")).toBeChecked();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  // skip to a card in a segment that isn't the countdown
  for (let i = 0; i < 40; i++) {
    await win.keyboard.press("ArrowRight");
    const s = await win.evaluate(() => channelState());
    if (s.seg && s.seg !== "countdown" && s.card >= 0 && await win.locator(".ch-card").count()) break;
  }
  await expect(win.locator(".ch-corner")).toContainText("Hearing on the motion");
  await expect(win.locator(".ch-corner b")).toHaveText("5 days");
  if (process.env.CORNER_SHOT) await win.waitForTimeout(700), await win.screenshot({ path: process.env.CORNER_SHOT });
  await dlg.locator("[data-opt=corner]").uncheck();
  expect(await page.evaluate(() => caseChannelPrefs().corner)).toBe(false);
  await win.keyboard.press("ArrowRight");
  await win.keyboard.press("ArrowLeft");
  await expect(win.locator(".ch-corner")).toHaveCount(0);
  await win.close();
});

test("Case channel: Money this month adds up the payments list and opens Payments (#1293)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["money"], known: CaseChannel.SEGMENTS.map(s => s.id), privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    const d = new Date(), m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    caseData.payments = { lines: [{ id: "p1", date: `${m}-01`, description: "Feed bill", amount: 125000, kind: "payment" }, { id: "p2", date: `${m}-01`, description: "Hog sale", amount: 300000, kind: "deposit" }] };
    saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 6 && !(await win.locator(".ch-card h2").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("This month so far");
  await expect(win.locator(".ch-big")).toContainText("$1,250.00");
  await expect(win.locator(".ch-big")).toContainText("$3,000.00");
  if (process.env.MONEY_SHOT) await win.waitForTimeout(1500), await win.screenshot({ path: process.env.MONEY_SHOT });
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("The biggest this month");
  await expect(win.locator(".ch-card")).toContainText("Hog sale");
  await win.close();
});

test("Case channel: Keeping records shows the days in a row with a record (#1294)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["streak"], known: CaseChannel.SEGMENTS.map(s => s.id), privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    caseData.journal = [0, 1, 2].map(n => ({ id: `j${n}`, at: day(n), text: `Checked the fence ${n}` }));
    saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 6 && !(await win.locator(".ch-card h2").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("Days in a row with a record");
  await expect(win.locator(".ch-big div").first()).toContainText("3");
  if (process.env.STREAK_SHOT) await win.waitForTimeout(1500), await win.screenshot({ path: process.env.STREAK_SHOT });
  await win.close();
});

test("Case channel: Week in review opens the channel on the day chosen for it (#1295)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.removeItem("case-channel-prefs");
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    const d = new Date(); d.setDate(d.getDate() - 2);
    caseData.journal = [{ id: "j1", at: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, text: "Fence down again" }];
    saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const today = await page.evaluate(() => new Date().getDay());
  await dlg.locator("[data-opt=reviewDay]").selectOption(String(today));
  expect(await page.evaluate(() => caseChannelPrefs().reviewDay)).toBe(today);
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  await expect(win.locator(".ch-guide li").first()).toContainText("Week in review");
  await win.keyboard.press("ArrowRight");
  await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("The week in review");
  if (process.env.REVIEW_SHOT) await win.waitForTimeout(1500), await win.screenshot({ path: process.env.REVIEW_SHOT });
  await win.close();
});

test("Case channel: a marked card comes back in Marked, and D clears the mark (#1300)", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("case-channel-prefs", JSON.stringify({ include: ["marked"], known: CaseChannel.SEGMENTS.map(s => s.id), privacy: false, leads: false, cardSeconds: 30 }));
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    caseData.channelMarks = [{ id: "mk1", at: new Date().toISOString(), from: "window", seg: "story", segTitle: "The story so far", heading: "The wolf blew the straw house down", line: "Straw everywhere", source: "Exhibit 1", open: { to: "fact", index: 0 } }];
    saveCaseState(); renderAll();
    openCaseChannel();
  });
  const dlg = page.locator("dialog[open]").last();
  const [win] = await Promise.all([page.waitForEvent("popup"), dlg.getByRole("button", { name: "Open the channel window" }).click()]);
  await win.waitForFunction(() => typeof channelState === "function");
  await win.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < 6 && !(await win.locator(".ch-card h2").count()); i++) await win.keyboard.press("ArrowRight");
  await expect(win.locator(".ch-card h2")).toHaveText("The wolf blew the straw house down");
  await expect(win.locator(".ch-card")).toContainText("from The story so far");
  await expect(win.locator(".ch-marked")).toHaveText("Marked ✓");
  if (process.env.MARKED_SHOT) await win.waitForTimeout(700), await win.screenshot({ path: process.env.MARKED_SHOT });
  await win.keyboard.press("d");
  await expect(win.locator(".ch-acts")).toContainText("Done ✓");
  expect(await page.evaluate(() => caseData.channelMarks.length)).toBe(0);
  await expect(dlg.locator(".cc-marks")).toContainText("Nothing marked yet");
  await win.close();
});
