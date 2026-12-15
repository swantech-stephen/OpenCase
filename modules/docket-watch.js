// Docket watch (issue #218): the case linked to its docket (a CourtListener/RECAP docket or a court's RSS feed),
// new entries read from it, and response deadlines worked out for new motions and orders: a "due by" date
// written in the entry wins, otherwise the court's usual time to respond to a motion.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocketWatch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const clerk = () => (typeof module === "object" && module.exports ? require("./clerk-dates") : self.ClerkDates);
  const CHECK_EVERY_MS = 20 * 60 * 60 * 1000;
  // Days to respond to a motion, where one rule covers the court: Georgia superior and state courts, Uniform
  // Superior Court Rule 6.2 (30 days after service). Elsewhere it's set by local rule, so the user sets it.
  const MOTION_DAYS = { GA: 30 };
  const DEFAULT_MOTION_DAYS = 14;

  function watchOf(caseData) {
    if (!caseData.docketWatch || typeof caseData.docketWatch !== "object") caseData.docketWatch = { url: "", kind: "", entries: [] };
    if (!Array.isArray(caseData.docketWatch.entries)) caseData.docketWatch.entries = [];
    return caseData.docketWatch;
  }

  /** What a docket address is: { kind: "courtlistener", docketId } | { kind: "rss", url } | { kind: "link", url } | { error } */
  function parseSource(url) {
    const u = str(url);
    let parsed;
    try { parsed = new URL(u); } catch { return { error: "Paste the docket's web address (https://…)." }; }
    if (!/^https?:$/.test(parsed.protocol)) return { error: "Paste the docket's web address (https://…)." };
    const cl = /(^|\.)courtlistener\.com$/i.test(parsed.hostname) && /\/docket\/(\d+)(\/|$)/.exec(parsed.pathname);
    if (cl) return { kind: "courtlistener", docketId: cl[1], url: u };
    if (/rss|\.xml$|feed/i.test(parsed.pathname + parsed.search)) return { kind: "rss", url: u };
    return { kind: "link", url: u };
  }

  const isoDay = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(str(v)); if (m) return m[1]; const d = new Date(str(v)); return isNaN(d) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const stripTags = s => str(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

  function fromCourtListener(json, storage = "https://storage.courtlistener.com/") {
    const rows = Array.isArray(json?.results) ? json.results : [];
    return rows.map(r => ({
      key: `cl-${r.id || r.entry_number}`,
      number: r.entry_number == null ? "" : String(r.entry_number),
      date: isoDay(r.date_filed || r.date_created),
      text: stripTags(r.description) || (r.recap_documents || []).map(d => stripTags(d.description)).filter(Boolean).join("; ") || "(no description)",
      documents: (r.recap_documents || []).filter(d => d.is_available && d.filepath_local)
        .map(d => ({ name: stripTags(d.description) || `Document ${r.entry_number || ""}`.trim(), url: storage + String(d.filepath_local).replace(/^\/+/, ""), pages: d.page_count || null }))
    })).filter(e => e.date);
  }

  /** RSS 2.0 items (PACER's court feeds and others) */
  function fromRss(xml) {
    const items = String(xml || "").match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const tag = (item, name) => { const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i").exec(item); return m ? m[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1") : ""; };
    return items.map(item => {
      const title = stripTags(tag(item, "title")), desc = stripTags(tag(item, "description")), link = stripTags(tag(item, "link"));
      const number = (/\((\d+)\)/.exec(desc) || [])[1] || "";
      return { key: `rss-${stripTags(tag(item, "guid")) || link + "|" + desc}`.slice(0, 300), number, date: isoDay(tag(item, "pubDate") || tag(item, "dc:date")),
        text: [desc, title && !desc.includes(title) ? `(${title})` : ""].filter(Boolean).join(" ") || "(no description)", url: /^https?:\/\//.test(link) ? link : "", documents: [] };
    }).filter(e => e.date);
  }

  const kindOf = text => /\border\b|\bjudgment\b|\bruling\b/i.test(text) && !/\bproposed order\b/i.test(text) ? "order"
    : /\bmotion\b/i.test(text) ? "motion" : /\bnotice of hearing\b|\bhearing (?:set|scheduled)\b/i.test(text) ? "hearing" : "other";

  /** The response deadline for an entry: a "due by <date>" in its text, else a motion's usual response time */
  function deadlineFor(entry, { state = "", motionDays } = {}) {
    const text = str(entry.text);
    const due = /\b(?:responses?|repl(?:y|ies)|briefs?|answer|objections?)?[^.;]{0,40}\bdue\b[^.;]{0,20}?\b(?:by|on)?\s*/i.exec(text);
    if (due) {
      const dates = clerk().findDates(text.slice(due.index));
      if (dates.length) return { date: dates[0].iso, reason: "Date given in the docket entry." };
    }
    if (kindOf(text) !== "motion" || !entry.date) return null;
    const days = Number(motionDays) > 0 ? Number(motionDays) : MOTION_DAYS[state] || DEFAULT_MOTION_DAYS;
    const d = clerk().computeDeadline({ start: entry.date, amount: days });
    if (!d) return null;
    const rule = MOTION_DAYS[state] && !(Number(motionDays) > 0) ? " (Uniform Superior Court Rule 6.2)" : " (check your court's rules)";
    return { date: d.date, reason: `Response ${days} days after service of the motion${rule}, counted from the filing date${d.rolled ? ` and moved to the next court day` : ""}. Service by mail can add days.` };
  }

  /**
   * Adds the entries not seen before: { added: [entry], first } — on the first check everything already on the
   * docket is recorded as seen, so only later entries need attention.
   */
  function merge(caseData, entries, { now = new Date(), state = "" } = {}) {
    const watch = watchOf(caseData);
    const known = new Set(watch.entries.map(e => e.key));
    const first = !watch.lastChecked;
    const added = [];
    for (const e of entries) {
      if (known.has(e.key)) continue;
      known.add(e.key);
      const entry = { ...e, kind: kindOf(e.text), found: now.toISOString(), reviewed: first };
      const deadline = first ? null : deadlineFor(entry, { state, motionDays: watch.motionDays });
      if (deadline) entry.deadline = deadline;
      watch.entries.push(entry);
      if (!first) added.push(entry);
    }
    watch.entries.sort((a, b) => (b.date + b.number.padStart(6, "0")).localeCompare(a.date + a.number.padStart(6, "0")));
    watch.lastChecked = now.toISOString();
    return { added, first };
  }

  /** Clerk calendar events for new entries: the filing itself, and its response deadline */
  function calendarEvents(entry) {
    const label = `Docket${entry.number ? ` ${entry.number}` : ""}: ${entry.text.length > 90 ? `${entry.text.slice(0, 89)}…` : entry.text}`;
    const out = [{ title: label, date: entry.date, type: entry.kind === "order" ? "Order" : "Filing Date", notes: "From the docket watch.", docketKey: entry.key }];
    if (entry.deadline) out.push({ title: `Response due: ${label.replace(/^Docket /, "docket ")}`, date: entry.deadline.date, type: "Deadline", notes: entry.deadline.reason, docketKey: entry.key });
    return out;
  }

  const unreviewed = caseData => watchOf(caseData).entries.filter(e => !e.reviewed);
  const due = (caseData, now = Date.now()) => {
    const w = caseData.docketWatch;
    return Boolean(w && w.url && w.kind !== "link" && (!w.lastChecked || now - Date.parse(w.lastChecked) > CHECK_EVERY_MS));
  };

  return { MOTION_DAYS, DEFAULT_MOTION_DAYS, CHECK_EVERY_MS, watchOf, parseSource, fromCourtListener, fromRss, kindOf, deadlineFor, merge, calendarEvents, unreviewed, due };
});
