// Waiting on you (#1242): one list of what needs the person, from every place that keeps its own: deadlines, new
// docket entries, questions the AI asked, what phones sent, readings to check, papers that look missing. Each line
// says what it is and names the window that opens it. Pure logic shared with the tests; the window is
// open-waiting-on-you.js. Another area adds its own lines with WaitingOnYou.register({ id, rank, lines(caseData, opts) }).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WaitingOnYou = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const lib = name => (isNode ? require(`./${name}`) : self[{ "deadline-digest": "DeadlineDigest", "user-questions": "UserQuestions", "to-check": "ToCheck", "missing-papers": "MissingPapers" }[name]]);
  const str = v => (v == null ? "" : String(v));
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const clip = (s, n = 140) => (str(s).length > n ? `${str(s).slice(0, n - 1)}…` : str(s));
  const safe = fn => { try { return fn() || []; } catch (_) { return []; } };

  const SOURCES = [];
  /** Adds a source: { id, rank (lower first), lines(caseData, opts) => [{ title, detail, date, open, arg, urgent }] } */
  function register(src) {
    if (!src || !src.id || typeof src.lines !== "function") return false;
    const i = SOURCES.findIndex(s => s.id === src.id);
    if (i >= 0) SOURCES.splice(i, 1);
    SOURCES.push({ rank: 50, ...src });
    SOURCES.sort((a, b) => a.rank - b.rank);
    return true;
  }

  // Deadlines: passed ones first, then the next `days`
  register({ id: "deadlines", label: "Deadlines", rank: 10, lines(caseData, { now, days }) {
    const D = lib("deadline-digest"); if (!D) return [];
    const d = D.build(caseData, { now, prefs: { days, overdue: true, admissions: true } });
    const gap = e => Math.round((Date.parse(`${e.date}T00:00:00Z`) - Date.parse(`${d.today}T00:00:00Z`)) / 86400000);
    const when = e => { const n = gap(e); return n === 0 ? "due today" : n === 1 ? `due tomorrow (${e.date})` : n > 0 ? `due in ${n} days (${e.date})` : n === -1 ? `was due yesterday (${e.date})` : `was due ${-n} days ago (${e.date})`; };
    const line = (e, passed) => ({ title: `${passed ? "Passed: " : ""}${clip(e.title)}`, date: e.date, detail: when(e), open: "openDeadlines", urgent: passed || e.date === d.today });
    const rfa = new Set(d.admissions);
    return [...d.overdue.map(e => line(e, true)), ...d.admissions.map(e => line(e, e.date < d.today)), ...d.upcoming.filter(e => !rfa.has(e)).map(e => line(e, false))];
  } });

  register({ id: "docket", label: "New on the docket", rank: 15, lines(caseData) {
    return (caseData?.docketWatch?.entries || []).filter(e => e && !e.reviewed)
      .map(e => ({ title: clip(`${e.number ? `No. ${e.number}: ` : ""}${str(e.text)}`), date: str(e.date), detail: e.deadline ? `response due ${e.deadline.date}` : "not looked at yet", open: "openDocketWatch", urgent: !!e.deadline }));
  } });

  register({ id: "questions", label: "Questions for you", rank: 20, lines(caseData) {
    const Q = lib("user-questions"); if (!Q) return [];
    return Q.open(caseData).map(q => ({ title: clip(q.question || q.text), detail: q.about ? clip(q.about, 80) : "only you can answer", open: "openUserQuestions", arg: q.id }));
  } });

  // What phones sent: the window passes the inbox it fetched (the server keeps it, not the case)
  register({ id: "phone", label: "From your phone", rank: 30, lines(caseData, { inbox }) {
    const items = inbox && Array.isArray(inbox.items) ? inbox.items : [];
    if (!items.length) return [];
    const by = {};
    for (const it of items) by[it.app || "phone"] = (by[it.app || "phone"] || 0) + 1;
    const apps = Object.entries(by).map(([a, n]) => `${n} ${a}`).join(", ");
    return [{ title: `${plural(items.length, "thing")} your phone sent, waiting to be added`, detail: apps, open: "openPhoneApps" }];
  } });

  register({ id: "check", label: "To check", rank: 40, lines(caseData) {
    const T = lib("to-check"); if (!T) return [];
    const c = T.counts(caseData), out = [];
    if (c.disagree) out.push({ title: `${plural(c.disagree, "reading")} the two readers disagree on`, detail: "look at the page and pick", open: "openToCheck", urgent: true });
    const rest = c.toCheck - (c.disagree || 0);
    if (rest > 0) out.push({ title: `${plural(rest, "number or date", "numbers and dates")} a reader filled in, not checked yet`, detail: [c.deadlines && plural(c.deadlines, "date"), c.amounts && plural(c.amounts, "amount")].filter(Boolean).join(", ") || "names and other fields", open: "openToCheck" });
    return out;
  } });

  register({ id: "missing", label: "Papers that look missing", rank: 60, lines(caseData) {
    const M = lib("missing-papers"); if (!M) return [];
    return M.all(caseData).filter(s => s.gaps.length).map(s => ({ title: `${s.label}: ${plural(s.gaps.length, "gap")}`, detail: s.gaps.slice(0, 3).map(g => g.label).join(", ") + (s.gaps.length > 3 ? ", …" : ""), open: "openMissingPapers", arg: s.key }));
  } });

  /** [{ id, label, lines: [...] }] in order, only groups with lines */
  function groups(caseData, { now = new Date(), days = 7, inbox = null } = {}) {
    const opts = { now, days, inbox };
    return SOURCES.map(s => ({ id: s.id, label: s.label || s.id, lines: safe(() => s.lines(caseData || {}, opts)) })).filter(g => g.lines.length);
  }
  /** { total, urgent, groups } */
  function summary(caseData, opts = {}) {
    const gs = groups(caseData, opts);
    const lines = gs.flatMap(g => g.lines);
    return { total: lines.length, urgent: lines.filter(l => l.urgent).length, groups: gs };
  }
  /** Plain text for the agent */
  function text(caseData, opts = {}) {
    const s = summary(caseData, opts);
    if (!s.total) return "Nothing is waiting on you.";
    return s.groups.map(g => `${g.label}:\n${g.lines.map(l => `- ${l.title}${l.detail ? ` (${l.detail})` : ""}`).join("\n")}`).join("\n\n");
  }

  return { register, groups, summary, text, SOURCES };
});
