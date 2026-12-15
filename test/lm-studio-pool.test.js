// Run with: npm test
// Several LM Studio servers used together: the least busy with room gets each request; a silent one is skipped.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/lm-studio-pool");

const config = { baseUrl: "", parallel: 3, servers: [{ baseUrl: "192.168.1.20:1234", parallel: 3 }, { baseUrl: "192.168.1.21", parallel: 2 }] };

test("servers lists the main one first, then the extras; one server alone has no limit of its own", () => {
  const list = P.servers(config);
  assert.deepEqual(list.map(s => s.base), ["http://localhost:1234/v1", "http://192.168.1.20:1234/v1", "http://192.168.1.21:1234/v1"]);
  assert.deepEqual(list.map(s => s.parallel), [3, 3, 2]);
  assert.equal(P.capacity(list), 8);
  assert.equal(P.servers({ baseUrl: "" })[0].parallel, Infinity);
  assert.equal(P.servers({ servers: [{ baseUrl: "localhost:1234" }] }).length, 1, "the same address twice is one server");
});

test("pick spreads requests by load and waits when all are full; a server that didn't answer is skipped", () => {
  const list = P.servers(config);
  const state = P.createState(list);
  const order = [];
  for (let n = 0; n < 8; n++) { const i = P.pick(list, state, { now: 0 }); order.push(i); state.inFlight[i]++; }
  assert.deepEqual(order.slice(0, 3), [0, 1, 2]);
  assert.deepEqual(state.inFlight, [3, 3, 2]);
  assert.equal(P.pick(list, state, { now: 0 }), -1);
  state.inFlight = [0, 0, 0];
  P.markDown(state, 0, { now: 0 });
  assert.equal(P.pick(list, state, { now: 1000 }), 1);
  assert.equal(P.capacity(list, { now: 1000, state }), 5);
  assert.equal(P.pick(list, state, { now: P.DOWN_MS + 1 }), 0, "back after a while");
  assert.equal(P.allDown(list, state, { now: 1000, skip: [1, 2] }), true);
});

test("clean keeps the addresses and numbers AI settings saves, and drops empty rows", () => {
  assert.deepEqual(P.clean({ baseUrl: " x:1 ", model: "m", parallel: "4", servers: [{ baseUrl: "y", parallel: 99 }, { baseUrl: " " }] }),
    { model: "m", baseUrl: "x:1", parallel: 4, servers: [{ baseUrl: "y", parallel: 32 }] });
});

test("a bigger server gets proportionally more of the work", () => {
  const list = P.servers({ parallel: 1, servers: [{ baseUrl: "10.0.0.2", parallel: 4 }] });
  const state = P.createState(list);
  const order = [];
  for (let n = 0; n < 5; n++) { const i = P.pick(list, state, { now: 0 }); order.push(i); state.inFlight[i]++; }
  assert.deepEqual(state.inFlight, [1, 4]);
  assert.equal(order[0], 0, "the main one first on a tie");
  assert.equal(P.pick(list, state, { now: 0 }), -1);
});

test("one server alone never fills up; servers already tried are skipped; a missing count defaults to 3", () => {
  const one = P.servers({});
  const state = P.createState(one);
  state.inFlight[0] = 500;
  assert.equal(P.pick(one, state, { now: 0 }), 0);
  assert.equal(P.pick(one, state, { now: 0, skip: [0] }), -1);
  assert.equal(P.capacity(one), Infinity);
  const two = P.servers({ servers: [{ baseUrl: "10.0.0.3", parallel: "abc" }] });
  assert.deepEqual(two.map(s => s.parallel), [3, 3]);
  assert.equal(P.allDown(two, P.createState(two), { now: 0 }), false);
});

test("which answers mean the server is the trouble", () => {
  assert.deepEqual([404, 408, 429, 500, 503].map(P.serverTrouble), [true, true, true, true, true]);
  assert.deepEqual([400, 401, 413, 422].map(P.serverTrouble), [false, false, false, false]);
  const s = { downUntil: [0] };
  P.markDown(s, 0, { now: 10, ms: 5 });
  assert.equal(s.downUntil[0], 15);
});

test("clean caps the server list and fills in counts", () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ baseUrl: `10.0.0.${i}` }));
  const out = P.clean({ servers: many, parallel: "" });
  assert.equal(out.servers.length, P.MAX_SERVERS);
  assert.ok(out.servers.every(s => s.parallel === P.DEFAULT_AT_ONCE));
  assert.equal("parallel" in out, false);
  assert.deepEqual(P.clean(null), { servers: [] });
});
