const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/memos-fetch");

test("baseUrl takes the app's address in the forms people paste", () => {
  assert.strictEqual(M.baseUrl("http://192.168.1.20:5230/").base, "http://192.168.1.20:5230");
  assert.strictEqual(M.baseUrl("https://memos.example.com/api/v1/memos").base, "https://memos.example.com");
  assert.strictEqual(M.baseUrl("https://x.org/memos").base, "https://x.org/memos");
  assert.ok(M.baseUrl("ftp://x").error);
  assert.ok(M.baseUrl("http://u:p@x").error);
  assert.ok(M.baseUrl("not a url").error);
});

test("fetchAll pages through with the token, and explains failures", async () => {
  const calls = [];
  const pages = { "": { memos: [{ name: "memos/1" }], nextPageToken: "p2" }, p2: { memos: [{ name: "memos/2" }], nextPageToken: "" } };
  const fake = async (url, opts) => {
    calls.push({ url, auth: opts.headers.Authorization });
    const t = new URL(url).searchParams.get("pageToken") || "";
    return { ok: true, status: 200, json: async () => pages[t] };
  };
  const out = await M.fetchAll("http://m:5230", "tok", { fetchImpl: fake });
  assert.deepStrictEqual(out.memos.map(m => m.name), ["memos/1", "memos/2"]);
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].auth, "Bearer tok");
  assert.ok(calls[1].url.startsWith("http://m:5230/api/v1/memos?pageSize=200&pageToken=p2"));
  assert.match((await M.fetchAll("http://m", "bad", { fetchImpl: async () => ({ ok: false, status: 401 }) })).error, /access token/);
  assert.match((await M.fetchAll("http://m", "", { fetchImpl: async () => { throw new Error("ECONNREFUSED"); } })).error, /Couldn't reach http:\/\/m/);
  assert.match((await M.fetchAll("http://m", "", { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ hi: 1 }) }) })).error, /Memos server/);
});
