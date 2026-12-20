// Court day kit (#506): the day before a hearing or trial, one printable page for a self-represented person: where to
// go and when to arrive, what to bring (copies of the exhibits, the motion and response, the prep cards), and what
// usually happens, in plain words. General information only; the court's own website has its rules.
//
//   CourtDay.kit(caseData, hearing, { today }) -> { hearing, kind, daysLeft, where, bring, happens, manners, check }
//   CourtDay.html(kit, { caseTitle })            -> printable HTML
//   CourtDay.next(caseData, { today, date })     -> the next hearing on or after date (or today)
//   CourtDay.packet(caseData, hearing, { today, caseTitle }) -> the Court day phone app's packet (#1138), minus the
//                                                   page images: exhibits come as { label, title, index, pageCount }
//   CourtDay.addNote(caseData, key, note)         -> a note sent from the phone, kept with the hearing
// Pure logic, no DOM code; shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CourtDay = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, file) => { try { return isNode ? require(file) : self[name]; } catch { return null; } };
  const prep = () => need("HearingPrep", "./hearing-prep");
  const trialEx = () => need("TrialExhibits", "./trial-exhibits");
  const listCheck = () => need("ExhibitListCheck", "./exhibit-list-check");
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DAY = 864e5;
  const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
  const pretty = d => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : d);
  const URL_RE = /https?:\/\/[^\s<>"')]+/i;
  const REMOTE_RE = /\b(zoom|webex|teams|video|remote|virtual|by phone|telephonic)\b/i;
  const STOP = new Set(["motion", "hearing", "for", "the", "to", "of", "on", "and", "a", "an", "re", "in", "plaintiff's", "defendant's", "s"]);
  const words = t => str(t).toLowerCase().split(/[^a-z']+/).filter(w => w.length > 2 && !STOP.has(w));

  /** "09:00" or "9:00 AM" minus 30 minutes, in the same style; "" when the time can't be read */
  function arriveBy(time) {
    const m = str(time).match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
    if (!m) return "";
    let h = Number(m[1]) % 12 + (m[3] && /pm/i.test(m[3]) ? 12 : 0);
    if (!m[3]) h = Number(m[1]);
    let mins = h * 60 + Number(m[2]) - 30;
    if (mins < 0) mins = 0;
    const H = Math.floor(mins / 60), M = String(mins % 60).padStart(2, "0");
    return m[3] ? `${H % 12 || 12}:${M} ${H >= 12 ? "PM" : "AM"}` : `${String(H).padStart(2, "0")}:${M}`;
  }

  function kindOf(hearing) {
    const t = `${str(hearing.type)} ${str(hearing.title)}`;
    if (/trial/i.test(t)) return "trial";
    if (/conference|status|scheduling|pretrial|pre-trial/i.test(t)) return "conference";
    return "motion";
  }

  const HAPPENS = {
    motion: [
      "The clerk or bailiff calls your case by name. Walk up to the table or podium when it's called.",
      "The person who filed the motion usually speaks first, then the other side responds, then the person who filed it may reply briefly.",
      "The judge may interrupt with questions. Stop and answer the question asked, then go back to your point.",
      "The judge may rule from the bench, or take it under advisement and send a written order later.",
      "Write down anything the judge orders and any new dates before you leave."
    ],
    conference: [
      "The judge talks with both sides about where the case stands: discovery, deadlines, settlement, and the trial date.",
      "Be ready to say what discovery is left, how long you need, and any dates you can't make.",
      "The judge may set new deadlines. Write them down; a written order usually follows."
    ],
    trial: [
      "Before it starts, the judge may handle last questions, such as objections to exhibits or witnesses.",
      "Opening statements: each side says what the evidence will show. The plaintiff goes first.",
      "The plaintiff calls witnesses and offers exhibits; the defendant may cross-examine each witness. Then the defendant does the same.",
      "To use an exhibit: show it to the other side, ask the witness what it is, then ask the judge to admit it.",
      "Closing arguments: each side explains how the evidence proves its case.",
      "The judge (or jury) decides, at the end or later in writing."
    ]
  };
  const MANNERS = [
    "Call the judge \"Your Honor.\" Stand when the judge enters or leaves and when you speak, unless told otherwise.",
    "Speak to the judge, not to the other side. Don't interrupt; you'll get your turn.",
    "If you don't understand something, it's fine to say so and ask the judge to explain the procedure.",
    "Turn your phone off or to silent before you go in."
  ];
  const SECURITY = "Expect a security screening like an airport's: no knives, scissors or weapons. Some courts limit phones and cameras, so check before you go.";

  /** Drafts that look like the motion or the response for this hearing */
  function papers(caseData, hearing) {
    const drafts = (Array.isArray(caseData && caseData.drafts) ? caseData.drafts : []).filter(d => d && str(d.title));
    const filings = drafts.filter(d => /motion|response|opposition|reply|brief|memorandum|notice of hearing/i.test(d.title) && !/proposed order/i.test(d.title));
    const want = new Set(words(hearing.title));
    const match = want.size ? filings.filter(d => words(d.title).some(w => want.has(w))) : [];
    return (match.length ? match : filings).slice(0, 6).map(d => str(d.title));
  }

  /** Who gets a copy: the judge, each other side, the witness at trial, and you */
  function copyPlan(caseData, kind) {
    let others = 1;
    const S = need("ServiceLog", "./service-log");
    try { if (S) others = Math.max(1, S.otherParties(caseData).length); } catch {}
    const who = ["the court", ...(others > 1 ? Array.from({ length: others }, (_, i) => `other side ${i + 1}`) : ["the other side"]), ...(kind === "trial" ? ["the witness"] : []), "you"];
    return { count: who.length, who };
  }
  const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const copiesText = (n, who) => `${NUM[n] ? NUM[n][0].toUpperCase() + NUM[n].slice(1) : n} copies (${who.join(", ")})`;

  /** Ticks saved for a hearing (caseData.courtDay[key].checked, by item text) */
  const ticks = (caseData, hearing) => new Set((caseData && caseData.courtDay && caseData.courtDay[hearing.key] && caseData.courtDay[hearing.key].checked) || []);
  function setTick(caseData, hearing, item, on) {
    if (!caseData.courtDay || typeof caseData.courtDay !== "object") caseData.courtDay = {};
    const e = caseData.courtDay[hearing.key] || (caseData.courtDay[hearing.key] = { checked: [] });
    const set = new Set(e.checked || []);
    if (on) set.add(str(item)); else set.delete(str(item));
    e.checked = [...set];
    return e;
  }

  function exhibitsFor(caseData, hearing, kind) {
    const out = [];
    const P = prep();
    const saved = P && P.saved(caseData, hearing);
    if (saved && saved.cards && Array.isArray(saved.cards.exhibits)) saved.cards.exhibits.forEach(e => out.push(str(e.ref).replace(/^#\[|\]$/g, "")));
    return [...new Set(out.filter(Boolean))].slice(0, 40);
  }

  /** The trial exhibits, each to bring as the original plus copies */
  function trialExhibits(caseData, kind) {
    const T = trialEx();
    if (kind !== "trial" || !T) return [];
    try { return T.list(caseData).map(x => `${x.label}: ${str(x.ex.userDescription || x.ex.title || x.ex.description || x.ex.fileName || x.ex.name)}`.replace(/: $/, "")); } catch { return []; }
  }

  /** At trial, exhibits not disclosed or produced (and theirs never received), from the Exhibit list check */
  function exhibitGaps(caseData, kind) {
    const C = listCheck();
    if (kind !== "trial" || !C) return [];
    let lines = [];
    try { lines = C.lines(caseData); } catch { lines = []; }
    return lines.length ? [`Exhibit list check: ${lines.slice(0, 8).join("; ")}${lines.length > 8 ? `; and ${lines.length - 8} more` : ""}.`] : [];
  }

  function kit(caseData, hearing, { today = "" } = {}) {
    const kind = kindOf(hearing);
    const loc = str(hearing.location);
    const link = (`${loc} ${str(hearing.notes)}`.match(URL_RE) || [""])[0];
    const remote = !!link || REMOTE_RE.test(`${loc} ${hearing.notes}`);
    const place = str(loc.replace(URL_RE, "")).replace(/[,;\s]+$/, "");
    const P = prep();
    const hasCards = !!(P && P.saved(caseData, hearing));
    const filed = papers(caseData, hearing);
    const exhibits = exhibitsFor(caseData, hearing, kind);
    const trialList = trialExhibits(caseData, kind);
    const copies = copyPlan(caseData, kind);
    const sets = copiesText(copies.count, copies.who);
    const bring = [
      "A photo ID",
      "A pen and a notepad",
      ...(filed.length ? [`${sets} of: ${filed.join("; ")}`] : [`${sets} of the motion, the response and any reply`]),
      ...trialList.map(t => `${t}: the original, pre-marked, plus ${sets.toLowerCase()}`),
      ...(trialList.length ? [`The trial exhibit list: ${sets.toLowerCase()}`] : []),
      ...(exhibits.length ? [`${sets} of each exhibit you'll use: ${exhibits.join("; ")}`] : trialList.length ? [] : [`${sets} of each exhibit you'll use, marked with its exhibit number`]),
      ...(hasCards ? ["Your hearing prep cards"] : []),
      "The notice or order that set this date, and your calendar for picking new dates"
    ];
    const check = [
      "Check the court's website or call the clerk to confirm the date, time and room haven't changed.",
      ...(remote ? ["Test the video link, camera and microphone the day before; join a few minutes early from a quiet place."] : []),
      ...(hasCards ? [] : ["Make hearing prep cards (Hearing prep) so you have your points and answers on paper."]),
      ...exhibitGaps(caseData, kind)
    ];
    return {
      hearing, kind,
      daysLeft: today && hearing.date ? days(today, hearing.date) : null,
      where: { place, mapUrl: place && !remote ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : "", link, remote, arrive: remote ? "" : arriveBy(hearing.time), security: remote ? "" : SECURITY },
      copies, bring, done: [...ticks(caseData, hearing)].filter(t => bring.includes(t)), happens: HAPPENS[kind].slice(), manners: MANNERS.slice(), check
    };
  }

  /** The next hearing on or after date (or today); with no date, the soonest from today */
  function next(caseData, { today = "", date = "" } = {}) {
    const P = prep();
    if (!P) return null;
    const list = P.hearings(caseData, { today: date || today });
    return list[0] || null;
  }

  const ev = () => need("LiveTrial", "./live-trial");
  const sp = () => need("Speeches", "./speeches");
  const refs = () => need("ExhibitRef", "./exhibit-ref");
  const caseDocs = () => need("CaseDocs", "./case-documents");
  const untag = t => str(t).replace(/#\[([^\]]+)\]/g, "$1");

  /** What you'd say, as a lawyer would say it: "Objection, Your Honor. Hearsay." */
  const sayIt = label => `Objection, Your Honor. ${str(label).replace(/\s*\(.*\)$/, "")}.`;

  /** The exhibits for this hearing: the trial exhibits at trial, else the ones on the prep cards */
  function packetExhibits(caseData, hearing, kind) {
    const all = (caseDocs() && caseDocs().exhibits(caseData)) || [];
    const one = (ex, index, label) => ({ label: str(label || ex.id), title: str(ex.userDescription || ex.title || ex.description || ex.fileName || ex.name).split("\n")[0].slice(0, 200), index,
      pageCount: Array.isArray(ex.pages) ? ex.pages.length : 0 });
    const T = trialEx();
    if (kind === "trial" && T) { try { const l = T.list(caseData); if (l.length) return l.map(t => one(t.ex, t.index, t.label)); } catch { /* fall through */ } }
    const out = [], seen = new Set(), R = refs();
    exhibitsFor(caseData, hearing, kind).forEach(tag => {
      const hit = R && R.resolve(caseData, tag);
      if (!hit || hit.kind !== "exhibit" || seen.has(hit.index) || !all[hit.index]) return;
      seen.add(hit.index);
      out.push(one(all[hit.index], hit.index, tag));
    });
    return out;
  }

  /** The outline: the prep cards' argument, the judge's likely questions and reminders; at trial, the opening and closing */
  function packetOutline(caseData, hearing, kind) {
    const out = [];
    const P = prep(), saved = P && P.saved(caseData, hearing), c = saved && saved.cards;
    if (c) {
      const a = c.argument || {};
      const lines = [a.headline, ...(a.points || []).map((p, i) => `${i + 1}. ${p.point}`), a.ask ? `I ask the Court to: ${a.ask}` : ""].map(untag).filter(Boolean);
      if (lines.length) out.push({ head: "Argument", lines });
      const qs = (c.questions || []).map(q => `Q: ${untag(q.question)}\nA: ${untag(q.answer)}`);
      if (qs.length) out.push({ head: "Questions the judge may ask", lines: qs });
      if ((c.reminders || []).length) out.push({ head: "Reminders", lines: c.reminders.map(untag) });
    }
    const S = sp();
    if (S && kind === "trial") {
      const st = S.state(caseData);
      [["opening", "Opening statement"], ["closing", "Closing argument"]].forEach(([k, head]) => {
        const lines = str(st[k] && st[k].text).split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
        if (lines.length) out.push({ head, lines });
      });
    }
    return out;
  }

  /**
   * The Court day phone app's packet for one hearing. Plain information; the page images are added by the workspace
   * (each exhibit's pages, uploaded once and named by id in exhibits[].pages).
   */
  function packet(caseData, hearing, { today = "", caseTitle = "" } = {}) {
    const k = kit(caseData, hearing, { today });
    const E = ev();
    return {
      key: str(hearing.key), title: str(hearing.title), date: str(hearing.date), time: str(hearing.time), kind: k.kind, caseTitle: str(caseTitle),
      place: k.where.place, link: k.where.link, arrive: k.where.arrive, security: k.where.security,
      bring: k.bring, happens: k.happens, manners: k.manners, check: k.check,
      outline: packetOutline(caseData, hearing, k.kind),
      objections: (E ? E.OBJECTIONS : []).map(o => ({ label: o.label, rule: o.rule, when: o.when, say: sayIt(o.label) })),
      exhibits: packetExhibits(caseData, hearing, k.kind)
    };
  }

  /** A note from the phone kept with its hearing: { at, text, nextDate, nextWhat, helper }; the newest last */
  function addNote(caseData, key, note) {
    if (!caseData.courtDay || typeof caseData.courtDay !== "object") caseData.courtDay = {};
    const e = caseData.courtDay[str(key)] || (caseData.courtDay[str(key)] = { checked: [] });
    if (!Array.isArray(e.notes)) e.notes = [];
    const n = { at: str(note && note.at), text: str(note && note.text).slice(0, 20000) };
    ["nextDate", "nextWhat", "helper", "title"].forEach(f => { if (str(note && note[f])) n[f] = str(note[f]).slice(0, 300); });
    if (!n.text && !n.nextDate) return null;
    e.notes.push(n);
    return n;
  }
  const notes = (caseData, key) => ((caseData && caseData.courtDay && caseData.courtDay[str(key)] && caseData.courtDay[str(key)].notes) || []).slice();

  function html(k, { caseTitle = "", tickable = false } = {}) {
    const h = k.hearing;
    const when = `${pretty(h.date)}${h.time ? ` at ${h.time}` : ""}`;
    const li = a => a.map(t => `<li>${esc(t)}</li>`).join("");
    return `<div class="court-day-kit">
      <h1>${esc(h.title)}</h1>
      ${caseTitle ? `<p class="cdk-case">${esc(caseTitle)}</p>` : ""}
      <p class="cdk-when"><strong>${esc(when)}</strong>${k.daysLeft != null && k.daysLeft >= 0 ? ` · ${k.daysLeft === 0 ? "today" : k.daysLeft === 1 ? "tomorrow" : `in ${k.daysLeft} days`}` : ""}</p>
      <h2>Where</h2>
      <ul>
        ${k.where.place ? `<li>${esc(k.where.place)}${k.where.mapUrl ? ` (<a href="${esc(k.where.mapUrl)}" target="_blank" rel="noopener">map</a>)` : ""}</li>` : "<li>Add the courthouse and room to the calendar entry.</li>"}
        ${k.where.link ? `<li>Video link: <a href="${esc(k.where.link)}" target="_blank" rel="noopener">${esc(k.where.link)}</a></li>` : ""}
        ${k.where.arrive ? `<li>Arrive by ${esc(k.where.arrive)}, 30 minutes early, to get through security and find the room.</li>` : k.where.remote ? "" : "<li>Arrive 30 minutes early to get through security and find the room.</li>"}
        ${k.where.security ? `<li>${esc(k.where.security)}</li>` : ""}
      </ul>
      <h2>Bring</h2><ul class="cdk-bring">${k.bring.map((t, i) => {
        const on = (k.done || []).includes(t);
        return tickable ? `<li><label class="cdk-tick"><input type="checkbox" data-cdk-tick="${i}"${on ? " checked" : ""}> <span>${esc(t)}</span></label></li>` : `<li><span class="cdk-box" aria-hidden="true">${on ? "☑" : "☐"}</span> ${esc(t)}</li>`;
      }).join("")}</ul>
      <h2>What usually happens</h2><ol>${li(k.happens)}</ol>
      <h2>In the courtroom</h2><ul>${li(k.manners)}</ul>
      <h2>Before you go</h2><ul>${li(k.check)}</ul>
      <p class="cdk-note">General information, not legal advice. Courts differ; check your court's website or ask the clerk or a self-help center.</p>
    </div>`;
  }

  return { arriveBy, kindOf, copyPlan, kit, next, html, setTick, packet, addNote, notes, sayIt };
});
