// Function Module: Deposition by written questions (#671). Discovery → Deposition by written questions: the witness,
// the officer, the questions for each round with their dates, the notice, and the answers as a transcript.
window.wdEsc = function wdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.wdLaw = function wdLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US") === "GA" ? "GA" : "US"; };
window.wdOpenId = "";

/** Drafts the notice with the direct questions; returns { title } or { error } */
window.draftWrittenDepo = function draftWrittenDepo(id) {
  const w = WrittenDepo.find(caseData, id);
  if (!w) return { error: `No written deposition ${id}.` };
  if (!w.direct.length) return { error: "Add the direct questions first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const t = "NOTICE OF DEPOSITION UPON WRITTEN QUESTIONS";
  const body = WrittenDepo.noticeHtml(caseData, id, { law: wdLaw(), role: ctx.activeRole || "Plaintiff" });
  createDraft("notice-written-deposition", `Notice of written deposition (${w.deponent})`,
    `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}</div>`);
  saveCaseState();
  return { title: `Notice of written deposition (${w.deponent})` };
};

window.renderWrittenDepo = function renderWrittenDepo(wrap) {
  const law = wdLaw(), fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const exhibits = CaseDocs.exhibits(caseData).filter(ex => !ex.deposition).slice(0, 200);
  wrap.innerHTML = `
    <p class="field-hint">A court reporter reads your questions to the witness and records the answers; no lawyer has to be there (${wdEsc(WrittenDepo.RULES[law].cite)}). It costs far less than an oral deposition, and is the usual way to get a business's records authenticated.</p>
    <ul class="wd-list">${WrittenDepo.list(caseData).map(w => {
      const sch = WrittenDepo.schedule(w, { law });
      const qs = WrittenDepo.allQuestions(w);
      return `<li class="wd-item" data-id="${wdEsc(w.id)}"><details${wdOpenId === w.id ? " open" : ""}><summary><strong>${wdEsc(w.id)}</strong> ${wdEsc(w.deponent)}${w.custodian ? " · records custodian" : ""} · ${w.direct.length} direct question${w.direct.length === 1 ? "" : "s"}${w.transcript ? " · transcript added" : ""}</summary>
        <div class="wd-fields">
          <label class="wd-check"><input type="checkbox" data-wd="custodian"${w.custodian ? " checked" : ""}> Records custodian</label>
          <label>Officer (court reporter) <input class="field-input" data-wd="officer" value="${wdEsc(w.officer)}"></label>
          ${w.custodian ? `<label>Business <input class="field-input" data-wd="organization" value="${wdEsc(w.organization)}"></label>
          <label>Records <input class="field-input" data-wd="records" value="${wdEsc(w.records)}"></label>` : ""}
          <label>Notice served on <input class="field-input" type="date" data-wd="servedOn" value="${wdEsc(w.servedOn)}"></label>
          <label>Cross questions served on <input class="field-input" type="date" data-wd="crossOn" value="${wdEsc(w.crossOn)}"></label>
          <label>Redirect served on <input class="field-input" type="date" data-wd="redirectOn" value="${wdEsc(w.redirectOn)}"></label>
          <label>Answers received <input class="field-input" type="date" data-wd="answeredOn" value="${wdEsc(w.answeredOn)}"></label>
        </div>
        ${sch.cross || sch.redirect || sch.recross ? `<p class="wd-dates">${[sch.cross && `Cross by ${fmt(sch.cross)}`, sch.redirect && `redirect by ${fmt(sch.redirect)}`, sch.recross && `recross by ${fmt(sch.recross)}`].filter(Boolean).map(wdEsc).join(" · ")}</p>` : ""}
        ${WrittenDepo.ROUNDS.map(r => `<label>${WrittenDepo.ROUND_LABEL[r]} questions, one a line <textarea class="field-input" rows="${r === "direct" ? 6 : 2}" data-wd="${r}">${wdEsc((w[r] || []).join("\n"))}</textarea></label>`).join("")}
        <div class="wd-actions">
          <label class="wd-pick">Exhibits for the witness to identify (optional) <select class="field-input" data-wd-exhibits multiple size="3">${exhibits.map(ex => `<option value="${wdEsc(ex.id)}">${wdEsc(ex.id)}${ex.name && ex.name !== ex.id ? ` · ${wdEsc(ex.name)}` : ""}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-sm" data-wd-fill>Suggest direct questions</button>
          <button type="button" class="btn btn-sm btn-primary" data-wd-notice>Draft notice</button>
        </div>
        ${WrittenDepo.missing(w, { law }).map(m => `<p class="field-hint wd-missing">${wdEsc(m)}</p>`).join("")}
        ${qs.length ? `<details class="wd-answers"${w.answeredOn ? " open" : ""}><summary>Answers</summary>
          ${qs.map((q, i) => `<label><span class="muted">${wdEsc(WrittenDepo.ROUND_LABEL[q.round])} ${q.n}.</span> ${wdEsc(q.text)}<textarea class="field-input" rows="2" data-wd-answer="${i}">${wdEsc((w.answers || [])[i] || "")}</textarea></label>`).join("")}
          <div class="wd-actions"><button type="button" class="btn btn-sm" data-wd-transcript>${w.transcript ? "Update the transcript" : "Add as a transcript"}</button></div></details>` : ""}
      </details></li>`;
    }).join("") || `<li class="muted">None yet.</li>`}</ul>
    <div class="wd-add"><input class="field-input" data-wd-new placeholder="Witness or records custodian" aria-label="Witness"><label class="wd-check"><input type="checkbox" data-wd-new-custodian> Records custodian</label><button type="button" class="btn btn-primary" data-wd-add>Add</button></div>
    <p class="field-hint">Someone outside the case usually also needs a subpoena. Check your court's rules; drafts only, not legal advice.</p>`;
};

