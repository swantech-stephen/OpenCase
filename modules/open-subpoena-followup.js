// Function Module: Subpoena follow-up (#759). Subpoenas → Follow up: when a person outside the case ignores, objects
// to or only partly answers a subpoena. The steps, what's still missing, the letter and the motion to compel
// compliance. The logic is in subpoena-followup.js.
window.sfEsc = function sfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.sfOpts = function sfOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", today: new Date().toISOString().slice(0, 10) }; };

window.draftSubpoenaFollowup = function draftSubpoenaFollowup(id, which = "motion") {
  const s = Subpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const o = sfOpts(), ctx = getDocumentContext();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: ${which === "letter" ? 1.4 : 2}; padding: 20px;">${b}</div>`;
  let title, draft;
  if (which === "letter") {
    title = `Letter to ${s.recipient} about the subpoena`;
    draft = createDraft("letter", title, wrap(SubpoenaFollowup.letterHtml(caseData, id, { law: o.law, sender: ctx.signerName || "" })));
  } else {
    const chrome = courtDocumentChrome();
    title = `Motion to Compel ${s.recipient} to Comply with Subpoena`;
    const heading = title.toUpperCase();
    draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${SubpoenaFollowup.motionHtml(caseData, id, o)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  }
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderSubpoenaFollowup = function renderSubpoenaFollowup(wrap, id) {
  const e = sfEsc, o = sfOpts(), p = SubpoenaFollowup.plan(caseData, id, o);
  if (p.error) { wrap.innerHTML = `<p>${e(p.error)}</p>`; return; }
  const f = p.followup;
  const STATES = { none: "Nothing to follow up", waiting: "Waiting for the response date", ignored: "No response", objected: "They objected", partial: "Only part produced", motion: "Motion filed", ordered: "Court ordered compliance" };
  const date = (k, label) => `<label>${e(label)} <input type="date" class="field-input" data-sf="${k}" value="${e(f[k] || "")}"></label>`;
  wrap.innerHTML = `
    <p class="sf-head"><strong>${e(p.recipient)}</strong> <span class="sp-badge sf-${e(p.state)}">${e(STATES[p.state])}</span>${p.served ? ` <span class="field-hint">served ${e(p.served)}${p.dueOn ? `, due ${e(p.dueOn)}` : ""}</span>` : ""}</p>
    <label>Still missing, one per line <span class="field-hint">(leave empty if nothing came in: every item counts)</span><textarea class="field-input" rows="3" data-sf="missing">${e(f.missing.join("\n"))}</textarea></label>
    <div class="sf-dates">${date("objectedOn", "Objections received")}${date("letterOn", "Letter sent")}${date("conferredOn", "Talked with them")}${date("motionOn", "Motion filed")}${date("orderOn", "Court order entered")}</div>
    <label>What they said <textarea class="field-input" rows="2" data-sf="theirAnswer">${e(f.theirAnswer || "")}</textarea></label>
    ${p.steps.length ? `<h3 class="sf-h">Next steps</h3><ol class="sf-steps">${p.steps.map(s => `<li class="${s.done ? "is-done" : ""}">${s.done ? "✓ " : ""}${e(s.text)}</li>`).join("")}</ol>` : ""}
    <div class="sf-warn">${p.warnings.map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="sf-actions">
      <button type="button" class="btn" data-sf-draft="letter"${p.steps.length ? "" : " disabled"}>Draft the letter</button>
      <button type="button" class="btn btn-primary" data-sf-draft="motion"${p.steps.length ? "" : " disabled"}>Draft the motion to compel</button>
    </div>`;
};

window.openSubpoenaFollowup = async function openSubpoenaFollowup(id) {
  const wrap = document.createElement("div");
  wrap.className = "subpoena-followup";
  const draw = () => renderSubpoenaFollowup(wrap, id);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.sf;
    if (!k) return;
    const r = SubpoenaFollowup.set(caseData, id, { [k]: ev.target.value });
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-sf-draft]");
    if (!b) return;
    const r = draftSubpoenaFollowup(id, b.dataset.sfDraft);
    if (r.error) return notify(r.error, "error");
    notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Follow up on a subpoena", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
