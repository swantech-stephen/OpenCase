// Work hours clock (#1175): a time log made at the time, punch by punch (clock in, break, back from break, clock out),
// from the Work hours phone app or typed in. Adds up shifts, days and weeks, lists the weeks over the person's own
// threshold, prints a time sheet with each punch's time and where it came from, and copies weekly hours into the
// unpaid wages tool. It adds up hours; it draws no conclusion about what is owed. Kept as:
//
//   caseData.workClock = { threshold: 40, weekStart: 0, employer: "",
//                          punches: [{ id: "P1", at: "YYYY-MM-DDTHH:MM", punch: in|break|back|out, job, note,
//                                      photos: [exhibit uid], source: "phone"|"typed", loggedAt }] }
//
// Pure logic with no DOM code, shared by the browser (window.WorkClock) and the tests. The shift math lives in
// companion-apps.js (CLOCK), which the phone app also loads, so both show the same totals.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./companion-apps"));
  else root.WorkClock = factory(root.CompanionApps);
})(typeof self !== "undefined" ? self : this, function (CompanionApps) {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const { PUNCHES, AT, shifts: shiftsOf, weekOf, hours } = CompanionApps.CLOCK;
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "");
  const clock = at => { const [h, m] = str(at).slice(11, 16).split(":").map(Number); return Number.isFinite(h) ? `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}` : ""; };

  function read(caseData) {
    const w = caseData && caseData.workClock;
    return { threshold: w && Number(w.threshold) > 0 ? Number(w.threshold) : 40, weekStart: w && Number.isInteger(w.weekStart) && w.weekStart >= 0 && w.weekStart < 7 ? w.weekStart : 0,
      employer: str(w && w.employer), punches: w && Array.isArray(w.punches) ? w.punches : [] };
  }
  function state(caseData) {
    const r = read(caseData);
    caseData.workClock = Object.assign(caseData.workClock && typeof caseData.workClock === "object" ? caseData.workClock : {}, r);
    return caseData.workClock;
  }
  /** Threshold (hours in a week the person wants flagged), the day the workweek starts, the employer */
  function set(caseData, { threshold, weekStart, employer } = {}) {
    const s = state(caseData);
    if (threshold != null && str(threshold) !== "") {
      const n = Number(str(threshold).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(n) || n <= 0 || n > 168) return { error: "The weekly hours to flag should be a number from 1 to 168." };
      s.threshold = Math.round(n * 100) / 100;
    }
    if (weekStart != null && str(weekStart) !== "") {
      const i = /^\d$/.test(str(weekStart)) ? Number(weekStart) : DAYS.findIndex(d => d.toLowerCase().startsWith(str(weekStart).toLowerCase().slice(0, 3)));
      if (!(i >= 0 && i < 7)) return { error: "Which day does the workweek start on? Sunday, Monday and so on." };
      s.weekStart = i;
    }
    if (employer != null) s.employer = str(employer).slice(0, 200);
    return { settings: { threshold: s.threshold, weekStart: s.weekStart, employer: s.employer } };
  }

  /** Adds a punch. The same punch at the same minute is kept once (a phone that sent it twice) */
  function addPunch(caseData, { at, punch, job, note, photos, source = "typed", loggedAt } = {}) {
    const a = str(at).replace(" ", "T").slice(0, 16);
    if (!AT.test(a)) return { error: "When? Give the day and time (YYYY-MM-DD HH:MM)." };
    if (!PUNCHES[punch]) return { error: "Which punch? Clock in, break, back from break or clock out." };
    const s = state(caseData);
    const same = s.punches.find(p => p.at === a && p.punch === punch);
    if (same) {
      if (Array.isArray(photos) && photos.length) same.photos = [...new Set([...(same.photos || []), ...photos.map(str).filter(Boolean)])];
      return { punch: same, duplicate: true };
    }
    const p = { id: `P${s.punches.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`, at: a, punch, job: str(job).slice(0, 120), note: str(note).slice(0, 2000),
      photos: Array.isArray(photos) ? photos.map(str).filter(Boolean).slice(0, 4) : [], source: source === "phone" ? "phone" : "typed" };
    if (loggedAt) p.loggedAt = str(loggedAt).slice(0, 40);
    s.punches.push(p);
    s.punches.sort((x, y) => x.at.localeCompare(y.at));
    return { punch: p };
  }
  function removePunch(caseData, id) {
    const s = state(caseData), n = s.punches.length;
    s.punches = s.punches.filter(p => p.id !== id);
    return s.punches.length < n;
  }
  /** One shift typed at once: in, out and an optional break in minutes */
  function addShift(caseData, { day, start, end, breakMinutes = 0, job, note } = {}) {
    if (!ISO.test(str(day))) return { error: "Which day? (YYYY-MM-DD)" };
    const t = /^\d{1,2}:\d{2}$/;
    if (!t.test(str(start)) || !t.test(str(end))) return { error: "Give the start and end times, like 08:00 and 17:30." };
    const pad = x => str(x).padStart(5, "0");
    const endDay = pad(end) <= pad(start) ? (() => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })() : day;
    const made = [addPunch(caseData, { at: `${day}T${pad(start)}`, punch: "in", job, note })];
    const b = Math.round(Number(breakMinutes) || 0);
    if (b > 0) {
      // The break is put in the middle of the shift; the totals are what matter
      const s0 = Date.UTC(...`${day}T${pad(start)}`.split(/[-T:]/).map((v, i) => (i === 1 ? Number(v) - 1 : Number(v)))), e0 = Date.UTC(...`${endDay}T${pad(end)}`.split(/[-T:]/).map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
      if (b * 60000 >= e0 - s0) return { error: "The break is longer than the shift." };
      const mid = new Date(s0 + (e0 - s0 - b * 60000) / 2), back = new Date(mid.getTime() + b * 60000);
      made.push(addPunch(caseData, { at: mid.toISOString().slice(0, 16), punch: "break" }), addPunch(caseData, { at: back.toISOString().slice(0, 16), punch: "back" }));
    }
    made.push(addPunch(caseData, { at: `${endDay}T${pad(end)}`, punch: "out" }));
    return { punches: made.map(x => x.punch) };
  }

  const inRange = (day, from, to) => (!from || day >= from) && (!to || day <= to);
  /** Shifts (each with its punches), the days and the weeks, between from and to (by the day a shift started) */
  function log(caseData, { from = "", to = "", now = "" } = {}) {
    const s = read(caseData);
    const { shifts, problems } = shiftsOf(s.punches, { now });
    const list = shifts.filter(x => inRange(x.day, from, to));
    const days = [], weeks = [];
    for (const sh of list) {
      let d = days.find(x => x.day === sh.day);
      if (!d) days.push(d = { day: sh.day, minutes: 0, breakMinutes: 0, shifts: [] });
      d.minutes += sh.minutes; d.breakMinutes += sh.breakMinutes; d.shifts.push(sh);
      const wk = weekOf(sh.day, s.weekStart);
      let w = weeks.find(x => x.weekOf === wk);
      if (!w) weeks.push(w = { weekOf: wk, minutes: 0, days: 0 });
      w.minutes += sh.minutes;
    }
    for (const w of weeks) {
      w.days = days.filter(d => weekOf(d.day, s.weekStart) === w.weekOf).length;
      w.hours = hours(w.minutes);
      w.over = Math.max(0, Math.round((w.hours - s.threshold) * 100) / 100);
    }
    for (const d of days) d.hours = hours(d.minutes);
    const total = hours(list.reduce((n, x) => n + x.minutes, 0));
    return { threshold: s.threshold, weekStart: s.weekStart, shifts: list, days, weeks, total, overWeeks: weeks.filter(w => w.over > 0),
      open: list.filter(x => x.open), problems: problems.filter(p => inRange(p.at.slice(0, 10), from, to)) };
  }

  /** Copies each week's hours into the unpaid wages tool, keeping what was paid and any rate already there */
  function toWageClaim(caseData, WageClaim, opts = {}) {
    const l = log(caseData, opts);
    const have = (caseData.wageClaim && Array.isArray(caseData.wageClaim.weeks)) ? caseData.wageClaim.weeks : [];
    const done = [];
    for (const w of l.weeks) {
      const old = have.find(x => x.weekOf === w.weekOf);
      const r = WageClaim.addWeek(caseData, { weekOf: w.weekOf, hours: w.hours, paid: old ? (old.paid / 100).toFixed(2) : "", rate: old && old.rate ? (old.rate / 100).toFixed(2) : "" });
      if (!r.error) done.push({ weekOf: w.weekOf, hours: w.hours, replaced: r.replaced });
    }
    return { weeks: done };
  }

  /** A printable time sheet: each shift's punches, daily and weekly totals, and the weeks over the threshold */
  function sheetHtml(caseData, { from = "", to = "", name = "", exhibitName = null } = {}) {
    const s = read(caseData), l = log(caseData, { from, to });
    const cell = 'style="border:1px solid #999; padding:3px 6px"', r = 'style="border:1px solid #999; padding:3px 6px; text-align:right"';
    const fromPhone = l.shifts.some(sh => sh.punches.some(p => p.source === "phone"));
    const pic = p => (p.photos || []).map(u => (exhibitName ? exhibitName(u) : "")).filter(Boolean).join(", ");
    const rows = l.weeks.map(w => {
      const days = l.days.filter(d => weekOf(d.day, s.weekStart) === w.weekOf);
      return `<tr><td ${cell} colspan="5"><strong>Week of ${esc(longDate(w.weekOf))}</strong></td></tr>` + days.map(d => d.shifts.map(sh => `<tr><td ${cell}>${esc(longDate(d.day))}</td><td ${cell}>${sh.punches.map(p => `${esc(PUNCHES[p.punch])} ${esc(clock(p.at))}${p.at.slice(0, 10) !== d.day ? ` (${esc(p.at.slice(5, 10))})` : ""}${p.source === "phone" ? " ⏱" : ""}${pic(p) ? ` [${esc(pic(p))}]` : ""}`).join("; ")}${sh.open ? "; <em>no clock-out</em>" : ""}</td><td ${cell}>${esc([...new Set(sh.punches.map(p => p.job).filter(Boolean))].join(", "))}</td><td ${r}>${hours(sh.breakMinutes)}</td><td ${r}>${hours(sh.minutes)}</td></tr>`).join("")).join("") +
        `<tr><td ${cell} colspan="4">Total for the week${w.over ? ` (${w.over} over ${l.threshold})` : ""}</td><td ${r}><strong>${w.hours}</strong></td></tr>`;
    }).join("");
    return `<h2 style="text-align:center">TIME SHEET</h2>
<p>${name ? `Worker: ${esc(name)}<br>` : ""}${s.employer ? `Employer: ${esc(s.employer)}<br>` : ""}${from || to ? `Period: ${esc(longDate(from) || "start")} to ${esc(longDate(to) || "latest")}<br>` : ""}Workweek starts on ${DAYS[s.weekStart]}.</p>
<table style="width:100%; border-collapse:collapse; font-size:10pt"><thead><tr><th ${cell}>Day</th><th ${cell}>Punches</th><th ${cell}>Job</th><th ${cell}>Break hours</th><th ${cell}>Hours worked</th></tr></thead><tbody>${rows || `<tr><td ${cell} colspan="5">No shifts in this period.</td></tr>`}</tbody></table>
<p>${l.weeks.length} week${l.weeks.length === 1 ? "" : "s"}, ${l.days.length} day${l.days.length === 1 ? "" : "s"}, ${l.total} hours in all. ${l.overWeeks.length ? `Weeks over ${l.threshold} hours: ${l.overWeeks.map(w => `${esc(longDate(w.weekOf))} (${w.hours})`).join("; ")}.` : `No week over ${l.threshold} hours.`}</p>
${fromPhone ? "<p>⏱ marks a punch made on a phone at the time, with the phone's clock.</p>" : ""}${l.problems.length ? `<p>Gaps in the record: ${l.problems.map(p => esc(p.text)).join(" ")}</p>` : ""}
<p>I kept this record of my hours as I worked them.</p>${name ? `<p>${esc(name)}</p>` : ""}`;
  }

  return { DAYS, read, state, set, addPunch, removePunch, addShift, log, toWageClaim, sheetHtml, clock };
});
