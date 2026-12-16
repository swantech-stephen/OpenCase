// Bankruptcy stay (#531): record a filing, see what the stay usually means, draft the notice, the proof of claim
// checklist, and record when the stay ends. The logic is in bankruptcy.js; deadline-rules.js pauses and resumes.
const bkEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bkToday = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

/** The banner over the deadlines while a stay is in effect */
window.bankruptcyBanner = function bankruptcyBanner() {
  if (!window.caseData?.bankruptcy) return "";
  const f = Bankruptcy.activeStay(caseData, bkToday());
  return f ? `<div class="bk-banner" role="status"><strong>Bankruptcy stay:</strong> ${bkEsc(f.debtor)} filed on ${bkEsc(f.filedOn)}. Deadlines are paused. <button type="button" class="btn btn-sm" onclick="openBankruptcy()">Bankruptcy</button></div>` : "";
};

window.recordBankruptcy = function recordBankruptcy(fields) {
  const out = Bankruptcy.add(caseData, fields || {});
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.endBankruptcyStay = function endBankruptcyStay(id, fields) {
  const out = Bankruptcy.end(caseData, id, fields || {});
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.draftBankruptcyNotice = function draftBankruptcyNotice(id) {
  const f = Bankruptcy.filings(caseData).find(x => x.id === id) || Bankruptcy.filings(caseData).slice(-1)[0];
  if (!f) return { error: "Record the bankruptcy filing first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "NOTICE OF BANKRUPTCY FILING";
  createDraft("bankruptcy-notice", "Notice of Bankruptcy Filing",
    `<div data-template="bankruptcy-notice" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${Bankruptcy.noticeBody(caseData, f.id, { filer: ctx.activeParty || "The undersigned" })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, "Notice of Bankruptcy Filing")}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0] };
};

window.bankruptcyProofOfClaim = function bankruptcyProofOfClaim(id) {
  let amount = 0;
  try { amount = Damages.totals(caseData).principal; } catch { /* no damages yet */ }
  const f = Bankruptcy.filings(caseData).find(x => x.id === id) || Bankruptcy.filings(caseData).slice(-1)[0];
  return f ? Bankruptcy.proofOfClaim(caseData, f.id, amount, Damages.money) : null;
};

window.openBankruptcy = function openBankruptcy() {
  const B = Bankruptcy;
  const wrap = document.createElement("div");
  wrap.className = "bk";
  const draw = () => {
    const list = B.filings(caseData);
    const today = bkToday();
    const paused = DeadlineRules.list(caseData).filter(d => d.paused).length;
    const moved = DeadlineRules.list(caseData).filter(d => d.originalDue);
    wrap.innerHTML = `<ul class="bk-about">${B.ABOUT.map(x => `<li>${bkEsc(x)}</li>`).join("")}</ul>
      <p class="field-hint">${bkEsc(B.CITE)}. ${bkEsc(B.CHECK)}</p>
      ${list.map(f => {
        const active = B.activeStay(caseData, today)?.id === f.id;
        const poc = bankruptcyProofOfClaim(f.id);
        return `<section class="bk-filing${active ? " bk-active" : ""}">
          <h3 class="bk-h">${bkEsc(f.id)}: ${bkEsc(f.debtor)} ${f.chapter ? `· ${bkEsc(B.CHAPTERS[f.chapter])}` : ""}</h3>
          <p>Filed ${bkEsc(f.filedOn)}${f.court ? ` in ${bkEsc(f.court)}` : ""}${f.number ? `, No. ${bkEsc(f.number)}` : ""}. ${active ? `<strong>Stay in effect</strong>: ${paused} deadline${paused === 1 ? "" : "s"} paused.` : f.endedOn ? `Stay ended ${bkEsc(f.endedOn)} (${bkEsc(B.END_REASONS[f.endReason])}).` : ""}</p>
          <div class="bk-actions"><button type="button" class="btn btn-primary bk-notice" data-id="${f.id}">Draft notice of the filing</button></div>
          <details><summary>Proof of claim checklist</summary><p>${bkEsc(poc.form)}</p><ol>${poc.steps.map(s => `<li>${bkEsc(s)}</li>`).join("")}</ol></details>
          ${f.endedOn ? "" : `<div class="bk-grid"><label>Stay ended on <input type="date" class="field-input" name="endedOn-${f.id}"></label>
            <label>Why <select class="field-input" name="endReason-${f.id}">${Object.entries(B.END_REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label></div>
            <button type="button" class="btn bk-end" data-id="${f.id}">Record the stay ended</button>`}
        </section>`;
      }).join("")}
      ${moved.length ? `<h3 class="bk-h">Deadlines moved after the stay</h3><ul>${moved.map(d => `<li>${bkEsc(d.title)}: ${bkEsc(d.originalDue)} → <strong>${bkEsc(d.due)}</strong></li>`).join("")}</ul><p class="field-hint">${bkEsc(B.RESUME_CITE)}: the later of the original date or 30 days after the stay ended. An order setting new dates controls.</p>` : ""}
      <h3 class="bk-h">Record a bankruptcy filing</h3>
      <div class="bk-grid">
        <label>Who filed <input class="field-input" name="debtor" placeholder="${bkEsc(caseData.caseInfo?.defendant || "")}"></label>
        <label>Date filed <input type="date" class="field-input" name="filedOn"></label>
        <label>Chapter <select class="field-input" name="chapter"><option value="">Not sure</option>${Object.entries(B.CHAPTERS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label>Bankruptcy court <input class="field-input" name="court" placeholder="U.S. Bankruptcy Court, N.D. Ga."></label>
        <label>Case number <input class="field-input" name="number"></label>
        <label>Claims deadline (bar date) <input type="date" class="field-input" name="barDate"></label>
      </div>
      <button type="button" class="btn bk-add">Record the filing</button>
      <p class="field-hint">This is general information, not legal advice. Bankruptcy has its own rules; the bankruptcy court's clerk and self-help pages can explain them.</p>`;
  };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const v = n => wrap.querySelector(`[name="${n}"]`)?.value || "";
    let out;
    if (b.matches(".bk-add")) out = recordBankruptcy({ debtor: v("debtor"), filedOn: v("filedOn"), chapter: v("chapter"), court: v("court"), number: v("number"), barDate: v("barDate") });
    else if (b.matches(".bk-end")) out = endBankruptcyStay(b.dataset.id, { endedOn: v(`endedOn-${b.dataset.id}`), endReason: v(`endReason-${b.dataset.id}`) });
    else if (b.matches(".bk-notice")) {
      out = draftBankruptcyNotice(b.dataset.id);
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      return notify("Drafted the notice of bankruptcy filing.", "success");
    } else return;
    if (out.error) return notify(out.error, "error");
    draw();
  });
  draw();
  openDialog({ title: "Bankruptcy stay", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
