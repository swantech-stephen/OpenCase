// Function Module: Update my discovery answers (#758). Discovery → Update my answers: when each set of answers was
// served, answers that promised more, people and documents added since, witnesses never named; write the updates and
// draft the supplemental response. The logic is in supplement-discovery.js.
window.sdEsc = function sdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.sdOpts = function sdOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" }; };

window.draftSupplementalResponse = function draftSupplementalResponse() {
  if (!SupplementDiscovery.pending(caseData).length) return { error: "Write at least one update first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = sdOpts();
  const title = `${o.party}'s Supplemental Discovery Responses`, heading = title.toUpperCase();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft("supplemental-response", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${SupplementDiscovery.responseHtml(caseData, o)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderSupplementDiscovery = function renderSupplementDiscovery(wrap) {
  const S = SupplementDiscovery, e = sdEsc, o = sdOpts(), r = S.review(caseData, o), st = S.state(caseData);
  const label = (kind, n) => `${S.KINDS[kind]} No. ${n}`;
  const editor = (kind, n) => `<textarea class="field-input" rows="2" data-sd-update="${e(kind)}" data-sd-n="${e(n)}" placeholder="The updated answer, in full">${e(st.drafts[`${kind}:${n}`] || "")}</textarea>`;
  const row = (x, extra) => `<li class="sd-item"><strong>${e(label(x.kind, x.number))}</strong> <span class="sd-q">${e(x.text)}</span>${extra}${editor(x.kind, x.number)}</li>`;
  wrap.innerHTML = `
    <p class="field-hint">When an answer you served turns out incomplete or wrong, you have to update it (${e(r.rule)}). Anything never disclosed can be kept out at trial. Write each update below, then draft the supplemental response with only the changed answers.</p>
    <div class="sd-dates">${Object.entries(S.KINDS).map(([k, v]) => `<label>${e(v.replace(/^Interrogatory$/, "Interrogatory answers").replace(/^Request for /, "Responses to requests for ").toLowerCase().replace(/^./, c => c.toUpperCase()))} served on <input type="date" class="field-input" data-sd-answered="${e(k)}" value="${e((st.answered[k] || {}).on || "")}"></label>`).join("")}</div>
    <div class="sd-warn">${r.warnings.map(t => `<p>${e(t)}</p>`).join("")}</div>
    <h3 class="sd-h">Answers that promised more (${r.promised.length})</h3>
    ${r.promised.length ? `<ul class="sd-list">${r.promised.map(x => row(x, `<div class="field-hint">You answered: “${e(x.response.slice(0, 240))}”</div>`)).join("")}</ul>` : `<p class="muted">None found.</p>`}
    <h3 class="sd-h">Added to the case since you answered (${r.newSince.length})</h3>
    ${r.newSince.length ? `<ul class="sd-list">${r.newSince.map(x => row(x, `<div class="field-hint">New since ${e(x.answeredOn)}: ${x.added.map(a => e(a.label)).join("; ")} <button type="button" class="btn btn-small" data-sd-add="${e(x.kind)}" data-sd-n="${e(x.number)}">Add these to the update</button></div>`)).join("")}</ul>` : `<p class="muted">${Object.keys(st.answered).length ? "Nothing new matches a request." : "Add the dates above to see what's new."}</p>`}
    ${r.undisclosed.length ? `<h3 class="sd-h">Witnesses never named (${r.undisclosed.length})</h3><ul class="sd-list">${r.undisclosed.map(p => `<li>${e(p.name)} <span class="field-hint">${e(p.role)}</span></li>`).join("")}</ul><p class="field-hint">Add them to the update for the interrogatory that asks for people with knowledge, or to your initial disclosures.</p>` : ""}
    ${r.served.length ? `<h3 class="sd-h">Supplements served</h3><ul class="sd-list">${r.served.map(x => `<li>${e(x.on)}: ${x.items.map(i => e(label(i.kind, i.number))).join(", ")}</li>`).join("")}</ul>` : ""}
    <div class="sd-actions">
      <button type="button" class="btn btn-primary" data-sd-draft${r.pending.length ? "" : " disabled"}>Draft the supplemental response (${r.pending.length})</button>
      <label>Served on <input type="date" class="field-input" data-sd-served></label>
      <button type="button" class="btn btn-small" data-sd-record${r.pending.length ? "" : " disabled"}>Mark as served</button>
    </div>`;
};

window.openSupplementDiscovery = async function openSupplementDiscovery() {
  const S = SupplementDiscovery;
  const wrap = document.createElement("div");
  wrap.className = "supplement-discovery";
  const draw = () => renderSupplementDiscovery(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.sdAnswered) {
      if (!t.value) return;
      const r = S.markAnswered(caseData, t.dataset.sdAnswered, t.value);
      if (r.error) return notify(r.error, "error");
    } else if (t.dataset.sdUpdate) {
      const r = S.setDraft(caseData, t.dataset.sdUpdate, t.dataset.sdN, t.value);
      if (r.error) return notify(r.error, "error");
    } else return;
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.sdAdd) {
      const item = S.newSince(caseData).find(x => x.kind === b.dataset.sdAdd && String(x.number) === b.dataset.sdN);
      const cur = S.state(caseData).drafts[`${b.dataset.sdAdd}:${b.dataset.sdN}`] || "";
      S.setDraft(caseData, b.dataset.sdAdd, b.dataset.sdN, [cur, `In addition: ${item.added.map(a => a.label).join("; ")}.`].filter(Boolean).join("\n"));
      saveCaseState(); draw();
    } else if (b.hasAttribute("data-sd-draft")) {
      const r = draftSupplementalResponse();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}". Mark it as served once it goes out.`, "success");
    } else if (b.hasAttribute("data-sd-record")) {
      const r = S.recordServed(caseData, wrap.querySelector("[data-sd-served]").value);
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw(); notify("Logged the supplement as served.", "success");
    }
  });
  await openDialog({ title: "Update my discovery answers", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
