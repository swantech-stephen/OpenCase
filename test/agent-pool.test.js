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
