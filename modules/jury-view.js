// Jury view (#761): asking the court to let the jury see a place (a property line, an intersection, a building)
// when photos and diagrams can't show it. Courts decide this in their discretion and weigh the time and cost, how
// much the place has changed, and whether photos, video or a model would do. Kept as:
//
//   caseData.juryView = { place, address, why, changed, alternatives, logistics: { transport, reporter, timing, safety },
//                         filedOn, ruling }
//
// Pure logic with no DOM code, shared by the browser (window.JuryView) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JuryView = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LOGISTICS = {
    transport: "How the jury gets there and back (court transport, a bus, who pays)",
    reporter: "A court reporter goes, so anything said at the scene is on the record",
    timing: "When, and how long it takes",
    safety: "Safety and access (traffic, private property, permission from the owner)"
  };
  const RULINGS = { "": "Not ruled on", granted: "Granted", denied: "Denied", partial: "Granted with limits" };
  const MEDIA = /\.(jpe?g|png|heic|gif|webp|mp4|mov|avi|m4v)$|\b(photo|picture|video|diagram|map|drone|aerial)\b/i;

  function state(caseData) {
    const v = caseData.juryView && typeof caseData.juryView === "object" && !Array.isArray(caseData.juryView) ? caseData.juryView : {};
    v.logistics = v.logistics && typeof v.logistics === "object" ? v.logistics : {};
    caseData.juryView = v;
    return v;
  }

  function set(caseData, fields = {}) {
    const v = state(caseData);
    ["place", "address"].forEach(k => { if (k in fields) v[k] = str(fields[k]).slice(0, 300); });
    ["why", "changed", "alternatives"].forEach(k => { if (k in fields) v[k] = str(fields[k]).slice(0, 3000); });
    if ("filedOn" in fields) { const d = str(fields.filedOn); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { error: "Dates are YYYY-MM-DD." }; v.filedOn = d; }
    if ("ruling" in fields) v.ruling = RULINGS[fields.ruling] !== undefined ? fields.ruling : "";
    if (fields.logistics && typeof fields.logistics === "object") Object.keys(LOGISTICS).forEach(k => { if (k in fields.logistics) v.logistics[k] = str(fields.logistics[k]).slice(0, 1000); });
    return { juryView: v };
  }

  /** Photos, video, diagrams and maps already in the case, which a court may see as enough */
  const media = caseData => docs().exhibits(caseData).map((d, i) => ({ label: `Exhibit ${i + 1}`, name: str(d.name) })).filter(d => MEDIA.test(`${d.name}`));

  function warnings(caseData) {
    const v = state(caseData), out = [], m = media(caseData);
    if (!v.place) out.push("Name the place you want the jury to see.");
    if (!v.why) out.push("Say what the jury can only understand by being there (distances, sight lines, slope, sound, scale). Courts deny a view when photos or video would do.");
    if (m.length && !v.alternatives) out.push(`The case already has ${m.length} photo, video or diagram exhibit${m.length === 1 ? "" : "s"}; explain why they aren't enough.`);
    if (v.changed) out.push("Since the place has changed, the motion should say how, and ask the court to tell the jury what's different now.");
    const missing = Object.keys(LOGISTICS).filter(k => !str(v.logistics[k]));
    if (v.place && missing.length) out.push(`Plan the logistics the court will ask about: ${missing.map(k => LOGISTICS[k].split(" (")[0].toLowerCase()).join("; ")}.`);
    out.push("Whether to allow a view is up to the judge, and rules differ on whether what the jury sees is itself evidence. This is information, not legal advice.");
    return out;
  }

  const ALTERNATIVES = ["A video walkthrough of the place", "Drone or aerial photos", "A scale diagram or 3D model", "A witness who can describe it, with photos"];

  /** The body of the motion */
  function motionHtml(caseData, { party = "Plaintiff" } = {}) {
    const v = state(caseData), P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    let n = 1;
    return [
      P(`${esc(party)} asks the Court to allow the jury to view ${esc(v.place || "[the place]")}${v.address ? `, located at ${esc(v.address)}` : ""}, in the Court's discretion.`),
      P(`${n++}. ${esc(v.why || "[What the jury can only understand by seeing the place.]")}`),
      P(`${n++}. ${v.alternatives ? esc(v.alternatives) : "Photographs and diagrams cannot fairly show the jury the place as it matters to the issues in this case."}`),
      v.changed ? P(`${n++}. The place has changed since the events at issue: ${esc(v.changed)}. ${esc(party)} asks that the Court instruct the jury on these changes before the view.`) : "",
      P(`${n++}. ${esc(party)} proposes these arrangements:`),
      `<ul>${Object.keys(LOGISTICS).map(k => `<li>${esc(LOGISTICS[k].split(" (")[0])}: ${esc(v.logistics[k] || "as the Court directs")}</li>`).join("")}</ul>`,
      P(`${n++}. ${esc(party)} proposes that no one speak to the jury at the scene except as the Court directs, that the parties and counsel not discuss the case there, and that the court reporter attend.`),
      P(`WHEREFORE, ${esc(party)} asks the Court to grant this motion and to enter the proposed order filed with it.`)
    ].filter(Boolean).join("\n");
  }

  /** The body of a proposed order */
  function orderHtml(caseData) {
    const v = state(caseData), P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    return [
      P(`Having considered the motion for a jury view, the Court ORDERS that the jury shall view ${esc(v.place || "[the place]")}${v.address ? ` at ${esc(v.address)}` : ""} on ____________, at ______ __.m.`),
      P("The jury will be taken to and from the place as the Court directs, accompanied by the bailiff. The parties and counsel may attend but shall not speak to the jurors or discuss the case at the scene. Any statement made at the scene will be made only as the Court directs, on the record."),
      v.changed ? P("Before the view, the Court will instruct the jury on how the place has changed since the events at issue.") : "",
      P("SO ORDERED this ____ day of ______________, 20___."),
      `<p style="margin-top: 36pt;">______________________________<br>Judge</p>`
    ].filter(Boolean).join("\n");
  }

  return { LOGISTICS, RULINGS, ALTERNATIVES, state, set, media, warnings, motionHtml, orderHtml };
});