window.openWrittenDepo = async function openWrittenDepo() {
  const wrap = document.createElement("div");
  wrap.className = "written-depo";
  const draw = () => renderWrittenDepo(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const id = ev.target.closest(".wd-item")?.dataset.id;
    if (!id) return;
    wdOpenId = id;
    if (ev.target.dataset.wdAnswer != null) {
      const w = WrittenDepo.find(caseData, id);
      const answers = [...(w.answers || [])];
      answers[Number(ev.target.dataset.wdAnswer)] = ev.target.value;
      WrittenDepo.edit(caseData, id, { answers: Array.from(answers, a => a || "") });
      saveCaseState();
      return;
    }
    const k = ev.target.dataset.wd;
    if (!k) return;
    WrittenDepo.edit(caseData, id, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const id = btn.closest(".wd-item")?.dataset.id;
    if (btn.hasAttribute("data-wd-add")) {
      const out = WrittenDepo.add(caseData, { deponent: wrap.querySelector("[data-wd-new]").value, custodian: wrap.querySelector("[data-wd-new-custodian]").checked });
      if (out.error) { notify(out.error, "error"); return; }
      wdOpenId = out.written.id;
    } else if (btn.hasAttribute("data-wd-fill")) {
      const picked = [...btn.closest(".wd-actions").querySelector("[data-wd-exhibits]").selectedOptions].map(o => o.value);
      const out = WrittenDepo.draftDirect(caseData, id, { exhibits: picked, law: wdLaw() });
      notify(out.error || `Added ${out.added} suggested question${out.added === 1 ? "" : "s"}; edit them before serving.`, out.error ? "error" : "success");
      wdOpenId = id;
    } else if (btn.hasAttribute("data-wd-notice")) {
      const out = draftWrittenDepo(id);
      notify(out.error || `Drafted ${out.title}.`, out.error ? "error" : "success");
      wdOpenId = id;
    } else if (btn.hasAttribute("data-wd-transcript")) {
      const out = WrittenDepo.addTranscript(caseData, id);
      notify(out.error || "The answers are in the case as a transcript; cite them by page and line.", out.error ? "error" : "success");
      wdOpenId = id;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Deposition by written questions", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
