// Function Module: Sur-reply and supplemental authority (#711). Case → New points in their reply: pick their motion
// and their reply, see what's new (arguments, exhibits, cases), answer it, and draft the motion for leave and the
// proposed sur-reply; and record new decisions for a notice of supplemental authority or a FRAP 28(j) letter.
window.srEsc = function srEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.srOpts = function srOpts() {
  const ctx = getDocumentContext(), role = ctx.activeRole || "Plaintiff";
  return { party: role, other: /defendant/i.test(role) ? "Plaintiff" : "Defendant" };
};
/** Text of a case document by ref, or "" */
window.srTextOf = function srTextOf(ref) {
  if (!ref) return "";
  const found = DocBrowser.find(caseData, ref);
  return found ? BriefBreakdown.pages(caseData, found.ref).map(p => p.text).join("\n\n") : "";
};
window.srTitleOf = function srTitleOf(ref) { const f = ref && DocBrowser.find(caseData, ref); return f ? DocBrowser.titleOf(f.doc) || f.ref : ""; };

/** Compares their motion with their reply. Returns { points } or { error }. */
window.findSurReplyPoints = function findSurReplyPoints({ motionRef = "", replyRef = "", motionText = "", replyText = "" } = {}) {
  for (const r of [motionRef, replyRef]) if (r && !DocBrowser.find(caseData, r)) return { error: `No document "${r}".` };
  const out = SurReply.findNew(caseData, { motionText: motionText || srTextOf(motionRef), replyText: replyText || srTextOf(replyRef),
    ...(motionRef ? { motionTitle: srTitleOf(motionRef) } : {}), ...(replyRef ? { replyTitle: srTitleOf(replyRef) } : {}) });
  if (!out.error) saveCaseState();
  return out;
};

