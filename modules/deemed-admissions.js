// Deemed admissions: their requests for admission that we let pass unanswered may be taken as admitted. This finds
// them, keeps the answers we would have given, and drafts the motion to withdraw the admissions with the late
// answers attached. Shared with Node (tests).
// caseData.deemedRelief = { answers: { <timeline index>: text }, reason, merits, prejudice, filedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DeemedAdmissions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TAG = /\s*#\[[^\]]+\]/g;

  function rule(caseData) {
    const id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US";
    if (id === "GA") return { deemed: "O.C.G.A. § 9-11-36(a)(2)", withdraw: "O.C.G.A. § 9-11-36(b)" };
    if (id === "US") return { deemed: "Fed. R. Civ. P. 36(a)(3)", withdraw: "Fed. R. Civ. P. 36(b)" };
    return { deemed: "", withdraw: "" };
  }

  /** Their requests for admission past their due date with no answer from us: [{ index, number, text, due }] */
  function overdue(caseData, { now = new Date() } = {}) {
    const out = [];
    let list = [];
    try { list = need("DeadlineRules", "./deadline-rules").list(caseData, { now }); } catch (_) { return []; }
    list.filter(d => d.kind === "timeline" && !d.done && d.daysLeft != null && d.daysLeft < 0).forEach(d => {
      (d.indexes || []).forEach(i => {
        const item = (caseData.timeline || [])[i];
        if (item) out.push({ index: i, number: item.number || out.length + 1, text: str(item.event).replace(TAG, "").trim(), due: d.due });
      });
    });
    return out;
  }

  function state(caseData) {
    if (!caseData.deemedRelief || typeof caseData.deemedRelief !== "object") caseData.deemedRelief = { answers: {}, reason: "", merits: "", prejudice: "", filedOn: "" };
    if (!caseData.deemedRelief.answers) caseData.deemedRelief.answers = {};
    return caseData.deemedRelief;
  }

  /** Saves the motion's facts and the answers; answers are keyed by timeline index */
  function save(caseData, { answers, reason, merits, prejudice, filedOn } = {}) {
    const s = state(caseData);
    if (answers) Object.entries(answers).forEach(([i, t]) => { if (str(t).trim()) s.answers[i] = str(t).trim().slice(0, 2000); else delete s.answers[i]; });
    if (reason !== undefined) s.reason = str(reason).trim().slice(0, 4000);
    if (merits !== undefined) s.merits = str(merits).trim().slice(0, 4000);
    if (prejudice !== undefined) s.prejudice = str(prejudice).trim().slice(0, 4000);
    if (filedOn !== undefined) s.filedOn = /^\d{4}-\d{2}-\d{2}$/.test(str(filedOn)) ? filedOn : "";
    return s;
  }

  /** What's still missing before the motion is ready: [text] */
  function missing(caseData, items) {
    const s = state(caseData);
    const out = [];
    const unanswered = items.filter(it => !str(s.answers[it.index]).trim()).length;
    if (unanswered) out.push(`${unanswered} request${unanswered === 1 ? " has" : "s have"} no answer yet. Answer each one: admit, deny, or explain why you can't do either.`);
    if (!s.reason) out.push("Say why the answers were late.");
    if (!s.merits) out.push("Say why the case should be decided on the real facts (which admissions are untrue and what shows it).");
    if (!s.prejudice) out.push("Say why the other side isn't harmed by the change (for example, discovery is still open or trial is months away).");
    return out;
  }

  /** The motion's body, as HTML, with the late answers as Exhibit A */
  function motionHtml(caseData, items, { fmt = d => d, role = "Plaintiff", we = "" } = {}) {
    const s = state(caseData);
    const r = rule(caseData);
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const first = items.reduce((m, it) => (!m || it.due < m ? it.due : m), "");
    return [
      p(`${esc(role)}${we ? ` ${esc(we)}` : ""} respectfully moves the Court${r.withdraw ? `, under ${esc(r.withdraw)},` : ""} for leave to withdraw and amend the admissions that may be deemed from ${items.length === 1 ? "one request" : `${items.length} requests`} for admission served by the opposing party, and to accept the answers attached as Exhibit A.`),
      p(`The answers were due ${first ? `on ${esc(fmt(first))}` : "earlier"} and were not served in time. ${esc(s.reason || "[Why the answers were late.]")}`),
      `<p><strong>A. Withdrawing the admissions will promote the presentation of the merits of the action.</strong></p>`,
      p(esc(s.merits || "[Which deemed admissions are untrue, and what in the record shows it.]")),
      `<p><strong>B. The opposing party will not be prejudiced in maintaining or defending the action on the merits.</strong></p>`,
      p(esc(s.prejudice || "[Why the other side isn't harmed: discovery still open, no trial date, they can still depose and prove their case.]")),
      p(`The answers are now served with this motion. ${esc(role)} asks the Court to permit the withdrawal and amendment of the admissions and to treat the attached answers as the response to the requests.`),
      `<div style="page-break-before: always;"><h3 style="text-align: center; font-size: 12pt;">EXHIBIT A<br>ANSWERS TO REQUESTS FOR ADMISSION</h3>${items.map(it => `<p><strong>Request No. ${it.number}:</strong> ${esc(it.text)}</p><p style="margin-left: 36pt;"><strong>Answer:</strong> ${esc(s.answers[it.index] || "")}</p>`).join("")}</div>`
    ].join("");
  }

  return { rule, overdue, state, save, missing, motionHtml };
});
