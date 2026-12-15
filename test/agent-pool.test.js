const test = require("node:test");
const assert = require("node:assert/strict");
const AgentPool = require("../modules/agent-pool");

const tick = () => new Promise(r => setTimeout(r, 0));
function gate() { let open; const p = new Promise(r => { open = r; }); return { p, open }; }

test("runs at most `limit` jobs at once, in the order asked, across every caller", async () => {
  const pool = AgentPool.create({ limit: () => 2 });
  const gates = [gate(), gate(), gate()];
  const started = [];
  const done = gates.map((g, i) => pool.run(async () => { started.push(i); await g.p; return i; }, { label: `job ${i}` }));
  await tick();
  assert.deepEqual(started, [0, 1]);
  assert.deepEqual(pool.counts(), { running: 2, waiting: 1 });
  gates[0].open();
  await done[0];
  await tick();
  assert.deepEqual(started, [0, 1, 2]);
  gates[1].open(); gates[2].open();
  assert.deepEqual(await Promise.all(done), [0, 1, 2]);
  assert.deepEqual(pool.list(), []);
});

test("a raised limit applies to the next job, and 0 means no limit", async () => {
  let n = 1;
  const pool = AgentPool.create({ limit: () => n });
  const g = gate();
  const started = [];
  const jobs = [0, 1, 2].map(i => pool.run(async () => { started.push(i); await g.p; }));
  await tick();
  assert.deepEqual(started, [0]);
  n = 0;
  pool.run(async () => {}); // anything that frees or adds a job pumps the queue
  await tick();
  assert.deepEqual(started, [0, 1, 2]);
  g.open();
  await Promise.all(jobs);
});

test("stopping a waiting job means it never starts; a running one is asked and told through onStop", async () => {
  const pool = AgentPool.create({ limit: () => 1 });
  const g = gate();
  let stopCalled = false, sawStopped = null;
  const first = pool.run(async ctx => { await g.p; sawStopped = ctx.stopped(); return "first"; }, { group: "board", onStop: () => { stopCalled = true; } });
  let secondRan = false;
  const second = pool.run(async () => { secondRan = true; }, { group: "board" });
  await tick();
  assert.equal(pool.stopGroup("board"), 2);
  assert.equal(stopCalled, true);
  assert.equal(await second, undefined);
  g.open();
  assert.equal(await first, "first");
  assert.equal(sawStopped, true);
  assert.equal(secondRan, false);
});

test("an outside job runs at once without a slot, so a job can start work it waits for", async () => {
  const pool = AgentPool.create({ limit: () => 1 });
  const inner = await pool.run(async () => pool.run(async () => "inner", { outside: true }));
  assert.equal(inner, "inner");
});

test("a failed job rejects, frees its slot and is reported to listeners", async () => {
  const pool = AgentPool.create({ limit: () => 1 });
  const seen = [];
  pool.subscribe(list => seen.push(list.map(j => `${j.label}:${j.state}`).join(",")));
  await assert.rejects(pool.run(async () => { throw new Error("AI error"); }, { label: "A" }), /AI error/);
  assert.equal(await pool.run(async () => "B ran", { label: "B" }), "B ran");
  assert.ok(seen.includes("A:running"));
  assert.ok(seen.includes("B:running"));
});

test("a running job that ignores Stop is let go after the grace period: its slot frees and its caller gets undefined", async () => {
  let fire = null;
  const pool = AgentPool.create({ limit: () => 1, setTimer: fn => { fire = fn; } });
  const stuck = gate();
  let signal = null;
  const first = pool.run(async ctx => { signal = ctx.signal; await stuck.p; return "late"; }, { label: "stuck" });
  const second = pool.run(async () => "next", { label: "next" });
  await tick();
  const id = pool.list()[0].id;
  pool.stop(id);
  assert.equal(signal.aborted, true, "the job's signal cuts off its AI call");
  assert.equal(pool.list()[0].state, "running");
  fire();                               // grace period over
  assert.equal(await first, undefined);
  assert.equal(await second, "next");
  stuck.open();                         // its late finish changes nothing
  await tick();
  assert.equal(pool.recent().filter(j => j.label === "stuck").length, 1);
  assert.equal(pool.recent().find(j => j.label === "stuck").state, "stopped");
});

