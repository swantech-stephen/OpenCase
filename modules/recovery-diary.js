// Recovery diary (#1161): a daily entry, made at the time, of how an injury changed the day: pain 0 to 10, hours of
// sleep, what the person couldn't do or needed help with, missed work or school, care (appointments, medicine) and a
// note, with photos as exhibits. Written on the computer or from the phone (the Recovery diary phone app). It
// records what the person reports, day by day; it says nothing about what a claim is worth.
//
//   caseData.recoveryDiary = [{ id, on, pain, sleep, couldnt, help, missed, care, note, photos: [exhibit uid],
//     source: "you" | "phone", savedAt }]
//   pain is 0-10 or null (not rated); sleep is hours (0-24, halves) or null.
// Pure logic, no DOM code: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecoveryDiary = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => str(v).replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim().slice(0, n);
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DAY = 86400000;

  /** 0-10, or null when not rated */
  function painOf(v) {
    if (v === "" || v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n) : null;
  }
  /** Hours of sleep to the half hour, or null */
  function sleepOf(v) {
    if (v === "" || v == null) return null;
    const n = Number(str(v).replace(/h(ours?)?$/i, "").trim());
    return Number.isFinite(n) && n >= 0 && n <= 24 ? Math.round(n * 2) / 2 : null;
  }
  const yes = v => v === true || v === "yes" || v === "true" || v === 1;

  const list = caseData => (caseData && Array.isArray(caseData.recoveryDiary) ? caseData.recoveryDiary : []).filter(e => e && e.id && ISO.test(str(e.on)))
    .slice().sort((a, b) => a.on.localeCompare(b.on) || str(a.savedAt).localeCompare(str(b.savedAt)));

  /** A clean entry from what was typed or sent, or { error } */
  function clean(input = {}) {
    const on = str(input.on).slice(0, 10);
    if (!ISO.test(on)) return { error: "Enter the day." };
    const e = {
      on, pain: painOf(input.pain), sleep: sleepOf(input.sleep), couldnt: clip(input.couldnt, 1000), help: clip(input.help, 1000),
      missed: yes(input.missed), care: clip(input.care, 1000), note: clip(input.note, 4000),
      photos: (Array.isArray(input.photos) ? input.photos : []).map(x => clip(x, 80)).filter(Boolean).slice(0, 20)
    };
    if (e.pain == null && e.sleep == null && !e.couldnt && !e.help && !e.missed && !e.care && !e.note && !e.photos.length) return { error: "There's nothing in this entry yet." };
    return { entry: e };
  }

  /** Adds an entry: { entry } or { error } */
  function add(caseData, input = {}, { source = "you", now = new Date() } = {}) {
    const out = clean(input);
    if (out.error) return out;
    if (!Array.isArray(caseData.recoveryDiary)) caseData.recoveryDiary = [];
    const n = caseData.recoveryDiary.reduce((mx, x) => Math.max(mx, Number(str(x && x.id).slice(2)) || 0), 0) + 1;
    const entry = { id: `RD${n}`, ...out.entry, source: source === "phone" ? "phone" : "you", savedAt: (now instanceof Date ? now : new Date(now)).toISOString() };
    caseData.recoveryDiary.push(entry);
    return { entry };
  }

  /** Changes an entry's fields: { entry } or { error } */
  function update(caseData, id, input = {}) {
    const rows = Array.isArray(caseData.recoveryDiary) ? caseData.recoveryDiary : [];
    const old = rows.find(x => x && x.id === id);
    if (!old) return { error: "That entry isn't in the diary." };
    const out = clean({ ...old, ...input });
    if (out.error) return out;
    Object.assign(old, out.entry);
    return { entry: old };
  }

  function remove(caseData, id) {
    const rows = Array.isArray(caseData.recoveryDiary) ? caseData.recoveryDiary : [];
    const i = rows.findIndex(x => x && x.id === id);
    if (i < 0) return false;
    rows.splice(i, 1);
    return true;
  }

  const avg = xs => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

  /**
   * The diary in numbers: { entries, days, from, to, avgPain, worstPain, worstDays, avgSleep, missedDays, helpDays,
   * firstWeekPain, lastWeekPain, gaps } where gaps counts days in the span with no entry.
   */
  function summary(caseData) {
    const rows = list(caseData);
    if (!rows.length) return { entries: 0, days: 0, from: "", to: "", avgPain: null, worstPain: null, worstDays: [], avgSleep: null, missedDays: 0, helpDays: 0, firstWeekPain: null, lastWeekPain: null, gaps: 0 };
    const byDay = new Map();
    rows.forEach(r => { const d = byDay.get(r.on) || []; d.push(r); byDay.set(r.on, d); });
    const days = [...byDay.keys()];
    const dayPain = days.map(d => ({ d, p: Math.max(-1, ...byDay.get(d).map(r => (r.pain == null ? -1 : r.pain))) })).filter(x => x.p >= 0);
    const worst = dayPain.length ? Math.max(...dayPain.map(x => x.p)) : null;
    const from = days[0], to = days[days.length - 1];
    const span = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;
    const within = (d, a, b) => d >= a && d <= b;
    const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
    return {
      entries: rows.length, days: days.length, from, to,
      avgPain: avg(dayPain.map(x => x.p)), worstPain: worst, worstDays: dayPain.filter(x => x.p === worst).map(x => x.d),
      avgSleep: avg(days.map(d => byDay.get(d).find(r => r.sleep != null)).filter(Boolean).map(r => r.sleep)),
      missedDays: days.filter(d => byDay.get(d).some(r => r.missed)).length,
      helpDays: days.filter(d => byDay.get(d).some(r => r.help || r.couldnt)).length,
      firstWeekPain: avg(dayPain.filter(x => within(x.d, from, plus(from, 6))).map(x => x.p)),
      lastWeekPain: span > 7 ? avg(dayPain.filter(x => within(x.d, plus(to, -6), to)).map(x => x.p)) : null,
      gaps: span - days.length
    };
  }

  /** The summary as plain sentences, for the window, the agent and the printout */
  function summaryLines(caseData) {
    const s = summary(caseData);
    if (!s.entries) return [];
    const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    return [
      `${s.days} day${s.days === 1 ? "" : "s"} written down, ${day(s.from)} to ${day(s.to)}${s.gaps ? ` (${s.gaps} day${s.gaps === 1 ? "" : "s"} in between with no entry)` : ""}.`,
      s.avgPain != null ? `Pain averaged ${s.avgPain} of 10; the worst was ${s.worstPain} of 10 (${s.worstDays.slice(0, 3).map(day).join(", ")}${s.worstDays.length > 3 ? ` and ${s.worstDays.length - 3} more` : ""}).` : "",
      s.firstWeekPain != null && s.lastWeekPain != null ? `The first week averaged ${s.firstWeekPain} of 10 and the last week ${s.lastWeekPain} of 10.` : "",
      s.avgSleep != null ? `Sleep averaged ${s.avgSleep} hours.` : "",
      s.missedDays ? `Work or school was missed on ${s.missedDays} day${s.missedDays === 1 ? "" : "s"}.` : "",
      s.helpDays ? `On ${s.helpDays} day${s.helpDays === 1 ? "" : "s"} something couldn't be done or needed help.` : ""
    ].filter(Boolean);
  }

  /** Pain by day as a small SVG line chart (one point per day, the day's highest rating) */
  function chartSvg(caseData, { width = 560, height = 160 } = {}) {
    const rows = list(caseData).filter(r => r.pain != null);
    if (!rows.length) return "";
    const byDay = new Map();
    rows.forEach(r => byDay.set(r.on, Math.max(byDay.get(r.on) ?? -1, r.pain)));
    const days = [...byDay.keys()];
    const t0 = Date.parse(`${days[0]}T00:00:00Z`), t1 = Date.parse(`${days[days.length - 1]}T00:00:00Z`);
    const pad = 28, w = width - pad - 8, h = height - 34;
    const x = d => pad + (t1 > t0 ? ((Date.parse(`${d}T00:00:00Z`) - t0) / (t1 - t0)) * w : w / 2);
    const y = p => 8 + h - (p / 10) * h;
    const pts = days.map(d => `${x(d).toFixed(1)},${y(byDay.get(d)).toFixed(1)}`);
    const grid = [0, 5, 10].map(p => `<line x1="${pad}" x2="${pad + w}" y1="${y(p)}" y2="${y(p)}" class="rd-grid"/><text x="${pad - 6}" y="${y(p) + 4}" text-anchor="end" class="rd-axis">${p}</text>`).join("");
    const label = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    return `<svg class="rd-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Pain from 0 to 10 by day, ${esc(label(days[0]))} to ${esc(label(days[days.length - 1]))}">${grid}` +
      `<polyline points="${pts.join(" ")}" class="rd-line" fill="none"/>${days.map(d => `<circle cx="${x(d).toFixed(1)}" cy="${y(byDay.get(d)).toFixed(1)}" r="3" class="rd-dot"><title>${esc(label(d))}: ${byDay.get(d)} of 10</title></circle>`).join("")}` +
      `<text x="${pad}" y="${height - 6}" class="rd-axis">${esc(label(days[0]))}</text><text x="${pad + w}" y="${height - 6}" text-anchor="end" class="rd-axis">${esc(label(days[days.length - 1]))}</text></svg>`;
  }

  /** The diary as a printable page body: title, summary, chart and one row per entry. labelOf(uid) names a photo's exhibit. */
  function printHtml(caseData, { title = "Recovery diary", labelOf = u => u } = {}) {
    const rows = list(caseData);
    const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    return `<h1>${esc(title)}</h1>
      <p>Written day by day as it happened${rows.some(r => r.source === "phone") ? " (entries marked 📱 were written on the phone and keep the time they were saved)" : ""}.</p>
      <ul>${summaryLines(caseData).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      ${chartSvg(caseData)}
      <table><thead><tr><th>Day</th><th>Pain</th><th>Sleep</th><th>Couldn't do / needed help</th><th>Missed work or school</th><th>Care</th><th>Note</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(day(r.on))}${r.source === "phone" ? " 📱" : ""}</td><td>${r.pain == null ? "" : `${r.pain}/10`}</td><td>${r.sleep == null ? "" : `${r.sleep} h`}</td>
        <td>${esc([r.couldnt, r.help ? `Help: ${r.help}` : ""].filter(Boolean).join(" "))}</td><td>${r.missed ? "Yes" : ""}</td><td>${esc(r.care)}</td>
        <td>${esc(r.note)}${r.photos.length ? ` <em>Photos: ${r.photos.map(u => esc(labelOf(u))).join(", ")}</em>` : ""}</td></tr>`).join("")}
      </tbody></table>`;
  }

  return { list, clean, add, update, remove, painOf, sleepOf, summary, summaryLines, chartSvg, printHtml };
});
