// Gather the trial errors (#741). After the verdict, the errors worth raising in a motion for new trial or on appeal are
// spread across the trial tools: our overruled objections and excluded evidence (offers-of-proof.js), objections to
// the jury charge (instruction-objections.js), judgment as a matter of law grounds (matter-of-law.js) and objections
// to answers to jury notes (jury-notes.js) and denied motions for mistrial (mistrial.js). This lists them in one place with whether each looks preserved, lets the
// person pick the ones to raise with why each mattered, and sends them as grounds to a motion for new trial
// (reconsideration.js). Pure logic shared with the tests; the window is open-trial-errors.js.
//   caseData.trialErrors = { picks: { [ref]: { picked, why, cite } }, motionId }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrialErrors = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (n, g) => { try { return isNode ? require(`./${n}`) : self[g]; } catch { return null; } };
  const offers = () => mod("offers-of-proof", "OffersOfProof");
  const charge = () => mod("instruction-objections", "InstructionObjections");
  const jmol = () => mod("matter-of-law", "MatterOfLaw");
  const notes = () => mod("jury-notes", "JuryNotes");
  const mistrial = () => mod("mistrial", "Mistrial");
  const recon = () => mod("reconsideration", "Reconsideration");
  const str = v => (v == null ? "" : String(v)).trim();
  const clause = v => str(v).replace(/[.\s]+$/, "");

  const PRESERVATION = { preserved: "Looks preserved", weak: "May be reviewable only for plain error", "not-preserved": "Probably not preserved" };
  const SOURCES = { evidence: "Evidence ruling", charge: "Jury charge", jmol: "Sufficiency of the evidence", "jury-note": "Answer to a jury note", mistrial: "Motion for mistrial" };

  /** Every candidate error, oldest first where a day is known. */
  function candidates(caseData, { law = "US" } = {}) {
    const out = [];
    const O = offers();
    if (O) for (const r of O.review(caseData)) {
      const base = { source: "evidence", day: str(r.day).slice(0, 10), ground: "trial-error" };
      const what = r.objection ? `${r.objection} objection` : "objection";
      if (r.status === "preserved") out.push({ ...base, ref: `evidence:${r.source}`, title: `Our ${what} was overruled${r.text ? `: ${clause(r.text)}` : ""}`, preservation: "preserved" });
      else if (r.status === "proffered") out.push({ ...base, ref: `evidence:${r.source}`, title: `Our evidence was excluded (offer of proof made)${r.text ? `: ${clause(r.text)}` : ""}`, preservation: "preserved" });
      else if (r.status === "needs-proffer") out.push({ ...base, ref: `evidence:${r.source}`, title: `Our evidence was excluded, with no offer of proof${r.text ? `: ${clause(r.text)}` : ""}`, preservation: "weak", note: "Without an offer of proof, review depends on the substance being clear from the record." });
      else if (r.status === "needs-ruling") out.push({ ...base, ref: `evidence:${r.source}`, title: `Our ${what} got no ruling${r.text ? `: ${clause(r.text)}` : ""}`, preservation: "not-preserved", note: "An objection without a ruling is often treated as waived." });
    }
    const C = charge();
    if (C) {
      const st = C.state(caseData), sustained = new Set(st.objections.filter(o => o.ruling === "sustained").map(o => `objection:${o.id}`));
      for (const r of C.review(caseData, { law })) {
        if (r.status === "ok" || r.status === "needs-ruling" || sustained.has(r.ref)) continue;
        const req = r.ref.startsWith("request:") ? st.requests.find(q => `request:${q.no}` === r.ref) : null;
        if (req && req.status === "given" && !r.flags.length) continue;
        const title = req ? `${req.status === "refused" ? "Refused" : "Changed"} ${r.label} (${r.title})` : `Charge on ${r.title}`;
        const pres = r.status === "preserved" ? "preserved" : r.status === "late" ? "weak" : "not-preserved";
        out.push({ ref: `charge:${r.ref}`, source: "charge", day: (req ? req.raisedOn : (st.objections.find(o => `objection:${o.id}` === r.ref) || {}).raisedOn) || "", ground: "trial-error", title, preservation: pres, note: pres === "preserved" ? "" : r.advice });
      }
    }
    const M = jmol();
    if (M) {
      const v = M.state(caseData);
      for (const g of v.grounds) out.push({ ref: `jmol:${g.id}`, source: "jmol", day: g.raisedOn || "", ground: "weight-of-evidence", title: clause(g.text),
        preservation: g.raisedOn ? "preserved" : "weak", note: g.raisedOn ? (v.renewedOn ? "" : "To challenge sufficiency on appeal, renew the motion after the verdict.") : "Not raised before the case went to the jury." });
    }
    const N = notes();
    if (N) for (const n of N.state(caseData)) {
      if (!n.objection) continue;
      out.push({ ref: `jury-note:${n.id}`, source: "jury-note", day: n.day, ground: "trial-error", title: `Answer to the jury's note "${clause(n.text).slice(0, 80)}"`,
        preservation: n.objectedOn ? "preserved" : "weak", note: n.objectedOn ? "" : "Note the date the objection was stated on the record." });
    }
    const X = mistrial();
    if (X) for (const r of X.review(caseData, { law })) {
      if (r.status === "granted") continue;
      out.push({ ref: `mistrial:${r.id}`, source: "mistrial", day: r.day, ground: "trial-error", title: `${r.motionOn ? "Mistrial denied" : "No mistrial"} after ${X.KINDS[r.kind].toLowerCase()}${r.what ? `: ${clause(r.what).slice(0, 120)}` : ""}`,
        preservation: r.preservation || "weak", note: r.preservation === "preserved" ? "" : r.next });
    }
    return out.sort((a, b) => (a.day || "9999") < (b.day || "9999") ? -1 : (a.day || "9999") > (b.day || "9999") ? 1 : 0);
  }

  const raw = c => (c && c.trialErrors && typeof c.trialErrors === "object" ? c.trialErrors : {});
  const cleanPick = p => ({ picked: !!(p && p.picked), why: str(p && p.why).slice(0, 2000), cite: str(p && p.cite).slice(0, 300) });
  /** Read-only: candidates with what the person picked. */
  function list(caseData, opts) {
    const picks = raw(caseData).picks || {};
    return candidates(caseData, opts).map(r => ({ ...r, note: r.note || "", ...cleanPick(picks[r.ref]) }));
  }
  function set(caseData, ref, fields = {}) {
    const r = raw(caseData), picks = { ...(r.picks || {}) };
    picks[ref] = cleanPick({ ...cleanPick(picks[ref]), ...fields });
    caseData.trialErrors = { picks, motionId: str(r.motionId) };
    return picks[ref];
  }
  function counts(caseData, opts) {
    const c = { total: 0, picked: 0, preserved: 0, weak: 0, "not-preserved": 0 };
    for (const r of list(caseData, opts)) { c.total++; c[r.preservation]++; if (r.picked) c.picked++; }
    return c;
  }
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  const groundText = r => `${r.title}.${r.why ? ` ${cap(clause(r.why))}.` : ""}`;

  /** Adds the picked errors as grounds to a motion for new trial (makes one if needed). */
  function sendToNewTrial(caseData, { judgmentOn = "", opts } = {}) {
    const R = recon();
    if (!R) return { error: "Motion for new trial isn't available." };
    const picked = list(caseData, opts).filter(r => r.picked);
    if (!picked.length) return { error: "Pick the errors to raise first." };
    const t = raw(caseData);
    let m = t.motionId ? R.get(caseData, t.motionId) : null;
    if (!m || m.kind !== "new-trial") m = R.add(caseData, { kind: "new-trial", ruling: { title: "Judgment on the jury's verdict", date: judgmentOn } });
    const have = new Set(m.grounds.map(g => g.text));
    let added = 0;
    for (const r of picked) {
      const text = groundText(r);
      if (have.has(text)) continue;
      R.addGround(caseData, m.id, { kind: r.ground, text, cites: r.cite ? [r.cite] : [] });
      added++;
    }
    caseData.trialErrors = { picks: { ...(t.picks || {}) }, motionId: m.id };
    return { motionId: m.id, added };
  }

  function appealText(caseData, opts) {
    const picked = list(caseData, opts).filter(r => r.picked);
    const rows = (picked.length ? picked : list(caseData, opts)).map((r, i) => `${i + 1}. ${r.title}${r.day ? ` (${r.day})` : ""}${r.cite ? ` [${r.cite}]` : ""}. ${PRESERVATION[r.preservation]}.${r.why ? ` Why it mattered: ${clause(r.why)}.` : ""}`);
    return ["Issues from the trial to consider raising", ...(rows.length ? rows : ["None found in the trial tools yet."])].join("\n");
  }

  function warnings(caseData, opts) {
    const c = counts(caseData, opts), out = [];
    if (!c.total) out.push("Nothing found yet: errors come from Live trial's objection log, Preserve the record, Objections to the jury charge, Judgment as a matter of law and Notes from the jury.");
    if (c["not-preserved"] || c.weak) out.push("Errors that weren't preserved are usually reviewed only for plain error, which rarely succeeds. Lead with the preserved ones.");
    out.push("An error must have affected the outcome (not be harmless) to justify a new trial or reversal. Say why each mattered.");
    out.push("A motion for new trial has a short deadline after the judgment is entered; check it under Motion for new trial.");
    out.push("This is information, not legal advice.");
    return out;
  }

  return { PRESERVATION, SOURCES, candidates, list, set, counts, sendToNewTrial, appealText, warnings };
});
