// Notice of lis pendens (issue #673): when a lawsuit claims an interest in real property, a notice recorded in the
// land records of the county where the property is warns buyers and lenders. Georgia: O.C.G.A. § 44-14-610 (the case
// must involve the property; the notice names the parties, the date filed, the court, the property and the relief
// sought, and is filed with the clerk of superior court of the county where the land lies) and § 44-14-613
// (cancellation). Federal cases follow the state's rule (28 U.S.C. § 1964). A notice in a case that only asks for
// money is improper and can expose the filer to a claim for slander of title. Pure logic shared with the tests.
//
//   caseData.lisPendens = { properties: [{ description, county, parcel, owner, address }], relief, recordedOn, book, page, endedOn, cancelledOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LisPendens = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  const RULES = {
    GA: { notice: "O.C.G.A. § 44-14-610", cancel: "O.C.G.A. § 44-14-613", office: "the Clerk of the Superior Court of the county where the property lies" },
    US: { notice: "28 U.S.C. § 1964 and the law of the state where the property lies", cancel: "the law of the state where the property lies", office: "the land records of the county where the property lies" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { notice: "your state's lis pendens statute", cancel: "your state's lis pendens statute", office: "the land records of the county where the property lies" };
  // Relief that concerns the land itself, not only money
  const PROPERTY = /\b(quiet(ing)? title|specific performance|partition|foreclos\w*|ejectment|easement|equitable lien|constructive trust|resulting trust|set(ting)? aside (a |the )?(deed|conveyance|transfer)|fraudulent (conveyance|transfer)|voidable transfer|cancel(lation)? of (a |the )?deed|reform(ation)? of (a |the )?deed|declaratory judgment .{0,60}(title|property|land)|boundary|title to|possession of (the )?(real )?property|real (property|estate))\b/i;

  function state(caseData) {
    const s = caseData.lisPendens && typeof caseData.lisPendens === "object" ? caseData.lisPendens : (caseData.lisPendens = {});
    if (!Array.isArray(s.properties)) s.properties = [];
    return s;
  }
  function set(caseData, f = {}) {
    const s = state(caseData);
    for (const k of ["relief", "book", "page"]) if (k in f) s[k] = str(f[k]).trim().slice(0, k === "relief" ? 1000 : 40);
    for (const k of ["recordedOn", "endedOn", "cancelledOn"]) if (k in f) s[k] = iso(f[k]);
    if ("properties" in f) s.properties = (Array.isArray(f.properties) ? f.properties : []).map(clean).filter(p => p.description || p.address).slice(0, 20);
    return s;
  }
  function clean(p) {
    return { description: str(p && p.description).trim().slice(0, 4000), county: str(p && p.county).trim().slice(0, 100), parcel: str(p && p.parcel).trim().slice(0, 100),
      owner: str(p && p.owner).trim().slice(0, 200), address: str(p && p.address).trim().slice(0, 300) };
  }
  function addProperty(caseData, p) {
    const c = clean(p);
    if (!c.description && !c.address) return { error: "Enter the property's legal description." };
    state(caseData).properties.push(c);
    return { property: c };
  }

  /** The counts (and the relief written here) that concern the land: [{ title, match }] */
  function propertyCounts(caseData) {
    const counts = Array.isArray(caseData.counts) ? caseData.counts : [];
    const out = [];
    for (const c of counts) {
      const text = `${str(c && c.title)} ${str(c && c.description)} ${str(c && c.relief)}`;
      const m = text.match(PROPERTY);
      if (m) out.push({ title: str(c && c.title) || "A count", match: m[0] });
    }
    return out;
  }
  const involvesProperty = caseData => propertyCounts(caseData).length > 0 || PROPERTY.test(str(state(caseData).relief));

  function warnings(caseData, { law: l = "US" } = {}) {
    const s = state(caseData), out = [];
    if (!involvesProperty(caseData)) out.push("No count or relief here asks for something about the land itself (title, possession, a lien, setting aside a transfer). A lis pendens in a case that only seeks money is improper and can lead to a claim for slander of title.");
    if (!s.properties.length) out.push("Add the property: its full legal description from the deed, the county, and the owner of record.");
    s.properties.forEach((p, i) => {
      const n = s.properties.length > 1 ? ` (property ${i + 1})` : "";
      if (!p.county) out.push(`Enter the county${n}; the notice is recorded there.`);
      if (p.description && p.description.length < 40) out.push(`The legal description${n} looks short. Copy it exactly from the recorded deed (lot, block, land lot, district, plat book and page).`);
      if (!p.description && p.address) out.push(`A street address${n} isn't enough. Use the legal description from the deed.`);
    });
    if (s.recordedOn && (s.endedOn || /dismiss|judgment/i.test(str(caseData.caseStatus))) && !s.cancelledOn) out.push(`The case has ended. Record a cancellation of the lis pendens (${law(l).cancel}) so it stops clouding the title.`);
    return out;
  }

  function noticeHtml(caseData, { law: l = "US", court = "", plaintiff = "", defendant = "", caseNumber = "", filedOn = "" } = {}) {
    const s = state(caseData), rule = law(l);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const props = s.properties.map((x, i) => `<p style="margin: 12px 0 0 0.5in; line-height: 1.5;">${s.properties.length > 1 ? `<strong>Property ${i + 1}.</strong> ` : ""}${esc(x.description) || "[legal description]"}${x.parcel ? `<br>Parcel ID: ${esc(x.parcel)}` : ""}${x.address ? `<br>Known as: ${esc(x.address)}` : ""}${x.county ? `<br>County: ${esc(x.county)}` : ""}${x.owner ? `<br>Owner of record: ${esc(x.owner)}` : ""}</p>`).join("");
    return [
      p(`Notice is given under ${esc(rule.notice)} that the action captioned above is pending.`),
      p(`Parties: ${esc(plaintiff) || "[Plaintiff]"}, Plaintiff, and ${esc(defendant) || "[Defendant]"}, Defendant.`),
      p(`Court: ${esc(court) || "[court]"}${caseNumber ? `, Civil Action No. ${esc(caseNumber)}` : ""}. The action was filed on ${esc(long(filedOn)) || "[date filed]"}.`),
      p(`Relief sought as to the property: ${esc(s.relief) || propertyCounts(caseData).map(c => esc(c.title)).join("; ") || "[state the relief that concerns the property]"}.`),
      p(`The action involves the following real property:`),
      props || `<p style="margin: 12px 0 0 0.5in;">[legal description]</p>`,
      p(`This notice is to be recorded in ${esc(rule.office)} and indexed in the name of the owner of record.`)
    ].join("");
  }

  function cancellationHtml(caseData, { law: l = "US", plaintiff = "", defendant = "", caseNumber = "" } = {}) {
    const s = state(caseData), rule = law(l);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const where = s.book || s.page ? ` in Deed Book ${esc(s.book) || "____"}, Page ${esc(s.page) || "____"}` : "";
    return [
      p(`The notice of lis pendens in ${esc(plaintiff) || "[Plaintiff]"} v. ${esc(defendant) || "[Defendant]"}${caseNumber ? `, Civil Action No. ${esc(caseNumber)}` : ""}, recorded on ${esc(long(s.recordedOn)) || "[date recorded]"}${where}, is cancelled under ${esc(rule.cancel)}.`),
      p(`The action ${s.endedOn ? `ended on ${esc(long(s.endedOn))}` : "has ended"}. The clerk is asked to note this cancellation in the records where the notice was recorded, as to the following property:`),
      ...s.properties.map(x => `<p style="margin: 12px 0 0 0.5in; line-height: 1.5;">${esc(x.description || x.address)}${x.county ? `<br>County: ${esc(x.county)}` : ""}</p>`)
    ].join("");
  }

  return { RULES, state, set, addProperty, propertyCounts, involvesProperty, warnings, noticeHtml, cancellationHtml };
});
