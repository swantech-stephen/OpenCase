// Unemployment appeal (#799): a denied claim, the appeal deadline counted from the mailing date, the phone hearing
// and what to prepare for it, an appeal letter and a hearing outline. Pure: shared with Node tests.
//
// The days below are the usual first-level appeal periods; the determination notice states the deadline that applies
// and controls. Many agencies count calendar days from the mailing date, not the day it arrived.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UnemploymentAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = {
    GA: { name: "Georgia", days: 15, rule: "O.C.G.A. Title 34, Ch. 8" },
    FL: { name: "Florida", days: 20, rule: "Fla. Stat. § 443.151(4)(b)" },
    NC: { name: "North Carolina", days: 10, rule: "N.C. Gen. Stat. § 96-15" },
    SC: { name: "South Carolina", days: 10, rule: "S.C. Code § 41-35-680" },
    TN: { name: "Tennessee", days: 15, rule: "Tenn. Code § 50-7-304" },
    TX: { name: "Texas", days: 14, rule: "Tex. Lab. Code § 212.053" },
    CA: { name: "California", days: 30, rule: "Cal. Unemp. Ins. Code § 1328" },
    US: { name: "Another state", days: null, rule: "the determination notice" }
  };

  const ISSUES = {
    misconduct: { label: "Fired for misconduct", burden: "Usually the employer has to show misconduct connected with the work, not just a poor fit or an honest mistake.",
      questions: ["What rule or policy do you say I broke, and where is it written?", "Was I given a copy of that policy, and when?", "Was I warned before, in writing? Do you have the warnings?", "Who saw what happened? Is that person here today?", "Have other employees done the same thing without being fired?", "What was the final incident, and on what date?", "How long after that incident was I let go?"] },
    quit: { label: "Quit (good cause)", burden: "Usually the claimant has to show good cause connected with the work, and that they tried to fix the problem before quitting.",
      questions: ["Did I report the problem to you before I left? To whom, and when?", "What did the company do about it?", "Did my pay, hours or duties change? When and by how much?", "Was I offered another position or shift?"] },
    able: { label: "Able and available to work", burden: "The claimant usually has to show they could work, were available for suitable work and were looking.",
      questions: ["What work search records do I have for each week?", "What limits, if any, did a doctor put on my work, and what work can I still do?", "What hours and how far can I travel for work?"] },
    other: { label: "Another issue", burden: "The notice of hearing lists the issues; only those are decided.", questions: [] }
  };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const addDays = (d, n) => iso(ms(d) + n * 86400000);

  const TEXT = ["claimNumber", "employer", "employerReason", "myReason", "hearingTime", "hearingHow", "issueNote"];
  const DATES = ["lastDay", "determinationOn", "appealedOn", "hearingOn"];

  const arr = v => (Array.isArray(v) ? v : []);
  function read(caseData) {
    const u = caseData && caseData.unemployment && typeof caseData.unemployment === "object" ? caseData.unemployment : {};
    const out = { state: STATES[u.state] ? u.state : "", issue: ISSUES[u.issue] ? u.issue : "", witnesses: arr(u.witnesses), documents: arr(u.documents), questions: arr(u.questions) };
    TEXT.concat(DATES).forEach(k => { out[k] = u[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.unemployment || typeof caseData.unemployment !== "object") caseData.unemployment = {};
    return caseData.unemployment;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    if (fields.state && !STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (fields.issue && !ISSUES[fields.issue]) return { error: `Issue is one of: ${Object.keys(ISSUES).join(", ")}.` };
    const u = store(caseData);
    TEXT.concat(DATES, ["state", "issue"]).forEach(k => { if (fields[k] !== undefined) u[k] = str(fields[k]); });
    return { claim: read(caseData) };
  }
  function addWitness(caseData, { name, knows } = {}) {
    if (!str(name)) return { error: "Who is the witness?" };
    const u = store(caseData); u.witnesses = arr(u.witnesses);
    const w = { id: nextId(u.witnesses, "W"), name: str(name), knows: str(knows) };
    u.witnesses.push(w);
    return { witness: w };
  }
  function addDocument(caseData, { what, sentOn } = {}) {
    if (!str(what)) return { error: "What is the document?" };
    if (sentOn && !isDate(sentOn)) return { error: "The date should be YYYY-MM-DD." };
    const u = store(caseData); u.documents = arr(u.documents);
    const d = { id: nextId(u.documents, "D"), what: str(what), sentOn: sentOn || "" };
    u.documents.push(d);
    return { document: d };
  }
  function markSent(caseData, id, sentOn) {
    const d = arr(store(caseData).documents).find(x => x.id === id);
    if (!d) return { error: `No document ${id}.` };
    if (sentOn && !isDate(sentOn)) return { error: "The date should be YYYY-MM-DD." };
    d.sentOn = sentOn || "";
    return { document: d };
  }
  function addQuestion(caseData, text) {
    if (!str(text)) return { error: "Type the question." };
    const u = store(caseData); u.questions = arr(u.questions);
    u.questions.push(str(text));
    return { questions: u.questions };
  }
  function remove(caseData, list, id) {
    const u = store(caseData);
    if (list === "questions") { const i = Number(id); u.questions = arr(u.questions).filter((_, j) => j !== i); return true; }
    if (!["witnesses", "documents"].includes(list)) return false;
    const before = arr(u[list]).length;
    u[list] = arr(u[list]).filter(x => x.id !== id);
    return u[list].length !== before;
  }

  /** The appeal due date from the mailing date, or null when the state's days aren't known here */
  function appealDue(caseData) {
    const u = read(caseData), s = STATES[u.state];
    if (!s || !s.days || !u.determinationOn) return null;
    return { due: addDays(u.determinationOn, s.days), days: s.days, rule: s.rule };
  }

  function questions(caseData) {
    const u = read(caseData);
    return (u.issue ? ISSUES[u.issue].questions : []).concat(u.questions);
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const u = read(caseData), out = [], a = appealDue(caseData);
    if (!u.determinationOn) out.push("Enter the mailing date on the determination. The appeal time usually runs from that date, not the day it arrived.");
    if (u.state === "US") out.push("Use the appeal deadline printed on the determination notice.");
    if (a && !u.appealedOn) {
      const left = Math.round((ms(a.due) - ms(today)) / 86400000);
      out.push(left >= 0 ? `The appeal is due by ${a.due} (${a.days} days from mailing, ${a.rule}); ${left} day${left === 1 ? "" : "s"} left. Check the notice, which controls.` : `The usual appeal time ended ${a.due}. A late appeal may still be heard if there was good cause for the delay; explain it in the appeal.`);
    }
    if (u.hearingOn && u.documents.some(d => !d.sentOn)) out.push("Some documents aren't marked sent. Most hearing officers need documents before the hearing, sent to them and to the employer.");
    if (u.hearingOn && !u.hearingTime) out.push("Add the hearing time and how it will be held (phone number to answer). A missed call can mean the appeal is dismissed.");
    if (u.issue === "misconduct" && !u.witnesses.length) out.push("If anyone saw what happened, ask them to be a witness. Statements from people who aren't there often count for less.");
    if (u.appealedOn) out.push("Keep filing weekly claims while the appeal is pending, if your state requires it, so the weeks can be paid if you win.");
    return out;
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  function appealHtml(caseData, { me = "", today = todayIso() } = {}) {
    const u = read(caseData), a = appealDue(caseData);
    const late = a && today > a.due;
    return `<p>${esc(fmt(today))}</p>
<p>${esc((STATES[u.state] || {}).name && u.state !== "US" ? `${STATES[u.state].name} unemployment appeals` : "Unemployment appeals")}</p>
<p><strong>Re: Appeal of determination${u.claimNumber ? `; claim ${esc(u.claimNumber)}` : ""}${u.determinationOn ? `; mailed ${esc(fmt(u.determinationOn))}` : ""}</strong></p>
<p>I appeal the determination denying my unemployment benefits and ask for a hearing.</p>
<p>I worked for ${esc(u.employer || "[employer]")}${u.lastDay ? ` until ${esc(fmt(u.lastDay))}` : ""}. ${u.employerReason ? `The employer says: ${esc(u.employerReason)}. ` : ""}${u.myReason ? `What happened: ${esc(u.myReason)}.` : "[What happened, in a few sentences.]"}</p>
${late ? `<p>This appeal is after the usual deadline because [the reason for the delay]. I ask that it be accepted for good cause.</p>` : ""}
<p>Please send the hearing notice to the address below. ${u.witnesses.length ? `I expect to call ${u.witnesses.length} witness${u.witnesses.length === 1 ? "" : "es"}.` : ""}</p>
<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]${u.claimNumber ? `<br>Claim ${esc(u.claimNumber)}` : ""}</p>`;
  }

  function outlineHtml(caseData, { me = "" } = {}) {
    const u = read(caseData), issue = ISSUES[u.issue];
    const li = xs => xs.map(x => `<li>${x}</li>`).join("");
    return `<h2>Hearing outline${u.hearingOn ? `: ${esc(fmt(u.hearingOn))}${u.hearingTime ? `, ${esc(u.hearingTime)}` : ""}` : ""}</h2>
<p>${esc(me || "Claimant")}${u.claimNumber ? ` · claim ${esc(u.claimNumber)}` : ""} · ${esc(u.employer || "employer")}${u.hearingHow ? ` · ${esc(u.hearingHow)}` : ""}</p>
<h3>The issue</h3><p>${esc(issue ? issue.label : "[from the hearing notice]")}${u.issueNote ? `: ${esc(u.issueNote)}` : ""}. ${esc(issue ? issue.burden : "")}</p>
<h3>What happened, in order</h3><p>${esc(u.myReason) || "[Short timeline: start date, the job, the events that led to leaving, the last day.]"}</p>
<h3>Documents (sent before the hearing)</h3><ul>${li(u.documents.map(d => `${esc(d.what)}${d.sentOn ? ` (sent ${esc(fmt(d.sentOn))})` : " (<strong>not sent yet</strong>)"}`)) || "<li>[none]</li>"}</ul>
<h3>My witnesses</h3><ul>${li(u.witnesses.map(w => `${esc(w.name)}${w.knows ? `: ${esc(w.knows)}` : ""}`)) || "<li>[none]</li>"}</ul>
<h3>Questions for the employer's witness</h3><ol>${li(questions(caseData).map(esc)) || "<li>[add questions]</li>"}</ol>
<h3>At the end</h3><p>A short statement: what the issue is, what the evidence showed, and what I'm asking for.</p>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const u = read(caseData), a = appealDue(caseData), out = [];
    if (a && !u.appealedOn && a.due >= today) out.push({ id: "ui-appeal", type: "filing", kind: "ui-appeal", title: "Unemployment appeal due", due: a.due, rule: `${a.days} days from the mailing date (${a.rule}); the notice controls`, steps: ["File the appeal the way the notice says (online, mail or fax) and keep proof."], servedOn: u.determinationOn, method: "mail", count: 1, done: false });
    if (u.hearingOn && u.hearingOn >= today) out.push({ id: "ui-hearing", type: "watch", kind: "ui-hearing", title: `Unemployment hearing${u.hearingTime ? ` at ${u.hearingTime}` : ""}`, due: u.hearingOn, rule: "From the notice of hearing", steps: ["Send documents to the hearing officer and the employer before the hearing.", "Be by the phone early, in a quiet place, with the outline."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { STATES, ISSUES, read, set, addWitness, addDocument, markSent, addQuestion, remove, appealDue, questions, warnings, appealHtml, outlineHtml, deadlineEntries };
});
