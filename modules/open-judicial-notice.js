// Judicial notice (#520): pick the facts from court records, government sources, weather records and maps that the
// court can accept without a witness, and draft the request. The logic is in judicial-notice.js.
const jnEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.judicialNoticeLaw = function judicialNoticeLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

/** A chronology fact marked as covered by judicial notice */
window.judicialNoticeBadge = function judicialNoticeBadge(item) {
  if (!item || typeof item !== "object" || !item.judicialNotice) return "";
  return `<span class="badge badge-jn" title="In the request for judicial notice (${jnEsc(item.judicialNotice)}): if the court grants it, no witness is needed for this fact">Judicial notice</span>`;
};

window.addJudicialNoticeFact = function addJudicialNoticeFact(fields) {
  const out = JudicialNotice.add(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.removeJudicialNoticeFact = function removeJudicialNoticeFact(id) {
  const ok = JudicialNotice.remove(caseData, id);
  if (ok) { saveCaseState(); renderAll(); }
  return ok;
};

/** Drafts the request for judicial notice, citing each source exhibit (Prepare for filing attaches the ones cited) */
window.draftJudicialNoticeRequest = function draftJudicialNoticeRequest() {
  if (!JudicialNotice.list(caseData).length) return { error: "Add at least one fact to be noticed." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "REQUEST FOR JUDICIAL NOTICE";
  const body = JudicialNotice.requestBody(caseData, { law: judicialNoticeLaw(), filer: ctx.activeParty || "The undersigned", exhibits: CaseDocs.exhibits(caseData) });
  createDraft("judicial-notice", "Request for Judicial Notice",
    `<div data-template="judicial-notice" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0] };
};

window.openJudicialNotice = function openJudicialNotice() {
  const J = JudicialNotice;
  const wrap = document.createElement("div");
  wrap.className = "jn";
  const tl = () => (Array.isArray(caseData.timeline) ? caseData.timeline : []);
  const draw = () => {
    const sugg = J.suggestions(caseData, CaseDocs.exhibits(caseData));
    const facts = J.list(caseData);
    wrap.innerHTML = `<p class="field-hint">Some facts can be proved without a witness: what a court record shows was filed, what an official government source says, past weather from the National Weather Service, distances on a map. You ask the court to "take judicial notice" of them (${jnEsc(J.rulesOf(judicialNoticeLaw()).cite)}).</p>
      <h3 class="jn-h">Sources in your case</h3>
      ${sugg.length ? `<ul class="jn-sugg">${sugg.map(s => `<li><strong>${jnEsc(s.exhibit)}</strong> ${jnEsc(s.name)} <span class="jn-kind">${jnEsc(s.label)}</span>${s.requested ? ` <span class="field-hint">in the request</span>` : ""}
          ${s.url ? `<br><span class="field-hint">${jnEsc(s.url)}${s.at ? `, captured ${jnEsc(s.at.slice(0, 10))}` : ""}</span>` : ""}
          <br><span class="field-hint">${jnEsc(s.why)}</span>
          <br><button type="button" class="btn btn-sm jn-use" data-ex="${jnEsc(s.exhibit)}" data-kind="${jnEsc(s.kind)}">Use for a fact</button></li>`).join("")}</ul>`
        : `<p class="muted">No exhibit looks like a court record, government source, weather record or map. Capture the official page first (Evidence → Capture a web page), so the copy has its address, time and hash.</p>`}
      <div class="jn-form" hidden>
        <label>The fact, in one sentence <input class="field-input" name="text" placeholder="On April 2, 2026, 2.1 inches of rain fell at Atlanta's airport"></label>
        <label>Source <input class="field-input" name="exhibit" readonly></label>
        <fieldset class="jn-facts"><legend>Chronology facts it covers</legend>${tl().map((t, i) => t && typeof t === "object" ? `<label><input type="checkbox" name="fact" value="${i}"> ${jnEsc(t.date || "")} ${jnEsc(String(t.event || "").replace(/#\[([^\]]+)\]/g, "($1)").slice(0, 120))}</label>` : "").join("") || `<span class="muted">No chronology facts.</span>`}</fieldset>
        <button type="button" class="btn btn-primary jn-add">Add the fact</button>
      </div>
      <h3 class="jn-h">Facts to ask about</h3>
      ${facts.length ? `<ol class="jn-facts-list">${facts.map(f => `<li><strong>${jnEsc(f.id)}</strong> ${jnEsc(f.text)} <span class="field-hint">(${jnEsc(f.exhibit)}${f.factIndexes.length ? `; covers ${f.factIndexes.length} chronology fact${f.factIndexes.length === 1 ? "" : "s"}` : ""})</span>
          <button type="button" class="btn btn-sm jn-remove" data-id="${jnEsc(f.id)}">Remove</button></li>`).join("")}</ol>
        <button type="button" class="btn btn-primary jn-draft">Draft the request</button>` : `<p class="muted">None yet.</p>`}
      <p class="field-hint">The court notices the fact, not everything in the source. State each one narrowly. This is information, not legal advice.</p>`;
  };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.matches(".jn-use")) {
      const form = wrap.querySelector(".jn-form");
      form.hidden = false;
      form.dataset.kind = b.dataset.kind;
      form.querySelector("[name=exhibit]").value = b.dataset.ex;
      const covered = new Set(J.factsCiting(caseData, b.dataset.ex));
      form.querySelectorAll("[name=fact]").forEach(x => { x.checked = covered.has(Number(x.value)); });
      form.querySelector("[name=text]").focus();
      return;
    }
    if (b.matches(".jn-add")) {
      const form = wrap.querySelector(".jn-form");
      const out = addJudicialNoticeFact({ text: form.querySelector("[name=text]").value, exhibit: form.querySelector("[name=exhibit]").value, kind: form.dataset.kind,
        factIndexes: [...form.querySelectorAll("[name=fact]:checked")].map(x => Number(x.value)) });
      if (out.error) return notify(out.error, "error");
    } else if (b.matches(".jn-remove")) removeJudicialNoticeFact(b.dataset.id);
    else if (b.matches(".jn-draft")) {
      const out = draftJudicialNoticeRequest();
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      notify("Drafted. Prepare for filing attaches the cited exhibits.", "success");
      return;
    } else return;
    draw();
  });
  draw();
  openDialog({ title: "Judicial notice", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