window.draftSurReply = function draftSurReply(kind = "leave", index = 0) {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = srOpts();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const doc = (title, heading, body) => { createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`)); return title; };
  let title;
  if (kind === "notice") {
    const appeal = SurReply.state(caseData).appeal;
    title = doc(appeal ? "Rule 28(j) letter" : "Notice of supplemental authority", appeal ? "CITATION OF SUPPLEMENTAL AUTHORITY UNDER FRAP 28(j)" : "NOTICE OF SUPPLEMENTAL AUTHORITY", SurReply.noticeHtml(caseData, index, o));
  } else {
    title = doc("Motion for leave to file a sur-reply", "MOTION FOR LEAVE TO FILE SUR-REPLY", SurReply.leaveHtml(caseData, o));
    doc("Proposed sur-reply", "SUR-REPLY", SurReply.surReplyHtml(caseData, o));
  }
  saveCaseState();
  return { title };
};

window.renderSurReply = function renderSurReply(wrap) {
  const S = SurReply, v = S.state(caseData), e = srEsc, docs = MotionBuilder.motionChoices(caseData);
  const pick = (attr, label) => `<label>${e(label)} <select class="field-input" ${attr}><option value="">(paste it below)</option>${docs.map(d => `<option value="${e(d.ref)}">${e(d.title)}${d.from ? ` (${e(d.from)})` : ""}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">If their reply brief raises something new that wasn't in their motion, you can ask leave to file a short sur-reply on just that. If a new decision comes out while the motion is pending, file a notice of supplemental authority.</p>
    <h4>What's new in their reply</h4>
    <div class="sr-fields">${pick("data-sr-motion", "Their motion")}${pick("data-sr-reply", "Their reply")}</div>
    <details class="sr-paste"><summary>Paste the text instead</summary>
      <textarea class="field-input" data-sr-paste="motion" placeholder="Their motion" aria-label="Their motion text"></textarea>
      <textarea class="field-input" data-sr-paste="reply" placeholder="Their reply" aria-label="Their reply text"></textarea></details>
    <div class="sr-actions"><button type="button" class="btn" data-sr-find>Find new points</button></div>
    ${v.replyTitle ? `<p class="field-hint">Compared ${e(v.replyTitle)} with ${e(v.motionTitle || "their motion")}.</p>` : ""}
    <ol class="sr-points">${v.points.map((p, i) => `<li class="sr-point${p.keep ? " is-kept" : ""}">
      <div class="sr-point-head"><span class="sr-kind">${e(S.KINDS[p.kind])}</span><label><input type="checkbox" data-sr-keep="${i}"${p.keep ? " checked" : ""}> Answer this</label>
        <button type="button" class="btn btn-small" data-sr-remove="${i}" aria-label="Remove point ${i + 1}">Remove</button></div>
      <p class="sr-text">${e(p.text)}</p>
      ${p.keep ? `<textarea class="field-input" data-sr-answer="${i}" placeholder="Your answer, with record cites" aria-label="Answer to point ${i + 1}">${e(p.answer)}</textarea>` : ""}</li>`).join("")}</ol>
    <div class="sr-add"><input class="field-input" data-sr-new placeholder="Add a new point they raised" aria-label="New point"><button type="button" class="btn" data-sr-add>Add</button></div>
    <div class="sr-actions"><button type="button" class="btn btn-primary" data-sr-draft="leave"${v.points.some(p => p.keep) ? "" : " disabled"}>Draft motion for leave and sur-reply</button></div>
    <h4>New decisions (supplemental authority)</h4>
    <label class="sr-appeal"><input type="checkbox" data-sr="appeal"${v.appeal ? " checked" : ""}> The case is on appeal (send a FRAP 28(j) letter)</label>
    <ul class="sr-auths">${v.authorities.map((a, i) => `<li><strong>${e(a.cite)}</strong>${a.decidedOn ? ` · decided ${e(a.decidedOn)}` : ""}
      <input class="field-input" data-sr-auth="pages" data-i="${i}" value="${e(a.pages)}" placeholder="Pages or arguments it bears on" aria-label="Pages for ${e(a.cite)}">
      <textarea class="field-input" data-sr-auth="reason" data-i="${i}" placeholder="One or two sentences on why it matters" aria-label="Reason for ${e(a.cite)}">${e(a.reason)}</textarea>
      <div class="sr-actions"><button type="button" class="btn btn-small" data-sr-draft="notice" data-i="${i}">Draft ${v.appeal ? "the 28(j) letter" : "the notice"}</button><button type="button" class="btn btn-small" data-sr-auth-remove="${i}">Remove</button></div></li>`).join("")}</ul>
    <div class="sr-add sr-add-auth"><input class="field-input" data-sr-new-auth="cite" placeholder="Citation, e.g. Smith v. Jones, 999 F.4th 1 (11th Cir. 2026)" aria-label="Citation"><input type="date" class="field-input" data-sr-new-auth="decidedOn" aria-label="Decided on"><button type="button" class="btn" data-sr-add-auth>Add</button></div>
    ${S.warnings(caseData).map(t => `<p class="field-hint sr-warn">${e(t)}</p>`).join("")}`;
};

window.openSurReply = async function openSurReply() {
  const wrap = document.createElement("div");
  wrap.className = "sur-reply";
  const draw = () => renderSurReply(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, S = SurReply;
    if (t.dataset.srKeep != null) S.setPoint(caseData, t.dataset.srKeep, { keep: t.checked });
    else if (t.dataset.srAnswer != null) { S.setPoint(caseData, t.dataset.srAnswer, { answer: t.value }); saveCaseState(); return; }
    else if (t.dataset.srAuth) { S.setAuthority(caseData, t.dataset.i, { [t.dataset.srAuth]: t.value }); saveCaseState(); return; }
    else if (t.dataset.sr === "appeal") S.set(caseData, { appeal: t.checked });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn || btn.disabled) return;
    const q = s => wrap.querySelector(s)?.value || "";
    if (btn.hasAttribute("data-sr-find")) {
      const out = findSurReplyPoints({ motionRef: q("[data-sr-motion]"), replyRef: q("[data-sr-reply]"), motionText: q('[data-sr-paste="motion"]'), replyText: q('[data-sr-paste="reply"]') });
      if (out.error) { notify(out.error, "error"); return; }
      notify(out.points.length ? `Found ${out.points.length} possibly new point${out.points.length === 1 ? "" : "s"}. Check each one.` : "Nothing new found in their reply.", "success");
    } else if (btn.hasAttribute("data-sr-add")) {
      const out = SurReply.addPoint(caseData, { text: q("[data-sr-new]") });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.srRemove != null) SurReply.removePoint(caseData, btn.dataset.srRemove);
    else if (btn.hasAttribute("data-sr-add-auth")) {
      const out = SurReply.addAuthority(caseData, { cite: q('[data-sr-new-auth="cite"]'), decidedOn: q('[data-sr-new-auth="decidedOn"]') });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.srAuthRemove != null) SurReply.removeAuthority(caseData, btn.dataset.srAuthRemove);
    else if (btn.dataset.srDraft) { const out = draftSurReply(btn.dataset.srDraft, btn.dataset.i); notify(`Drafted: ${out.title}.`, "success"); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "New points in their reply", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
