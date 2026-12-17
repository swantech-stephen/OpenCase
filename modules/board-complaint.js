// Licensing board complaint (#931). A licensed professional (a contractor, real estate agent, lawyer, doctor,
// nurse, accountant, car dealer and others) did something wrong, and the person wants the state licensing board
// to look at it, alongside a lawsuit or instead of one. This keeps who it is (name, license number, profession,
// state, the board), what happened (events copied from the case's chronology or typed), the exhibits to attach,
// and a status log (filed, acknowledged, asked for more, decision) with a reminder after 60 days without word.
// Plain notes say what a board can and can't do: discipline a license, usually not award money; some professions
// have a recovery or client protection fund that can pay; there may be a time limit; and the professional often
// sees the complaint. Drafts the complaint narrative, a cover letter listing attachments and a fund claim.
//
//   caseData.boardComplaint = { name, license, profession, state, board, business, harm (cents), notes,
//     events: [{ id, date, text }], attachments: [exhibit id], log: [{ id, date, step, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.BoardComplaint) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BoardComplaint = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const caseDocs = () => (node ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const fromInput = v => (typeof v === "number" ? Math.round(v * 100) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pad = n => String(n).padStart(2, "0");
  /** A chronology date as YYYY-MM-DD: "2026-04-04", "Apr 4, 2026", "April 4, 2026" or "4/4/2026"; otherwise "" */
  function isoOf(v) {
    const s = str(v);
    let y, m, d, x;
    if (ISO.test(s)) [y, m, d] = s.split("-").map(Number);
    else if ((x = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s)) && MONTHS.includes(x[1].toLowerCase())) [y, m, d] = [Number(x[3]), MONTHS.indexOf(x[1].toLowerCase()) + 1, Number(x[2])];
    else if ((x = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) [y, m, d] = [Number(x[3]), Number(x[1]), Number(x[2])];
    else return "";
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : "";
  }
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " "); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  /** Each profession: the board to look for, whether there's usually a fund that can pay, and what's special */
  const PROFESSIONS = {
    contractor: { label: "Contractor or home repair", board: "State contractors licensing board", fund: "Many states have a homeowner recovery fund that pays for losses from a licensed contractor, usually after a judgment or a board finding.", open: "contractor" },
    realestate: { label: "Real estate agent or broker", board: "State real estate commission", fund: "Many states have a real estate recovery fund for losses caused by a licensee's fraud or misconduct, usually after a court judgment." },
    lawyer: { label: "Lawyer", board: "State bar's discipline office (attorney grievance)", fund: "Every state has a client protection fund (sometimes called a client security fund) that can repay money a lawyer took dishonestly. It doesn't pay for poor work." },
    doctor: { label: "Doctor", board: "State medical board", fund: "", open: "medical" },
    nurse: { label: "Nurse", board: "State board of nursing", fund: "", open: "medical" },
    dentist: { label: "Dentist", board: "State board of dentistry", fund: "", open: "medical" },
    therapist: { label: "Counselor, therapist or psychologist", board: "State board for the profession (counseling, social work or psychology)", fund: "" },
    accountant: { label: "Accountant or tax preparer", board: "State board of accountancy (the IRS for tax preparers)", fund: "" },
    dealer: { label: "Car dealer", board: "State motor vehicle dealer board or DMV dealer licensing", fund: "Dealers usually must carry a surety bond: you can make a claim on the bond for losses from fraud or certain violations.", open: "dealer" },
    insurance: { label: "Insurance agent or company", board: "State department of insurance", fund: "" },
    other: { label: "Other licensed professional", board: "The state board that licenses the profession", fund: "" }
  };
  const STEPS = { filed: "Filed the complaint", ack: "Board acknowledged it", more: "Board asked for more", sent: "I sent more", interview: "Interview or hearing", decision: "Decision", other: "Other" };
  const TEXT = ["name", "license", "board", "business", "notes"];

  function read(caseData) {
    const t = caseData && caseData.boardComplaint && typeof caseData.boardComplaint === "object" ? caseData.boardComplaint : {};
    const out = { profession: PROFESSIONS[t.profession] ? t.profession : "contractor", state: str(t.state).toUpperCase().slice(0, 2), harm: cents(t.harm),
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && str(x.text)).map(x => ({ id: str(x.id), date: ISO.test(str(x.date)) ? str(x.date) : "", text: str(x.text) })).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")),
      attachments: [...new Set((Array.isArray(t.attachments) ? t.attachments : []).map(str).filter(Boolean))],
      log: (Array.isArray(t.log) ? t.log : []).filter(x => x && ISO.test(str(x.date)) && STEPS[x.step]).map(x => ({ id: str(x.id), date: str(x.date), step: x.step, note: str(x.note) })).sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.boardComplaint = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("profession" in f && str(f.profession) && !PROFESSIONS[str(f.profession)]) return { error: `profession is one of ${Object.keys(PROFESSIONS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("profession" in f && str(f.profession)) t.profession = str(f.profession);
    if ("harm" in f) t.harm = fromInput(f.harm);
    return { record: save(caseData, t) };
  }

  /** An event in what happened: { date (optional), text } */
  function addEvent(caseData, f = {}) {
    if (!str(f.text)) return { error: "What happened?" };
    if (str(f.date) && !ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    const t = read(caseData), x = { id: id(), date: str(f.date), text: str(f.text) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  /** Copies chronology entries (optionally those mentioning a word) into the events, skipping ones already there */
  function pullTimeline(caseData, { word = "" } = {}) {
    const t = read(caseData), have = new Set(t.events.map(e => `${e.date}|${e.text}`)), w = str(word).toLowerCase();
    let added = 0;
    (Array.isArray(caseData && caseData.timeline) ? caseData.timeline : []).forEach(e => {
      const text = str(e && e.event), date = isoOf(e && e.date);
      if (!text || (w && !text.toLowerCase().includes(w)) || have.has(`${date}|${text}`)) return;
      t.events.push({ id: id(), date, text }); have.add(`${date}|${text}`); added++;
    });
    save(caseData, t);
    return { added };
  }
  function removeEvent(caseData, rid) {
    const t = read(caseData), n = t.events.length;
    t.events = t.events.filter(x => x.id !== rid);
    if (t.events.length === n) return { error: `No event ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** The case's exhibits, each { id, name } with whether it's attached */
  function exhibits(caseData) {
    const t = read(caseData), on = new Set(t.attachments.map(a => a.toLowerCase()));
    return (caseDocs().exhibits(caseData) || []).map(e => ({ id: str(e.id), name: clip(e.userDescription || e.description || e.name, 90), attached: on.has(str(e.id).toLowerCase()) })).filter(e => e.id);
  }
  function setAttached(caseData, exhibitId, on = true) {
    const t = read(caseData), x = str(exhibitId);
    if (!exhibits(caseData).some(e => e.id.toLowerCase() === x.toLowerCase())) return { error: `No exhibit ${x}.` };
    t.attachments = t.attachments.filter(a => a.toLowerCase() !== x.toLowerCase());
    if (on) t.attachments.push(x);
    save(caseData, t);
    return { attachments: t.attachments };
  }

  function addStep(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (!STEPS[str(f.step)]) return { error: `step is one of ${Object.keys(STEPS).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), step: str(f.step), note: str(f.note) };
    t.log.push(x); save(caseData, t);
    return { step: x };
  }
  function removeStep(caseData, rid) {
    const t = read(caseData), n = t.log.length;
    t.log = t.log.filter(x => x.id !== rid);
    if (t.log.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** Where it stands: { filedOn, last, decided, followUp } */
  function status(caseData) {
    const t = read(caseData), filed = t.log.find(x => x.step === "filed"), last = t.log[t.log.length - 1] || null, decided = t.log.some(x => x.step === "decision");
    return { filedOn: filed ? filed.date : "", last, decided, followUp: filed && last && !decided ? addDays(last.date, 60) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), P = PROFESSIONS[t.profession], S = status(caseData), out = [];
    out.push(`Find the ${P.board}${t.state ? ` for ${t.state}` : ""} and look the person up in its license search: it confirms the license and shows any past discipline.`);
    if (!t.license) out.push("The license number makes the complaint easier to match. It's usually on the contract, the business card or the board's look-up.");
    out.push("A board can discipline a license (a warning, conditions, suspension or revocation), but it usually can't order the professional to pay you. A court case or a fund is how you get money back.");
    if (P.fund) out.push(P.fund);
    out.push("Boards often have a time limit for complaints (often a few years from what happened) and usually share the complaint with the professional. Stick to facts you can show.");
    if (!S.filedOn && !t.events.length) out.push("Add what happened, in order: pull it from the chronology or type it in.");
    if (S.followUp && today >= S.followUp) out.push(`No word since ${S.last.date}: ask the board for a status update, quoting your complaint number.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const who = t => `${esc(t.name) || "[name of the professional]"}${t.business ? ` (${esc(t.business)})` : ""}${t.license ? `, license no. ${esc(t.license)}` : ""}`;
  function narrativeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), P = PROFESSIONS[t.profession];
    return p(`To: ${esc(t.board) || esc(P.board)}${t.state ? `, ${esc(t.state)}` : ""}`) + p(`<strong>Complaint about ${who(t)}</strong>`)
      + p(`Profession: ${esc(P.label)}. Complaint by ${esc(name) || "[your name]"}.`)
      + p("<strong>What happened</strong>")
      + (t.events.length ? `<ol>${t.events.map(e => `<li>${e.date ? `${longDate(e.date)}: ` : ""}${esc(e.text)}</li>`).join("")}</ol>` : p("[Describe what happened, in order, with dates.]"))
      + (t.harm ? p(`My loss so far is about ${money(t.harm)}.`) : "")
      + p("I ask the board to investigate and take the action it finds appropriate. I can provide more information and documents on request.")
      + p("I state that the information above is true to the best of my knowledge.") + p(`${esc(name) || "[your name]"}`);
  }
  function coverHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), P = PROFESSIONS[t.profession], ex = exhibits(caseData).filter(e => e.attached);
    return p(`To: ${esc(t.board) || esc(P.board)}`) + p(`Re: Complaint about ${who(t)}`)
      + p("Enclosed is my complaint and the documents listed below. Copies only; I am keeping the originals.")
      + (ex.length ? `<ol>${ex.map(e => `<li>${esc(e.id)}${e.name ? `: ${esc(e.name)}` : ""}</li>`).join("")}</ol>` : p("[List the documents you are enclosing.]"))
      + p("Please confirm you received it and send me the complaint number.") + p(`${esc(name) || "[your name]"}`);
  }
  function fundHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), P = PROFESSIONS[t.profession], S = status(caseData);
    return p(`To: ${t.profession === "lawyer" ? "Client protection fund" : t.profession === "dealer" ? "The surety on the dealer's bond" : "The recovery fund"}${t.state ? `, ${esc(t.state)}` : ""}`)
      + p(`Re: Claim for loss caused by ${who(t)}`)
      + p(`I claim ${t.harm ? money(t.harm) : "[amount]"} for the loss described in the enclosed complaint.${S.filedOn ? ` I filed a complaint with the board on ${longDate(S.filedOn)}.` : ""}`)
      + p(`${P.fund ? `${esc(P.fund)} ` : ""}Please send me the claim form and tell me what else you need, such as a judgment or a board finding.`)
      + p(`${esc(name) || "[your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.boardComplaint) return [];
    const t = read(caseData), S = status(caseData);
    if (!S.followUp || S.followUp < today) return [];
    return [{ id: "lbc-follow", type: "watch", kind: "board-complaint", title: `Ask the board about the complaint against ${t.name || "the professional"}`, due: S.followUp, rule: "60 days without word (a reminder, not a legal deadline)", steps: ["Call or write for a status update, quoting your complaint number."], servedOn: "", method: "", count: 1, done: false }];
  }

  return { PROFESSIONS, STEPS, isoOf, read, set, addEvent, pullTimeline, removeEvent, exhibits, setAttached, addStep, removeStep, status, warnings, narrativeHtml, coverHtml, fundHtml, deadlineEntries, money };
});
