// Ask the judge to reconsider (#532): after a bad ruling or verdict, a motion for reconsideration, to alter or amend,
// for a new trial or for relief from judgment, with its deadline, the grounds courts usually accept tied to the
// record (the ruling's own words, exhibits, transcript cites), how it may change the appeal deadline, the motion and a
// proposed order. Information, not legal advice: periods differ by court and must be checked against the rule.
//
//   caseData.reconsideration = { motions: [{ id: "RC1", kind, ruling: { title, date, quote, docUid }, days, grounds:
//     [{ id, kind, text, cites }], relief, filedOn }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Reconsideration = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const jurisdictions = () => (node ? require("./jurisdictions") : self.Jurisdictions);
  const clerkDates = () => (node ? require("./clerk-dates") : self.ClerkDates);
  const isObj = v => v && typeof v === "object" && !Array.isArray(v);
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const KINDS = {
    "reconsider": { label: "Reconsider an order (before final judgment)", title: "Motion for Reconsideration" },
    "alter-amend": { label: "Alter or amend the judgment", title: "Motion to Alter or Amend the Judgment" },
    "new-trial": { label: "New trial", title: "Motion for New Trial" },
    "relief": { label: "Relief from the judgment or order", title: "Motion for Relief from Judgment" }
  };

  // Periods by law. days: null means no fixed count here; the note says what to check.
  const LAWS = {
    US: {
      name: "Federal",
      kinds: {
        "reconsider": { days: null, cite: "Fed. R. Civ. P. 54(b)", note: "An order that isn't a final judgment can be revisited before judgment; many local rules set a short deadline (often 14 days)." },
        "alter-amend": { days: 28, cite: "Fed. R. Civ. P. 59(e)", note: "28 days after the judgment is entered; the court can't extend it." },
        "new-trial": { days: 28, cite: "Fed. R. Civ. P. 59(b)", note: "28 days after the judgment is entered; the court can't extend it." },
        "relief": { days: 365, cite: "Fed. R. Civ. P. 60(b), 60(c)(1)", note: "Within a reasonable time; for mistake, new evidence or fraud, no more than a year after the judgment or order." }
      },
      appeal: { "alter-amend": "A timely Rule 59 motion pauses the time to appeal until the court rules on it (Fed. R. App. P. 4(a)(4)).",
        "new-trial": "A timely Rule 59 motion pauses the time to appeal until the court rules on it (Fed. R. App. P. 4(a)(4)).",
        "relief": "A Rule 60 motion pauses the time to appeal only if it's filed within 28 days after the judgment (Fed. R. App. P. 4(a)(4)(A)(vi)).",
        "reconsider": "An order before final judgment usually isn't appealable yet; the appeal clock starts with the final judgment." }
    },
    GA: {
      name: "Georgia",
      kinds: {
        "reconsider": { days: null, cite: "O.C.G.A. § 9-11-60(h); Uniform Superior Court Rule 6.2", note: "A judge can usually revisit an order only within the same term of court; check the local rules and the term dates." },
        "alter-amend": { days: null, cite: "O.C.G.A. § 9-11-60(h)", note: "Georgia has no separate motion to alter or amend; it's treated as a motion for reconsideration within the term of court." },
        "new-trial": { days: 30, cite: "O.C.G.A. § 5-5-40(a)", note: "30 days after the judgment is entered." },
        "relief": { days: 1095, cite: "O.C.G.A. § 9-11-60(d), (f)", note: "Within three years of the judgment for most grounds; a void judgment can be attacked at any time." }
      },
      appeal: { "new-trial": "A motion for new trial extends the time to appeal to 30 days after the ruling on it (O.C.G.A. § 5-6-38(a)).",
        "reconsider": "A motion for reconsideration does not extend the time to appeal in Georgia. File the notice of appeal on time anyway.",
        "alter-amend": "A motion for reconsideration does not extend the time to appeal in Georgia. File the notice of appeal on time anyway.",
        "relief": "A motion to set aside does not extend the time to appeal the judgment itself; the ruling on it may be appealable on its own." }
    },
    GENERAL: {
      name: "Your court",
      kinds: Object.fromEntries(Object.keys(KINDS).map(k => [k, { days: null, cite: "", note: "Enter the number of days from your court's rule." }])),
      appeal: Object.fromEntries(Object.keys(KINDS).map(k => [k, "Some motions after judgment change the time to appeal and some don't. Check the rule before relying on either."]))
    }
  };

  const GROUNDS = {
    "new-evidence": { label: "New evidence", kinds: ["reconsider", "alter-amend", "new-trial", "relief"],
      ask: "What is it, and why couldn't it have been found in time with reasonable effort?" },
    "clear-error": { label: "A clear error of law or fact", kinds: ["reconsider", "alter-amend", "new-trial"],
      ask: "Quote what the ruling says and show, from the record, why it's wrong." },
    "change-in-law": { label: "A change in the controlling law", kinds: ["reconsider", "alter-amend"],
      ask: "Which decision or statute changed, and when?" },
    "manifest-injustice": { label: "To prevent manifest injustice", kinds: ["reconsider", "alter-amend"],
      ask: "What concrete harm does the ruling cause that the court didn't consider?" },
    "weight-of-evidence": { label: "The verdict is against the weight of the evidence", kinds: ["new-trial"],
      ask: "Which evidence the verdict goes against, with exhibit and transcript cites." },
    "trial-error": { label: "An error at trial that affected the outcome", kinds: ["new-trial"],
      ask: "The ruling or event at trial (an objection, an instruction, misconduct), with the transcript cite." },
    "mistake": { label: "Mistake, surprise or excusable neglect", kinds: ["relief"],
      ask: "What happened, why it was excusable, and that you acted quickly once you knew." },
    "fraud": { label: "Fraud or misconduct by the other side", kinds: ["relief"],
      ask: "What they did, and the proof of it." },
    "void": { label: "The judgment is void (no jurisdiction or no proper service)", kinds: ["relief"],
      ask: "Why the court had no power over you or the case, for example service that never happened." }
  };

  const CHECK = "Periods and grounds differ by court and change; check the rule and your local rules before relying on these. This is information, not legal advice.";

  function lawFor(caseData) {
    try { const id = jurisdictions().forCase(caseData).id; return LAWS[id] ? id : "GENERAL"; } catch { return "GENERAL"; }
  }

  function state(caseData) {
    if (!isObj(caseData.reconsideration)) caseData.reconsideration = {};
    const s = caseData.reconsideration;
    if (!Array.isArray(s.motions)) s.motions = [];
    return s;
  }
  const list = caseData => (isObj(caseData && caseData.reconsideration) && Array.isArray(caseData.reconsideration.motions) ? caseData.reconsideration.motions : []);
  const get = (caseData, id) => list(caseData).find(m => m.id === id) || null;
  const nextId = (items, prefix) => prefix + (items.reduce((n, x) => Math.max(n, parseInt(String(x.id || "").replace(prefix, ""), 10) || 0), 0) + 1);

  function cleanRuling(r) {
    r = isObj(r) ? r : {};
    return { title: str(r.title), date: iso(r.date), quote: str(r.quote), docUid: str(r.docUid) };
  }

  function add(caseData, { kind = "reconsider", ruling = {}, days, relief = "" } = {}) {
    const s = state(caseData);
    const m = { id: nextId(s.motions, "RC"), kind: KINDS[kind] ? kind : "reconsider", ruling: cleanRuling(ruling), days: Number(days) > 0 ? Math.round(Number(days)) : null,
      grounds: [], relief: str(relief), filedOn: "" };
    s.motions.push(m);
    return m;
  }

  function update(caseData, id, fields = {}) {
    const m = get(caseData, id);
    if (!m) return null;
    if (fields.kind && KINDS[fields.kind]) m.kind = fields.kind;
    if (fields.ruling) m.ruling = cleanRuling({ ...m.ruling, ...fields.ruling });
    if ("days" in fields) m.days = Number(fields.days) > 0 ? Math.round(Number(fields.days)) : null;
    if ("relief" in fields) m.relief = str(fields.relief);
    if ("filedOn" in fields) m.filedOn = iso(fields.filedOn);
    return m;
  }

  function remove(caseData, id) {
    const s = state(caseData), n = s.motions.length;
    s.motions = s.motions.filter(m => m.id !== id);
    return s.motions.length < n;
  }

  const splitCites = v => (Array.isArray(v) ? v : String(v || "").split(/[;\n]/)).map(str).filter(Boolean);

  function addGround(caseData, id, { kind, text = "", cites = [] } = {}) {
    const m = get(caseData, id);
    if (!m || !GROUNDS[kind]) return null;
    const g = { id: nextId(m.grounds, "G"), kind, text: str(text), cites: splitCites(cites) };
    m.grounds.push(g);
    return g;
  }

  function removeGround(caseData, id, groundId) {
    const m = get(caseData, id);
    if (!m) return false;
    const n = m.grounds.length;
    m.grounds = m.grounds.filter(g => g.id !== groundId);
    return m.grounds.length < n;
  }

  const groundsFor = kind => Object.entries(GROUNDS).filter(([, g]) => g.kinds.includes(kind)).map(([id, g]) => ({ id, ...g }));

  /** { due, days, cite, note, from, rolled, appeal } or { missing } when there's no ruling date or no period */
  function deadline(caseData, m, law = lawFor(caseData)) {
    const L = LAWS[law] || LAWS.GENERAL;
    const rule = L.kinds[m.kind] || {};
    const days = m.days || rule.days;
    const out = { cite: rule.cite || "", note: rule.note || "", appeal: (L.appeal || {})[m.kind] || "", days: days || null };
    if (!iso(m.ruling && m.ruling.date)) return { ...out, missing: "date" };
    if (!days) return { ...out, missing: "days", from: m.ruling.date };
    const D = clerkDates();
    const counted = D.addDays(m.ruling.date, days);
    const roll = D.rollToCourtDay(counted);
    return { ...out, from: m.ruling.date, due: roll.date, rolled: roll.rolled ? roll.reason : "" };
  }

  /** What's missing before filing: [{ level: "error"|"warning", text }] */
  function check(caseData, m, { today } = {}) {
    const out = [];
    const d = deadline(caseData, m);
    if (!m.ruling.title) out.push({ level: "error", text: "Name the ruling or judgment you're asking about." });
    if (!m.ruling.date) out.push({ level: "error", text: "Enter the date the ruling was entered; the deadline runs from it." });
    if (!m.ruling.quote) out.push({ level: "warning", text: "Quote the part of the ruling you disagree with, in its own words." });
    if (!m.grounds.length) out.push({ level: "error", text: "Add at least one ground." });
    m.grounds.forEach(g => {
      const G = GROUNDS[g.kind] || {};
      if (!g.text) out.push({ level: "error", text: `${G.label}: explain it. ${G.ask || ""}`.trim() });
      if (!g.cites.length) out.push({ level: "warning", text: `${G.label}: cite the record (an exhibit, a transcript page or the ruling).` });
      if (G.kinds && !G.kinds.includes(m.kind)) out.push({ level: "warning", text: `${G.label} isn't usually a ground for a ${KINDS[m.kind].title.toLowerCase()}.` });
    });
    if (d.due && today && !m.filedOn && today > d.due) out.push({ level: "error", text: `The deadline (${d.due}) has passed. Check whether any other motion is still open.` });
    if (d.missing === "days") out.push({ level: "warning", text: "There's no fixed period here; enter the days from your court's rule." });
    return out;
  }

  function deadlineEntries(caseData) {
    return list(caseData).map(m => ({ m, d: deadline(caseData, m) })).filter(x => x.d.due).map(({ m, d }) => ({
      id: `reconsideration-${m.id}`, type: "reconsideration", kind: "reconsideration", title: `${KINDS[m.kind].title}${m.ruling.title ? `: ${m.ruling.title}` : ""}`,
      due: d.due, rule: d.cite, servedOn: d.from, method: "", count: 1, done: !!m.filedOn,
      steps: [`Ruling entered ${d.from}.`, `${d.days} days (${d.cite || "your court's rule"}).`, d.note, d.rolled ? `The last day is ${d.rolled}, so it moves to the next court day.` : "", d.appeal, "Check the rule before relying on this date."].filter(Boolean)
    }));
  }

  /** The motion's body (HTML, between the caption and the signature) */
  function body(caseData, m, { filer = "The movant", law = lawFor(caseData) } = {}) {
    const d = deadline(caseData, m, law);
    const r = m.ruling;
    const paras = [];
    paras.push(`<p>${esc(filer)} respectfully asks the Court to ${m.kind === "new-trial" ? "grant a new trial" : m.kind === "relief" ? "relieve " + esc(filer) + " from" : m.kind === "alter-amend" ? "alter or amend" : "reconsider"} ${m.kind === "new-trial" ? "following" : ""} ${r.title ? `its ${esc(r.title)}` : "its ruling"}${r.date ? ` entered ${esc(r.date)}` : ""}${d.cite ? `, under ${esc(d.cite)}` : ""}, and states:</p>`);
    paras.push(`<h3 style="text-align:center;">I. The ruling</h3>`);
    paras.push(r.quote ? `<p>The ${esc(r.title || "ruling")} states:</p><blockquote style="margin:0 40px;">“${esc(r.quote)}”</blockquote>` : `<p>[Quote the part of the ruling at issue.]</p>`);
    paras.push(`<h3 style="text-align:center;">II. Grounds</h3>`);
    m.grounds.forEach((g, i) => {
      const G = GROUNDS[g.kind] || { label: g.kind };
      paras.push(`<p><strong>${String.fromCharCode(65 + i)}. ${esc(G.label)}.</strong> ${esc(g.text || "[Explain this ground.]")}${g.cites.length ? ` (${g.cites.map(esc).join("; ")}.)` : ""}</p>`);
    });
    if (!m.grounds.length) paras.push(`<p>[State the grounds.]</p>`);
    if (m.kind !== "reconsider" && d.from) paras.push(`<p>This motion is timely: it is filed within ${d.days ? `${d.days} days` : "the time allowed"} of the entry of the ${esc(r.title || "judgment")} on ${esc(d.from)}.</p>`);
    paras.push(`<h3 style="text-align:center;">III. Relief requested</h3>`);
    paras.push(`<p>${esc(m.relief || `${filer} asks the Court to ${m.kind === "new-trial" ? "grant a new trial" : m.kind === "relief" ? "set aside the " + (r.title || "judgment") : "vacate or modify the " + (r.title || "ruling")} and to grant any other relief that is just.`)}</p>`);
    return paras.join("\n");
  }

  function proposedOrder(caseData, m) {
    const k = KINDS[m.kind], r = m.ruling;
    return `<p>This matter is before the Court on the ${esc(k.title)}${r.title ? ` concerning the ${esc(r.title)}` : ""}${r.date ? ` entered ${esc(r.date)}` : ""}. Having considered the motion, any response and the record, the Court ORDERS that the motion is GRANTED${m.kind === "new-trial" ? " and a new trial is ordered" : m.kind === "relief" ? ` and the ${esc(r.title || "judgment")} is set aside` : ` and the ${esc(r.title || "ruling")} is vacated`}.</p>
      <p>SO ORDERED this ____ day of ______________, 20___.</p>
      <p style="margin-top:40px;">______________________________<br>Judge</p>`;
  }

  return { KINDS, LAWS, GROUNDS, CHECK, lawFor, state, list, get, add, update, remove, addGround, removeGround, groundsFor, deadline, check, deadlineEntries, body, proposedOrder };
});
