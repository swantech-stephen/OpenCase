// AI usage meter (issue #366): counts every AI call by feature, provider and model (requests, tokens in and out,
// time) and prices it from a table the person edits. Pure logic, shared with the tests; the browser part
// (ai-usage-meter.js) keeps the counts on this computer.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AiUsage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const LOCAL = new Set(["lmstudio"]);         // runs on the person's own machines: no charge
  const IMAGE_TOKENS = 765;                    // a typical page image
  const KEEP_MONTHS = 12;

  /** Rough tokens for text: about four characters each */
  function estimateTokens(text) {
    const n = String(text || "").length;
    return n ? Math.ceil(n / 4) : 0;
  }

  /** Tokens sent: every message's text, plus a fixed amount per image */
  function tokensOf(messages) {
    let t = 0;
    for (const m of messages || []) {
      const c = m && m.content;
      if (typeof c === "string") t += estimateTokens(c);
      else if (Array.isArray(c)) for (const part of c) {
        if (!part) continue;
        if (part.type === "image_url" || part.type === "image") t += IMAGE_TOKENS;
        else t += estimateTokens(part.text || "");
      }
      t += 4;
    }
    return t;
  }

  /** The feature an AI log title belongs to: "Find response: RFA 3" counts as "Find response" */
  function featureOf(title) {
    const f = String(title || "").split(/\s[—–-]\s|:|\(/)[0].replace(/\s+/g, " ").trim().slice(0, 60);
    return f || "Other";
  }

  const monthOf = (at) => new Date(at || Date.now()).toISOString().slice(0, 7);
  const rowKey = (r) => `${r.feature}\u0001${r.provider}\u0001${r.model}`;

  /** Adds one call. Returns a new state; months older than a year are dropped. */
  function record(state, call) {
    const s = { months: {}, ...(state || {}) };
    s.months = { ...s.months };
    const month = monthOf(call.at);
    const row = {
      feature: featureOf(call.feature), provider: String(call.provider || "unknown"), model: String(call.model || ""),
      caseKey: call.caseKey ? String(call.caseKey) : ""
    };
    const rows = { ...(s.months[month] || {}) };
    const key = rowKey(row) + "\u0001" + row.caseKey;
    const cur = rows[key] || { ...row, calls: 0, inTok: 0, outTok: 0, ms: 0, estimated: 0 };
    rows[key] = {
      ...cur,
      calls: cur.calls + 1,
      inTok: cur.inTok + Math.max(0, Math.round(call.inTok || 0)),
      outTok: cur.outTok + Math.max(0, Math.round(call.outTok || 0)),
      ms: cur.ms + Math.max(0, Math.round(call.ms || 0)),
      estimated: cur.estimated + (call.estimated ? 1 : 0)
    };
    s.months[month] = rows;
    const keep = Object.keys(s.months).sort().slice(-KEEP_MONTHS);
    s.months = Object.fromEntries(keep.map(m => [m, s.months[m]]));
    return s;
  }

  /**
   * Prices per million tokens, one line each: "gpt-4o = 2.50 / 10" (model or provider id = in / out).
   * Lines starting with # and unreadable lines are ignored.
   */
  function parsePrices(text) {
    const out = {};
    for (const line of String(text || "").split(/\r?\n/)) {
      const m = line.trim().match(/^([^#=][^=]*?)\s*=\s*\$?([\d.]+)\s*(?:\/\s*\$?([\d.]+))?\s*$/);
      if (!m) continue;
      const inP = Number(m[2]), outP = m[3] == null ? inP : Number(m[3]);
      if (Number.isFinite(inP) && Number.isFinite(outP)) out[m[1].trim().toLowerCase()] = { in: inP, out: outP };
    }
    return out;
  }

  /** The price for a call: free on local models; the model's line, else the provider's; null when unknown */
  function priceFor(prices, provider, model) {
    if (LOCAL.has(String(provider))) return { in: 0, out: 0 };
    const p = prices || {};
    const m = String(model || "").toLowerCase();
    if (m && p[m]) return p[m];
    const short = m.split("/").pop();
    if (short && p[short]) return p[short];
    // A dated or tagged id ("…-20250929", "…-2024-08-06", "…:latest", "…@001") uses its base model's line
    const base = short.replace(/(?:-\d{4}-?\d{2}-?\d{2}|:[\w.-]+|@[\w.-]+|-latest)$/, "");
    if (base !== short && p[base]) return p[base];
    return p[String(provider || "").toLowerCase()] || null;
  }

  function costOf(row, prices) {
    const p = priceFor(prices, row.provider, row.model);
    return p ? (row.inTok * p.in + row.outTok * p.out) / 1e6 : null;
  }

  /**
   * Totals for a month ("2026-12"; default this month), optionally for one case.
   * cost counts the calls with a known price; unpriced is how many calls have none.
   */
  function summary(state, prices, { month = monthOf(), caseKey = null } = {}) {
    const rows = Object.values(((state || {}).months || {})[month] || {}).filter(r => caseKey == null || r.caseKey === caseKey);
    const merged = new Map();
    for (const r of rows) {
      const k = rowKey(r);
      const m = merged.get(k) || { feature: r.feature, provider: r.provider, model: r.model, calls: 0, inTok: 0, outTok: 0, ms: 0, estimated: 0 };
      for (const f of ["calls", "inTok", "outTok", "ms", "estimated"]) m[f] += r[f] || 0;
      merged.set(k, m);
    }
    const list = [...merged.values()].map(r => ({ ...r, cost: costOf(r, prices) }));
    list.sort((a, b) => (b.cost || 0) - (a.cost || 0) || b.calls - a.calls);
    const tot = { month, calls: 0, inTok: 0, outTok: 0, ms: 0, cost: 0, unpriced: 0, estimated: 0, rows: list };
    for (const r of list) {
      tot.calls += r.calls; tot.inTok += r.inTok; tot.outTok += r.outTok; tot.ms += r.ms; tot.estimated += r.estimated;
      if (r.cost == null) tot.unpriced += r.calls; else tot.cost += r.cost;
    }
    return tot;
  }

  /** True when this month's known cost has reached the cap (a cap of 0 or blank means none) */
  function overCap(state, prices, cap, month) {
    const c = Number(cap);
    if (!(c > 0)) return false;
    return summary(state, prices, { month }).cost >= c;
  }

  /**
   * What `calls` more calls of a feature will likely use, from the average of past ones
   * (2,000 tokens in and 500 out when there are none yet).
   */
  function estimate(state, prices, { feature, calls, provider, model }) {
    let n = 0, inT = 0, outT = 0;
    const f = featureOf(feature);
    for (const rows of Object.values((state || {}).months || {})) {
      for (const r of Object.values(rows)) if (r.feature === f) { n += r.calls; inT += r.inTok; outT += r.outTok; }
    }
    const avgIn = n ? inT / n : 2000, avgOut = n ? outT / n : 500;
    const row = { provider, model, inTok: Math.round(avgIn * calls), outTok: Math.round(avgOut * calls) };
    return { calls, inTok: row.inTok, outTok: row.outTok, cost: costOf(row, prices), fromHistory: n > 0 };
  }

  /** "$0.42", "<$0.01", or "" for unknown */
  function money(cost) {
    if (cost == null || !Number.isFinite(cost)) return "";
    if (cost > 0 && cost < 0.01) return "<$0.01";
    return "$" + cost.toFixed(2);
  }

  return { estimateTokens, tokensOf, featureOf, record, parsePrices, priceFor, costOf, summary, overCap, estimate, money, monthOf };
});
