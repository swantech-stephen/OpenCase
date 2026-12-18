// Server-only: reads every memo from a running Memos server (usememos.com) for Testify's import. Memos' API v1
// lists memos a page at a time ({ memos, nextPageToken }) with an access token in the Authorization header.
// Plain CommonJS, not imported in modules/index.js. fetchImpl is the global fetch, or a fake in tests.

const MAX_PAGES = 100, PAGE_SIZE = 200;

/** The server's base address, or an error: http(s) only, no credentials in it, no path past the app's own */
function baseUrl(raw) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { return { error: "Enter your Memos server's address, such as http://192.168.1.20:5230." }; }
  if (!/^https?:$/.test(u.protocol)) return { error: "The address must start with http:// or https://." };
  if (u.username || u.password) return { error: "Leave the user name and password out of the address; use an access token." };
  return { base: `${u.origin}${u.pathname.replace(/\/+$/, "").replace(/\/api(\/v1)?(\/memos)?$/, "")}` };
}

/** Every memo the token can read, newest first as Memos lists them: { memos } or { error } */
async function fetchAll(rawUrl, token, { fetchImpl = fetch, timeoutMs = 20000, state = "" } = {}) {
  const b = baseUrl(rawUrl);
  if (b.error) return b;
  const memos = [];
  let pageToken = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ pageSize: String(PAGE_SIZE) });
    if (pageToken) q.set("pageToken", pageToken);
    if (state) q.set("state", state);
    let res;
    try {
      res = await fetchImpl(`${b.base}/api/v1/memos?${q}`, {
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${String(token).trim()}` } : {}) },
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
      });
    } catch (err) {
      return { error: `Couldn't reach ${b.base}: ${err.name === "TimeoutError" ? "it didn't answer" : err.message}. Is Memos running, and is the address right?` };
    }
    if (res.status === 401 || res.status === 403) return { error: "Memos refused the access token. Make one in Memos under Settings → My account → Access tokens." };
    if (!res.ok) return { error: `Memos answered ${res.status}. Check the address (it should open Memos in a browser).` };
    let data;
    try { data = await res.json(); } catch { return { error: "That address didn't answer like a Memos server." }; }
    if (!data || !Array.isArray(data.memos)) return { error: "That address didn't answer like a Memos server." };
    memos.push(...data.memos);
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }
  return { memos, base: b.base };
}

module.exports = { baseUrl, fetchAll, MAX_PAGES, PAGE_SIZE };
