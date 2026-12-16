// Shared module: AltService
// Service by other means (#554): when the other side can't be found or dodges the process server, courts can allow
// service by publication, email, posting or leaving it with someone, but only on a motion showing diligent tries.
// This keeps the tries and the searches for an address, checks whether they look diligent enough to ask, drafts
// the motion, the declaration of diligence and a proposed order, and adds the service deadline.
//
//   caseData.altService = { complaintFiledOn, attempts: [{ id: "A1", party, on, time, where, by, result, note }],
//                           searches: [{ id: "Q1", party, what, on, found }], filedOn }
//
// Dual-format, no DOM code: require()d by tests, imported as a module in the browser (sets window.AltService).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AltService = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const slot = t => `<span style="background:#fff3a3">[${esc(t)}]</span>`;
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  const isoOf = v => { const d = mod("date-input", "DateInput"); const s = str(v).trim(); return d ? d.iso(s) : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""); };
  const timeOf = v => { const m = /^(\d{1,2}):(\d{2})/.exec(str(v).trim()); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : ""; };

  const RESULTS = [
    { id: "no-answer", label: "No one answered" },
    { id: "not-home", label: "Someone answered; they weren't there" },
    { id: "moved", label: "They had moved" },
    { id: "wrong-address", label: "Wrong or unknown address" },
    { id: "evaded", label: "They avoided the server" },
    { id: "refused", label: "Refused to take it" },
    { id: "other", label: "Other" }
  ];
  const resultOf = id => RESULTS.find(r => r.id === id) || RESULTS[RESULTS.length - 1];

  const METHODS = [
    { id: "publication", label: "Publication in a newspaper", ask: "by publication of the summons in a newspaper of general circulation" },
    { id: "email", label: "Email or text message", ask: "by email or text message to the addresses the defendant is known to use" },
    { id: "posting", label: "Posting at their home and mailing", ask: "by posting the summons and complaint at the defendant's last known residence and mailing copies there" },
    { id: "leave", label: "Leaving it with someone", ask: "by leaving the summons and complaint with a person of suitable age at the defendant's last known residence or workplace" },
    { id: "other", label: "Another way", ask: "" }
  ];
  const methodOf = id => METHODS.find(m => m.id === id) || METHODS[0];

  const CHECK = "Courts differ on what counts as diligent, which other ways they allow and what the motion must include. Check your court's rules, and talk to the court's self-help center or a lawyer if you can. This is information, not legal advice.";

  /** Citations by court: only what is known with confidence; elsewhere a slot to fill. */
  const LAW = {
    US: {
      name: "federal court",
      deadlineDays: 90,
      deadline: "If a defendant is not served within 90 days after the complaint is filed, the court must dismiss the action without prejudice or order service within a specified time; it must extend the time for good cause. Fed. R. Civ. P. 4(m).",
      basis: "An individual may be served by following state law for serving a summons in the state where the district court is located or where service is made. Fed. R. Civ. P. 4(e)(1).",
      stateSlot: "The state rule that allows service by other means, and what it requires"
    },
    GA: {
      name: "Georgia court",
      deadlineDays: 0,
      deadline: "Georgia sets no fixed number of days to serve, but a plaintiff must be diligent in serving; a delay can cost the case if the time limit to sue has run. Check O.C.G.A. § 9-11-4(c) and the cases applying it.",
      basis: "When a defendant resides out of the state, has departed from the state, cannot after due diligence be found within the state, or conceals himself or herself to avoid service, the court may order service by publication on a showing by affidavit. O.C.G.A. § 9-11-4(f)(1)(A).",
      stateSlot: ""
    }
  };
  const lawFor = caseData => LAW[str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction)] || null;

  function state(caseData) {
    const s = caseData.altService && typeof caseData.altService === "object" ? caseData.altService : (caseData.altService = {});
    if (!Array.isArray(s.attempts)) s.attempts = [];
    if (!Array.isArray(s.searches)) s.searches = [];
    return s;
  }
  /** Read-only view: never adds fields to the case */
  function read(caseData) {
    const s = caseData && caseData.altService && typeof caseData.altService === "object" ? caseData.altService : {};
    return { complaintFiledOn: str(s.complaintFiledOn), filedOn: str(s.filedOn), attempts: Array.isArray(s.attempts) ? s.attempts : [], searches: Array.isArray(s.searches) ? s.searches : [] };
  }
  const nextId = (list, p) => `${p}${list.reduce((m, e) => Math.max(m, Number(str(e.id).replace(/\D/g, "")) || 0), 0) + 1}`;

  /** The parties to serve: the other side's names in the caption (a/k/a names kept as one) */
  function parties(caseData) {
    const log = mod("service-log", "ServiceLog");
    try { return log ? log.otherParties(caseData) : []; } catch (e) { return []; }
  }

  function addAttempt(caseData, f) {
    const s = state(caseData);
    if (s.attempts.length >= 200) return { error: "That's the most tries this keeps (200)." };
    const party = str(f.party).trim().slice(0, 200);
    const on = isoOf(f.on);
    if (!party) return { error: "Name who the server tried to serve." };
    if (!on) return { error: "Give the date of the try." };
    const a = { id: nextId(s.attempts, "A"), party, on, time: timeOf(f.time), where: str(f.where).trim().slice(0, 300), by: str(f.by).trim().slice(0, 200), result: resultOf(f.result).id, note: str(f.note).trim().slice(0, 1000) };
    s.attempts.push(a);
    s.attempts.sort((x, y) => (x.on + x.time).localeCompare(y.on + y.time));
    return { attempt: a };
  }
  function addSearch(caseData, f) {
    const s = state(caseData);
    if (s.searches.length >= 100) return { error: "That's the most searches this keeps (100)." };
    const what = str(f.what).trim().slice(0, 300);
    if (!what) return { error: "Say what you searched (for example: county property records, the post office, social media)." };
    const q = { id: nextId(s.searches, "Q"), party: str(f.party).trim().slice(0, 200), what, on: isoOf(f.on), found: str(f.found).trim().slice(0, 500) };
    s.searches.push(q);
    return { search: q };
  }
  function remove(caseData, id) {
    const s = state(caseData);
    for (const k of ["attempts", "searches"]) {
      const i = s[k].findIndex(e => e.id === id);
      if (i > -1) { s[k].splice(i, 1); return true; }
    }
    return false;
  }
  function set(caseData, f) {
    const s = state(caseData);
    if ("complaintFiledOn" in f) s.complaintFiledOn = isoOf(f.complaintFiledOn);
    if ("filedOn" in f) s.filedOn = isoOf(f.filedOn);
    return s;
  }

  const sameParty = (a, b) => { const log = mod("service-log", "ServiceLog"); return log ? log.sameParty(a, b) : str(a).toLowerCase() === str(b).toLowerCase(); };
  /** Whether the service log shows the complaint served on this party */
  function served(caseData, party) {
    const list = Array.isArray(caseData && caseData.service) ? caseData.service : [];
    return list.some(e => e && e.direction === "by-us" && e.kind === "complaint" && e.on && sameParty(e.party, party));
  }

  const partOfDay = t => { if (!t) return ""; const h = Number(t.slice(0, 2)); return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"; };
  const weekday = iso => new Date(`${iso}T12:00:00Z`).getUTCDay();

  /**
   * Whether the tries for `party` look diligent enough to ask the court. Returns
   * { party, attempts, searches, checks: [{ id, ok, text }], ready, served }
   */
  function diligence(caseData, party) {
    const r = read(caseData);
    const attempts = r.attempts.filter(a => sameParty(a.party, party));
    const searches = r.searches.filter(q => !q.party || sameParty(q.party, party));
    const days = new Set(attempts.map(a => a.on));
    const parts = new Set(attempts.map(a => partOfDay(a.time)).filter(Boolean));
    const offHours = attempts.some(a => partOfDay(a.time) === "evening" || [0, 6].includes(weekday(a.on)));
    const places = new Set(attempts.map(a => a.where.toLowerCase()).filter(Boolean));
    const complete = attempts.length > 0 && attempts.every(a => a.where && a.by);
    const checks = [
      { id: "count", ok: attempts.length >= 3, text: `At least three tries to serve (${attempts.length} so far)` },
      { id: "days", ok: days.size >= 3, text: `On different days (${days.size} so far)` },
      { id: "times", ok: parts.size >= 2, text: "At different times of day (morning, afternoon, evening)" },
      { id: "offhours", ok: offHours, text: "At least one evening or weekend try, when people are usually home" },
      { id: "search", ok: searches.length >= 1, text: `A search for a current address or workplace (${searches.length} so far)` },
      { id: "details", ok: complete, text: "Every try says where and who tried" }
    ];
    return { party, attempts, searches, places: [...places], checks, ready: checks.every(c => c.ok), served: served(caseData, party) };
  }

  /** The service deadline for each party not served yet (federal: 90 days from filing) */
  function deadlineEntries(caseData) {
    const law = lawFor(caseData);
    const r = read(caseData);
    if (!law || !law.deadlineDays || !r.complaintFiledOn) return [];
    const d = new Date(`${r.complaintFiledOn}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + law.deadlineDays);
    const due = d.toISOString().slice(0, 10);
    return parties(caseData).map(p => ({
      id: `serve-${p.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, type: "service", kind: "Serve the complaint",
      title: `Serve ${p} with the summons and complaint`, due, rule: "Fed. R. Civ. P. 4(m)",
      servedOn: r.complaintFiledOn, method: "", count: law.deadlineDays, done: served(caseData, p),
      steps: ["Have the summons and complaint served, and record it in Service of papers.", "If they can't be found, log each try here and ask the court for service another way, or for more time, before the day passes."]
    }));
  }

  const longDate = iso => { if (!iso) return ""; const d = new Date(`${iso}T12:00:00Z`); return isNaN(d) ? iso : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }); };
  const clock = t => { if (!t) return ""; let h = Number(t.slice(0, 2)); const m = t.slice(3); const ap = h >= 12 ? "p.m." : "a.m."; h = h % 12 || 12; return `${h}:${m} ${ap}`; };

  /** The numbered facts of the tries and searches, shared by the motion and the declaration */
  function factsHtml(d) {
    const rows = d.attempts.map(a => `<li>On ${esc(longDate(a.on))}${a.time ? ` at ${esc(clock(a.time))}` : ""}, ${a.by ? esc(a.by) : slot("who")} tried to serve ${esc(d.party)} at ${a.where ? esc(a.where) : slot("address")}. ${esc(resultOf(a.result).label)}.${a.note ? ` ${esc(a.note)}` : ""}</li>`);
    const sr = d.searches.map(q => `<li>${q.on ? `On ${esc(longDate(q.on))}, I` : "I"} searched ${esc(q.what)}.${q.found ? ` Result: ${esc(q.found)}.` : ""}</li>`);
    return `<ol>${rows.join("")}${sr.join("")}</ol>`;
  }

  function opts(caseData, o = {}) {
    const d = diligence(caseData, o.party || parties(caseData)[0] || "");
    return { d, law: lawFor(caseData), method: methodOf(o.method), filer: str(o.filer) || "Plaintiff" };
  }

  /** The motion body (HTML, escaped): what was tried, the rule, and what is asked */
  function motionBody(caseData, o = {}) {
    const { d, law, method, filer } = opts(caseData, o);
    const ask = method.ask || "by " + slot("the way you ask to serve, and why it is likely to reach them");
    const out = [];
    out.push(para(`${esc(filer)} asks the Court for leave to serve ${esc(d.party) || slot("the defendant")} ${method.ask ? esc(ask) : ask}, because diligent efforts to serve ${esc(d.party) || "the defendant"} in the usual ways have failed.`));
    out.push(para(`<strong>Efforts to serve.</strong> As set out in the attached declaration, ${esc(filer)} made the following efforts:`));
    out.push(factsHtml(d));
    out.push(para(`<strong>The rule.</strong> ${law ? esc(law.basis) : slot("The rule in your court that allows service by other means, and what it requires")}${law && law.stateSlot ? ` ${slot(law.stateSlot)}` : ""}`));
    out.push(para(`<strong>Why this way is likely to give notice.</strong> ${slot("Why this way is likely to reach them: for example, an email address they used recently, or the newspaper in the county where they were last seen")}`));
    if (law && law.deadlineDays) out.push(para(`<strong>Time to serve.</strong> ${esc(filer)} also asks, if needed, that the time to serve be extended for good cause under Fed. R. Civ. P. 4(m), given the efforts above.`));
    out.push(para(`${esc(filer)} asks the Court to grant this motion and enter the proposed order.`));
    return out.join("\n");
  }

  /** The declaration of diligence (HTML, escaped) */
  function declarationBody(caseData, o = {}) {
    const { d } = opts(caseData, o);
    const name = str(o.signer) || "";
    return [
      para(`I, ${name ? esc(name) : slot("your full name")}, declare:`),
      para(`1. I am over 18 and have personal knowledge of these facts. I am the ${esc(str(o.role) || "Plaintiff")} in this case.`),
      para(`2. These are the efforts made to serve ${esc(d.party) || slot("the defendant")} with the summons and complaint, and the searches made for a current address:`),
      factsHtml(d),
      para(`3. ${slot("Anything else that shows the defendant knows of the case or is avoiding service")}`),
      para(`I declare under penalty of perjury under the laws of ${slot("the United States of America or your state")} that the foregoing is true and correct.`),
      para(`Executed on ${slot("date")} at ${slot("city and state")}.`),
      `<p style="margin-top: 36px;">____________________________<br>${name ? esc(name) : slot("your name")}</p>`
    ].join("\n");
  }

  /** The proposed order (HTML, escaped) */
  function proposedOrderBody(caseData, o = {}) {
    const { d, law, method, filer } = opts(caseData, o);
    return [
      para(`Before the Court is ${esc(filer)}'s motion for leave to serve ${esc(d.party) || "the defendant"} by other means. Having considered the motion and the declaration of diligence, the Court finds that ${esc(filer)} has made diligent efforts to serve ${esc(d.party) || "the defendant"} and that the method below is reasonably calculated to give notice.`),
      para(`IT IS ORDERED that the motion is GRANTED. ${esc(filer)} may serve ${esc(d.party) || "the defendant"} ${method.ask ? esc(method.ask) : slot("the way allowed")}, ${slot("any details the Court sets: which newspaper, how often, which email address")}.`),
      law && law.deadlineDays ? para(`IT IS FURTHER ORDERED that the time to serve is extended to ${slot("date")}.`) : "",
      para(`${esc(filer)} shall file proof of service when it is complete.`),
      `<p style="margin-top: 36px;">SO ORDERED this ____ day of ______________, 20__.</p><p style="margin-top: 36px;">____________________________<br>Judge</p>`
    ].filter(Boolean).join("\n");
  }

  return { RESULTS, METHODS, LAW, CHECK, lawFor, resultOf, methodOf, read, parties, addAttempt, addSearch, remove, set, served, diligence, deadlineEntries, motionBody, declarationBody, proposedOrderBody };
});
