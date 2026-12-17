// Ask for a mistrial (#746). Something at trial can be so prejudicial that an instruction can't cure it: a mention of
// insurance or a settlement offer, an excluded exhibit shown to the jury, a juror talking to a party, an outburst,
// improper argument. The objection and the motion usually have to be made right away, outside the jury's hearing, or
// they're waived; in Georgia, if the court gives a curative instruction instead, the motion usually has to be renewed
// after it. This logs each event with what was asked and the ruling, suggests the remedies to ask for, writes a short
// script and the written motion, and feeds Trial errors (trial-errors.js). Pure logic shared with the tests; the
// window is open-mistrial.js.
//   caseData.mistrial = [{ id "M1", day, time, kind, what, who, objectedOn, curative, motionOn, ruling, renewedOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Mistrial = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const hhmm = v => (/^\d{2}:\d{2}$/.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clause = v => str(v).replace(/[.\s]+$/, "");
  const isGA = law => str(law).toUpperCase() === "GA";

  const KINDS = {
    insurance: "Mention of insurance", settlement: "Mention of settlement talks or an offer", excluded: "Excluded evidence reached the jury",
    juror: "Juror misconduct or outside contact", argument: "Improper argument or remarks by counsel", witness: "A witness volunteered something improper",
    outburst: "An outburst in the courtroom", other: "Other"
  };
  const CURATIVE = { "": "Not asked", requested: "Asked for", given: "Given", refused: "Refused" };
  const RULINGS = { "": "No ruling yet", granted: "Granted", denied: "Denied", reserved: "Reserved" };

  /** The rule the kind of event usually touches, for the script and the motion. */
  function authority(kind, law) {
    const ga = isGA(law);
    if (kind === "insurance") return ga ? "O.C.G.A. § 24-4-411" : "Fed. R. Evid. 411";
    if (kind === "settlement") return ga ? "O.C.G.A. § 24-4-408" : "Fed. R. Evid. 408";
    if (kind === "argument") return ga ? "O.C.G.A. § 9-10-185" : "";
    return "";
  }
  /** What to ask for, in order, for a kind of event. */
  function remedies(kind) {
    const out = ["Object right away and ask to be heard outside the jury's presence."];
    if (kind === "juror") out.push("Ask the court to question the juror (and any juror who heard) on the record, and to replace the juror with an alternate if needed.");
    else out.push("Ask the court to strike it and instruct the jury to disregard it (a curative instruction).");
    if (kind === "argument") out.push("Ask the court to rebuke counsel in front of the jury.");
    out.push("Move for a mistrial if no instruction can undo the harm, and get a ruling on the record.");
    return out;
  }

  const list = c => (Array.isArray(c && c.mistrial) ? c.mistrial : []);
  const clean = e => ({ id: str(e.id), day: iso(e.day), time: hhmm(e.time), kind: KINDS[e.kind] ? e.kind : "other", what: str(e.what).slice(0, 4000), who: str(e.who).slice(0, 200),
    objectedOn: iso(e.objectedOn), curative: CURATIVE[e.curative] != null ? str(e.curative) : "", motionOn: iso(e.motionOn), ruling: RULINGS[e.ruling] != null ? str(e.ruling) : "", renewedOn: iso(e.renewedOn) });
  /** Read-only list, oldest first. */
  function state(caseData) { return list(caseData).filter(e => e && e.id).map(clean).sort((a, b) => (a.day + a.time < b.day + b.time ? -1 : a.day + a.time > b.day + b.time ? 1 : 0)); }
  function add(caseData, fields = {}) {
    if (!str(fields.what)) return { error: "Say what happened." };
    const all = state(caseData), n = all.reduce((m, x) => Math.max(m, Number(x.id.replace(/\D/g, "")) || 0), 0) + 1;
    const ev = clean({ ...fields, id: `M${n}` });
    caseData.mistrial = [...all, ev];
    return { event: ev };
  }
  function edit(caseData, id, fields = {}) {
    const all = state(caseData), i = all.findIndex(e => e.id === id);
    if (i < 0) return { error: `No event ${id}.` };
    all[i] = clean({ ...all[i], ...fields, id });
    caseData.mistrial = all;
    return { event: all[i] };
  }
  function remove(caseData, id) { caseData.mistrial = state(caseData).filter(e => e.id !== id); }

  /** Where an event stands: what to do next, and whether it looks preserved for a new trial or appeal. */
  function review(caseData, { law = "US" } = {}) {
    return state(caseData).map(e => {
      let status, next, preservation;
      if (e.ruling === "granted") { status = "granted"; next = "Mistrial granted: the case will be tried again. Watch for the new trial date."; preservation = ""; }
      else if (!e.objectedOn && !e.motionOn) { status = "act-now"; next = "Object and ask to be heard outside the jury's presence right away; waiting usually waives it."; preservation = "not-preserved"; }
      else if (!e.motionOn) { status = "no-motion"; next = e.curative === "given" ? "An instruction was given. If it didn't cure the harm, move for a mistrial now." : "Ask for a curative instruction and, if that can't fix it, move for a mistrial."; preservation = e.curative === "refused" ? "preserved" : "weak"; }
      else if (!e.ruling) { status = "needs-ruling"; next = "Ask the court to rule on the motion on the record."; preservation = "weak"; }
      else if (e.ruling === "reserved") { status = "needs-ruling"; next = "The court reserved ruling. Ask for a ruling before the case goes to the jury."; preservation = "weak"; }
      else if (isGA(law) && e.curative === "given" && !e.renewedOn) { status = "renew"; next = "In Georgia, after a curative instruction the motion usually has to be renewed, or the issue is waived. Renew it now if the harm wasn't cured."; preservation = "weak"; }
      else { status = "preserved"; next = "Denied on the record. List it in Trial errors for a new trial or appeal."; preservation = "preserved"; }
      return { ...e, status, next, preservation };
    });
  }

  function scriptText(caseData, id, { law = "US" } = {}) {
    const e = state(caseData).find(x => x.id === id);
    if (!e) return "";
    const a = authority(e.kind, law);
    const lines = ["Your Honor, may we be heard outside the presence of the jury?", "",
      `${e.who ? `${clause(e.who)}` : "What the jury just heard"}: ${clause(e.what) || KINDS[e.kind]}.${a ? ` That is generally kept from the jury under ${a}.` : ""}`,
      "We object. The harm can't be undone by an instruction, and we move for a mistrial.",
      e.kind === "juror" ? "In the alternative, we ask the court to question the juror on the record and to replace the juror with an alternate." :
        "In the alternative, we ask the court to strike it and instruct the jury to disregard it.",
      "We ask the court to rule on the record."];
    if (isGA(law)) lines.push("", "(If the court gives an instruction instead, renew the motion right after it.)");
    lines.push("", "This is information, not legal advice.");
    return lines.join("\n");
  }

  function motionHtml(caseData, id, { law = "US", party = "Plaintiff" } = {}) {
    const e = state(caseData).find(x => x.id === id);
    if (!e) return "";
    const a = authority(e.kind, law);
    const when = e.day ? ` on ${esc(e.day)}${e.time ? ` at ${esc(e.time)}` : ""}` : "";
    const p = [`<p style="text-indent: 0.5in;">${esc(party)} moves for a mistrial and shows the Court as follows.</p>`,
      `<p style="text-indent: 0.5in;">1. During trial${when}, ${esc(e.who ? clause(e.who) : "the jury heard the following")}: ${esc(clause(e.what) || KINDS[e.kind])}.</p>`,
      `<p style="text-indent: 0.5in;">2. ${esc(party)} objected${e.objectedOn ? ` on ${esc(e.objectedOn)}` : ""} and moved for a mistrial at the first opportunity${e.motionOn ? ` on ${esc(e.motionOn)}` : ""}.${a ? ` Such matters are generally kept from the jury under ${esc(a)}.` : ""}</p>`,
      `<p style="text-indent: 0.5in;">3. The matter is so prejudicial that no instruction can remove its effect from the jurors' minds, and ${esc(party)} cannot receive a fair trial before this jury.</p>`,
      `<p style="text-indent: 0.5in;">WHEREFORE, ${esc(party)} asks the Court to declare a mistrial, or in the alternative to strike the matter and instruct the jury to disregard it, and to grant such other relief as is just.</p>`];
    return p.join("");
  }

  function warnings(caseData, { law = "US" } = {}) {
    const rv = review(caseData, { law }), out = [];
    const now = rv.filter(r => r.status === "act-now").length, renew = rv.filter(r => r.status === "renew").length, rule = rv.filter(r => r.status === "needs-ruling").length;
    if (now) out.push(`${now} event${now === 1 ? " has" : "s have"} no objection logged. An objection and motion for a mistrial usually have to be made at the time.`);
    if (renew) out.push(`${renew} motion${renew === 1 ? "" : "s"} should be renewed after the curative instruction.`);
    if (rule) out.push(`${rule} motion${rule === 1 ? " needs" : "s need"} a ruling on the record.`);
    out.push("A mistrial ends this trial and the case is tried again later: weigh the cost and delay. Some prefer a curative instruction and to keep the jury.");
    out.push("This is information, not legal advice.");
    return out;
  }

  return { KINDS, CURATIVE, RULINGS, authority, remedies, state, add, edit, remove, review, scriptText, motionHtml, warnings };
});
