// Disclosure statement (#694): Fed. R. Civ. P. 7.1 requires every nongovernmental corporate party to name its parent
// corporations and any public company owning 10% or more of its stock, and in a diversity case every party (people
// too) to name and give the citizenship of everyone whose citizenship is attributed to it (an LLC's members, for
// example). It's filed with the party's first filing and updated when anything changes. Spots business parties,
// warns when ours is due or theirs is missing, and drafts ours. Pure logic shared with the tests.
//   caseData.disclosure = { diversity, entity, citizenship, parents: [], owners: [], members: [{ name, citizenship }],
//                           filedOn, theirsFiled: { name: "YYYY-MM-DD" } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DisclosureStatement = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lines = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(str).filter(Boolean).slice(0, 50);

  const ENTITIES = {
    individual: "A person",
    corporation: "A corporation",
    llc: "A limited liability company (LLC)",
    partnership: "A partnership or LP/LLP",
    other: "Another kind of organization (trust, association)",
    government: "A government or agency"
  };
  const PATTERNS = [
    [/\b(l\.?\s?l\.?\s?c\.?|limited liability company)(?=\W|$)/i, "llc"],
    [/\b(l\.?\s?l\.?\s?p\.?|l\.?\s?p\.?|partnership|partners)(?=\W|$)/i, "partnership"],
    [/\b(inc\.?|incorporated|corp\.?|corporation|co\.|company|ltd\.?|plc|n\.\s?a\.|bank|p\.\s?c\.)(?=\W|$)/i, "corporation"],
    [/\b(trust|association|church|foundation)\b/i, "other"],
    [/\b(county|city of|state of|department|united states|board of|authority|school district)\b/i, "government"]
  ];
  const guessEntity = name => { for (const [re, k] of PATTERNS) if (re.test(str(name))) return k; return "individual"; };
  const splitParties = s => str(s).split(/\s*(?:;|,? and (?=[A-Z])|&(?=\s*[A-Z]))\s*/).map(str).filter(Boolean);

  function state(caseData) {
    const v = caseData.disclosure && typeof caseData.disclosure === "object" ? caseData.disclosure : (caseData.disclosure = {});
    if (!ENTITIES[v.entity]) v.entity = "";
    for (const k of ["parents", "owners"]) v[k] = lines(v[k]);
    if (!Array.isArray(v.members)) v.members = [];
    if (!v.theirsFiled || typeof v.theirsFiled !== "object") v.theirsFiled = {};
    v.diversity = !!v.diversity;
    return v;
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if ("diversity" in f) v.diversity = !!f.diversity;
    if ("entity" in f) v.entity = ENTITIES[f.entity] ? f.entity : "";
    if ("citizenship" in f) v.citizenship = str(f.citizenship).slice(0, 200);
    for (const k of ["parents", "owners"]) if (k in f) v[k] = lines(f[k]);
    if ("members" in f) v.members = (Array.isArray(f.members) ? f.members : lines(f.members).map(l => { const [name, ...c] = l.split(/\s*[,:\u2014-]\s*/); return { name, citizenship: c.join(", ") }; }))
      .map(m => ({ name: str(m.name).slice(0, 200), citizenship: str(m.citizenship).slice(0, 200) })).filter(m => m.name).slice(0, 50);
    if ("filedOn" in f) v.filedOn = iso(f.filedOn);
    if (f.theirFiled && str(f.theirFiled.name)) v.theirsFiled[str(f.theirFiled.name)] = iso(f.theirFiled.on) || "";
    return v;
  }

  /** Who must file, for each side, given the party names. */
  function review(caseData, { law = "US", ours = [], theirs = [] } = {}) {
    const v = state(caseData), federal = str(law).toUpperCase() === "US";
    const needs = entity => federal && ((entity !== "individual" && entity !== "government") || v.diversity);
    const ourEntity = v.entity || guessEntity(ours[0] || "");
    return {
      federal,
      ours: { entity: ourEntity, required: needs(ourEntity), filedOn: v.filedOn || "" },
      theirs: theirs.map(name => { const entity = guessEntity(name); return { name, entity, required: needs(entity), filedOn: v.theirsFiled[name] || "" }; })
    };
  }

  function warnings(caseData, opts = {}) {
    const v = state(caseData), r = review(caseData, opts), out = [];
    if (!r.federal) { out.push("State courts generally don't require this statement. Check your court's local rules; some ask for a certificate of interested persons."); return out; }
    if (r.ours.required && !r.ours.filedOn) out.push("We must file a disclosure statement with our first filing in the case (Fed. R. Civ. P. 7.1(b)). If our first filing is already in, file it now.");
    if (r.ours.required && ["corporation"].includes(r.ours.entity) && !v.parents.length && !v.owners.length) out.push("List any parent corporation and any public company owning 10% or more of the stock, or the statement will say there are none.");
    if (v.diversity && ["llc", "partnership", "other"].includes(r.ours.entity) && !v.members.length) out.push("In a diversity case an LLC or partnership takes the citizenship of every member. List each member and their state (and, for members that are LLCs, their members).");
    if (v.diversity && r.ours.entity === "individual" && !v.citizenship) out.push("In a diversity case even a person must file one, giving the state they live in and intend to stay (their domicile).");
    for (const t of r.theirs) if (t.required && !t.filedOn) out.push(`${t.name} looks like ${t.entity === "individual" ? "a person in a diversity case" : `a business (${ENTITIES[t.entity].toLowerCase()})`} and must file a disclosure statement. If none is on the docket, you can point that out to them or the court; it also matters for whether the judge has a conflict.`);
    out.push("Update it promptly if anything changes (Fed. R. Civ. P. 7.1(b)(2)).");
    return out;
  }

  function bodyHtml(caseData, { party = "Plaintiff", opts = {} } = {}) {
    const v = state(caseData), r = review(caseData, opts), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const out = [p(`Under Fed. R. Civ. P. 7.1, ${esc(party)} states:`)];
    let n = 1;
    if (r.ours.entity !== "individual") {
      out.push(p(`${n++}. Parent corporations: ${v.parents.length ? v.parents.map(esc).join("; ") : "none"}.`));
      out.push(p(`${n++}. Publicly held corporations owning 10% or more of ${esc(party)}'s stock: ${v.owners.length ? v.owners.map(esc).join("; ") : "none"}.`));
    }
    if (v.diversity) {
      if (r.ours.entity === "individual") out.push(p(`${n++}. ${esc(party)} is a citizen of ${esc(v.citizenship) || "[state]"}.`));
      else if (["llc", "partnership", "other"].includes(r.ours.entity)) {
        out.push(p(`${n++}. The citizenship of ${esc(party)} is that of each of its members, who are:`));
        (v.members.length ? v.members : [{ name: "[member]", citizenship: "[state]" }]).forEach(m => out.push(p(`&nbsp;&nbsp;• ${esc(m.name)}, a citizen of ${esc(m.citizenship) || "[state]"}`)));
      } else out.push(p(`${n++}. ${esc(party)} is incorporated in and has its principal place of business in ${esc(v.citizenship) || "[state(s)]"}.`));
    }
    out.push(p(`${esc(party)} will promptly file a supplemental statement if any required information changes.`));
    return out.join("");
  }

  return { ENTITIES, guessEntity, splitParties, state, set, review, warnings, bodyHtml };
});
