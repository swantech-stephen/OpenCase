// Function Module: Jury view (#761). Before trial → Ask for a jury view: the place, why the jury must see it, what
// changed, the alternatives, logistics, and the motion with a proposed order. The logic is in jury-view.js.
window.jvEsc = function jvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

window.draftJuryView = function draftJuryView(which = "motion") {
  if (!JuryView.state(caseData).place) return { error: "Name the place you want the jury to see first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), party = ctx.activeRole || "Plaintiff";
  const order = which === "order", title = order ? "Proposed Order Granting Jury View" : "Motion for Jury View", heading = title.toUpperCase();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const body = order ? JuryView.orderHtml(caseData) : `${JuryView.motionHtml(caseData, { party })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`;
  const draft = createDraft(order ? "proposed-order" : "motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderJuryView = function renderJuryView(wrap) {
  const J = JuryView, e = jvEsc, v = J.state(caseData), m = J.media(caseData);
  const field = (k, label, rows = 0, ph = "") => `<label>${e(label)} ${rows ? `<textarea class="field-input" rows="${rows}" data-jv="${k}" placeholder="${e(ph)}">${e(v[k] || "")}</textarea>` : `<input class="field-input" data-jv="${k}" value="${e(v[k] || "")}" placeholder="${e(ph)}">`}</label>`;
  wrap.innerHTML = `
    <p class="field-hint">Ask the judge to let the jury see a place in person, when photos and diagrams can't show what matters. Judges allow this in their discretion.</p>
    <div class="jv-grid">${field("place", "Place", 0, "e.g. the fence line between the two lots")}${field("address", "Address")}</div>
    ${field("why", "Why the jury needs to see it", 2, "Distances, sight lines, slope, sound, scale…")}
    ${field("changed", "What has changed since the events (if anything)", 2)}
    ${field("alternatives", "Why photos, video or a model aren't enough", 2)}
    ${m.length ? `<p class="field-hint">Already in the case: ${m.slice(0, 6).map(x => e(`${x.label} (${x.name})`)).join("; ")}${m.length > 6 ? "; …" : ""}</p>` : ""}
    <details class="jv-alt"><summary>Alternatives the court may suggest</summary><ul>${J.ALTERNATIVES.map(a => `<li>${e(a)}</li>`).join("")}</ul></details>
    <h3 class="jv-h">Logistics</h3>
    <div class="jv-grid">${Object.entries(J.LOGISTICS).map(([k, l]) => `<label>${e(l)} <input class="field-input" data-jv-log="${k}" value="${e(v.logistics[k] || "")}"></label>`).join("")}</div>
    <div class="jv-grid">
      <label>Motion filed <input type="date" class="field-input" data-jv="filedOn" value="${e(v.filedOn || "")}"></label>
      <label>Ruling <select class="field-input" data-jv="ruling">${Object.entries(J.RULINGS).map(([k, l]) => `<option value="${k}"${(v.ruling || "") === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
    </div>
    <div class="jv-warn">${J.warnings(caseData).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="jv-actions">
      <button type="button" class="btn btn-primary" data-jv-draft="motion">Draft the motion</button>
      <button type="button" class="btn" data-jv-draft="order">Draft the proposed order</button>
    </div>`;
};

window.openJuryView = async function openJuryView() {
  const wrap = document.createElement("div");
  wrap.className = "jury-view";
  const draw = () => renderJuryView(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, k = t.dataset.jv, l = t.dataset.jvLog;
    if (!k && !l) return;
    const r = JuryView.set(caseData, k ? { [k]: t.value } : { logistics: { [l]: t.value } });
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-jv-draft]");
    if (!b) return;
    const r = draftJuryView(b.dataset.jvDraft);
    if (r.error) return notify(r.error, "error");
    notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Ask for a jury view", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
