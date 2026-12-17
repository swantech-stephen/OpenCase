// Function Module: Exhibit list check (#621). Before a hearing or trial: for each exhibit we'll use, where it was
// disclosed and produced (with its Bates range), flagged when neither; their exhibits we never received; and a
// button that drafts a supplemental disclosure and production for the gaps. Logic: exhibit-list-check.js.

/** The check: { source, ours, theirs, gaps, missing } */
window.checkExhibitList = function checkExhibitList() {
  return ExhibitListCheck.check(caseData);
};

/** Drafts a supplemental disclosure and production listing the given exhibits (default: every gap): { draft, count, error? } */
window.draftExhibitSupplement = function draftExhibitSupplement(keys = null) {
  const c = checkExhibitList();
  const picked = keys && keys.length ? c.ours.filter(x => keys.includes(x.key)) : c.gaps;
  if (!picked.length) return { error: "Every exhibit on the list was disclosed and produced; there's nothing to supplement." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "SUPPLEMENTAL DISCLOSURE AND PRODUCTION OF DOCUMENTS";
  const html = `<div data-template="exhibit-supplement" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${ExhibitListCheck.supplementHtml(caseData, picked.map(x => x.key))}
    ${chrome.signatureBlock(ctx)}</div>`;
  createDraft("exhibit-supplement", "Supplemental Disclosure and Production", html);
  saveCaseState();
  return { draft: caseData.drafts[0], count: picked.length };
};

const elcStatus = {
  ok: ["Produced", "is-ok"],
  "not-produced": ["Disclosed, not produced", "is-warn"],
  withheld: ["Withheld as privileged", "is-bad"],
  missing: ["Not disclosed or produced", "is-bad"]
};
const elcTheirs = {
  received: ["Received", "is-ok"],
  missing: ["Never received", "is-bad"],
  unknown: ["No productions logged", "is-warn"],
  unmatched: ["Not matched to a document", "is-warn"]
};

/** The window */
window.openExhibitListCheck = function openExhibitListCheck() {
  const box = document.createElement("div");
  box.className = "elc-box";
  box.id = "exhibitListCheckBox";
  const c = checkExhibitList();
  const pill = ([text, cls]) => `<span class="elc-pill ${cls}">${esc(text)}</span>`;
  box.innerHTML = `
    <p class="field-hint">Before a hearing or trial: whether each exhibit you plan to use was disclosed and produced to the other side. A court can keep out a document that wasn't disclosed or produced in discovery unless the failure was justified or harmless. General information, not legal advice.</p>
    <h3>Your exhibits <span class="field-hint">(${c.source === "trial" ? "the trial exhibit list" : "no trial list yet, so the exhibits your chronology and counts cite"})</span></h3>
    ${c.ours.length ? `<table class="elc-table"><thead><tr><th>Exhibit</th><th>Disclosed</th><th>Produced</th><th>Status</th></tr></thead><tbody>${c.ours.map(x => `
      <tr class="elc-row" data-elc-key="${esc(x.key)}">
        <td><strong>${esc(x.trialLabel ? `${x.trialLabel} (${x.label})` : x.label)}</strong>${x.title ? `<div class="field-hint">${esc(x.title.slice(0, 120))}</div>` : ""}</td>
        <td>${x.disclosed.length ? x.disclosed.map(d => esc(d.text)).join("<br>") : "—"}</td>
        <td>${x.produced ? esc(`Production ${x.produced.production}${x.produced.date ? `, ${x.produced.date}` : ""}${x.produced.bates ? ` · ${x.produced.bates}` : ""}`) : "—"}</td>
        <td>${pill(elcStatus[x.status])}${x.flags.map(f => `<div class="elc-flag">${esc(f)}</div>`).join("")}</td>
      </tr>`).join("")}</tbody></table>` : `<p>No exhibits picked for trial and none cited yet. Pick them in Trial exhibits.</p>`}
    <h3>Their exhibits</h3>
    ${c.theirs.length ? `<ul class="elc-theirs">${c.theirs.map(x => `<li data-elc-their="${esc(x.id)}"><strong>${esc(x.label || "Exhibit")}</strong>${x.description ? ` ${esc(x.description)}` : ""} ${pill(elcTheirs[x.status])}</li>`).join("")}</ul>${c.missing.length ? `<p class="field-hint">Exhibits you never received can be raised in Objections to their exhibits (not produced in discovery).</p>` : ""}` : `<p class="field-hint">Add their exhibit list in Objections to their exhibits to check it against what they produced.</p>`}
    <p class="elc-summary"><strong>${c.gaps.length}</strong> of yours need attention; <strong>${c.missing.length}</strong> of theirs never received.</p>`;
  const done = openDialog({ title: "Exhibit list check", content: box, actions: [
    ...(c.gaps.length ? [{ label: "Draft a supplemental disclosure for the gaps", value: "supplement" }] : []),
    ...(c.missing.length ? [{ label: "Objections to their exhibits", value: "objections" }] : []),
    { label: "Close", value: "close", variant: "primary" }
  ] });
  return Promise.resolve(done).then(v => {
    if (v === "supplement") {
      const out = draftExhibitSupplement();
      if (out.error) notify(out.error, "error");
      else notify(`Drafted a supplement listing ${out.count} exhibit${out.count === 1 ? "" : "s"}. It's in Drafts; produce the documents with it and read it before serving.`);
    } else if (v === "objections") openExhibitObjections();
    return v;
  });
};
