// Move the case (issue #670): is the case in the right place, and a motion to transfer or change venue.
// Federal: 28 U.S.C. § 1391(b) (where any defendant resides, if all reside in the same state; where a substantial part
// of the events happened), § 1406(a) (wrong venue: dismiss or transfer), § 1404(a) (transfer for convenience and in
// the interest of justice). An objection to venue is waived if it isn't in the first Rule 12 motion or the answer
// (Fed. R. Civ. P. 12(h)(1)). Georgia: Ga. Const. art. VI, § II, ¶ VI (the county where a defendant resides; with
// defendants in different counties, any of them), O.C.G.A. § 14-2-510(b) (corporations), O.C.G.A. § 9-11-12(h)(1)
// (waiver), Uniform Superior Court Rule 19.1 (transfer). Pure logic shared with the tests.
//
//   caseData.venue = { current, proposed, defendants: [{ name, place, state, corporation }], events: [place], witnesses: [place],
//                      basis: "improper"|"convenience", respondedOn, objectedOn, reasons: [] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Venue = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
  const norm = s => str(s).toLowerCase().replace(/\b(county|district|division|court|of|the)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  const same = (a, b) => !!norm(a) && norm(a) === norm(b);

  const RULES = {
    US: { proper: "28 U.S.C. § 1391(b)", improper: "28 U.S.C. § 1406(a)", convenience: "28 U.S.C. § 1404(a)", waiver: "Fed. R. Civ. P. 12(h)(1)", unit: "district" },
    GA: { proper: "Ga. Const. art. VI, § II, ¶ VI", corporation: "O.C.G.A. § 14-2-510(b)", improper: "Uniform Superior Court Rule 19.1", convenience: "O.C.G.A. § 9-10-31.1",
      waiver: "O.C.G.A. § 9-11-12(h)(1)", unit: "county" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { ...RULES.US, proper: "your state's venue statute", improper: "your state's rule on transferring a case filed in the wrong place",
    convenience: "your state's forum non conveniens rule", waiver: "your state's rule on waiving a venue objection", unit: "county" };
  const FACTORS = [
    "Where the events happened",
    "Where the witnesses live, and whether they can be made to come",
    "Where the documents and other evidence are",
    "The parties' convenience and means",
    "Which court knows the governing law",
    "How busy each court is",
    "The plaintiff's choice of forum (given weight, less so when it isn't the plaintiff's home)"
  ];

  function state(caseData) {
    const v = caseData.venue && typeof caseData.venue === "object" ? caseData.venue : (caseData.venue = {});
    for (const k of ["defendants", "events", "witnesses", "reasons"]) if (!Array.isArray(v[k])) v[k] = [];
    return v;
  }
  const list = x => (Array.isArray(x) ? x : str(x).split(/\n|;/)).map(s => str(s).trim().slice(0, 200)).filter(Boolean).slice(0, 40);
  function set(caseData, f = {}) {
    const v = state(caseData);
    for (const k of ["current", "proposed"]) if (k in f) v[k] = str(f[k]).trim().slice(0, 200);
    if ("basis" in f) v.basis = ["improper", "convenience"].includes(f.basis) ? f.basis : "";
    for (const k of ["respondedOn", "objectedOn"]) if (k in f) v[k] = iso(f[k]);
    for (const k of ["events", "witnesses", "reasons"]) if (k in f) v[k] = list(f[k]);
    if ("defendants" in f) v.defendants = (Array.isArray(f.defendants) ? f.defendants : []).map(d => ({
      name: str(d && d.name).trim().slice(0, 200), place: str(d && d.place).trim().slice(0, 200),
      state: str(d && d.state).trim().slice(0, 40), corporation: !!(d && d.corporation)
    })).filter(d => d.name || d.place).slice(0, 30);
    return v;
  }

  /** Defendants from the caption, so the user only fills in where each one lives */
  function defendantsFrom(caseData) {
    const names = str(caseData.caseInfo && caseData.caseInfo.defendant).split(/\s*(?:;|\band\b|&|\n)\s*/i).map(s => s.replace(/,?\s*(a\/k\/a|aka)\b.*$/i, "").trim()).filter(Boolean);
    return names.map(name => ({ name, place: "", state: "", corporation: /\b(inc|llc|corp|corporation|company|co|lp|llp|ltd)\b\.?/i.test(name) }));
  }

  /** The places the case may be brought, and whether the current one is among them */
  function assess(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), us = str(l).toUpperCase() === "US", rule = law(l);
    const homes = v.defendants.filter(d => d.place);
    const proper = [];
    const add = (place, why) => { if (!place) return; const hit = proper.find(p => same(p.place, place)); if (hit) { if (!hit.why.includes(why)) hit.why.push(why); } else proper.push({ place, why: [why] }); };
    const states = new Set(v.defendants.map(d => norm(d.state)).filter(Boolean));
    if (us) {
      if (homes.length && (states.size <= 1)) homes.forEach(d => add(d.place, `${d.name || "A defendant"} resides there, and all defendants are in one state`));
      v.events.forEach(p => add(p, "A substantial part of the events happened there"));
    } else {
      homes.forEach(d => add(d.place, d.corporation ? `${d.name || "A defendant"} has its registered office there (${rule.corporation || rule.proper})` : `${d.name || "A defendant"} resides there`));
      if (rule.corporation) v.defendants.filter(d => d.corporation).forEach(() => v.events.forEach(p => add(p, `The claim arose there and a corporate defendant does business there (${rule.corporation})`)));
    }
    const known = homes.length + v.events.length > 0;
    const currentProper = v.current ? proper.some(p => same(p.place, v.current)) : null;
    return { proper, currentProper: known ? currentProper : null, unit: rule.unit, multiState: us && states.size > 1 };
  }

  function warnings(caseData, { law: l = "US", role = "Plaintiff" } = {}) {
    const v = state(caseData), rule = law(l), a = assess(caseData, { law: l }), out = [];
    if (!v.current) out.push(`Enter the ${a.unit} the case is in now.`);
    if (!v.defendants.some(d => d.place)) out.push(`Enter where each defendant lives (or, for a company, its registered office).`);
    if (a.multiState) out.push("The defendants live in different states, so residence alone doesn't fix venue; it turns on where the events happened.");
    const defending = /defendant/i.test(role);
    if (a.currentProper === false) {
      if (defending && v.respondedOn && !v.objectedOn) out.push(`You filed a response on ${long(v.respondedOn)} without objecting to venue. Under ${rule.waiver} the objection is usually waived; a transfer for convenience may still be possible.`);
      else if (defending) out.push(`The case looks to be in the wrong ${a.unit}. Raise it in your first response (motion or answer), or it is waived under ${rule.waiver}.`);
      else out.push(`The case looks to be in the wrong ${a.unit}. The other side can ask to move or dismiss it; consider whether to move it yourself first.`);
    }
    if (v.basis === "improper" && a.currentProper) out.push(`The ${a.unit} the case is in looks proper, so a motion on improper venue is weak. A motion for convenience (${rule.convenience}) is the other path.`);
    if (v.proposed && a.proper.length && !a.proper.some(p => same(p.place, v.proposed)) && v.basis === "improper")
      out.push(`${v.proposed} isn't among the places listed where the case could have been brought. A case can only be moved to one of those.`);
    if (v.basis === "convenience" && v.reasons.length < 2) out.push("A convenience motion needs specifics: name the witnesses, where they are, what they'd say, and where the evidence is.");
    return out;
  }

  function motionHtml(caseData, { law: l = "US", role = "Plaintiff" } = {}) {
    const v = state(caseData), rule = law(l), a = assess(caseData, { law: l });
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const to = esc(v.proposed) || "[the proper court]";
    const homes = v.defendants.filter(d => d.place).map(d => `${esc(d.name || "A defendant")} ${d.corporation ? "has its registered office" : "resides"} in ${esc(d.place)}${d.state ? `, ${esc(d.state)}` : ""}`);
    const out = [];
    if (v.basis === "convenience") {
      out.push(p(`${esc(role)} moves to transfer this case to ${to} under ${esc(rule.convenience)}, for the convenience of the parties and witnesses and in the interest of justice.`));
      if (a.proper.some(x => same(x.place, v.proposed))) out.push(p(`The case could have been brought in ${to}: ${esc(a.proper.find(x => same(x.place, v.proposed)).why.join("; "))}.`));
      out.push(p(`The relevant considerations favor ${to}:`));
      (v.reasons.length ? v.reasons : ["[name each witness, where they are and what they would say; where the evidence is]"]).forEach((r, i) => out.push(p(`${i + 1}. ${esc(r)}`)));
    } else {
      out.push(p(`${esc(role)} moves to ${str(l).toUpperCase() === "US" ? "dismiss this case or, in the alternative, transfer it" : "transfer this case"} to ${to}, because venue is not proper in ${esc(v.current) || "this court"} (${esc(rule.improper)}).`));
      out.push(p(`Under ${esc(rule.proper)}, ${str(l).toUpperCase() === "US" ? "a civil action may be brought where any defendant resides, if all defendants reside in the same state, or where a substantial part of the events giving rise to the claim occurred" : "a civil case is tried in the county where a defendant resides"}.`));
      if (homes.length) out.push(p(`${homes.join("; ")}.`));
      if (v.events.length) out.push(p(`The events giving rise to the claim occurred in ${v.events.map(esc).join(", ")}.`));
      out.push(p(`None of these is ${esc(v.current) || "this court"}. ${esc(role)} raises this objection ${v.respondedOn ? `in its first response, filed ${esc(long(v.respondedOn))}` : "in its first response"}, as ${esc(rule.waiver)} requires.`));
    }
    out.push(p(`${esc(role)} asks the Court to grant this motion and transfer the case to ${to}.`));
    return out.join("");
  }

  return { RULES, FACTORS, state, set, defendantsFrom, assess, warnings, motionHtml };
});
