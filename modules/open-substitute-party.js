// Function Module: A party died or can't act (#682). Case → A party died or can't act: record the event, the
// statement of death, the representative, the 90-day federal clock, and draft the statement and the motion.
window.spEsc = function spEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.spLaw = function spLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the statement of death ("suggestion") or the motion for one event; returns { title } or { error } */
window.draftSubstitution = function draftSubstitution(id, what = "motion") {
  const ev = SubstituteParty.state(caseData).events.find(x => x.id === id);
  if (!ev) return { error: "Not found." };
  if (what === "motion" && !ev.representative) return { error: "Name the representative first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const opts = { law: spLaw(), role: ctx.activeRole || "Plaintiff" };
  const [t, title, body] = what === "suggestion"
    ? ["STATEMENT NOTING A PARTY'S DEATH", `Statement of death (${ev.party})`, SubstituteParty.suggestionHtml(ev, opts)]
    : ev.kind === "minor"
      ? [`MOTION TO APPOINT ${(ev.capacity || "next friend").toUpperCase()}`, `Motion to appoint ${ev.capacity || "next friend"} (${ev.party})`, SubstituteParty.motionHtml(ev, opts)]
      : ["MOTION TO SUBSTITUTE PARTY", `Motion to substitute (${ev.party})`, SubstituteParty.motionHtml(ev, opts)];
  createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title };
};

window.renderSubstituteParty = function renderSubstituteParty(wrap) {
  const s = SubstituteParty.state(caseData), law = spLaw();
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const field = (ev, k, label, type = "text") => `<label>${spEsc(label)} <input class="field-input" type="${type}" data-sp-ev="${spEsc(ev.id)}" data-k="${k}" value="${spEsc(ev[k] || "")}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">If a party dies, the case goes on only if someone takes their place. A minor, or a person who can't act for themselves, sues or defends through a guardian or next friend.</p>
    ${s.events.map(ev => {
      const due = SubstituteParty.dueOn(ev, { law });
      return `<section class="sp-event" data-sp-id="${spEsc(ev.id)}">
        <h4>${spEsc(ev.party)} <span class="muted">${spEsc(SubstituteParty.KINDS[ev.kind])}</span></h4>
        ${due ? `<p class="sp-due">Move to substitute by <strong>${spEsc(fmt(due))}</strong></p>` : ""}
        <div class="sp-fields">
          ${field(ev, "date", ev.kind === "minor" ? "Date of birth" : ev.kind === "death" ? "Date of death" : "Date", "date")}
          ${ev.kind === "death" ? field(ev, "suggestionServedOn", "Statement of death served on", "date") : ""}
          ${field(ev, "representative", ev.kind === "minor" ? "Guardian or next friend" : "Representative")}
          <label>Acting as <select class="field-input" data-sp-ev="${spEsc(ev.id)}" data-k="capacity"><option value=""></option>${SubstituteParty.CAPACITIES.map(c => `<option${ev.capacity === c ? " selected" : ""}>${spEsc(c)}</option>`).join("")}</select></label>
          ${field(ev, "appointedBy", "Appointed by (court)")}
          ${field(ev, "movedOn", "Motion filed on", "date")}
        </div>
        <div class="sp-actions">${ev.kind === "death" ? `<button type="button" class="btn" data-sp-draft="suggestion">Draft statement of death</button>` : ""}<button type="button" class="btn btn-primary" data-sp-draft="motion">${ev.kind === "minor" ? "Draft motion to appoint" : "Draft motion to substitute"}</button><button type="button" class="btn btn-sm" data-sp-remove>Remove</button></div>
      </section>`;
    }).join("")}
    <div class="sp-add">
      <select class="field-input" data-sp-new="kind" aria-label="What happened">${Object.entries(SubstituteParty.KINDS).map(([k, v]) => `<option value="${k}">${spEsc(v)}</option>`).join("")}</select>
      <input class="field-input" data-sp-new="party" placeholder="Party's name" aria-label="Party's name">
      <select class="field-input" data-sp-new="side" aria-label="Side"><option value="plaintiff">Plaintiff</option><option value="defendant">Defendant</option></select>
      <button type="button" class="btn" data-sp-add>Add</button>
    </div>
    ${SubstituteParty.warnings(caseData, { law }).map(w => `<p class="field-hint sp-warn">${spEsc(w)}</p>`).join("")}
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openSubstituteParty = async function openSubstituteParty() {
  const wrap = document.createElement("div");
  wrap.className = "substitute-party";
  const draw = () => renderSubstituteParty(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.spEv) return;
    SubstituteParty.edit(caseData, t.dataset.spEv, { [t.dataset.k]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const id = btn.closest("[data-sp-id]")?.dataset.spId;
    if (btn.hasAttribute("data-sp-add")) {
      const v = Object.fromEntries([...wrap.querySelectorAll("[data-sp-new]")].map(el => [el.dataset.spNew, el.value]));
      const out = SubstituteParty.add(caseData, v);
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.hasAttribute("data-sp-remove") && id) {
      const s = SubstituteParty.state(caseData);
      s.events = s.events.filter(x => x.id !== id);
    } else if (btn.dataset.spDraft && id) {
      const out = draftSubstitution(id, btn.dataset.spDraft);
      notify(out.error || `Drafted: ${out.title}.`, out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "A party died or can't act", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
