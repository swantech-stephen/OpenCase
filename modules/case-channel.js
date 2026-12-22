// Case channel (#1250): a channel made from your own records, for a spare monitor or a TV (channel.html at /channel).
// It plays segments one after another: what's coming up, the story in order, an exhibit in the spotlight, the photos,
// the numbers, the claims and what's still open, and the everyday records it keeps rolling (notes, the journal, the
// farm log, payments). A card from a record can be added to the case from the channel (card.send). Everything comes from the case; nothing is made up. The order changes
// each day (by a seed) and repeats exactly for the same seed. Optional AI lead-ins are checked against the segment's
// own facts before they're used. No DOM code: the window is channel-screen.js, the workspace side open-case-channel.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseChannel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const g = typeof self !== "undefined" ? self : typeof globalThis !== "undefined" ? globalThis : {};
  const need = (name, file) => g[name] || (typeof require === "function" ? (() => { try { return require(`./${file}`); } catch { return null; } })() : null);

  const SEGMENTS = [
    { id: "review", label: "Week in review (on one day a week)" },
    { id: "today", label: "Today in the case" },
    { id: "countdown", label: "Countdown" },
    { id: "coming", label: "Coming up" },
    { id: "week", label: "This week" },
    { id: "overnight", label: "Overnight" },
    { id: "phone", label: "From the phone" },
    { id: "story", label: "The story so far" },
    { id: "spotlight", label: "Exhibit spotlight" },
    { id: "photos", label: "Photo reel" },
    { id: "numbers", label: "By the numbers" },
    { id: "claims", label: "The claims" },
    { id: "proof", label: "Proof check" },
    { id: "quiz", label: "Know your case (a quiz)", off: true },
    { id: "open", label: "Still open" },
    { id: "yearsago", label: "Years ago today" },
    { id: "notes", label: "Notes (Testify)" },
    { id: "journal", label: "Journal" },
    { id: "farm", label: "Farm log" },
    { id: "records", label: "Records" },
    { id: "money", label: "Money this month" },
    { id: "streak", label: "Keeping records" },
    { id: "loose", label: "Loose ends" },
    { id: "marked", label: "Marked (cards you marked)" }
  ];
  const CARD_SECONDS = 9;
  /** A short, stable fingerprint of a text (not for security): two of the same text match */
  const hash = t => { let h = 5381; const s = String(t == null ? "" : t).replace(/\s+/g, " ").trim(); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const TAG = /#\[([^\]]+)\]/g;
  /** "... cost $412. #[Exhibit 1, Pg 1]" → { text: "... cost $412.", sources: ["Exhibit 1, Pg 1"] } */
  function sourced(text) {
    const sources = [];
    const t = str(text).replace(TAG, (_, s) => { sources.push(s.trim()); return ""; }).replace(/\s+/g, " ").trim();
    return { text: t, sources };
  }

  /** A small seeded random number generator, so the same day plays the same order */
  function rng(seed) {
    let h = 1779033703 ^ str(seed).length;
    for (const ch of str(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
    let a = h >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(list, rand) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  const isoDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dayOf = s => { const t = Date.parse(str(s)); return Number.isFinite(t) ? isoDay(new Date(t)) : ""; };

  /** The party names, to swap for "Plaintiff"/"Defendant" in private-room mode */
  function names(caseData) {
    const info = (caseData && caseData.caseInfo) || {};
    const split = s => str(s).split(/,|\band\b|;/).map(x => x.replace(/\s+/g, " ").trim()).filter(x => x.length > 2);
    const out = [];
    split(info.plaintiff).forEach(n => out.push([n, "Plaintiff"]));
    split(info.defendant).forEach(n => out.push([n, "Defendant"]));
    // first and last names too ("Penelope", "Wolfe"), longest first so "Ulric Wolfe" goes before "Wolfe"
    out.slice().forEach(([n, role]) => {
      const parts = n.split(" ").filter(w => /^[A-Z][a-z'’-]{2,}$/.test(w) && !/^(Inc|LLC|Corp|Company|The|Mr|Mrs|Ms|Dr)$/.test(w));
      if (parts.length > 1) parts.forEach(w => out.push([w, role]));
    });
    return out.sort((a, b) => b[0].length - a[0].length);
  }
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function hide(text, swaps) { let t = str(text); for (const [n, role] of swaps) t = t.replace(new RegExp(`\\b${escRe(n)}\\b`, "gi"), role); return t; }

  const isPrivate = doc => !!(doc && (doc.privileged || doc.sealed || (Array.isArray(doc.tags) && doc.tags.some(t => /privilege|sealed|confidential|private/i.test(str(t && t.name || t))))));

  function exhibitsOf(caseData) {
    const CD = need("CaseDocs", "case-documents");
    try { return CD ? CD.exhibits(caseData) : (caseData.exhibits || []); } catch { return caseData.exhibits || []; }
  }

  // ---- Segments: each returns { id, title, cards: [{ heading, lines, source, image, text }] } or null ----
  const COURT = /hearing|trial|conference|mediation|deposition|calendar call|arraign|court|oral argument|status/i;
  /** Days, hours, minutes and seconds from now until `to` (local "YYYY-MM-DDTHH:MM", or a day: 9 am that day) */
  function countdownParts(to, now = new Date()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(str(to));
    if (!m) return null;
    const at = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0).getTime();
    let ms = at - now.getTime();
    const past = ms < 0; ms = Math.abs(ms);
    const sec = Math.floor(ms / 1000);
    return { past, days: Math.floor(sec / 86400), hours: Math.floor(sec / 3600) % 24, minutes: Math.floor(sec / 60) % 60, seconds: sec % 60 };
  }
  /**
   * The corner countdown (#1292): the nearest date on the calendar within 14 days, kept in a corner over every card.
   * { title, to, date } or null. The screen counts it down itself (days, or hours on the last day).
   */
  const CORNER_DAYS = 14;
  function cornerOf(caseData, now = new Date()) {
    const today = isoDay(now);
    const limit = isoDay(new Date(now.getTime() + CORNER_DAYS * 864e5));
    const e = eventsOf(caseData, now).find(x => x && /^\d{4}-\d{2}-\d{2}$/.test(str(x.date)) && x.date >= today && x.date <= limit);
    if (!e) return null;
    const to = `${e.date}${e.time ? `T${e.time}` : ""}`;
    const p = countdownParts(to, now);
    if (p && p.past) return null;
    return { title: clip(e.title, 60), to, date: e.date };
  }
  /** What the corner says: "3 days" / "5 hours" / "Today" (Spanish: "3 días" / "5 horas" / "Hoy") */
  function cornerText(corner, now = new Date(), lang = "en") {
    const p = corner && countdownParts(corner.to, now);
    if (!p || p.past) return "";
    const es = lang === "es";
    // whole days by the calendar ("9 days" to the 30th from the 21st, whatever the hour); hours on the day itself
    const days = Math.round((Date.parse(`${corner.date}T12:00:00`) - Date.parse(`${isoDay(now)}T12:00:00`)) / 864e5);
    if (days >= 1) return es ? `${days} día${days === 1 ? "" : "s"}` : `${days} day${days === 1 ? "" : "s"}`;
    if (p.days >= 1) return es ? `${p.days} día${p.days === 1 ? "" : "s"}` : `${p.days} day${p.days === 1 ? "" : "s"}`;
    if (p.hours >= 1) return es ? `${p.hours} hora${p.hours === 1 ? "" : "s"}` : `${p.hours} hour${p.hours === 1 ? "" : "s"}`;
    return es ? "Hoy" : "Today";
  }
  function eventsOf(caseData, now) {
    const Cal = need("CalendarExport", "calendar-export");
    try { return Cal ? Cal.events(caseData, { now }) : []; } catch { return []; }
  }

  const build = {
    countdown(caseData, o) {
      const today = isoDay(o.now);
      const ahead = eventsOf(caseData, o.now).filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) && e.date >= today);
      if (!ahead.length) return null;
      const court = ahead.find(e => COURT.test(str(e.title)));
      const next = ahead[0];
      const picks = court && court !== next ? [court, next] : [court || next];
      return { title: "Countdown", cards: picks.map(e => ({
        heading: e === court ? "Next court date" : "Next date on the calendar",
        lines: [clip(e.title, 160), `${e.date}${e.time ? ` at ${e.time}` : ""}`],
        countdown: { to: `${e.date}${e.time ? `T${e.time}` : ""}`, timed: !!e.time }, source: "Calendar", stamp: e.date
      })) };
    },
    // Today in the case (#1271): from 5 pm, what was added or changed today. "Today" is against the case as it was
    // the first time it was opened today (o.dayStart, kept by the workspace), plus records stamped with today's date.
    today(caseData, o) {
      if (o.now.getHours() < 17) return null;
      const day = isoDay(o.now);
      const base = Array.isArray(o.dayStart) ? new Set(o.dayStart) : null;
      const isNew = k => base && !base.has(k);
      const items = [];
      (caseData.timeline || []).forEach((f, index) => {
        if (!f || !str(f.event).trim()) return;
        const h = hash(f.event), s = sourced(f.event);
        if (isNew(`fact:${h}`)) items.push({ kind: "New fact", heading: str(f.date) || "Undated", text: s.text, source: s.sources.join("; ") || "Chronology", open: { to: "fact", index } });
        else if (base && f.status && isNew(`factStatus:${h}:${str(f.status).toLowerCase()}`)) items.push({ kind: "Fact changed", heading: `Now ${f.status}`, text: s.text, source: s.sources.join("; ") || "Chronology", open: { to: "fact", index } });
      });
      exhibitsOf(caseData).forEach(e => {
        if (!e || !e.id) return;
        const stamped = (e.pages || []).some(p => p && p.original && dayOf(p.original.uploadedAt) === day);
        if (isNew(`exhibit:${e.id}`) || stamped) items.push({ kind: "New exhibit", heading: e.id, text: e.userDescription || e.description || ((e.pages || [])[0] || {}).sourceFile || "", source: e.id, open: { to: "exhibit", ref: e.id }, private: isPrivate(e) });
      });
      (caseData.counts || []).forEach((c, index) => { if (c && c.title && isNew(`count:${hash(c.title)}`)) items.push({ kind: "New claim", heading: c.title, text: sourced(c.description).text, source: "Claims", open: { to: "claim", index } }); });
      const T = need("Testify", "testify");
      let notes = []; try { notes = T ? T.list(caseData) : (caseData.testify || []); } catch { notes = []; }
      notes.filter(n => n && !n.archived && (dayOf(n.createdAt || n.at) === day || isNew(`testify:${n.id}`)))
        .forEach(n => items.push({ kind: "New note", heading: `Testify ${n.id}`, text: str(n.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1"), source: `Testify ${n.id}`, open: { to: "testify" } }));
      (Array.isArray(caseData.journal) ? caseData.journal : []).filter(e => e && (dayOf(e.at) === day || isNew(`journal:${e.id}`)))
        .forEach(e => items.push({ kind: "Journal entry", heading: `Journal ${e.id}`, text: e.text, source: `Journal ${e.id}`, open: { to: "journal" } }));
      (caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm.fieldLog : []).filter(e => e && e.id && isNew(`farm:${e.id}`))
        .forEach(e => items.push({ kind: "Farm log", heading: str(e.date) || "Farm log", text: [e.what, e.crop, e.product].filter(Boolean).join(", "), source: `Farm log ${e.id}`, open: { to: "farm" } }));
      (caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : []).filter(l => l && l.id && isNew(`pay:${l.id}`))
        .forEach(l => items.push({ kind: "Payment", heading: str(l.date) || "Payment", text: `${str(l.description)}${Number.isFinite(l.amount) ? `, $${(l.amount / 100).toFixed(2)}` : ""}`, source: l.cite || "Payments", open: { to: "payments" } }));
      eventsOf(caseData, o.now).filter(e => e && e.date && isNew(`date:${e.date}:${hash(e.title)}`))
        .forEach(e => items.push({ kind: "New date", heading: `${e.date}${e.time ? ` at ${e.time}` : ""}`, text: e.title, source: "Calendar", open: { to: "deadlines" } }));
      const shown = items.filter(x => !(o.privacy && x.private));
      if (!shown.length) return null;
      const counts = {};
      shown.forEach(x => { counts[x.kind] = (counts[x.kind] || 0) + 1; });
      const cards = [{ heading: "Today in the case", big: Object.entries(counts).map(([label, n]) => ({ label, value: String(n) })),
        lines: [base ? "Added or changed since the case was first opened today." : "Records dated today."], source: "This case", open: { to: "overview" } }];
      shown.slice(0, 12).forEach(x => cards.push({ heading: `${x.kind}: ${clip(x.heading, 90)}`, lines: [clip(x.text, 260)].filter(Boolean), source: x.source, open: x.open }));
      return { title: "Today in the case", cards };
    },
    // Week in review (#1295): on the day the person picks (Sunday by default), the week's records, money, the dates
    // that just passed and the dates coming next week. Other days it's left out.
    review(caseData, o) {
      const day = Number.isInteger(o.reviewDay) ? o.reviewDay : 0;
      if (day < 0 || o.now.getDay() !== day) return null;
      const today = isoDay(o.now);
      const shift = n => isoDay(new Date(o.now.getFullYear(), o.now.getMonth(), o.now.getDate() + n, 12));
      const from = shift(-6), next = shift(7);
      const cards = [];
      const wk = build.week(caseData, o);
      const pay = (caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : []).filter(l => l && Number.isFinite(l.amount) && str(l.date) >= from && str(l.date) <= today);
      const out = pay.filter(l => (MONEY_KIND[l.kind] || "out") === "out").reduce((n, l) => n + l.amount, 0);
      const inn = pay.filter(l => MONEY_KIND[l.kind] === "in").reduce((n, l) => n + l.amount, 0);
      const money = [out ? `Paid out this week: ${dollars(out)}` : "", inn ? `Money in this week: ${dollars(inn)}` : ""].filter(Boolean);
      if ((wk && wk.cards[0].big.length) || money.length) cards.push({ heading: "The week in review", big: wk ? wk.cards[0].big : [], lines: [`${from} to ${today}`, ...money], source: "This case", open: { to: "overview" } });
      const ev = eventsOf(caseData, o.now).filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)));
      const past = ev.filter(e => e.date >= from && e.date < today);
      if (past.length) cards.push({ heading: "Dates this past week", lines: past.slice(-5).map(e => `${e.date}  ${clip(e.title, 120)}`), source: "Calendar", open: { to: "deadlines" } });
      const ahead = ev.filter(e => e.date >= today && e.date <= next);
      if (ahead.length) cards.push({ heading: "Coming next week", lines: ahead.slice(0, 5).map(e => `${e.date}${e.time ? ` ${e.time}` : ""}  ${clip(e.title, 120)}`), source: "Calendar", open: { to: "deadlines" } });
      return cards.length ? { title: "Week in review", cards } : null;
    },
    week(caseData, o) {
      const today = isoDay(o.now);
      const from = isoDay(new Date(o.now.getTime() - 6 * 864e5));
      const inWeek = d => { const x = dayOf(d); return x && x >= from && x <= today; };
      const T = need("Testify", "testify");
      let notes = []; try { notes = (T ? T.list(caseData) : (caseData.testify || [])).filter(n => n && !n.archived && inWeek(n.at || n.createdAt)); } catch { notes = []; }
      const journal = (Array.isArray(caseData.journal) ? caseData.journal : []).filter(e => e && inWeek(e.at));
      const farm = (caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm.fieldLog : []).filter(e => e && inWeek(e.date));
      const pay = (caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : []).filter(l => l && inWeek(l.date));
      const facts = (caseData.timeline || []).filter(f => f && inWeek(f.date));
      const big = [["Notes", notes.length], ["Journal entries", journal.length], ["Farm log", farm.length], ["Payments", pay.length], ["Facts dated this week", facts.length]]
        .filter(([, n]) => n).map(([label, n]) => ({ label, value: String(n) }));
      if (!big.length) return null;
      const cards = [{ heading: `${from} to ${today}`, big, lines: [], source: "This case" }];
      const latest = [
        ...notes.map(n => ({ at: str(n.at || n.createdAt), what: "Note", text: str(n.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1") })),
        ...journal.map(e => ({ at: str(e.at), what: "Journal", text: e.text })),
        ...farm.map(e => ({ at: str(e.date), what: "Farm log", text: [e.what, e.crop, e.product].filter(Boolean).join(", ") })),
        ...facts.map(f => ({ at: str(f.date), what: "Fact", text: sourced(f.event).text }))
      ].filter(x => str(x.text).trim()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
      latest.forEach(x => cards.push({ heading: `${x.what}, ${x.at.slice(0, 16).replace("T", " ")}`, lines: [clip(x.text, 240)], source: x.what }));
      return { title: "This week", cards };
    },
    // What Night shift found (#1264): in the morning (until noon) after a shift that ended in the last 18 hours, or
    // while one is still running. Everything it found is a suggestion to check; the cards say so.
    overnight(caseData, o) {
      const ns = caseData.nightShift;
      if (!ns || !Array.isArray(ns.jobs) || !ns.jobs.length) return null;
      const NS = need("NightShift", "night-shift");
      if (!NS) return null;
      const now = o.now.getTime();
      const ended = Number(ns.finishedAt) || 0;
      const morning = o.now.getHours() < 12 && ended && now - ended >= 0 && now - ended < 18 * 3600e3;
      if (!ns.active && !morning) return null;
      let r; try { r = NS.report(JSON.parse(JSON.stringify(caseData))); } catch { return null; }
      const done = r.lines.filter(l => l.status === "done").length;
      const big = [["Found to check", r.totals.found], ["Jobs done", done], ["Failed", r.totals.failed]].filter(([k, n]) => n || k === "Found to check").map(([label, n]) => ({ label, value: String(n) }));
      if (r.totals.time) big.push({ label: "Time", value: r.totals.time });
      const cards = [{ heading: r.active ? "Night shift is still working" : "While you were away", big, lines: ["Suggestions to check. Nothing was changed in the case."], source: "Night shift" }];
      r.lines.filter(l => l.found || l.status === "failed" || l.status === "running").slice(0, 7).forEach(l => cards.push({
        heading: l.label,
        lines: [clip(l.text, 260), l.found ? `${l.found} suggestion${l.found === 1 ? "" : "s"} waiting for you to accept or dismiss` : ""].filter(Boolean),
        source: "Night shift"
      }));
      return { title: "Overnight", cards };
    },
    // What the phone apps sent today, still waiting in the inbox (#1266): it's on the channel before anyone sits down
    phone(caseData, o) {
      const box = o.inbox && Array.isArray(o.inbox.items) ? o.inbox : null;
      if (!box) return null;
      const today = isoDay(o.now);
      const local = v => { const d = new Date(str(v)); return Number.isNaN(d.getTime()) ? "" : isoDay(d); };
      const items = box.items.filter(i => i && i.id != null && i.kind !== "sweep" && local(i.receivedAt || i.at) === today)
        .sort((a, b) => str(b.receivedAt || b.at).localeCompare(str(a.receivedAt || a.at))).slice(0, 8);
      if (!items.length) return null;
      const Apps = need("CompanionApps", "companion-apps");
      const files = Array.isArray(box.files) ? box.files : [];
      return { title: "From the phone", cards: items.map(i => {
        const app = Apps && Apps.find ? Apps.find(i.app) : null;
        const name = app ? app.name : str(i.app) || "Phone";
        const when = new Date(str(i.receivedAt || i.at));
        const hm = Number.isNaN(when.getTime()) ? "" : `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
        const pic = !o.privacy && o.fileUrl ? (i.files || []).map(id => files.find(f => f && f.id === id)).find(f => f && /^image\//.test(str(f.type))) : null;
        const text = str(i.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1").trim();
        return { heading: `${name}${hm ? `, ${hm}` : ""}`, lines: [clip(i.title, 160), text && text !== str(i.title) ? clip(text, 240) : ""].filter(Boolean),
          image: pic ? o.fileUrl(pic.id) : "", source: name, send: { to: "inbox", id: i.id, done: false } };
      }) };
    },
    coming(caseData, o) {
      const DD = need("DeadlineDigest", "deadline-digest");
      let d = null; try { d = DD && DD.build(caseData, { now: o.now, prefs: { days: 14 } }); } catch { d = null; }
      const rows = d ? [...d.overdue.map(e => ({ ...e, late: true })), ...d.upcoming] : [];
      // the week ahead, like a forecast: one tile a day with what's due
      const today = isoDay(o.now);
      const days = Array.from({ length: 7 }, (_, k) => isoDay(new Date(o.now.getFullYear(), o.now.getMonth(), o.now.getDate() + k, 12)));
      const evs = eventsOf(caseData, o.now).filter(e => e && days.includes(str(e.date)));
      const forecast = evs.length ? [{ heading: "The week ahead", source: "Calendar", lines: [`${evs.length} date${evs.length === 1 ? "" : "s"} in the next seven days`],
        forecast: days.map(day => {
          const here = evs.filter(e => e.date === day);
          return { day, label: day === today ? "Today" : new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" }), count: here.length, titles: here.slice(0, 2).map(e => clip(e.title, 60)) };
        }) }] : [];
      const cards = rows.slice(0, 8).map(e => {
        const days = Math.round((Date.parse(e.date) - Date.parse(d.today)) / 864e5);
        return { heading: e.late ? "Past due" : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`, lines: [clip(e.title, 160), `${e.date}${e.time ? ` at ${e.time}` : ""}`], source: "Calendar", stamp: e.date };
      });
      return cards.length || forecast.length ? { title: "Coming up", cards: [...forecast, ...cards] } : null;
    },
    story(caseData, o) {
      const facts = (caseData.timeline || []).map((f, i) => ({ f, i, day: dayOf(f.date), ...sourced(f.event) })).filter(x => x.text);
      if (!facts.length) return null;
      facts.sort((a, b) => (a.day || "9999").localeCompare(b.day || "9999") || a.i - b.i);
      const md = isoDay(o.now).slice(5);
      const today = facts.filter(x => x.day && x.day.slice(5) === md);
      // On this day when something happened on today's date; otherwise a run of facts starting at a seeded place
      const start = facts.length > 6 ? Math.floor(o.rand() * (facts.length - 5)) : 0;
      const pick = today.length ? today : facts.slice(start, start + 6);
      return {
        title: today.length ? "On this day" : "The story so far",
        track: pick.map(x => ({ day: x.day, label: str(x.f.date) || "Undated" })),
        cards: pick.map((x, k) => ({ trackAt: k, heading: str(x.f.date) || "Undated", lines: [clip(x.text, 260), x.f.status ? `Status: ${x.f.status}` : ""].filter(Boolean), source: x.sources.join("; "), open: { to: "fact", index: x.i } }))
      };
    },
    spotlight(caseData, o) {
      const ex = exhibitsOf(caseData).filter(e => e && Array.isArray(e.pages) && e.pages.length && !(o.privacy && isPrivate(e)));
      if (!ex.length) return null;
      const e = ex[Math.floor(o.rand() * ex.length)];
      const pages = e.pages.slice(0, 3);
      return {
        title: "Exhibit spotlight",
        cards: pages.map((p, i) => ({
          heading: `${e.id || "Exhibit"}${e.pages.length > 1 ? `, page ${i + 1} of ${e.pages.length}` : ""}`,
          lines: [clip(e.userDescription || e.description || "", 200)].filter(Boolean),
          image: !o.privacy && p.imageBase64 ? (/^data:/.test(p.imageBase64) ? p.imageBase64 : `data:image/jpeg;base64,${p.imageBase64}`) : "",
          text: p.imageBase64 ? "" : clip(p.rawText || "", 1200),
          source: p.pageLabel || e.id || "", open: e.id ? { to: "exhibit", ref: e.id, page: i } : null
        }))
      };
    },
    photos(caseData, o) {
      if (o.privacy) return null;
      const shots = [];
      for (const e of exhibitsOf(caseData)) {
        if (!e || isPrivate(e)) continue;
        for (const p of e.pages || []) if (p && p.imageBase64 && /\.(jpe?g|png|heic|webp)$/i.test(str(p.sourceFile))) shots.push({ e, p });
      }
      if (!shots.length) return null;
      return {
        title: "Photo reel",
        cards: shuffle(shots, o.rand).slice(0, 8).map(({ e, p }) => ({
          heading: e.id || "Photo", lines: [clip(e.userDescription || e.description || p.sourceFile, 160)],
          image: /^data:/.test(p.imageBase64) ? p.imageBase64 : `data:image/jpeg;base64,${p.imageBase64}`, source: p.pageLabel || e.id,
          open: e.id ? { to: "exhibit", ref: e.id, page: e.pages.indexOf(p) } : null
        }))
      };
    },
    numbers(caseData) {
      const lines = [];
      const Dm = need("Damages", "damages");
      try { const t = Dm && Dm.totals(caseData, isoDay(new Date())); if (t && t.total) lines.push(["Damages kept", Dm.money ? Dm.money(t.total) : `$${(t.total / 100).toFixed(2)}`]); } catch {}
      const tl = caseData.timeline || [];
      if (tl.length) {
        const by = s => tl.filter(f => new RegExp(s, "i").test(str(f.status))).length;
        lines.push(["Facts in the timeline", String(tl.length)]);
        if (by("^admit")) lines.push(["Admitted", String(by("^admit"))]);
        if (by("^den")) lines.push(["Denied", String(by("^den"))]);
      }
      const ex = exhibitsOf(caseData);
      if (ex.length) lines.push(["Exhibits", String(ex.length)], ["Pages", String(ex.reduce((n, e) => n + ((e && e.pages) || []).length, 0))]);
      const pay = caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : [];
      if (pay.length) lines.push(["Payments kept", String(pay.length)]);
      if (!lines.length) return null;
      return { title: "By the numbers", cards: [{ heading: "By the numbers", big: lines.map(([k, v]) => ({ label: k, value: v })), lines: [], source: "This case" }] };
    },
    claims(caseData) {
      const counts = (caseData.counts || []).filter(c => c && c.title);
      if (!counts.length) return null;
      return { title: "The claims", cards: counts.slice(0, 10).map((c, i) => { const s = sourced(c.description); return { open: { to: "claim", index: caseData.counts.indexOf(c) }, heading: `Count ${i + 1}: ${clip(c.title, 120)}`, lines: [clip(s.text, 260)].filter(Boolean), source: s.sources.join("; ") }; }) };
    },
    // Years ago today (#1281): what the everyday records hold for this month and day in earlier years
    yearsago(caseData, o) {
      const today = isoDay(o.now), md = today.slice(5), year = Number(today.slice(0, 4));
      const local = v => { const x = str(v).trim(); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : dayOf(x); };
      const items = [];
      const add = (d, rec) => { if (d && d.slice(5) === md && Number(d.slice(0, 4)) < year) items.push({ d, ...rec }); };
      (Array.isArray(caseData.journal) ? caseData.journal : []).forEach(e => { if (e && str(e.text).trim()) add(local(e.at), { kind: "Journal", text: e.text, source: `Journal ${e.id}`, open: { to: "journal" },
        send: e.id ? { to: "journal", id: e.id, done: (caseData.timeline || []).some(f => f && f.journal === e.id) } : null }); });
      const f = caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm : null;
      if (f) f.fieldLog.forEach(e => {
        if (!e) return;
        const field = ((f.fields || []).find(y => y && y.id === e.fieldId) || {}).name || "";
        const what = [str(e.what), e.crop, e.product].filter(Boolean).join(", ");
        if (!what) return;
        add(local(e.date), { kind: "Farm log", text: `${what}${field ? ` on ${field}` : ""}${e.notes ? `. ${str(e.notes)}` : ""}`, source: `Farm log ${e.id || ""}`.trim(), open: { to: "farm" },
          send: e.id ? { to: "fact", key: `farm:${e.id}`, date: str(e.date), event: `Farm log: ${clip(`${what}${field ? ` on ${field}` : ""}`, 400)}`, done: (caseData.timeline || []).some(t => t && t.channelRef === `farm:${e.id}`) } : null });
      });
      (Array.isArray(caseData.testify) ? caseData.testify : []).forEach(n => { if (n && !n.archived && str(n.text).trim()) add(local(n.at || n.createdAt), { kind: "Note", text: n.text, source: `Testify ${n.id}`, open: { to: "testify" },
        send: n.id ? { to: "testify", id: n.id, done: !!(n.sent && n.sent.fact) } : null }); });
      (caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : []).forEach(l => { if (l && str(l.description).trim()) add(local(l.date), { kind: "Payment",
        text: `${str(l.description)}${Number.isFinite(l.amount) ? `, $${(l.amount / 100).toFixed(2)}` : ""}`, source: l.cite || "Payments", open: { to: "payments" },
        send: l.id ? { to: "fact", key: `pay:${l.id}`, date: str(l.date), event: `Payment: ${clip(l.description, 200)}${Number.isFinite(l.amount) ? `, $${(l.amount / 100).toFixed(2)}` : ""}${l.cite ? ` #[${l.cite}]` : ""}`, done: (caseData.timeline || []).some(t => t && t.channelRef === `pay:${l.id}`) } : null }); });
      if (!items.length) return null;
      items.sort((a, b) => b.d.localeCompare(a.d));
      return { title: "Years ago today", cards: items.slice(0, 8).map(x => {
        const n = year - Number(x.d.slice(0, 4));
        const card = { heading: `${n} year${n === 1 ? "" : "s"} ago, ${x.d}`, lines: [clip(x.text, 280), x.kind], source: x.source, open: x.open };
        if (x.send) card.send = x.send;
        return card;
      }) };
    },
    // Loose ends (#1285): records that aren't tied in yet, each with the one press that ties it in
    loose(caseData, o) {
      const cards = [];
      const facts = Array.isArray(caseData.timeline) ? caseData.timeline : [];
      const Ref = need("ExhibitRef", "exhibit-ref");
      const ex = exhibitsOf(caseData).filter(e => e && e.id && !(o.privacy && isPrivate(e)));
      const cited = new Set();
      facts.forEach((f, index) => {
        if (!f) return;
        const sx = sourced(f.event);
        if (!sx.text) return;
        sx.sources.forEach(t => { const hit = Ref ? Ref.resolve(caseData, t) : null; if (hit && hit.kind === "exhibit") cited.add(hit.index); });
        if (!sx.sources.length && !f.journal && !f.testify && !f.channelRef) // a fact made from a note or log has that record behind it
          cards.push({ heading: "A fact with no source", lines: [clip(sx.text, 240), str(f.date) || "Undated"], source: `Fact ${index + 1}`, open: { to: "fact", index } });
      });
      cards.reverse(); // the newest facts first: what was just added is what most needs its source
      const all = exhibitsOf(caseData);
      ex.forEach(e => { const i = all.indexOf(e); if (!cited.has(i)) cards.push({ heading: "An exhibit no fact cites", lines: [e.id, clip(e.userDescription || e.description || "", 200)].filter(Boolean), source: e.id, open: { to: "exhibit", ref: e.id, page: 0 } }); });
      const T = need("Testify", "testify");
      let notes = []; try { notes = T ? T.list(caseData) : (caseData.testify || []); } catch { notes = []; }
      (notes || []).forEach(n => { if (n && n.id && !n.archived && str(n.text).trim() && !(n.sent && n.sent.fact))
        cards.push({ heading: "A note not in the case yet", lines: [clip(n.text, 240), dayOf(n.at || n.createdAt)].filter(Boolean), source: `Testify ${n.id}`, open: { to: "testify" }, send: { to: "testify", id: n.id, done: false } }); });
      (Array.isArray(caseData.journal) ? caseData.journal : []).forEach(e => { if (e && e.id && str(e.text).trim() && !facts.some(f => f && f.journal === e.id))
        cards.push({ heading: "A journal entry not in the case yet", lines: [clip(e.text, 240), dayOf(e.at)].filter(Boolean), source: `Journal ${e.id}`, open: { to: "journal" }, send: { to: "journal", id: e.id, done: false } }); });
      const box = o.inbox && Array.isArray(o.inbox.items) ? o.inbox.items.filter(i => i && i.kind !== "sweep") : [];
      if (box.length) cards.push({ heading: `${box.length} from the phone waiting`, lines: ["Waiting in the phone apps' inbox to be accepted"], source: "Phone apps", open: { to: "inbox" } });
      if (!cards.length) return null;
      // A fair mix: no more than 3 of a kind, 10 in all
      const per = {}, pick = [];
      for (const c of cards) { per[c.heading] = (per[c.heading] || 0) + 1; if (per[c.heading] <= 3 && pick.length < 10) pick.push(c); }
      const n = { facts: cards.filter(c => c.heading === "A fact with no source").length, ex: cards.filter(c => c.heading === "An exhibit no fact cites").length,
        notes: cards.filter(c => /not in the case yet/.test(c.heading)).length };
      return { title: "Loose ends", counts: n, cards: pick };
    },
    // Know your case (#1280): a question from the person's own records, then its answer from the same record. Nothing
    // here comes from a model: the answer is the record the question was made from.
    quiz(caseData, o) {
      const qs = [];
      const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
      const noDates = (t, date) => {
        let x = str(t);
        if (str(date)) x = x.split(str(date)).join("…");
        return x.replace(/\b\d{4}-\d{2}-\d{2}\b/g, "…").replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, "…")
          .replace(new RegExp(`\\b(?:${MONTHS})\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?\\b`, "gi"), "…").replace(/\s+/g, " ").trim();
      };
      (caseData.timeline || []).forEach((f, i) => {
        if (!f || !str(f.date).trim() || !dayOf(f.date)) return;
        const s = sourced(f.event);
        const q = noDates(s.text, f.date);
        if (q.length < 12) return;
        qs.push({ heading: "When did this happen?", lines: [clip(q, 240)], quiz: { answer: str(f.date) }, source: [`Fact ${i + 1}`, ...s.sources].join("; "), open: { to: "fact", index: i } });
      });
      exhibitsOf(caseData).forEach(e => {
        const d = str(e && (e.userDescription || e.description)).trim();
        if (!e || !e.id || d.length < 12 || (o.privacy && isPrivate(e))) return;
        qs.push({ heading: "Which exhibit shows this?", lines: [clip(d.split(str(e.id)).join("…"), 240)], quiz: { answer: str(e.id) }, source: str(e.id), open: { to: "exhibit", ref: e.id } });
      });
      (caseData.counts || []).forEach((c, i) => {
        if (!c || !str(c.title).trim()) return;
        qs.push({ heading: `What does Count ${i + 1} claim?`, lines: [], quiz: { answer: clip(c.title, 160) }, source: `Count ${i + 1}`, open: { to: "claim", index: i } });
      });
      eventsOf(caseData, o.now).filter(e => e && str(e.date) >= isoDay(o.now) && str(e.title).trim()).slice(0, 6).forEach(e => {
        qs.push({ heading: "When is this?", lines: [clip(e.title, 200)], quiz: { answer: `${e.date}${e.time ? ` at ${e.time}` : ""}` }, source: "Calendar" });
      });
      if (!qs.length) return null;
      const pick = shuffle(qs, o.rand).slice(0, 8);
      pick.forEach(c => { c.quiz.after = 7; });
      return { title: "Know your case", cards: pick };
    },
    // Proof check (#1279): each claim's elements from the case board, marked by what proves them
    proof(caseData) {
      const b = caseData.board;
      if (!b || !Array.isArray(b.elements) || !b.elements.length) return null;
      const B = need("CaseBoard", "case-board");
      if (!B || !B.proofChart) return null;
      let chart = [];
      try { chart = B.proofChart(caseData); } catch { return null; }
      const rows = chart.filter(c => c && c.elements && c.elements.length);
      if (!rows.length) return null;
      return { title: "Proof check", cards: rows.slice(0, 10).map(c => {
        const have = c.elements.filter(e => e.status === "admitted" || e.status === "supported").length;
        const meter = c.elements.slice(0, 8).map(e => ({ text: clip(e.text, 140), status: e.status,
          by: clip(e.admissions[0] || e.exhibits[0] || e.facts[0] || e.discovery[0] || (e.against[0] ? `Against it: ${e.against[0]}` : ""), 120) }));
        const n = c.elements.length;
        return { heading: `${c.label}: ${clip(c.title, 110)}`, lines: [`${have} of ${n} element${n === 1 ? "" : "s"} ha${n === 1 ? "s" : "ve"} proof`], meter, source: "Case board" };
      }) };
    },
    open(caseData) {
      const cards = [];
      const UQ = need("UserQuestions", "user-questions");
      try { (UQ ? UQ.open(caseData) : []).slice(0, 4).forEach(q => cards.push({ heading: "A question for you", lines: [clip(q.text, 220)], source: q.about || "", open: { to: "questions" } })); } catch {}
      (caseData.timeline || []).map((f, index) => ({ f, index })).filter(x => x.f && /^den/i.test(str(x.f.status))).slice(0, 4).forEach(({ f, index }) => {
        const s = sourced(f.event);
        cards.push({ heading: "Still in dispute", lines: [clip(s.text, 220), f.response ? clip(f.response, 160) : ""].filter(Boolean), source: s.sources.join("; "), open: { to: "fact", index } });
      });
      return cards.length ? { title: "Still open", cards } : null;
    },
    notes(caseData) {
      const T = need("Testify", "testify");
      let notes = [];
      try { notes = (T ? T.list(caseData) : (caseData.testify || [])).filter(n => n && !n.archived && str(n.text).trim()); } catch { notes = []; }
      notes = notes.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || str(b.at || b.createdAt).localeCompare(str(a.at || a.createdAt))).slice(0, 8);
      if (!notes.length) return null;
      return { title: "Notes", cards: notes.map(n => {
        const tags = str(n.text).match(/#[\p{L}_][\p{L}\p{N}_\-/]*/gu) || [];
        const text = str(n.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1").trim();
        const when = str(n.at || n.createdAt).slice(0, 16).replace("T", " ");
        return { heading: when || "Note", lines: [clip(text, 280), tags.length ? tags.slice(0, 5).join(" ") : ""].filter(Boolean), source: `Testify ${n.id}`,
          send: { to: "testify", id: n.id, done: !!(n.sent && n.sent.fact) } };
      }) };
    },
    journal(caseData) {
      const list = (Array.isArray(caseData.journal) ? caseData.journal : []).filter(e => e && str(e.text).trim());
      if (!list.length) return null;
      return { title: "Journal", cards: list.slice().sort((a, b) => str(b.at).localeCompare(str(a.at))).slice(0, 8).map(e => ({
        heading: str(e.at).slice(0, 16).replace("T", " ") || "Journal",
        lines: [clip(e.text, 280), [e.where ? `At ${e.where}` : "", (e.who || []).length ? `With ${e.who.join(", ")}` : ""].filter(Boolean).join(". ")].filter(Boolean),
        source: `Journal ${e.id}`, send: { to: "journal", id: e.id, done: (caseData.timeline || []).some(f => f && f.journal === e.id) }
      })) };
    },
    farm(caseData) {
      const f = caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm : null;
      if (!f || !f.fieldLog.length) return null;
      const fieldName = id => { const x = (f.fields || []).find(y => y && y.id === id); return x ? x.name : ""; };
      return { title: "Farm log", cards: f.fieldLog.slice().sort((a, b) => str(b.date).localeCompare(str(a.date))).slice(0, 8).map(e => {
        const what = [str(e.what), e.crop, e.product, e.amount ? `${e.amount}${e.rate ? ` at ${e.rate}` : ""}` : ""].filter(Boolean).join(", ");
        const field = fieldName(e.fieldId);
        const event = `${what}${field ? ` on ${field}` : ""}${e.notes ? `. ${str(e.notes)}` : ""}`;
        return { heading: `${e.date || "Undated"}${field ? `, ${field}` : ""}`, lines: [clip(what, 200), e.notes ? clip(e.notes, 200) : ""].filter(Boolean), source: `Farm log ${e.id || ""}`.trim(),
          send: { to: "fact", key: `farm:${e.id}`, date: str(e.date), event: `Farm log: ${clip(event, 400)}`, done: (caseData.timeline || []).some(t => t && t.channelRef === `farm:${e.id}`) } };
      }) };
    },
    // Money this month (#1293): adds up the payments list, this month so far and last month in all. It only adds up
    // what's recorded; it doesn't judge it. A month with nothing in it is left out.
    money(caseData, o) {
      const pay = caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : [];
      const thisMonth = isoDay(o.now).slice(0, 7);
      const d = new Date(o.now.getFullYear(), o.now.getMonth() - 1, 15);
      const lastMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const sums = month => {
        const lines = pay.filter(l => l && Number.isFinite(l.amount) && l.amount > 0 && str(l.date).slice(0, 7) === month);
        const by = k => lines.filter(l => (MONEY_KIND[l.kind] || "out") === k).reduce((n, l) => n + l.amount, 0);
        return { lines, out: by("out"), in: by("in"), billed: by("billed") };
      };
      const now = sums(thisMonth), before = sums(lastMonth);
      const big = m => [["Paid out", m.out], ["Money in", m.in], ["Billed", m.billed]].filter(([, v]) => v).map(([label, v]) => ({ label, value: dollars(v) }));
      const cards = [];
      if (now.lines.length) {
        const ups = [["Paid out", "out"], ["Money in", "in"], ["Billed", "billed"]].filter(([, k]) => before.lines.length && now[k] > before[k])
          .map(([label, k]) => `${label} is ${dollars(now[k] - before[k])} more than all of last month`);
        cards.push({ heading: "This month so far", big: big(now), lines: [`${now.lines.length} line${now.lines.length === 1 ? "" : "s"} recorded, ${thisMonth}`, ...ups], source: "Payments", open: { to: "payments" } });
        const top = now.lines.slice().sort((a, b) => b.amount - a.amount).slice(0, 3);
        cards.push({ heading: "The biggest this month", lines: top.map(l => `${dollars(l.amount)}  ${clip(l.description || "(no description)", 90)}, ${l.date}`), source: top.map(l => l.cite).filter(Boolean).slice(0, 3).join("; ") || "Payments", open: { to: "payments" } });
      }
      if (before.lines.length) cards.push({ heading: "Last month in all", big: big(before), lines: [`${before.lines.length} line${before.lines.length === 1 ? "" : "s"} recorded, ${lastMonth}`], source: "Payments", open: { to: "payments" } });
      return cards.length ? { title: "Money this month", cards } : null;
    },
    // Keeping records (#1294): how steadily the everyday records are kept. Counts records only.
    streak(caseData, o) {
      const k = streakOf(caseData, o.now);
      if (!k) return null;
      const lines = [`${k.week} record${k.week === 1 ? "" : "s"} in the last 7 days, ${k.weekBefore} the 7 days before`];
      if (!k.current && k.last) lines.push(`Last record: ${k.last}`);
      return { title: "Keeping records", cards: [{ heading: k.current >= 2 ? "Days in a row with a record" : "Keeping records", lines,
        big: [{ label: "Days in a row", value: String(k.current) }, { label: "Longest run", value: String(k.longest) }, { label: "This week", value: String(k.week) }],
        source: "Journal, Testify and the farm log" }] };
    },
    // Marked (#1300): the cards marked with M come back, newest first, until they're dealt with (Done, D)
    marked(caseData) {
      const localStamp = at => { const d = new Date(at); return Number.isNaN(d.getTime()) ? "" : `${isoDay(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
      const list = (Array.isArray(caseData.channelMarks) ? caseData.channelMarks : []).filter(m => m && m.heading).slice(0, 10);
      if (!list.length) return null;
      return { title: "Marked", cards: list.map(m => ({ heading: clip(m.heading, 200), marked: true, unmark: str(m.id),
        lines: [clip(m.line, 300), `Marked ${localStamp(m.at)}${m.from === "tv" ? " on the TV" : ""}, from ${clip(m.segTitle || m.seg, 80)}`].filter(Boolean),
        source: clip(m.source, 200) || "Marked", open: m.open && typeof m.open.to === "string" ? m.open : null })) };
    },
    records(caseData, o) {
      const cards = [];
      const R = need("Renewals", "renewals");
      try {
        const today = isoDay(o.now);
        (R ? R.list(caseData) : []).filter(r => r && !r.done && r.due).sort((a, b) => str(a.due).localeCompare(str(b.due))).slice(0, 4)
          .forEach(r => cards.push({ heading: r.due < today ? "Renewal past due" : "Renewal coming", lines: [clip(r.title, 160), r.due], source: "Renewals", open: { to: "renewals" } }));
      } catch {}
      const pay = caseData.payments && Array.isArray(caseData.payments.lines) ? caseData.payments.lines : [];
      pay.slice().sort((a, b) => str(b.date).localeCompare(str(a.date))).slice(0, 3).forEach(l => cards.push({
        heading: "Payment", open: { to: "payments" }, lines: [clip(l.description, 160), `${l.date || ""}${Number.isFinite(l.amount) ? `  $${(l.amount / 100).toFixed(2)}` : ""}`.trim()], source: l.cite || "Payments",
        send: l.id ? { to: "fact", key: `pay:${l.id}`, date: str(l.date), event: `Payment: ${clip(l.description, 200)}${Number.isFinite(l.amount) ? `, $${(l.amount / 100).toFixed(2)}` : ""}${l.cite ? ` #[${l.cite}]` : ""}`, done: (caseData.timeline || []).some(t => t && t.channelRef === `pay:${l.id}`) } : undefined
      }));
      return cards.length ? { title: "Records", cards } : null;
    }
  };

  // ---- The channel in Spanish (#1261) ----
  // Only the channel's own words are translated (titles, headings, labels, the crawl, the screen's buttons); the
  // person's records (notes, facts, journal, titles of dates) are never changed.
  const ES = {
    "Countdown": "Cuenta regresiva", "Money this month": "El dinero este mes", "Marked": "Marcadas", "Marked (cards you marked)": "Marcadas (las tarjetas que marcó)", "Week in review": "Resumen de la semana", "The week in review": "La semana en resumen",
    "Dates this past week": "Fechas de esta semana que pasó", "Coming next week": "Lo que viene la próxima semana", "Week in review (on one day a week)": "Resumen de la semana (un día por semana)", "Keeping records": "Llevar los registros", "Days in a row with a record": "Días seguidos con un registro",
    "Days in a row": "Días seguidos", "Longest run": "La racha más larga", "Journal, Testify and the farm log": "Diario, Testify y el registro de la granja", "This month so far": "Este mes hasta ahora", "The biggest this month": "Lo más grande este mes",
    "Last month in all": "Todo el mes pasado", "Paid out": "Pagado", "Money in": "Dinero recibido", "Billed": "Facturado", "From the phone": "Desde el teléfono", "Overnight": "Durante la noche", "Night shift": "Turno de noche",
    "Night shift is still working": "El turno de noche sigue trabajando", "While you were away": "Mientras no estaba",
    "Found to check": "Para revisar", "Jobs done": "Trabajos hechos", "Failed": "Fallaron", "Time": "Tiempo", "Coming up": "Próximamente", "Proof check": "Revisión de pruebas", "Know your case": "Conozca su caso", "Loose ends": "Cabos sueltos", "A fact with no source": "Un hecho sin fuente",
    "An exhibit no fact cites": "Una prueba que ningún hecho cita", "A note not in the case yet": "Una nota que aún no está en el caso",
    "A journal entry not in the case yet": "Una entrada del diario que aún no está en el caso", "Waiting in the phone apps' inbox to be accepted": "Esperando en la bandeja de las aplicaciones del teléfono", "Phone apps": "Aplicaciones del teléfono", "Years ago today": "Un día como hoy, años atrás", "Note": "Nota", "Payment": "Pago", "When did this happen?": "¿Cuándo pasó esto?",
    "Which exhibit shows this?": "¿Qué prueba muestra esto?", "When is this?": "¿Cuándo es esto?", "Case board": "Tablero del caso", "This week": "Esta semana", "The story so far": "La historia hasta ahora",
    "On this day": "Un día como hoy", "Exhibit spotlight": "Prueba destacada", "Photo reel": "Fotos", "By the numbers": "En números",
    "The claims": "Las demandas", "Still open": "Pendiente", "Notes": "Notas", "Notes (Testify)": "Notas (Testify)", "Journal": "Diario",
    "Farm log": "Registro de la granja", "Records": "Registros", "Next court date": "Próxima fecha en el tribunal",
    "Next date on the calendar": "Próxima fecha en el calendario", "Calendar": "Calendario", "This case": "Este caso",
    "Journal entries": "Entradas del diario", "Payments": "Pagos", "Facts dated this week": "Hechos de esta semana", "Note": "Nota", "Fact": "Hecho",
    "The week ahead": "La semana que viene", "Today": "Hoy", "Tomorrow": "Mañana", "Past due": "Vencido", "Undated": "Sin fecha",
    "Exhibit": "Prueba", "Photo": "Foto", "Damages kept": "Daños anotados", "Facts in the timeline": "Hechos en la cronología",
    "Admitted": "Admitidos", "Denied": "Negados", "Exhibits": "Pruebas", "Pages": "Páginas", "Payments kept": "Pagos anotados",
    "A question for you": "Una pregunta para usted", "Still in dispute": "Todavía en disputa", "Renewal past due": "Renovación vencida",
    "Renewal coming": "Renovación próxima", "Renewals": "Renovaciones", "Payment": "Pago", "On the channel": "En el canal", "Today in the case": "Hoy en el caso",
    "New fact": "Hecho nuevo", "Fact changed": "Hecho cambiado", "New exhibit": "Prueba nueva", "New claim": "Demanda nueva", "New note": "Nota nueva",
    "Journal entry": "Entrada del diario", "New date": "Fecha nueva",
    "Added or changed since the case was first opened today.": "Añadido o cambiado desde que se abrió el caso hoy por primera vez.",
    "Records dated today.": "Registros con fecha de hoy."
  };
  const ES_UI = {
    "On the channel": "En el canal", "Now": "Ahora", "Next": "Siguiente", "Up next": "A continuación", "Just in": "Recién llegado",
    "Passed": "Ya pasó", "Today": "Hoy", "days": "días", "hours": "horas", "minutes": "minutos", "seconds": "segundos",
    "day": "día", "hour": "hora", "minute": "minuto", "second": "segundo", "cards": "tarjetas", "minutes long": "minutos",
    "Play": "Reproducir", "Pause": "Pausa", "Voice on": "Voz activada", "Voice off": "Voz desactivada", "Sound on": "Sonido activado",
    "Sound off": "Sonido desactivado", "Dim at night": "Atenuar de noche", "Bright all night": "Brillante toda la noche",
    "Full screen (F)": "Pantalla completa (F)", "Add to the case (A)": "Añadir al caso (A)", "Adding…": "Añadiendo…", "Added.": "Añadido.",
    "Done (D)": "Hecho (D)", "Done ✓": "Hecho ✓", "Done. The mark is cleared.": "Hecho. Se quitó la marca.", "Couldn't clear the mark.": "No se pudo quitar la marca.",
    "Mark (M)": "Marcar (M)", "Marked ✓": "Marcada ✓", "Marked. It's in the Marked list of the Case channel window.": "Marcada. Está en la lista Marcadas de la ventana del canal.",
    "Couldn't mark it.": "No se pudo marcar.",
    "In the case": "En el caso", "Nothing to play yet": "Todavía no hay nada que mostrar",
    "Add facts, exhibits or dates to the case and the channel fills itself.": "Añada hechos, pruebas o fechas al caso y el canal se llena solo.",
    "Source": "Fuente", "Record": "Grabar", "Record a loop": "Grabar una vuelta",
    "Plays one pass of the channel into a video you can show someone. It records in real time, so the window has to stay open.": "Reproduce una vuelta del canal en un video que puede mostrar a alguien. Graba en tiempo real, así que la ventana debe quedar abierta.",
    "Uses the TV link's choices.": "Usa las opciones del enlace de TV.",
    "Private room: \"Plaintiff\" and \"Defendant\" instead of names, and no pictures or private exhibits": "Sala privada: \"Demandante\" y \"Demandado\" en lugar de nombres, sin fotos ni pruebas privadas",
    "Length": "Duración", "The whole loop (up to 15 minutes)": "La vuelta completa (hasta 15 minutos)", "The first 2 minutes": "Los primeros 2 minutos",
    "Recording preview": "Vista previa de la grabación", "Start recording": "Empezar a grabar", "Stop": "Detener", "Save the video": "Guardar el video",
    "Add to the case": "Añadir al caso", "Close": "Cerrar", "Getting the channel ready…": "Preparando el canal…", "Recording": "Grabando",
    "card": "tarjeta", "Done": "Listo", "Record again": "Grabar otra vez", "Ask (Q)": "Preguntar (Q)", "Open in the case (O)": "Abrir en el caso (O)", "Opened in the case.": "Abierto en el caso.", "Answer": "Respuesta", "Think of the answer…": "Piense en la respuesta…"
  };
  /**
   * Keeping records (#1294): days with a journal entry, Testify note or farm log line. current: days in a row up to
   * today (today without a record yet doesn't break it until the day is over); longest; records in the last 7 days
   * and the 7 before. null with no records at all.
   */
  function streakOf(caseData, now = new Date()) {
    const local = v => { const x = str(v).trim(); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : dayOf(x); };
    const all = [];
    (Array.isArray(caseData.journal) ? caseData.journal : []).forEach(e => { if (e && str(e.text).trim()) all.push(local(e.at)); });
    (Array.isArray(caseData.testify) ? caseData.testify : []).forEach(n => { if (n && str(n.text).trim()) all.push(local(n.at || n.createdAt)); });
    const f = caseData.farm && Array.isArray(caseData.farm.fieldLog) ? caseData.farm.fieldLog : [];
    f.forEach(e => { if (e) all.push(local(e.date)); });
    const today = isoDay(now);
    const days = all.filter(d => d && d <= today);
    if (!days.length) return null;
    const set = new Set(days);
    const shift = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return isoDay(x); };
    let current = 0;
    for (let d = set.has(today) ? today : shift(today, -1); set.has(d); d = shift(d, -1)) current++;
    const sorted = [...set].sort();
    let longest = 0, run = 0;
    sorted.forEach((d, i) => { run = i && shift(sorted[i - 1], 1) === d ? run + 1 : 1; longest = Math.max(longest, run); });
    const from = shift(today, -6), before = shift(today, -13);
    return { current, longest, week: days.filter(d => d >= from).length, weekBefore: days.filter(d => d >= before && d < from).length, last: sorted[sorted.length - 1] };
  }
  /** Payments kinds (payments.js): paid out, money in, or billed (an invoice isn't money moved yet) */
  const MONEY_KIND = { payment: "out", receipt: "out", deposit: "in", invoice: "billed" };
  const dollars = cents => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const ES_LINES = [
    [/^(Paid out|Money in) this week: (.+)$/, m => `${ES[m[1]]} esta semana: ${m[2]}`],
    [/^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/, m => `Del ${m[1]} al ${m[2]}`],
    [/^(\d+) records? in the last 7 days, (\d+) the 7 days before$/, m => `${m[1]} registro${m[1] === "1" ? "" : "s"} en los últimos 7 días, ${m[2]} en los 7 días anteriores`],
    [/^Marked (\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?)( on the TV)?, from (.+)$/, m => `Marcada ${m[1]}${m[2] ? " en la TV" : ""}, de ${word(m[3], "es")}`],
    [/^Last record: (.+)$/, m => `Último registro: ${m[1]}`],
    [/^(\d+) lines? recorded, (\d{4}-\d{2})$/, m => `${m[1]} línea${m[1] === "1" ? "" : "s"} registrada${m[1] === "1" ? "" : "s"}, ${m[2]}`],
    [/^(Paid out|Money in|Billed) is (\$[\d,.]+) more than all of last month$/, m => `${ES[m[1]]}: ${m[2]} más que todo el mes pasado`],
    [/^Suggestions to check\. Nothing was changed in the case\.$/, () => "Sugerencias para revisar. No se cambió nada en el caso."],
    [/^Now (.+)$/, m => `Ahora ${m[1]}`],
    [/^(\d+) suggestions? waiting for you to accept or dismiss$/, m => `${m[1]} sugerencia${m[1] === "1" ? "" : "s"} esperando que las acepte o descarte`],
    [/^Status: (.+)$/, m => `Estado: ${m[1]}`],
    [/^(\d{4}-\d{2}-\d{2}) at (\d{1,2}:\d{2})$/, m => `${m[1]} a las ${m[2]}`],
    [/^(\d+) of (\d+) elements? ha(?:s|ve) proof$/, m => `${m[1]} de ${m[2]} elemento${m[2] === "1" ? "" : "s"} con prueba`],
    [/^(\d+) dates? in the next seven days$/, m => `${m[1]} fecha${m[1] === "1" ? "" : "s"} en los próximos siete días`]
  ];
  const ES_HEADINGS = [
    [/^In (\d+) days$/, m => `En ${m[1]} días`],
    [/^Count (\d+): (.*)$/, m => `Demanda ${m[1]}: ${m[2]}`],
    [/^(\d+) from the phone waiting$/, m => `${m[1]} del teléfono esperando`],
    [/^(\d+) years? ago, (.*)$/, m => `Hace ${m[1]} año${m[1] === "1" ? "" : "s"}, ${m[2]}`],
    [/^What does Count (\d+) claim\?$/, m => `¿Qué reclama la demanda ${m[1]}?`],
    [/^Fact (\d+)(.*)$/, m => `Hecho ${m[1]}${m[2]}`],
    [/^Count (\d+)$/, m => `Demanda ${m[1]}`],
    [/^(New fact|Fact changed|New exhibit|New claim|New note|Journal entry|Farm log|Payment|New date): (.*)$/, m => `${ES[m[1]]}: ${m[2].replace(/^Now /, "Ahora ")}`],
    [/^(.*), page (\d+) of (\d+)$/, m => `${m[1]}, página ${m[2]} de ${m[3]}`],
    [/^(Note|Journal|Farm log|Fact), (.*)$/, m => `${ES[m[1]]}, ${m[2]}`],
    [/^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/, m => `Del ${m[1]} al ${m[2]}`],
    [/^(Testify|Journal|Farm log) (.+)$/, m => `${m[1] === "Testify" ? "Testify" : ES[m[1]]} ${m[2]}`]
  ];
  const ES_TICKER = [
    [/^Next: (.*), (today|tomorrow|in (\d+) days) \((.*)\)$/, m => `Siguiente: ${m[1]}, ${m[2] === "today" ? "hoy" : m[2] === "tomorrow" ? "mañana" : `en ${m[3]} días`} (${m[4]})`],
    [/^(\d+) facts? in the timeline(.*)$/, m => `${m[1]} hecho${m[1] === "1" ? "" : "s"} en la cronología${m[2].replace(/(\d+) admitted/, "$1 admitidos").replace(/(\d+) denied/, "$1 negados")}`],
    [/^(\d+) exhibits?, (\d+) pages$/, m => `${m[1]} prueba${m[1] === "1" ? "" : "s"}, ${m[2]} páginas`],
    [/^(\d+) claims? in the case$/, m => `${m[1]} demanda${m[1] === "1" ? "" : "s"} en el caso`],
    [/^This week: (.*)$/, m => `Esta semana: ${m[1].split(", ").map(x => { const k = x.match(/^(\d+) (.*)$/); if (!k) return x; const en = Object.keys(ES).find(e => e.toLowerCase() === k[2]); return `${k[1]} ${en ? ES[en].toLowerCase() : k[2]}`; }).join(", ")}`],
    [/^Damages kept: (.*)$/, m => `Daños anotados: ${m[1]}`],
    [/^(\d+) questions? waiting for you$/, m => `${m[1]} pregunta${m[1] === "1" ? "" : "s"} esperando su respuesta`]
  ];
  // Segments that play only when chosen (#1280)
  const OFF = new Set(SEGMENTS.filter(s => s.off).map(s => s.id));

  // A schedule by time of day (#1286): the morning show, the person's own lineup through the day, the evening recap.
  // Hours are local, from (inclusive) to (exclusive); the evening wraps past midnight. include null = the person's own.
  const BLOCKS = [
    { id: "morning", title: "Morning show", es: "Programa de la mañana", from: 5, to: 11, include: ["countdown", "coming", "week", "overnight", "phone", "open", "records"] },
    { id: "day", title: "Through the day", es: "Durante el día", from: 11, to: 17, include: null },
    { id: "evening", title: "Evening recap", es: "Resumen de la noche", from: 17, to: 5, include: ["today", "countdown", "overnight", "yearsago", "journal", "notes", "farm", "loose"] }
  ];
  /** The block on at `now` */
  function blockAt(now = new Date()) {
    const h = now.getHours();
    return BLOCKS.find(b => (b.from < b.to ? h >= b.from && h < b.to : h >= b.from || h < b.to)) || BLOCKS[1];
  }
  const hourLabel = (h, lang) => (lang === "es" ? `${String(h).padStart(2, "0")}:00` : `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`);
  // How the proof check marks an element (#1279)
  const MARKS = { admitted: "Admitted", supported: "Supported", disputed: "Disputed", none: "No proof yet" };
  const ES_MARKS = { admitted: "Admitido", supported: "Con apoyo", disputed: "En disputa", none: "Sin prueba aún" };
  const LANGS = ["en", "es"];
  function byRules(text, rules) {
    for (const [re, fn] of rules) { const m = str(text).match(re); if (m) return fn(m); }
    return null;
  }
  /** One of the channel's own words in the language, or the text as it was (a record's own words stay as written) */
  function word(text, lang, rules = []) {
    if (lang !== "es" || !text) return text;
    return ES[text] || byRules(text, rules) || text;
  }
  /** The screen's own words (buttons, labels) for a language: the table the window looks words up in */
  function uiWords(lang) { return lang === "es" ? { ...ES_UI } : {}; }
  function localizeSegment(seg, lang, now) {
    if (lang !== "es") return;
    seg.title = word(seg.title, lang);
    if (seg.track) seg.track = seg.track.map(t => ({ ...t, label: word(t.label, lang) }));
    seg.cards.forEach(c => {
      c.heading = word(c.heading, lang, ES_HEADINGS);
      c.source = word(c.source, lang, ES_HEADINGS);
      c.lines = (c.lines || []).map(l => byRules(l, ES_LINES) || l);
      if (c.big) c.big = c.big.map(b => ({ ...b, label: word(b.label, lang) }));
      if (c.quiz) c.quiz = { ...c.quiz, answer: byRules(c.quiz.answer, ES_LINES) || c.quiz.answer };
      if (c.forecast) c.forecast = c.forecast.map(f => ({ ...f, label: f.label === "Today" ? "Hoy" : new Date(`${f.day}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short" }) }));
    });
  }

  /** The narration for a card, read aloud: plain sentences from what's on the screen */
  function say(seg, card, now = new Date(), lang = "en") {
    if (card.countdown) {
      const p = countdownParts(card.countdown.to, now);
      const n = p ? p.days : 0;
      if (lang === "es") return `${card.heading}: ${(card.lines || [])[0] || ""}. ${p && !p.past ? (n === 0 ? "Hoy." : `Falta${n === 1 ? "" : "n"} ${n} día${n === 1 ? "" : "s"}.`) : ""}`.trim();
      return `${card.heading}: ${(card.lines || [])[0] || ""}. ${p && !p.past ? (n === 0 ? "Today." : `${n} day${n === 1 ? "" : "s"} away.`) : ""}`.trim();
    }
    if (card.big) return `${seg.title}. ${card.big.map(b => `${b.label}: ${b.value}`).join(". ")}.`;
    if (card.quiz) return [card.heading, ...(card.lines || [])].filter(Boolean).join(" ").replace(/\.\./g, ".");
    if (card.meter) {
      const lab = m => (lang === "es" ? ES_MARKS : MARKS)[m.status] || m.status;
      return `${card.heading}. ${(card.lines || [])[0] || ""}. ${card.meter.map(m => `${m.text}: ${lab(m).toLowerCase()}`).join(". ")}.`.replace(/\.\./g, ".");
    }
    return [card.heading, ...(card.lines || [])].filter(Boolean).join(". ").replace(/\.\./g, ".");
  }

  /**
   * The program: { seed, made, segments: [{ id, title, lead, cards: [{ ..., say, seconds }] }] }.
   * include: segment ids to play (default all); privacy: hide names, pictures and private exhibits.
   */
  function program(caseData, { now = new Date(), seed = "", include = null, privacy = false, cardSeconds = CARD_SECONDS, lang = "en", inbox = null, fileUrl = null, dayStart = null, schedule = false, corner = true, reviewDay = 0 } = {}) {
    if (!LANGS.includes(lang)) lang = "en";
    const block = schedule ? blockAt(now) : null;
    if (block && block.include) {
      // a block with little to show in this case is filled out with the person's own lineup
      const own = include;
      const only = program(caseData, { now, seed, include: block.include, privacy, cardSeconds, lang, inbox, fileUrl, dayStart, corner: false, reviewDay });
      include = only.segments.length >= 2 ? block.include : [...block.include, ...(own || SEGMENTS.filter(x => !OFF.has(x.id)).map(x => x.id)).filter(id => !block.include.includes(id))];
    }
    const day = isoDay(now);
    const useSeed = str(seed) || day;
    const rand = rng(useSeed);
    const want = id => (include ? include.includes(id) : !OFF.has(id));
    const swaps = privacy ? names(caseData) : [];
    const segs = [];
    for (const s of SEGMENTS) {
      if (!want(s.id)) continue;
      let seg = null;
      try { seg = build[s.id](caseData || {}, { now, rand, privacy, inbox, fileUrl, dayStart, reviewDay }); } catch { seg = null; }
      if (!seg || !seg.cards.length) continue;
      seg.id = s.id;
      seg.cards.forEach(c => { if (c.send) c.key = c.send.to === "fact" ? c.send.key : `${c.send.to}:${c.send.id}`; });
      // Open in the case (#1272): where the card's record is in the workspace
      seg.cards.forEach(c => { if (!c.open) c.open = OPEN[s.id] || null; });
      if (privacy) {
        seg.cards.forEach(c => { c.heading = hide(c.heading, swaps); c.lines = (c.lines || []).map(l => hide(l, swaps)); if (c.text) c.text = hide(c.text, swaps); if (c.send && c.send.event) c.send = { ...c.send, event: undefined, hidden: true }; });
      }
      if (privacy) seg.cards.forEach(c => { if (c.quiz) c.quiz = { ...c.quiz, answer: hide(c.quiz.answer, swaps) }; });
      if (privacy) seg.cards.forEach(c => { if (c.meter) c.meter = c.meter.map(m => ({ ...m, text: hide(m.text, swaps), by: hide(m.by, swaps) })); });
      if (privacy) seg.cards.forEach(c => { if (c.forecast) c.forecast = c.forecast.map(f => ({ ...f, titles: f.titles.map(t => hide(t, swaps)) })); });
      if (privacy && seg.track) seg.track = seg.track.map(t => ({ ...t, label: hide(t.label, swaps) }));
      const enTitle = seg.title;
      localizeSegment(seg, lang, now);
      seg.cards.forEach(c => { if (c.meter) c.meter.forEach(m => { m.mark = (lang === "es" ? ES_MARKS : MARKS)[m.status] || m.status; }); });
      seg.cards.forEach(c => { c.say = say(seg, c, now, lang); c.seconds = Math.max(5, Math.min(30, Math.round(cardSeconds + (c.text ? 4 : 0) + (c.quiz ? c.quiz.after : 0) + c.say.length / 40)));
        if (c.quiz) c.quiz.after = Math.min(c.quiz.after, Math.max(3, c.seconds - 4));  });
      seg.lead = leadFallback(seg, lang, enTitle);
      segs.push(seg);
    }
    // the countdown and what's coming up open the hour; the rest in the day's order
    const lead = ["review", "today", "countdown", "overnight", "phone", "coming"];
    // on the review day the review stands in for This week
    if (segs.some(x => x.id === "review")) segs.splice(0, segs.length, ...segs.filter(x => x.id !== "week"));
    const first = lead.map(id => segs.find(s => s.id === id)).filter(Boolean);
    const rest = shuffle(segs.filter(s => !lead.includes(s.id)), rand);
    const title = privacy ? word("This case", lang) : str((caseData && caseData.caseInfo && (caseData.caseInfo.caseTitle || [caseData.caseInfo.plaintiff, caseData.caseInfo.defendant].filter(Boolean).join(" v. "))) || "This case");
    const out = { seed: useSeed, made: now.toISOString(), title: clip(title, 120), privacy: !!privacy, lang, segments: [...first, ...rest] };
    if (lang !== "en") out.ui = uiWords(lang);
    if (block) out.block = { id: block.id, title: lang === "es" ? block.es : block.title, hours: `${hourLabel(block.from, lang)}–${hourLabel(block.to, lang)}` };
    out.ticker = ticker(caseData || {}, out, { now, lang }).map(t => (privacy ? hide(t, swaps) : t));
    if (corner) {
      const c = cornerOf(caseData || {}, now);
      if (c) out.corner = privacy ? { ...c, title: hide(c.title, swaps) } : c;
    }
    return out;
  }

  /** The crawl along the bottom: short lines from the case, each one true on its own */
  function ticker(caseData, prog, { now = new Date(), lang = "en" } = {}) {
    if (lang === "es") {
      // "This week" reads the Spanish labels back, so read the crawl in English first and translate each line
      const enProg = { ...prog, segments: (prog.segments || []).map(s => s.id !== "week" ? s : { ...s, cards: s.cards.map((c, i) => i || !c.big ? c : { ...c, big: c.big.map(b => ({ ...b, label: Object.keys(ES).find(k => ES[k] === b.label) || b.label })) }) }) };
      return ticker(caseData, enProg, { now }).map(t => byRules(t, ES_TICKER) || t);
    }
    const out = [];
    const today = isoDay(now);
    const next = eventsOf(caseData, now).find(e => e && str(e.date) >= today);
    if (next) {
      const days = Math.round((Date.parse(next.date) - Date.parse(today)) / 864e5);
      out.push(`Next: ${clip(next.title, 80)}, ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`} (${next.date})`);
    }
    const tl = caseData.timeline || [];
    if (tl.length) {
      const by = re => tl.filter(f => re.test(str(f && f.status))).length;
      out.push([`${tl.length} fact${tl.length === 1 ? "" : "s"} in the timeline`, by(/^admit/i) ? `${by(/^admit/i)} admitted` : "", by(/^den/i) ? `${by(/^den/i)} denied` : ""].filter(Boolean).join(", "));
    }
    const ex = exhibitsOf(caseData);
    if (ex.length) out.push(`${ex.length} exhibit${ex.length === 1 ? "" : "s"}, ${ex.reduce((n, e) => n + ((e && e.pages) || []).length, 0)} pages`);
    const counts = (caseData.counts || []).filter(c => c && c.title);
    if (counts.length) out.push(`${counts.length} claim${counts.length === 1 ? "" : "s"} in the case`);
    const wk = (prog.segments || []).find(s => s.id === "week");
    if (wk && wk.cards[0] && wk.cards[0].big) out.push(`This week: ${wk.cards[0].big.map(b => `${b.value} ${b.label.toLowerCase()}`).join(", ")}`);
    const Dm = need("Damages", "damages");
    try { const t = Dm && Dm.totals(caseData, today); if (t && t.total) out.push(`Damages kept: ${Dm.money ? Dm.money(t.total) : `$${(t.total / 100).toFixed(2)}`}`); } catch {}
    const UQ = need("UserQuestions", "user-questions");
    try { const q = UQ ? UQ.open(caseData) : []; if (q.length) out.push(`${q.length} question${q.length === 1 ? "" : "s"} waiting for you`); } catch {}
    return out.filter(Boolean);
  }

  /** The everyday records the channel rolls, as keys ("testify:N1", "journal:J1", "farm:L1", "pay:P1"): when this list
   *  changes, the window asks for a fresh program, and what's new breaks in as Just in */
  /**
   * What the case holds now, as short keys (#1271): kept by the workspace the first time the case is opened each day,
   * so the evening's Today in the case can tell what was added or changed since.
   */
  function dayKeys(caseData, now = new Date()) {
    const cd = caseData || {};
    const out = new Set();
    (cd.timeline || []).forEach(f => { if (f && str(f.event).trim()) { const h = hash(f.event); out.add(`fact:${h}`); out.add(`factStatus:${h}:${str(f.status).toLowerCase()}`); } });
    exhibitsOf(cd).forEach(e => { if (e && e.id) out.add(`exhibit:${e.id}`); });
    (cd.counts || []).forEach(c => { if (c && c.title) out.add(`count:${hash(c.title)}`); });
    recordKeys(cd).forEach(k => out.add(k));
    eventsOf(cd, now).forEach(e => { if (e && e.date) out.add(`date:${e.date}:${hash(e.title)}`); });
    return [...out];
  }
  /** Where a segment's cards open in the workspace when a card doesn't say (#1272) */
  const OPEN = { countdown: { to: "deadlines" }, coming: { to: "deadlines" }, week: { to: "overview" }, overnight: { to: "nightshift" }, phone: { to: "inbox" },
    numbers: { to: "overview" }, proof: { to: "board" }, notes: { to: "testify" }, journal: { to: "journal" }, farm: { to: "farm" }, records: { to: "overview" }, money: { to: "payments" }, streak: { to: "journal" }, review: { to: "overview" }, marked: null };
  function recordKeys(caseData, inbox = null) {
    const cd = caseData || {};
    const box = inbox && Array.isArray(inbox.items) ? inbox.items.filter(i => i && i.kind !== "sweep") : [];
    const ids = (list, pre) => (Array.isArray(list) ? list : []).filter(x => x && x.id != null).map(x => `${pre}:${x.id}`);
    return [
      ...ids(Array.isArray(cd.testify) ? cd.testify.filter(n => n && !n.archived) : [], "testify"),
      ...ids(cd.journal, "journal"),
      ...ids(cd.farm && cd.farm.fieldLog, "farm"),
      ...ids(cd.payments && cd.payments.lines, "pay"),
      ...ids(box, "inbox")
    ];
  }
  /** Cards in a new program whose record wasn't in the keys seen before: what breaks in as Just in */
  function justIn(prog, seen) {
    const out = [];
    for (const seg of (prog && prog.segments) || []) for (const card of seg.cards) if (card.key && !seen.has(card.key) && !out.some(x => x.card.key === card.key)) out.push({ seg, card });
    return out;
  }

  /** The guide: each segment with when it starts (seconds from the top of the loop) and how long it runs */
  function guide(prog) {
    let t = 0;
    return playlist(prog).reduce((rows, item) => {
      if (item.cardIndex === -1 && item.seg && item.seg.id !== "guide") rows.push({ id: item.seg.id, title: item.seg.title, starts: t, seconds: 0 });
      if (rows.length && item.seg && item.seg.id !== "guide") rows[rows.length - 1].seconds += item.seconds;
      t += item.seconds;
      return rows;
    }, []);
  }

  function leadFallback(seg, lang = "en", enTitle = seg.title) {
    const n = seg.cards.length;
    if (lang === "es") {
      const s = k => (k === 1 ? "" : "s");
      const what = { countdown: n > 1 ? "la próxima fecha en el tribunal y la próxima fecha en el calendario" : `los días que faltan para ${clip((seg.cards[0].lines || [])[0] || "la próxima fecha", 80)}`,
        week: "lo que se añadió en los últimos siete días", phone: `${n} cosa${s(n)} que enviaron las aplicaciones del teléfono hoy, esperándole`, overnight: "lo que encontró el turno de noche mientras no estaba", coming: `${n} fecha${s(n)} en las próximas dos semanas`, story: enTitle === "On this day" ? "lo que pasó en esta fecha" : "los hechos, en orden",
        spotlight: `${seg.cards[0].heading.split(",")[0]}`, photos: `${n} foto${s(n)} del caso`, numbers: "el caso en números", claims: `${n} demanda${s(n)}`,
        open: "lo que sigue pendiente", records: "papeles y pagos que vigilar", money: "el dinero registrado este mes", streak: "cuántos días seguidos lleva registros", review: "la semana que pasó y la que viene", marked: "las tarjetas que marcó para volver a ellas",
        notes: n === 1 ? "la nota más reciente" : `las ${n} notas más recientes`, journal: "lo último del diario", farm: "lo último del campo",
        loose: "registros que aún no están conectados",
        today: "lo que se añadió y cambió hoy", proof: `${n} demanda${s(n)}, elemento por elemento`, quiz: `${n} pregunta${s(n)} sacadas de sus propios registros`,
        yearsago: "lo que guardan sus registros de esta fecha en años anteriores" }[seg.id] || "";
      return what ? `${seg.title}: ${what}.` : `${seg.title}.`;
    }
    const what = { countdown: n > 1 ? "the next court date, and the next date on the calendar" : `the days until ${clip((seg.cards[0].lines || [])[0] || "the next date", 80)}`,
      week: "what was added in the last seven days", phone: `${n} thing${n === 1 ? "" : "s"} the phone apps sent today, waiting for you`, overnight: "what Night shift found while you were away", coming: `${n} date${n === 1 ? "" : "s"} in the next two weeks`, story: seg.title === "On this day" ? "what happened on this date" : "the facts, in order",
      spotlight: `${seg.cards[0].heading.split(",")[0]}`, photos: `${n} photo${n === 1 ? "" : "s"} from the case`, numbers: "the case in numbers", claims: `${n} claim${n === 1 ? "" : "s"}`,
      open: "what's still open", records: "papers and payments to keep an eye on", money: "the money recorded this month", streak: "how many days in a row the records have been kept", review: "the week that was, and the week ahead", marked: "the cards you marked to come back to",
      notes: `the latest ${n === 1 ? "note" : `${n} notes`}`, journal: `the latest from the journal`, farm: "the latest from the fields",
      loose: "records that aren't tied in yet",
      today: "what was added and changed today", proof: `${n} claim${n === 1 ? "" : "s"}, element by element`, quiz: `${n} question${n === 1 ? "" : "s"} from your own records`,
      yearsago: "what your records hold for this date in earlier years" }[seg.id] || "";
    return what ? `${seg.title}: ${what}.` : `${seg.title}.`;
  }

  // ---- Optional AI lead-ins ----
  function factsText(seg) { return seg.cards.map(c => [c.heading, ...(c.lines || []), c.big ? c.big.map(b => `${b.label} ${b.value}`).join("; ") : ""].join(" | ")).join("\n"); }
  /** Messages asking for a one- or two-sentence lead-in, using only the facts given */
  function leadPrompt(seg) {
    return [
      { role: "system", content: "You write one or two short sentences that introduce a segment of a channel about the person's own records. Use only the facts listed. Don't add names, numbers, dates or claims that aren't there. No advice, no opinions about who is right. Plain words. Reply with the sentences only." },
      { role: "user", content: `Segment: ${seg.title}\nFacts:\n${clip(factsText(seg), 3000)}` }
    ];
  }
  /** A lead-in the model wrote, if it only uses the segment's facts: every number in it appears there, and it's short */
  function checkLead(text, seg) {
    const t = str(text).replace(/^["'\s]+|["'\s]+$/g, "").replace(/\s+/g, " ");
    if (!t || t.length > 300) return "";
    const facts = factsText(seg).toLowerCase();
    const nums = t.match(/\d[\d,.]*/g) || [];
    if (nums.some(n => !facts.includes(n.replace(/[.,]+$/, "").toLowerCase()))) return "";
    // capitalized words that aren't sentence starts must be in the facts (no new names)
    const caps = t.match(/(?<=[a-z,;:] )[A-Z][a-z]{2,}/g) || [];
    if (caps.some(w => !facts.includes(w.toLowerCase()))) return "";
    return t;
  }

  /** The playlist flattened: [{ seg, card, segIndex, cardIndex }], with a title card per segment */
  function playlist(prog) {
    const out = [];
    const segs = (prog && prog.segments) || [];
    // the top of each loop: the lineup, like a channel guide
    if (segs.length > 1) {
      const es = prog.lang === "es";
      const on = es ? "En el canal" : "On the channel";
      out.push({ segIndex: -1, cardIndex: -1, seg: { id: "guide", title: on, lead: es ? "Próximamente en el canal." : "Coming up on the channel.", cards: [] }, card: null, guide: true, say: `${on}: ${segs.map(s => s.title).join(", ")}.`, seconds: 7 });
    }
    (prog && prog.segments || []).forEach((seg, si) => {
      out.push({ segIndex: si, cardIndex: -1, seg, card: null, say: seg.lead, seconds: 4 });
      seg.cards.forEach((card, ci) => out.push({ segIndex: si, cardIndex: ci, seg, card, say: card.say, seconds: card.seconds }));
    });
    return out;
  }

  /**
   * Record a loop (#1265): what goes into the video and for how long. One pass of the playlist with no Just in copies;
   * cards play a little faster than on the TV, title cards are short, and the whole thing stops at maxSeconds.
   */
  function recordPlan(list, { cardSeconds = 6, titleSeconds = 3, guideSeconds = 5, maxSeconds = 900 } = {}) {
    const out = [];
    let total = 0;
    for (const item of list || []) {
      if (!item || item.justIn || item.kept) continue;
      const seconds = item.guide ? guideSeconds : item.card ? Math.min(cardSeconds, Math.max(3, item.seconds || cardSeconds)) : titleSeconds;
      if (total + seconds > maxSeconds) break;
      out.push({ item, seconds, at: total });
      total += seconds;
    }
    return { frames: out, seconds: total };
  }

  /** Breaks text into lines no wider than max, measured by measure(text) (a canvas's measureText in the window) */
  function wrapLines(text, max, measure, limit = 6) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && measure(next) > max) { lines.push(line); line = w; } else line = next;
      if (lines.length >= limit) break;
    }
    if (line && lines.length < limit) lines.push(line);
    if (lines.length === limit && words.join(" ").length > lines.join(" ").length) {
      let last = lines[limit - 1];
      while (last && measure(`${last}…`) > max) last = last.slice(0, -1);
      lines[limit - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  }

  /**
   * Ask about this card (#1274): the question the chat box is filled with. It names the record so the chat can look it
   * up; the person reads it and presses Send.
   */
  function askQuestion(card, segId) {
    if (!card) return "";
    const c = card, o = c.open || {};
    const line = clip(str((c.lines || [])[0]).replace(/\s+/g, " "), 220);
    const q = t => `"${str(t).replace(/[.!?]+$/, "")}"`;
    if (o.to === "board" && c.meter) {
      const gaps = c.meter.filter(m => m.status === "none" || m.status === "disputed").map(m => q(m.text));
      return gaps.length ? `For ${c.heading}: what in the case could prove ${gaps.join(" and ")}, and what discovery would fill the gap?` : `For ${c.heading}: is the proof for each element as strong as it looks, and what would the other side say against it?`;
    }
    if (o.to === "claim") return `Tell me about ${c.heading}. What in the case supports it, and what's still missing?`;
    if (o.to === "fact") return `About this fact${/^Still in dispute$/.test(c.heading) ? ", still in dispute" : c.heading ? ` (${c.heading})` : ""}: ${q(line)}. What in the case supports it, and does anything say otherwise?`;
    if (o.to === "exhibit") return `What does ${o.ref}${Number.isInteger(o.page) ? `, page ${o.page + 1},` : ""} show, and which facts or counts does it bear on?`;
    if (o.to === "deadlines" || segId === "countdown" || segId === "coming") return `What is ${line ? q(line) : "this date"}${c.lines && c.lines[1] ? ` on ${c.lines[1]}` : ""} about, and what should be ready for it?`;
    if (o.to === "questions") return `Help me answer this question about the case: ${q(line)}`;
    if (segId === "week") return `Walk me through what happened in the case from ${c.heading}.`;
    if (segId === "numbers") return "Walk me through the case's numbers: facts, exhibits, claims and money.";
    if (segId === "overnight") return `Walk me through what Night shift found${line ? `: ${q(line)}` : ""}.`;
    return `This record (${c.heading}${c.source ? `, ${c.source}` : ""}): ${q(line || c.heading)}. Does it bear on any fact or count in the case?`;
  }

  /** "Case channel 2026-12-21.webm" (private: "Case channel (private) …") */
  /**
   * All my matters (#1273): one channel that rotates every case. matters: [{ name, program }] (each program built with
   * program()). Each matter opens with its own title card (its next date and what it holds), then its segments, whose
   * titles say which matter they're from. In private room a matter is "Matter 1", not its name. The crawl gives each
   * matter's next date.
   */
  function combine(matters, { privacy = true, lang = "en", now = new Date() } = {}) {
    if (!LANGS.includes(lang)) lang = "en";
    const es = lang === "es";
    const list = (matters || []).filter(m => m && m.program && (m.program.segments || []).length);
    const segments = [], tick = [];
    list.forEach((m, i) => {
      const name = privacy ? `${es ? "Asunto" : "Matter"} ${i + 1}` : clip(str(m.name) || `${es ? "Asunto" : "Matter"} ${i + 1}`, 80);
      const p = m.program;
      const next = (p.ticker || []).find(t => /^(Next|Próximo|Siguiente)\b/i.test(t));
      const rest = (p.ticker || []).filter(t => t !== next).slice(0, 3);
      const lines = [next || (es ? "Sin fechas próximas" : "No dates coming up"), ...rest].map(l => clip(l, 160));
      const heading = `${name}${list.length > 1 ? ` (${i + 1} ${es ? "de" : "of"} ${list.length})` : ""}`;
      const card = { heading, lines, source: es ? "Este asunto" : "This matter", open: null };
      card.say = `${heading}. ${lines.join(". ")}.`;
      card.seconds = Math.max(6, Math.min(20, Math.round(6 + card.say.length / 40)));
      segments.push({ id: "matter", key: `m${i}:matter`, matter: name, title: name, lead: clip(lines[0], 160), cards: [card] });
      for (const seg of p.segments) segments.push({ ...seg, key: `m${i}:${seg.id}`, matter: name, title: `${name}: ${seg.title}`, lead: `${name}. ${seg.lead || ""}`.trim() });
      tick.push(`${name}: ${(next || (es ? "sin fechas próximas" : "no dates coming up")).replace(/^(Next|Próximo|Siguiente):?\s*/i, "")}`);
    });
    const out = { seed: isoDay(now), made: now.toISOString(), title: es ? "Todos mis asuntos" : "All my matters", privacy: !!privacy, lang, all: true, matters: list.length, segments, ticker: tick };
    if (lang !== "en") out.ui = uiWords(lang);
    return out;
  }

  function recordName(prog, { now = new Date(), privacy = false } = {}) {
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return `Case channel${privacy ? " (private)" : ""} ${day}.webm`;
  }

  // Marks (#1287): a card noticed on the channel, kept to come back to. caseData.channelMarks = [{ id, at, from, seg,
  // segTitle, heading, line, source, open }], newest first; the same card marked again moves to the top.
  const MARK_LIMIT = 200;
  function markOf(card, seg, { from = "window", now = new Date() } = {}) {
    if (!card || !seg) return null;
    const open = card.open && typeof card.open === "object" && typeof card.open.to === "string" ? { ...card.open } : null;
    return { id: `m${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now.toISOString(), from: from === "tv" ? "tv" : "window",
      seg: clip(seg.id, 40), segTitle: clip(seg.title, 120), heading: clip(card.heading, 200), line: clip((card.lines || [])[0] || card.text || "", 300), source: clip(card.source, 200), open };
  }
  const sameMark = (a, b) => a && b && a.seg === b.seg && a.heading === b.heading && a.source === b.source && a.line === b.line;
  /** The list with `mark` added at the top (a mark of the same card replaced), kept to MARK_LIMIT */
  function addMark(list, mark) {
    const rest = (Array.isArray(list) ? list : []).filter(m => m && !sameMark(m, mark));
    return mark ? [mark, ...rest].slice(0, MARK_LIMIT) : rest.slice(0, MARK_LIMIT);
  }
  /** Whether this card is marked already */
  const isMarked = (list, card, seg) => (Array.isArray(list) ? list : []).some(m => sameMark(m, markOf(card, seg)));

  return { streakOf, CORNER_DAYS, cornerOf, cornerText, MARK_LIMIT, markOf, addMark, isMarked, BLOCKS, blockAt, MARKS, ES_MARKS, SEGMENTS, CARD_SECONDS, LANGS, uiWords, word, countdownParts, ticker, guide, recordKeys, justIn, sourced, rng, names, hide, isPrivate, program, playlist, leadPrompt, checkLead, leadFallback, recordPlan, wrapLines, recordName, askQuestion, dayKeys, combine };
});
