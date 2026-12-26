// Parenting plan (#792): the children (by initials), a regular schedule from common patterns, holidays by even and
// odd years, decision-making, exchanges, and a log of what actually happened at each exchange. Counts overnights
// for each parent (child support worksheets ask for them) and drafts a proposed plan and a parenting-time log.
// Courts decide custody on the child's best interests and many have a required form: this organizes; it doesn't
// advise. Pure: shared with Node tests. "us" is the person using SuperSuit, "them" the other parent.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ParentingPlan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Each pattern is the overnights of one cycle from the start date: A = whoever has the first turn, B = the other.
  const PATTERNS = {
    "alternate-weekends": { label: "Every other weekend (Friday and Saturday nights)", cycle: "AABBBBBBBBBBBB", startDay: 5, detail: "Start on a Friday. The first turn is the weekend parent." },
    "alternate-weekends-midweek": { label: "Every other weekend plus a weeknight", cycle: "AABBBBABBBBBAB", startDay: 5, detail: "Start on a Friday. The first turn is the weekend parent, who also has Thursday nights." },
    "week-on-week-off": { label: "Week on, week off", cycle: "AAAAAAABBBBBBB", detail: "Exchanges once a week." },
    "2-2-3": { label: "2-2-3", cycle: "AABBAAABBAABBB", startDay: 1, detail: "Start on a Monday." },
    "2-2-5-5": { label: "2-2-5-5", cycle: "AABBAAAAABBBBB", startDay: 1, detail: "Start on a Monday. Each parent has the same weeknights every week." },
    "3-4-4-3": { label: "3-4-4-3", cycle: "AAABBBBAAAABBB", detail: "" },
    custom: { label: "Custom", cycle: "", detail: "Type the overnights of one cycle as A and B, for example AABBAAABBAABBB." }
  };
  const DECISIONS = { education: "Education", health: "Health care", religion: "Religious upbringing", activities: "Activities" };
  const DECIDERS = { joint: "Together", us: "Me", them: "The other parent" };
  const OUTCOMES = { happened: "Happened", late: "Late", missed: "Missed", changed: "Changed by agreement" };
  const HOLIDAY_RULES = { even: "Even years (the other parent in odd years)", odd: "Odd years (the other parent in even years)", every: "Every year" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  const other = who => (who === "us" ? "them" : "us");

  function read(caseData) {
    const p = caseData && caseData.parenting && typeof caseData.parenting === "object" ? caseData.parenting : {};
    return {
      children: Array.isArray(p.children) ? p.children : [],
      pattern: p.pattern || "", custom: str(p.custom).toUpperCase().replace(/[^AB]/g, ""), startsOn: p.startsOn || "", first: p.first === "them" ? "them" : "us",
      exchangeTime: p.exchangeTime || "", exchangePlace: p.exchangePlace || "", transport: p.transport || "", communication: p.communication || "",
      holidays: Array.isArray(p.holidays) ? p.holidays : [], decisions: p.decisions && typeof p.decisions === "object" ? p.decisions : {},
      log: Array.isArray(p.log) ? p.log : []
    };
  }
  function store(caseData) {
    if (!caseData.parenting || typeof caseData.parenting !== "object") caseData.parenting = {};
    return caseData.parenting;
  }
  const nextId = (list, prefix) => `${prefix}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(prefix.length)) || 0), 0) + 1}`;

  const FIELDS = ["pattern", "custom", "startsOn", "first", "exchangeTime", "exchangePlace", "transport", "communication"];
  /** Sets schedule fields and decisions; returns { plan } or { error } */
  function set(caseData, fields = {}) {
    if (fields.pattern != null && fields.pattern !== "" && !PATTERNS[fields.pattern]) return { error: `Unknown schedule "${fields.pattern}". Choose one of: ${Object.keys(PATTERNS).join(", ")}.` };
    if (fields.startsOn && !isDate(fields.startsOn)) return { error: "The start date should be YYYY-MM-DD." };
    if (fields.first != null && fields.first !== "" && !["us", "them"].includes(fields.first)) return { error: "first is us or them." };
    if (fields.custom != null && str(fields.custom) && !/^[ABab\s-]+$/.test(str(fields.custom))) return { error: "Type the custom schedule as A and B only." };
    const p = store(caseData);
    FIELDS.forEach(k => { if (fields[k] !== undefined) p[k] = k === "custom" ? str(fields[k]).toUpperCase().replace(/[^AB]/g, "") : str(fields[k]); });
    if (fields.decisions && typeof fields.decisions === "object") {
      for (const [k, v] of Object.entries(fields.decisions)) {
        if (!DECISIONS[k]) return { error: `Unknown decision "${k}". Decisions: ${Object.keys(DECISIONS).join(", ")}.` };
        if (v && !DECIDERS[v]) return { error: `Who decides is joint, us or them.` };
        p.decisions = { ...(p.decisions || {}), [k]: v || "" };
      }
    }
    return { plan: read(caseData) };
  }

  function addChild(caseData, { name, born } = {}) {
    if (!str(name)) return { error: "Enter the child's initials." };
    if (born && !isDate(born)) return { error: "The birth date should be YYYY-MM-DD." };
    const p = store(caseData);
    p.children = Array.isArray(p.children) ? p.children : [];
    const child = { id: nextId(p.children, "C"), name: str(name), born: born || "" };
    p.children.push(child);
    return { child };
  }
  function removeChild(caseData, id) {
    const p = store(caseData);
    const before = (p.children || []).length;
    p.children = (p.children || []).filter(c => c.id !== id);
    return p.children.length !== before;
  }

  /** A holiday: on is MM-DD (every year) or YYYY-MM-DD; nights is how many overnights from that date */
  function addHoliday(caseData, { name, on, nights = 1, rule = "every", to = "us" } = {}) {
    if (!str(name)) return { error: "Name the holiday." };
    if (!/^(\d{4}-)?\d{2}-\d{2}$/.test(str(on))) return { error: "The holiday's date should be MM-DD (every year) or YYYY-MM-DD." };
    if (!HOLIDAY_RULES[rule]) return { error: "rule is even, odd or every." };
    if (!["us", "them"].includes(to)) return { error: "to is us or them." };
    const p = store(caseData);
    p.holidays = Array.isArray(p.holidays) ? p.holidays : [];
    const h = { id: nextId(p.holidays, "H"), name: str(name), on: str(on), nights: Math.max(1, Math.min(14, Number(nights) || 1)), rule, to };
    p.holidays.push(h);
    return { holiday: h };
  }
  function removeHoliday(caseData, id) {
    const p = store(caseData);
    const before = (p.holidays || []).length;
    p.holidays = (p.holidays || []).filter(h => h.id !== id);
    return p.holidays.length !== before;
  }

  function cycleOf(plan) {
    if (plan.pattern === "custom") return plan.custom;
    return PATTERNS[plan.pattern] ? PATTERNS[plan.pattern].cycle : "";
  }

  /** Who has a holiday's nights in a year, or null when the holiday doesn't fall in that year */
  function holidayOwner(h, year) {
    if (/^\d{4}-/.test(h.on) && Number(h.on.slice(0, 4)) !== year) return null;
    if (h.rule === "every") return h.to;
    const even = year % 2 === 0;
    return (h.rule === "even") === even ? h.to : other(h.to);
  }
  function holidayNights(plan, date) {
    const year = Number(date.slice(0, 4));
    for (const h of plan.holidays) {
      for (const y of [year, year - 1]) {
        const owner = holidayOwner(h, y);
        if (!owner) continue;
        const start = /^\d{4}-/.test(h.on) ? h.on : `${y}-${h.on}`;
        if (!isDate(start)) continue;
        const d = (ms(date) - ms(start)) / 86400000;
        if (d >= 0 && d < h.nights) return { who: owner, holiday: h.name };
      }
    }
    return null;
  }

  /** The overnight for each date from `from` for `days` days: [{ date, who, holiday? }]. Empty without a schedule. */
  function calendar(caseData, from, days = 28) {
    const plan = read(caseData), cycle = cycleOf(plan);
    if (!cycle || !isDate(plan.startsOn) || !isDate(from)) return [];
    const out = [];
    for (let i = 0; i < Math.min(days, 800); i++) {
      const date = addDays(from, i);
      const h = holidayNights(plan, date);
      if (h) { out.push({ date, who: h.who, holiday: h.holiday }); continue; }
      const n = Math.round((ms(date) - ms(plan.startsOn)) / 86400000);
      const letter = cycle[((n % cycle.length) + cycle.length) % cycle.length];
      out.push({ date, who: letter === "A" ? plan.first : other(plan.first) });
    }
    return out;
  }

  /** Overnights for each parent over a year from `from` (the start date by default) */
  function overnights(caseData, from) {
    const plan = read(caseData);
    const start = from || plan.startsOn;
    const days = calendar(caseData, start, 365);
    const us = days.filter(d => d.who === "us").length, them = days.length - us;
    return { from: start, days: days.length, us, them, usPct: days.length ? Math.round((us / days.length) * 1000) / 10 : 0, themPct: days.length ? Math.round((them / days.length) * 1000) / 10 : 0 };
  }

  /**
   * Logs an exchange or a scheduled time: { on, who (whose time it was), outcome, minutesLate, note }, and from the
   * Exchange log phone app (#1173) also { time (HH:MM), where, handoff, photos (exhibit ids), source: "phone", loggedAt }
   */
  function logExchange(caseData, { on, who = "us", outcome = "happened", minutesLate, note, time, where, handoff, photos, source, loggedAt } = {}) {
    if (!isDate(on)) return { error: "When was it? (YYYY-MM-DD)" };
    if (!["us", "them"].includes(who)) return { error: "who is us or them: whose parenting time it was." };
    if (!OUTCOMES[outcome]) return { error: `outcome is one of: ${Object.keys(OUTCOMES).join(", ")}.` };
    const p = store(caseData);
    p.log = Array.isArray(p.log) ? p.log : [];
    const entry = { id: nextId(p.log, "L"), on, who, outcome, minutesLate: outcome === "late" ? Math.max(0, Number(minutesLate) || 0) : 0, note: str(note) };
    if (/^\d{2}:\d{2}$/.test(str(time))) entry.time = str(time);
    if (str(where)) entry.where = str(where).slice(0, 200);
    if (str(handoff)) entry.handoff = str(handoff).slice(0, 200);
    if (Array.isArray(photos) && photos.length) entry.photos = photos.map(str).filter(Boolean).slice(0, 8);
    if (source === "phone") { entry.source = "phone"; if (str(loggedAt)) entry.loggedAt = str(loggedAt).slice(0, 40); }
    p.log.push(entry);
    p.log.sort((a, b) => { const x = `${a.on} ${a.time || ""}`, y = `${b.on} ${b.time || ""}`; return x < y ? -1 : x > y ? 1 : 0; });
    return { entry };
  }
  function removeLog(caseData, id) {
    const p = store(caseData);
    const before = (p.log || []).length;
    p.log = (p.log || []).filter(x => x.id !== id);
    return p.log.length !== before;
  }

  /** Totals of the log, for each parent's time */
  function logSummary(caseData) {
    const log = read(caseData).log;
    const blank = () => ({ total: 0, happened: 0, late: 0, missed: 0, changed: 0, minutesLate: 0 });
    const s = { us: blank(), them: blank() };
    log.forEach(x => { const t = s[x.who] || s.us; t.total++; t[x.outcome] = (t[x.outcome] || 0) + 1; t.minutesLate += x.minutesLate || 0; });
    return s;
  }

  /** Entries in a date range (inclusive; either end may be blank), optionally only some outcomes or one parent's time */
  function logBetween(caseData, { from = "", to = "", outcomes = null, who = "" } = {}) {
    return read(caseData).log.filter(x => (!from || x.on >= from) && (!to || x.on <= to) && (!outcomes || !outcomes.length || outcomes.includes(x.outcome)) && (!who || x.who === who));
  }

  /** Counts by month, oldest first: [{ month: "YYYY-MM", us: {…}, them: {…} }] with the same fields as logSummary */
  function byMonth(caseData) {
    const blank = () => ({ total: 0, happened: 0, late: 0, missed: 0, changed: 0, minutesLate: 0 });
    const m = new Map();
    read(caseData).log.forEach(x => {
      const k = String(x.on || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(k)) return;
      if (!m.has(k)) m.set(k, { month: k, us: blank(), them: blank() });
      const t = m.get(k)[x.who === "them" ? "them" : "us"];
      t.total++; t[x.outcome] = (t[x.outcome] || 0) + 1; t.minutesLate += x.minutesLate || 0;
    });
    return [...m.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
  }

  function ageOn(born, on) {
    if (!isDate(born) || !isDate(on)) return null;
    let a = Number(on.slice(0, 4)) - Number(born.slice(0, 4));
    if (on.slice(5) < born.slice(5)) a--;
    return a;
  }

  function warnings(caseData, { now = new Date() } = {}) {
    const plan = read(caseData), today = iso(now.getTime() - now.getTimezoneOffset() * 60000);
    const out = [];
    if (!plan.children.length) out.push("Add the children (initials and birth dates).");
    plan.children.forEach(c => {
      if (/[a-z]{2,}/.test(c.name)) out.push(`Court papers usually show a child by initials only. Consider "${c.name.split(/\s+/).map(w => w[0].toUpperCase()).join(".")}." for ${c.name}.`);
      const age = ageOn(c.born, today);
      if (age != null && age >= 18) out.push(`${c.name} is ${age}. Custody orders generally end at 18; check your state's rule.`);
    });
    if (plan.pattern === "custom" && plan.custom.length < 2) out.push("Type the custom schedule as A and B, one letter per night of the cycle.");
    if (plan.pattern && !isDate(plan.startsOn)) out.push("Enter the date the schedule starts, so the calendar and overnights can be counted.");
    const pat = PATTERNS[plan.pattern];
    if (pat && pat.startDay != null && isDate(plan.startsOn) && new Date(ms(plan.startsOn)).getUTCDay() !== pat.startDay)
      out.push(`This schedule is meant to start on a ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][pat.startDay]}; the start date is a ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date(ms(plan.startsOn)).getUTCDay()]}.`);
    const s = logSummary(caseData);
    if (s.them.missed >= 3) out.push(`The log shows ${s.them.missed} missed times for the other parent. Keep logging each one the day it happens, with any messages about it.`);
    if (plan.pattern) out.push("Many courts have a required parenting plan form. Use this to prepare, and copy it onto the court's form if there is one.");
    return out;
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const nameOf = (who, names) => (who === "us" ? names.us || "Parent 1" : names.them || "Parent 2");

  /** The proposed plan's body. names: { us, them } */
  function planHtml(caseData, names = {}) {
    const plan = read(caseData), pat = PATTERNS[plan.pattern];
    const kids = plan.children.map(c => `${esc(c.name)}${c.born ? `, born ${esc(fmt(c.born))}` : ""}`).join("; ");
    const on = overnights(caseData);
    const parts = [`<h2 style="text-align:center">PROPOSED PARENTING PLAN</h2>`,
      `<p>Children: ${kids || "[children]"}.</p>`,
      `<h3>1. Regular schedule</h3>`,
      pat ? `<p>The children will follow a ${esc(pat.label.toLowerCase())} schedule beginning ${esc(fmt(plan.startsOn) || "[date]")}, with ${esc(nameOf(plan.first, names))} having the first turn${plan.pattern === "custom" ? ` (overnights in each cycle: ${esc(plan.custom)}, where A is ${esc(nameOf(plan.first, names))})` : ""}.</p>` : `<p>[Regular schedule]</p>`,
      on.days ? `<p>Over a year this is ${on.us} overnights (${on.usPct}%) with ${esc(nameOf("us", names))} and ${on.them} overnights (${on.themPct}%) with ${esc(nameOf("them", names))}.</p>` : "",
      `<h3>2. Holidays</h3>`,
      plan.holidays.length ? `<ul>${plan.holidays.map(h => `<li>${esc(h.name)} (${esc(h.on)}, ${h.nights} night${h.nights === 1 ? "" : "s"}): ${h.rule === "every" ? `${esc(nameOf(h.to, names))} every year` : `${esc(nameOf(h.to, names))} in ${h.rule} years, ${esc(nameOf(other(h.to), names))} in ${h.rule === "even" ? "odd" : "even"} years`}.</li>`).join("")}</ul><p>Holiday time takes the place of the regular schedule.</p>` : `<p>[Holidays]</p>`,
      `<h3>3. Decisions</h3>`,
      `<ul>${Object.entries(DECISIONS).map(([k, l]) => `<li>${esc(l)}: ${plan.decisions[k] ? (plan.decisions[k] === "joint" ? "decided together" : `decided by ${esc(nameOf(plan.decisions[k], names))}`) : "[who decides]"}.</li>`).join("")}</ul>`,
      `<h3>4. Exchanges and transportation</h3>`,
      `<p>${plan.exchangeTime || plan.exchangePlace ? `Exchanges take place${plan.exchangeTime ? ` at ${esc(plan.exchangeTime)}` : ""}${plan.exchangePlace ? ` at ${esc(plan.exchangePlace)}` : ""}.` : "[Exchange time and place]"} ${esc(plan.transport)}</p>`,
      `<h3>5. Communication</h3>`,
      `<p>${esc(plan.communication) || "[How the parents will communicate about the children]"}</p>`];
    return parts.filter(Boolean).join("\n");
  }

  /** The parenting-time log, as a table for court */
  function logHtml(caseData, names = {}) {
    const plan = read(caseData), s = logSummary(caseData);
    const notes = x => [x.note, x.handoff ? `Hand-off: ${x.handoff}.` : "", x.where ? `Where: ${x.where}.` : "", x.photos && x.photos.length ? `${x.photos.length} photo${x.photos.length === 1 ? "" : "s"} kept as evidence.` : "", x.source === "phone" ? `Logged on the phone${x.loggedAt ? ` at ${x.loggedAt.replace("T", " ").slice(0, 16)}` : ""}.` : ""].filter(Boolean).map(esc).join(" ");
    const rows = plan.log.map(x => `<tr><td>${esc(fmt(x.on))}${x.time ? `, ${esc(x.time)}` : ""}</td><td>${esc(nameOf(x.who, names))}</td><td>${esc(OUTCOMES[x.outcome])}${x.outcome === "late" && x.minutesLate ? ` (${x.minutesLate} min)` : ""}</td><td>${notes(x)}</td></tr>`).join("");
    const line = who => { const t = s[who]; return `${esc(nameOf(who, names))}'s time: ${t.total} logged, ${t.missed} missed, ${t.late} late${t.minutesLate ? ` (${t.minutesLate} minutes in all)` : ""}, ${t.changed} changed by agreement.`; };
    return `<h2 style="text-align:center">PARENTING TIME LOG</h2>
<p>${line("us")}<br>${line("them")}</p>
<table style="width:100%; border-collapse:collapse" border="1" cellpadding="4"><thead><tr><th>Date</th><th>Whose time</th><th>What happened</th><th>Notes</th></tr></thead><tbody>${rows || `<tr><td colspan="4">No entries yet.</td></tr>`}</tbody></table>
<p>I kept this log at or near the time of each entry.</p>`;
  }

  return { PATTERNS, DECISIONS, DECIDERS, OUTCOMES, HOLIDAY_RULES, read, set, addChild, removeChild, addHoliday, removeHoliday, calendar, overnights, logExchange, removeLog, logSummary, logBetween, byMonth, ageOn, warnings, planHtml, logHtml };
});
