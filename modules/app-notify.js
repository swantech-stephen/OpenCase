// App notifications (issue #350): which reminders are due now, for the installed app. Deadlines 7, 3 and 1 days
// before (a missed day still gets the nearest one), new docket entries, each shown once. Pure logic shared by the
// browser and the tests; pwa-setup.js shows them with the browser's own notifications (no push service).
//
//   AppNotify.due(caseData, { now, sent }) -> [{ key, title, body, tag }]   sent: keys already shown
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AppNotify = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const calendar = () => (isNode ? require("./calendar-export") : self.CalendarExport);
  const str = v => (v == null ? "" : String(v));
  const BUCKETS = [1, 3, 7];
  const LONG_BUCKETS = [1, 3, 7, 30, 90];
  const DAY = 86400000;
  // The day on this computer's calendar (UTC would make an evening reminder count from tomorrow)
  const isoDay = d => { const t = new Date(d); return isNaN(t) ? "" : new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

  function due(caseData, { now = new Date(), sent = [] } = {}) {
    const seen = new Set(sent);
    const today = isoDay(now);
    const out = [];
    let events = [];
    try { events = calendar().events(caseData, { now }); } catch { events = []; }
    events.forEach(e => {
      const left = daysBetween(today, e.date);
      // A time limit to file a claim (#449) warns from 90 days out: 90, 30 and 7 days, then 3 and 1
      const buckets = str(e.uid).startsWith("limitations-") ? LONG_BUCKETS : BUCKETS;
      if (left < 0 || left > buckets[buckets.length - 1]) return;
      const bucket = buckets.find(b => left <= b);
      const key = `deadline:${e.uid || `${e.date}:${e.title}`}:${bucket}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ key, tag: `deadline:${e.uid || e.title}`, title: left === 0 ? "Due today" : left === 1 ? "Due tomorrow" : `Due in ${left} days`, body: `${e.date}${e.time ? ` ${e.time}` : ""}: ${str(e.title).slice(0, 200)}` });
    });
    // The evening before a hearing or trial (#506): what to bring and when to arrive are in the court day kit
    const prep = isNode ? (() => { try { return require("./hearing-prep"); } catch { return null; } })() : self.HearingPrep;
    if (prep && new Date(now).getHours() >= 17) {
      let hs = [];
      try { hs = prep.hearings(caseData, { today }); } catch { hs = []; }
      hs.filter(h => daysBetween(today, h.date) === 1).forEach(h => {
        const key = `courtday:${h.key}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ key, tag: key, title: "Court tomorrow", body: `${h.time ? `${h.time} ` : ""}${h.title}${h.location ? `, ${h.location}` : ""}. Open the court day kit for what to bring.`.slice(0, 240) });
      });
    }
    ((caseData && caseData.docketWatch && caseData.docketWatch.entries) || []).forEach(e => {
      if (!e || e.reviewed) return;
      const key = `docket:${e.id || `${e.number}:${e.date}`}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ key, tag: key, title: "New docket entry", body: `${e.number ? `No. ${e.number}: ` : ""}${str(e.text).slice(0, 200)}` });
    });
    return out;
  }

  /** Keeps the list of shown keys from growing forever: only the newest */
  const trim = (sent, max = 500) => sent.slice(-max);

  return { BUCKETS, LONG_BUCKETS, due, trim };
});