test("recent: finished jobs are kept, newest first, with a failure's error; a stop error isn't a failure", async () => {
  const pool = AgentPool.create({ limit: () => 2, recent: 3 });
  await pool.run(async () => 1, { label: "ok" });
  await assert.rejects(pool.run(async () => { throw new Error("model fell over"); }, { label: "bad" }));
  const stop = Object.assign(new Error("Stopped."), { name: "AbortError" });
  assert.equal(await pool.run(async () => { throw stop; }, { label: "cut off" }), undefined);
  const r = pool.recent();
  assert.deepEqual(r.map(j => [j.label, j.state]), [["cut off", "stopped"], ["bad", "failed"], ["ok", "done"]]);
  assert.equal(r[1].error, "model fell over");
  await pool.run(async () => 2, { label: "more" });
  assert.equal(pool.recent().length, 3);
});

test("outside jobs keep the limit in their own lane", async () => {
  const pool = AgentPool.create({ limit: () => 2 });
  let now = 0, peak = 0;
  const work = () => pool.run(async () => { now++; peak = Math.max(peak, now); await new Promise(r => setTimeout(r, 5)); now--; }, { outside: true });
  await pool.run(async () => Promise.all(Array.from({ length: 10 }, work)));
  assert.equal(peak, 2);
});

test("a lowered limit lets running jobs finish and starts no more until there's room", async () => {
  let cap = 3;
  const pool = AgentPool.create({ limit: () => cap });
  const gates = [gate(), gate(), gate(), gate()];
  const done = gates.map((g, i) => pool.run(() => g.p.then(() => i)));
  await tick();
  assert.equal(pool.counts().running, 3);
  cap = 1;
  gates[0].open(); await tick(); await tick();
  assert.equal(pool.counts().running, 2, "the fourth waits: two still run, over the new limit of one");
  gates[1].open(); gates[2].open(); await tick(); await tick();
  assert.equal(pool.counts().running, 1);
  gates[3].open();
  assert.deepEqual(await Promise.all(done), [0, 1, 2, 3]);
});

test("stopGroup stops only that group; with no group it stops everything", async () => {
  const pool = AgentPool.create({ limit: () => 1, stopGraceMs: 10 });
  const a = pool.run(() => new Promise(() => {}), { group: "board" });
  const b = pool.run(() => "b", { group: "board" });
  const c = pool.run(() => "c", { group: "find" });
  await tick();
  assert.equal(pool.stopGroup("board"), 2);
  assert.equal(await b, undefined, "the waiting one never ran");
  assert.equal(await a, undefined, "the running one is let go after the grace period");
  assert.equal(await c, "c");
  const d = pool.run(() => new Promise(() => {}), { group: "x" });
  await tick();
  assert.equal(pool.stopGroup(), 1);
  assert.equal(await d, undefined);
  assert.equal(pool.stop(999), false);
});

test("a job that throws at once, or a listener that throws, doesn't break the pool", async () => {
  const pool = AgentPool.create({ limit: () => 1 });
  const seen = [];
  const off = pool.subscribe(() => { throw new Error("listener bug"); });
  pool.subscribe(list => seen.push(list.length));
  await assert.rejects(pool.run(() => { throw new Error("boom"); }), /boom/);
  assert.equal(await pool.run(() => 7), 7);
  assert.ok(seen.length > 0);
  off();
  assert.deepEqual(pool.counts(), { running: 0, waiting: 0 });
  assert.deepEqual(pool.recent().map(r => r.state), ["done", "failed"]);
});

test("a job stopped while running that finishes on its own counts as stopped, and history keeps only the newest", async () => {
  const pool = AgentPool.create({ limit: () => 2, recent: 3, stopGraceMs: 1000 });
  const g = gate();
  let told = 0;
  const p = pool.run(ctx => g.p.then(() => (ctx.stopped() ? "wrapped up" : "done")), { onStop: () => told++ });
  await tick();
  pool.stop(pool.list()[0].id);
  g.open();
  assert.equal(await p, "wrapped up");
  assert.equal(told, 1);
  assert.equal(pool.recent()[0].state, "stopped");
  for (let i = 0; i < 5; i++) await pool.run(() => i);
  assert.equal(pool.recent().length, 3);
});

test("refresh starts waiting jobs at once when the limit is raised", async () => {
  let cap = 1;
  const pool = AgentPool.create({ limit: () => cap });
  const g = gate();
  pool.run(() => g.p);
  pool.run(() => g.p);
  pool.run(() => g.p);
  await tick();
  assert.equal(pool.counts().running, 1);
  cap = 3;
  pool.refresh();
  await tick();
  assert.deepEqual(pool.counts(), { running: 3, waiting: 0 });
  g.open();
});
