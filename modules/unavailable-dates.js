// Dates I can't make (issue #568): days or ranges the user is unavailable (work, travel, medical, children), with a
// private reason. Warns when a hearing, deposition or other court date lands on one, and when a deadline falls during
// one, and drafts a plain "dates I am unavailable" paragraph for a scheduling report or a letter. The reason is never
// put in the paragraph. Pure logic shared by the browser and the tests.
//
//   UnavailableDates.list(caseData)                        ->  [{ id, from, to, reason }] in date order
//   UnavailableDates.add(caseData, { from, to, reason })   ->  the new range, or null when the dates aren't valid
//   UnavailableDates.remove(caseData, id)                  ->  true when one was removed
//   UnavailableDates.covering(caseData, date)              ->  the range that holds the date, or null
//   UnavailableDates.conflicts(caseData, { today })        ->  [{ kind, date, title, range, advice }]
//   UnavailableDates.paragraph(caseData, { today, party }) ->  "Plaintiff is unavailable on …"
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UnavailableDates = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const str = v => (v == null ? "" : String(v)).trim();
  const isoOf = v => { const s = str(v).slice(0, 10); return ISO.test(s) && !isNaN(Date.parse(s + "T00:00:00Z")) ? s : ""; };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const APPEARANCE = /hearing|conference|trial|deposition|argument|mediation|appear|calendar call|status/i;
  const DEADLINE = /deadline|due|response|file by|brief/i;

  function pretty(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
  }

  function list(caseData) {
    const raw = Array.isArray(caseData && caseData.unavailableDates) ? caseData.unavailableDates : [];
    return raw
      .map(r => r && typeof r === "object" ? { id: str(r.id), from: isoOf(r.from), to: isoOf(r.to) || isoOf(r.from), reason: str(r.reason) } : null)
      .filter(r => r && r.from)
      .map(r => (r.to < r.from ? { ...r, from: r.to, to: r.from } : r))
      .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  }

  function add(caseData, { from, to, reason } = {}) {
    if (!caseData || typeof caseData !== "object") return null;
    let a = isoOf(from), b = isoOf(to) || a;
    if (!a) return null;
    if (b < a) [a, b] = [b, a];
    if (!Array.isArray(caseData.unavailableDates)) caseData.unavailableDates = [];
    const range = { id: `ud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, from: a, to: b, reason: str(reason).slice(0, 200) };
    caseData.unavailableDates.push(range);
    return range;
  }

  function remove(caseData, id) {
    const raw = Array.isArray(caseData && caseData.unavailableDates) ? caseData.unavailableDates : [];
    const i = raw.findIndex(r => r && r.id === id);
    if (i < 0) return false;
    raw.splice(i, 1);
    return true;
  }

  function covering(caseData, date) {
    const d = isoOf(date);
    if (!d) return null;
    return list(caseData).find(r => r.from <= d && d <= r.to) || null;
  }

  const rangeText = r => (r.from === r.to ? pretty(r.from) : `${pretty(r.from)} through ${pretty(r.to)}`);

  /** Court dates and deadlines that land on a date the user can't make, from today on, soonest first */
  function conflicts(caseData, { today = "" } = {}) {
    if (!list(caseData).length) return [];
    const from = isoOf(today);
    const out = [];
    const events = Array.isArray(caseData.clerkCalendarEvents) ? caseData.clerkCalendarEvents : [];
    events.forEach(e => {
      const date = isoOf(e && e.date);
      if (!date || (from && date < from) || e.done) return;
      const text = `${str(e.type)} ${str(e.title)}`;
      if (!APPEARANCE.test(text) || DEADLINE.test(text)) return;
      const range = covering(caseData, date);
      if (!range) return;
      const deposition = /deposition/i.test(text);
      out.push({ kind: deposition ? "deposition" : "hearing", date, title: str(e.title) || str(e.type) || "Court date", range,
        advice: deposition
          ? "Ask the other side now to move the deposition to a date you can make, and confirm the new date in writing."
          : "Ask the court early to reset it: tell the other side, then file the court's request or motion to reschedule. Don't just miss it." });
    });
    const plan = caseData.witnessPlan && caseData.witnessPlan.trialOn && isoOf(caseData.witnessPlan.trialOn);
    if (plan && (!from || plan >= from)) {
      const range = covering(caseData, plan);
      if (range && !out.some(c => c.date === plan)) out.push({ kind: "hearing", date: plan, title: "Trial", range, advice: "Ask the court early to reset the trial date. Don't just miss it." });
    }
    const rules = typeof module === "object" && module.exports ? require("./deadline-rules") : self.DeadlineRules;
    if (rules) {
      rules.list(caseData, from ? { now: from } : undefined).forEach(d => {
        if (d.done || !d.unavailable || (from && d.due < from)) return;
        out.push({ kind: "deadline", date: d.due, title: d.title, range: d.unavailable,
          advice: "Finish it before you're away, or ask for more time now: the other side may agree in writing, or ask the court before the due date." });
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /** The line a deadline gets when its due date falls on a date the user can't make */
  function deadlineNote(range) {
    return `You're unavailable ${range.from === range.to ? "on" : "from"} ${rangeText(range)}. Finish early or ask for more time now.`;
  }

  /** A plain paragraph for a scheduling report or a letter. Reasons stay private. */
  function paragraph(caseData, { today = "", party = "" } = {}) {
    const from = isoOf(today);
    const ranges = list(caseData).filter(r => !from || r.to >= from);
    const who = str(party) || "I";
    const verb = who === "I" ? "am" : "is";
    if (!ranges.length) return `${who} ${verb} not aware of any dates ${who === "I" ? "I am" : `${who} ${verb}`} unavailable at this time.`;
    const items = ranges.map(rangeText);
    const joined = items.length === 1 ? items[0] : items.length === 2 ? `${items[0]} and ${items[1]}` : `${items.slice(0, -1).join("; ")}; and ${items[items.length - 1]}`;
    return `${who} ${verb} unavailable on the following dates: ${joined}. ${who === "I" ? "I ask" : `${who} asks`} that hearings, depositions and other scheduled matters be set on other dates where possible.`;
  }

  return { list, add, remove, covering, conflicts, deadlineNote, paragraph, rangeText, pretty };
});
