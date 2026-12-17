// Function Module: Reply to their response (#647). Pick their response and our motion, split their response into
// its points, answer each from the case (or concede it), and draft the reply within the page limit.
window.rbEsc = function rbEsc(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rbOpenId = null;

/** Their response's text, from a document the case holds */
window.replyTheirText = function replyTheirText(ref) { return BriefBreakdown.pages(caseData, ref).map(p => p.text).join("\n"); };

/** Starts a reply; returns { reply } or { error } */
window.startReplyBrief = function startReplyBrief({ theirRef = "", ourDraftId = "", servedOn = "", replyDays = 14, pageLimit = 15, points = null, theirText = "" } = {}) {
  const found = theirRef ? DocBrowser.find(caseData, theirRef) : null;
  if (theirRef && !found) return { error: `No document "${theirRef}".` };
  const draft = (caseData.drafts || []).find(d => d.id === ourDraftId);
  const out = ReplyBrief.create(caseData, {
    theirRef: found ? found.ref : "", theirTitle: found ? DocBrowser.titleOf(found.doc) || found.ref : "their response",
    theirText: theirText || (found ? replyTheirText(found.ref) : ""), ourDraftId: draft ? draft.id : "", ourHtml: draft ? draft.html : "",
    servedOn, replyDays, pageLimit, points
  });
  if (!out.error) saveCaseState();
  return out;
};

/** Drafts the reply; returns { title, pages, limit } or { error } */
window.draftReplyBrief = function draftReplyBrief(id) {
  const r = ReplyBrief.find(caseData, id);
  if (!r) return { error: `No reply ${id}.` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff";
  const other = ctx.opposingRole || "Defendant";
  const title = `REPLY IN SUPPORT OF ${String(((caseData.drafts || []).find(d => d.id === r.ourDraftId) || {}).title || "MOTION").toUpperCase()}`;
  const body = ReplyBrief.draftHtml(caseData, id, { role, other });
  const html = `<div data-template="reply-brief" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}</div>`;
  const name = `Reply (${r.id})`;
  createDraft("reply-brief", name, html);
  saveCaseState();
  renderAll?.();
  return { title: name, pages: ReplyBrief.estimatePages(body), limit: r.pageLimit };
};

window.renderReplyBrief = function renderReplyBrief() {
  const box = document.querySelector("#replyBriefBox");
  if (!box) return;
  const e = rbEsc;
  const r = rbOpenId && ReplyBrief.find(caseData, rbOpenId);
  if (!r) {
    const docs = MotionBuilder.motionChoices(caseData);
    const drafts = (caseData.drafts || []).filter(d => d.type !== "reply-brief");
    const past = ReplyBrief.list(caseData);
    box.innerHTML = `<p class="rb-intro">After you file a motion and they oppose it, a short reply answering their points is usually allowed. Pick their response and your motion; their response is split into its points, each set beside the part of your motion it attacks. Check your court's local rules for the reply deadline and page limit.</p>
      ${past.length ? `<div class="rb-past"><strong>Replies started</strong><ul>${past.map(x => `<li><button type="button" class="btn btn-sm" data-rb-open="${e(x.id)}">${e(x.id)}: ${e(x.theirTitle)} (${x.points.length} points)</button></li>`).join("")}</ul></div>` : ""}
      <div class="rb-start">
        <label>Their response <select class="field-input" data-rb-their>${docs.map(d => `<option value="${e(d.ref)}">${e(d.title)}${d.from ? ` (${e(d.from)})` : ""}</option>`).join("")}<option value="">(paste it below)</option></select></label>
        <label>Our motion <select class="field-input" data-rb-ours><option value="">(none in Drafts)</option>${drafts.map(d => `<option value="${e(d.id)}">${e(d.title)}</option>`).join("")}</select></label>
        <label>Their response was served on <input type="date" class="field-input" data-rb-served></label>
        <label>Days to reply <input type="number" min="1" max="60" class="field-input" data-rb-days value="14"></label>
        <label>Page limit <input type="number" min="1" max="100" class="field-input" data-rb-limit value="15"></label>
      </div>
      <label class="rb-paste">Or paste their response <textarea class="field-input" rows="4" data-rb-paste placeholder="Paste the text if it isn't in the case yet."></textarea></label>
      <div class="rb-actions"><button type="button" class="btn btn-primary" data-rb-start>Split their response into points</button></div>`;
    if (!docs.length) box.querySelector("[data-rb-their]").value = "";
    return;
  }
  const due = ReplyBrief.dueOn(r);
  const facts = caseData.timeline || [];
  const ours = (caseData.drafts || []).find(d => d.id === r.ourDraftId);
  const missing = ReplyBrief.missing(r);
  box.innerHTML = `<div class="rb-head"><button type="button" class="btn btn-sm" data-rb-back>All replies</button> <strong>${e(r.id)}: reply to ${e(r.theirTitle)}</strong>${due ? ` <span class="rb-due">Due ${e(DiscoveryResponse.formatDate(due))} (as entered)</span>` : ""} <span class="rb-limit">Page limit ${e(r.pageLimit)}</span></div>
    <ol class="rb-points">${r.points.map(p => {
      const s = ReplyBrief.suggest(caseData, p, { ourText: ours ? ours.html : "" });
      const factIds = [...new Set([...(p.facts || []), ...s.facts.map(f => f.index)])];
      const auths = [...new Set([...(p.authorities || []), ...s.authorities])];
      return `<li class="rb-point rb-${e(p.decision)}" data-point="${e(p.id)}">
        <div class="rb-their"><strong>${e(p.heading)}</strong><p>${e(p.text.length > 420 ? `${p.text.slice(0, 419)}…` : p.text)}</p>${(p.theirAuthorities || []).length ? `<p class="rb-cites">They cite: ${p.theirAuthorities.map(e).join("; ")}</p>` : ""}</div>
        <div class="rb-ours">
          <label>Attacks <select class="field-input" data-rb-field="section"><option value="-1">(not matched)</option>${(r.sections || []).map((sec, i) => `<option value="${i}"${p.section === i ? " selected" : ""}>${e(sec.heading)}</option>`).join("")}</select></label>
          <div class="rb-decision" role="radiogroup" aria-label="What to do with ${e(p.id)}">${Object.entries(ReplyBrief.DECISIONS).map(([id, label]) => `<label><input type="radio" name="rb-d-${e(p.id)}" data-rb-field="decision" value="${id}"${p.decision === id ? " checked" : ""}> ${e(label)}</label>`).join("")}</div>
          ${p.decision === "answer" ? `<label>Our answer <textarea class="field-input" rows="3" data-rb-field="answer" placeholder="Why their point is wrong, in a few sentences.">${e(p.answer)}</textarea></label>
          ${factIds.length ? `<fieldset class="rb-pick"><legend>Facts from the record</legend>${factIds.map(i => facts[i] ? `<label><input type="checkbox" data-rb-fact="${i}"${(p.facts || []).includes(i) ? " checked" : ""}> <span>${e(facts[i].date || "")} ${e(String(facts[i].event || "").replace(/#\[[^\]]*\]/g, "").slice(0, 200))}</span></label>` : "").join("")}</fieldset>` : ""}
          ${auths.length ? `<fieldset class="rb-pick"><legend>Authorities in the case</legend>${auths.map(a => `<label><input type="checkbox" data-rb-auth="${e(a)}"${(p.authorities || []).includes(a) ? " checked" : ""}> ${e(a)}</label>`).join("")}</fieldset>` : ""}` : ""}
        </div></li>`;
    }).join("")}</ol>
    ${missing.length ? `<div class="rb-missing"><strong>Still needed</strong><ul>${missing.map(t => `<li>${e(t)}</li>`).join("")}</ul></div>` : ""}
    <div class="rb-actions"><label>Filed on <input type="date" class="field-input" data-rb-filed value="${e(r.filedOn)}"></label><button type="button" class="btn btn-primary" data-rb-draft>Draft the reply</button></div>`;
};

window.openReplyBrief = async function openReplyBrief(id = null) {
  window.rbOpenId = id;
  const box = document.createElement("div");
  box.id = "replyBriefBox";
  box.className = "reply-brief";
  const saveAnswers = () => {
    if (!rbOpenId) return;
    box.querySelectorAll(".rb-point").forEach(li => { const t = li.querySelector("textarea[data-rb-field=answer]"); if (t) ReplyBrief.setPoint(caseData, rbOpenId, li.dataset.point, { answer: t.value }); });
  };
  box.addEventListener("change", ev => {
    const t = ev.target;
    if (t.matches("[data-rb-filed]")) { ReplyBrief.set(caseData, rbOpenId, { filedOn: t.value }); saveCaseState(); return; }
    const li = t.closest(".rb-point");
    if (!li || !rbOpenId) return;
    const pid = li.dataset.point;
    if (t.matches("[data-rb-fact]")) ReplyBrief.setPoint(caseData, rbOpenId, pid, { facts: [...li.querySelectorAll("[data-rb-fact]:checked")].map(x => Number(x.dataset.rbFact)) });
    else if (t.matches("[data-rb-auth]")) ReplyBrief.setPoint(caseData, rbOpenId, pid, { authorities: [...li.querySelectorAll("[data-rb-auth]:checked")].map(x => x.dataset.rbAuth) });
    else if (t.dataset.rbField) ReplyBrief.setPoint(caseData, rbOpenId, pid, { [t.dataset.rbField]: t.value });
    saveCaseState();
    if (t.tagName !== "TEXTAREA") { saveAnswers(); renderReplyBrief(); }
  });
  box.addEventListener("click", ev => {
    const open = ev.target.closest("[data-rb-open]");
    if (open) { window.rbOpenId = open.dataset.rbOpen; return renderReplyBrief(); }
    if (ev.target.closest("[data-rb-back]")) { saveAnswers(); window.rbOpenId = null; return renderReplyBrief(); }
    if (ev.target.closest("[data-rb-start]")) {
      const v = s => box.querySelector(s).value;
      const out = startReplyBrief({ theirRef: v("[data-rb-their]"), ourDraftId: v("[data-rb-ours]"), servedOn: v("[data-rb-served]"), replyDays: v("[data-rb-days]"), pageLimit: v("[data-rb-limit]"), theirText: v("[data-rb-paste]") });
      if (out.error) return notify(out.error, "error");
      window.rbOpenId = out.reply.id;
      return renderReplyBrief();
    }
    if (ev.target.closest("[data-rb-draft]")) {
      saveAnswers();
      const out = draftReplyBrief(rbOpenId);
      if (out.error) return notify(out.error, "error");
      notify(`Drafted ${out.title}: about ${out.pages} page${out.pages === 1 ? "" : "s"}${out.pages > out.limit ? `, over the ${out.limit}-page limit you entered. Trim it before filing` : ` (limit ${out.limit})`}. Review it in Drafts.`, out.pages > out.limit ? "error" : "success");
    }
  });
  const done = openDialog({ title: "Reply to their response", content: box, actions: [{ label: "Close", value: "close" }] });
  renderReplyBrief();
  await done;
  saveAnswers();
  saveCaseState();
};
