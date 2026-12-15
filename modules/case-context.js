// The case summary the chat agent and its subagents start from, kept to a size a model can hold.
// On a very large case (thousands of facts, hundreds of exhibits) the full lists would be far bigger than a local
// model's context, so each list is cut to its share of the budget and says how many it left out; the agent reads
// the rest with the read_case_items tool. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseContext = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const BUDGET = 40000;   // characters for the lists (about 10k tokens)

  const SECTIONS = {
    counts: { title: "COUNTS / CLAIMS", noun: "count" },
    timeline: { title: "CHRONOLOGY / TIMELINE", noun: "fact" },
    exhibits: { title: "EXHIBITS / EVIDENCE", noun: "exhibit" },
    interrogatories: { title: "INTERROGATORIES", noun: "interrogatory" },
    documentRequests: { title: "DOCUMENT REQUESTS", noun: "document request" }
  };
  const IDS = Object.keys(SECTIONS);

  const str = v => (v == null ? "" : String(v));
  const isNode = typeof module === "object" && module.exports;
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const side = () => (isNode ? require("./party-side") : self.PartySide);

  // "Their Interrogatory No. 3": the side and the number the app shows (counted per side, served number first),
  // so the agent cites and proposes the same numbers the user sees
  function discoveryLines(c, key, noun, missing) {
    const list = Array.isArray(c[key]) ? c[key] : [];
    const numbers = responses().servedNumbers(list, c.partyRole);
    return list.map((it, i) => {
      const whose = it && typeof it === "object" && side().isOurs(it, c.partyRole) ? "Our" : "Their";
      return `- ${whose} ${noun} No. ${numbers[i]}: ${textOf(it)}${typeof it === "object" && it && it.response ? ` [Response: ${it.response}]` : ` [${missing}]`}`;
    });
  }
  const textOf = it => (typeof it === "string" ? it : str(it && it.text));

  /** One line per item of a section, in case order, numbered as the app numbers them */
  function lines(caseData, section, { exhibits = null, tagsOf = null } = {}) {
    const c = caseData || {};
    if (section === "counts") return (c.counts || []).map((x, i) =>
      `Count ${i + 1}: ${x.title || "Untitled"} - ${x.description || ""} (Answer/Defense: ${x.answer || "None"})`);
    if (section === "timeline") return (c.timeline || []).map((t, i) =>
      `- [${i + 1}] ${t.date || "Undated"}: ${t && t.kind === "testimony" ? "[Testimony, to split into atomic facts] " : t && t.kind === "atomic" ? "[Atomic] " : ""}${typeof t === "object" ? (t.event || "") : t} [Status: ${t.status || "Pending"}] [Filed: ${t.filed ? "Yes" : "No"}]`);
    if (section === "exhibits") return (exhibits || c.exhibits || []).map((ex, i) => {
      const tags = tagsOf ? tagsOf(ex) : [];
      return `- Exhibit ${i + 1} (${ex.id}): ${ex.userDescription || ex.description || "No description"} [Bates: ${ex.batesStart || "N/A"} - ${ex.batesEnd || "N/A"}]${tags.length ? ` [Tags: ${tags.join(", ")}]` : ""}`;
    });
    if (section === "interrogatories") return discoveryLines(c, "interrogatories", "Interrogatory", "Needs answer");
    if (section === "documentRequests") return discoveryLines(c, "documentRequests", "Document Request", "Needs response");
    return [];
  }

  const size = list => list.reduce((n, l) => n + l.length + 1, 0);

  /**
   * Shares `budget` characters among the sections: small ones keep everything, and what they don't use goes to the
   * big ones. { id: { lines, shown, total } }
   */
  function fit(all, budget = BUDGET) {
    const ids = Object.keys(all).sort((a, b) => size(all[a]) - size(all[b]));
    let left = budget;
    const out = {};
    ids.forEach((id, k) => {
      const share = Math.floor(left / (ids.length - k));
      const list = all[id];
      const kept = [];
      let used = 0;
      for (const l of list) {
        const line = l.length > 1200 ? l.slice(0, 1200) + "…" : l;   // one huge item can't take a whole share
        if (used + line.length + 1 > share) break;
        kept.push(line);
        used += line.length + 1;
      }
      left -= used;
      out[id] = { lines: kept, shown: kept.length, total: list.length };
    });
    return out;
  }

  /** The text of each section, with a note where items were left out */
  function sectionsText(caseData, opts = {}) {
    const all = {};
    IDS.forEach(id => { all[id] = lines(caseData, id, opts); });
    const fitted = fit(all, opts.budget || BUDGET);
    const text = {};
    let cut = false;
    IDS.forEach(id => {
      const f = fitted[id];
      let body = f.lines.join("\n") || "None yet";
      if (f.shown < f.total) {
        cut = true;
        body += `\n[… ${f.total - f.shown} more ${SECTIONS[id].noun}${f.total - f.shown === 1 ? "" : "s"} not shown (${f.shown} of ${f.total}). Read them with read_case_items (section "${id}", from ${f.shown + 1}) or search with query.]`;
      }
      text[id] = body;
    });
    return { text, cut, fitted };
  }

  /**
   * Items of one section for the read_case_items tool: from a 1-based position, or those matching every word of a
   * query. Capped at `limit` items and about 12,000 characters.
   */
  function read(caseData, section, { from = 1, limit = 40, query = "", ...opts } = {}) {
    if (!SECTIONS[section]) return { error: `Unknown section "${section}". Use one of: ${IDS.join(", ")}.` };
    const all = lines(caseData, section, opts);
    const words = str(query).toLowerCase().split(/\s+/).filter(Boolean);
    let picked = all.map((line, i) => ({ line, n: i + 1 }));
    if (words.length) picked = picked.filter(p => { const l = p.line.toLowerCase(); return words.every(w => l.includes(w)); });
    const matched = picked.length;
    // "from" pages through the section, or through the matches of a query
    const start = Math.max(0, (Number(from) || 1) - 1);
    picked = picked.slice(start);
    const max = Math.max(1, Math.min(Number(limit) || 40, 200));
    const items = [];
    let used = 0;
    for (const p of picked) {
      if (items.length >= max) break;
      // One item longer than the whole allowance is shown cut short, so asking again can't return nothing forever
      const line = !items.length && p.line.length > 12000 ? `${p.line.slice(0, 12000)}…` : p.line;
      if (items.length && used + line.length > 12000) break;
      items.push(line);
      used += line.length + 1;
    }
    const left = picked.length - items.length;
    return { section, total: all.length, matched, shown: items.length, items,
      ...(left > 0 ? { more: `${left} more; ask again from ${start + 1 + items.length}${words.length ? " with the same query" : ""}` } : {}) };
  }

  return { BUDGET, SECTIONS, IDS, lines, fit, sectionsText, read };
});
