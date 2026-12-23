// Noncompete or nonsolicit agreement (#990): a former employer says an agreement blocks a new job, or sends a
// cease-and-desist letter. Whether a noncompete can be enforced depends heavily on the state: some ban most of them,
// many bar them below an income level or require notice or something of value in return, and courts look at whether
// the time, area and kind of work are reasonable. Nonsolicitation and confidentiality terms are often treated
// differently. Keeps the agreement's terms and quoted clauses Q1.., the job change, a letter received and its reply
// date, documents (exhibits), and drafts a reply, a request for the signed agreement and questions for a lawyer.
//
//   caseData.noncompete = { employer, state, kind, signedOn, endedOn, months, area, scope, consideration, salary,
//     newEmployer, newRole, startsOn, letterOn, replyBy, repliedOn, clauses: [{ id: Q1, section, text }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.Noncompete) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Noncompete = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addMonths = (d, n) => { const x = new Date(`${d}T12:00:00Z`), day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { noncompete: "Noncompete", nonsolicit: "Nonsolicitation (customers or coworkers)", both: "Noncompete and nonsolicitation", nda: "Confidentiality only" };
  const CONSIDERATION = { hire: "Signed when hired", later: "Signed later for a raise, bonus or promotion", nothing: "Signed later for nothing new", severance: "Signed for severance", unsure: "Not sure" };
  // States whose law bars most employee noncompetes (as of 2026); check current law, it changes often.
  const BANS = { california: "California", ca: "California", minnesota: "Minnesota", mn: "Minnesota", "north dakota": "North Dakota", nd: "North Dakota", oklahoma: "Oklahoma", ok: "Oklahoma" };
  const DATES = ["signedOn", "endedOn", "startsOn", "letterOn", "replyBy", "repliedOn"];
  const TEXT = ["employer", "state", "area", "scope", "newEmployer", "newRole"];
  const TAG = "noncompete";

  function read(caseData) {
    const t = caseData && caseData.noncompete && typeof caseData.noncompete === "object" ? caseData.noncompete : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "noncompete", consideration: CONSIDERATION[t.consideration] ? t.consideration : "unsure",
      months: Number.isInteger(t.months) && t.months > 0 ? t.months : 0, salary: stored(t.salary),
      clauses: (Array.isArray(t.clauses) ? t.clauses : []).filter(x => x && x.id).map(x => ({ id: str(x.id), section: str(x.section), text: str(x.text) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.noncompete = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["kind", KINDS], ["consideration", CONSIDERATION]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("months" in f) { if (str(f.months) === "") t.months = 0; else { const n = Number(f.months); if (!Number.isInteger(n) || n < 1 || n > 240) return { error: "months is a whole number of months." }; t.months = n; } }
    for (const k of [...TEXT, ...DATES, "kind", "consideration"]) if (k in f) t[k] = str(f[k]);
    if ("salary" in f) t.salary = dollars(f.salary);
    return { record: save(caseData, t) };
  }
  function addClause(caseData, f = {}) {
    if (!str(f.text)) return { error: "Paste the clause word for word." };
    const t = read(caseData), x = { id: `Q${t.clauses.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, section: str(f.section), text: str(f.text) };
    t.clauses.push(x); save(caseData, t); return { item: x };
  }
  function removeClause(caseData, id) { const t = read(caseData), n = t.clauses.length; t.clauses = t.clauses.filter(x => x.id !== id); if (n === t.clauses.length) return { error: `No clause ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  const banState = s => BANS[str(s).toLowerCase()] || "";
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), until = t.endedOn && t.months ? addMonths(t.endedOn, t.months) : "";
    return { until, active: !!until && today < until, banState: banState(t.state), replyDue: t.replyBy && !t.repliedOn ? t.replyBy : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.clauses.length) out.push("Get a copy of the signed agreement and paste the restrictive clauses word for word; the exact wording decides a lot.");
    if (A.banState && t.kind !== "nda") out.push(`${A.banState} law bars most employee noncompetes, with narrow exceptions (such as selling a business). Check whether the agreement picks another state's law and whether that choice holds up.`);
    if (!t.state) out.push("Enter the state where you live and work; noncompete law is mostly state law. A 2024 federal rule that would have banned most noncompetes did not take effect.");
    if (t.kind !== "nda" && t.kind !== "nonsolicit") out.push("Courts usually ask whether the time, the area and the kind of work restricted are reasonable and protect a real business interest (trade secrets, customer goodwill), not just stop competition. Many states also bar noncompetes for workers under an income level or require advance notice.");
    if (t.consideration === "nothing") out.push("Some states require something new of value (more than keeping the job) for a noncompete signed after starting work.");
    if (t.kind === "nonsolicit" || t.kind === "both") out.push("Nonsolicitation terms are narrower and more often enforced: be careful about reaching out to former customers or coworkers while they apply.");
    out.push("Confidentiality duties usually apply no matter what: don't take or keep files, customer lists or company devices, and return company property.");
    if (A.until) out.push(A.active ? `If it can be enforced, the restriction runs until about ${A.until}.` : `The restriction period appears to have ended (${A.until}).`);
    if (t.letterOn) out.push("Don't ignore a cease-and-desist letter. Answer in writing, stick to facts and don't admit anything; tell your new employer, who may have a lawyer review it.");
    if (A.replyDue && today > A.replyDue) out.push(`The reply date in their letter (${A.replyDue}) has passed; reply now.`);
    if (t.letterOn || A.active) out.push("A lawyer review is worth it before you start a competing job or if a lawsuit is threatened; many employment lawyers offer a short consult. See Lawyer consult packet.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  function replyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.employer) || "[former employer or its lawyer]"}`)
      + p(`Re: Your letter${t.letterOn ? ` dated ${longDate(t.letterOn)}` : ""} about my ${esc(KINDS[t.kind].toLowerCase())} agreement`)
      + p("I received your letter. I take my obligations seriously.")
      + p("I have not taken or kept any of the company's confidential information, files or property, and I will not use or share any.")
      + p(`${t.newRole ? `My new role${t.newEmployer ? ` with ${esc(t.newEmployer)}` : ""} is ${esc(t.newRole)}. ` : ""}I don't agree that the agreement prevents me from doing this work, and I reserve all of my rights and defenses, including that the agreement can't be enforced as written.`)
      + p("Please send me a complete copy of the agreement you say I signed, with any amendments, and tell me specifically what conduct you say breaches it.")
      + sign(name);
  }
  function copyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.employer) || "[former employer]"}, Human Resources`)
      + p("Re: Request for copies of my employment agreements")
      + p(`I worked for the company${t.endedOn ? ` until ${longDate(t.endedOn)}` : ""}. Please send me copies of every agreement I signed, including any offer letter, employment, confidentiality, noncompete or nonsolicitation agreement, and any amendments, with the dates I signed them. Please also send my personnel file where state law allows me to see it.`)
      + sign(name);
  }
  function questionsHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    const facts = [["Former employer", t.employer], ["State", t.state], ["Agreement", KINDS[t.kind]], ["Signed", t.signedOn && longDate(t.signedOn)], ["How it was signed", CONSIDERATION[t.consideration]],
      ["Job ended", t.endedOn && longDate(t.endedOn)], ["Length", t.months ? `${t.months} months${A.until ? ` (until ${longDate(A.until)})` : ""}` : ""], ["Area", t.area], ["Work restricted", t.scope],
      ["Pay", t.salary ? `${money(t.salary)} a year` : ""], ["New job", [t.newRole, t.newEmployer].filter(Boolean).join(" at ")], ["Starts", t.startsOn && longDate(t.startsOn)], ["Letter received", t.letterOn && longDate(t.letterOn)], ["Reply requested by", t.replyBy && longDate(t.replyBy)]].filter(([, v]) => v);
    return p("<strong>Noncompete: facts and questions for a lawyer</strong>") + `<ul>${facts.map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join("")}</ul>`
      + (t.clauses.length ? p("The clauses:") + t.clauses.map(x => p(`${x.section ? `<strong>${esc(x.section)}</strong>: ` : ""}“${esc(x.text)}”`)).join("") : "")
      + p("Questions:") + `<ol><li>Which state's law applies, and can this agreement be enforced under it?</li><li>Does my new job fall within what it restricts?</li><li>Is the time, area and scope reasonable, and could a court narrow it?</li><li>What should I say, or not say, to my old employer, my new employer and former customers?</li><li>What happens if they sue, and will my new employer help defend me?</li></ol>`;
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.replyDue) out.push({ id: "ncp-reply", type: "deadline", kind: "noncompete", title: "Reply to the cease-and-desist letter (their date)", due: A.replyDue, rule: "Date in their letter", steps: ["Reply in writing; consider a lawyer review."], servedOn: t.letterOn, method: "", count: 1, done: false });
    if (A.until) out.push({ id: "ncp-ends", type: "deadline", kind: "noncompete", title: "Restriction period ends (if enforceable)", due: A.until, rule: `${t.months} months after the job ended`, steps: [], servedOn: t.endedOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, CONSIDERATION, TAG, read, set, addClause, removeClause, attachDocs, analysis, warnings, replyHtml, copyHtml, questionsHtml, deadlineEntries, money };
});
