// Phone reminders (#1169): which deadlines and court dates to remind a phone about, and what the notification says.
// The server checks every so often and sends at most one reminder per date per check: the nearest step (7, 3 and 1
// days before by default, and the morning of) that hasn't been sent. If the computer was off on a step's day, the next
// check sends the nearest one still ahead, not every missed one. Pure logic shared by the server and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PhoneReminders = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const DAY_CHOICES = [30, 14, 7, 3, 2, 1];
  const DEFAULTS = { days: [7, 3, 1], morning: true, showTitle: false };
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  /** A phone's choices, cleaned */
  function clean(p) {
    const o = p && typeof p === "object" ? p : {};
    const days = [...new Set((Array.isArray(o.days) ? o.days : DEFAULTS.days).map(Number).filter(n => DAY_CHOICES.includes(n)))].sort((a, b) => b - a);
    return { days, morning: o.morning !== false, showTitle: o.showTitle === true };
  }

  const between = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5);
  /** "court" for a court date, "deadline" for a deadline or response due */
  const kindOf = e => (str(e.uid).startsWith("clerk-") && !/Type:[^\n]*deadline/i.test(str(e.description)) ? "court" : "deadline");
  const keyOf = e => str(e.uid) || `${e.date}|${str(e.title).toLowerCase()}`;

  /**
   * The reminders to send now: [{ key, step, daysLeft, event }]. events are CalendarExport.events; sent is the keys
   * already sent (each "<event key>@<step>"). Every step at or above the one sent goes into `mark`, so a phone that
   * missed a step isn't sent the bigger ones later.
   */
  function due(events, { today, prefs, sent = [] } = {}) {
    const p = clean(prefs);
    const steps = [...p.days, ...(p.morning ? [0] : [])];
    const done = new Set(sent);
    const out = [];
    for (const e of events || []) {
      if (!e || !ISO.test(str(e.date)) || e.date < today) continue;
      const left = between(today, e.date);
      const reach = steps.filter(s => s >= left);
      if (!reach.length) continue;
      const step = Math.min(...reach);
      const key = keyOf(e);
      if (done.has(`${key}@${step}`)) continue;
      out.push({ key, step, daysLeft: left, event: e, mark: reach.map(s => `${key}@${s}`) });
    }
    return out;
  }

  /** Keeps only the sent keys whose date hasn't passed, so the list doesn't grow forever */
  function prune(sent, events, today) {
    const live = new Set((events || []).filter(e => e && str(e.date) >= today).map(keyOf));
    return (sent || []).filter(k => live.has(str(k).replace(/@\d+$/, "")));
  }

  const pretty = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  /** The notification: { title, body, kind, date }. Only the kind and date unless the phone asked for titles */
  function message(r, { showTitle = false } = {}) {
    const kind = kindOf(r.event);
    const what = kind === "court" ? "Court date" : "Deadline";
    const when = r.daysLeft === 0 ? "today" : r.daysLeft === 1 ? "tomorrow" : `in ${r.daysLeft} days`;
    const time = r.event.time ? ` at ${r.event.time}` : "";
    return {
      title: `${what} ${when}`,
      body: showTitle ? `${str(r.event.title).slice(0, 140)}: ${pretty(r.event.date)}${time}.` : `${pretty(r.event.date)}${time}. Open SuperSuit for what it is.`,
      kind, date: r.event.date, tag: `${r.key}`
    };
  }

  return { DAY_CHOICES, DEFAULTS, clean, due, prune, message, kindOf };
});
