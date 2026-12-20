// Function Module: openGuidedStart
// A step-by-step start for someone new: a plain notice of what SuperSuit is (and isn't), which side they're on and
// what's on their papers, uploading the complaint (and reading it into facts and counts), connecting an AI model
// if they want one, then a short tour. Each step uses the same functions as the rest of the app; every step can
// be skipped. Wording lives in guided-start.js.
window.openGuidedStart = async function openGuidedStart() {
  const wrap = document.createElement("div");
  wrap.className = "guided-start";
  const answers = { side: caseData.partyRole || "", ...(caseData.caseInfo || {}), matter: MatterType.of(caseData) };
  let step = 0;
  let uploaded = 0;
  const steps = GuidedStart.STEPS;
  const finish = value => { const d = wrap.closest("dialog"); if (d) d.close(value); };
  const str = v => (v == null ? "" : String(v)).trim();

  const progress = () => `<ol class="guided-steps" aria-label="Steps">${steps.map((s, i) =>
    `<li class="${i === step ? "is-current" : i < step ? "is-done" : ""}"${i === step ? ' aria-current="step"' : ""}>${esc(s.title)}</li>`).join("")}</ol>`;

  const body = () => {
    const id = steps[step].id;
    if (id === "about") return `
      ${GuidedStart.NOTICE.map(p => `<p>${esc(p)}</p>`).join("")}
      <p class="muted">Everything you enter stays in your browser on this computer unless you choose to save it to an account.</p>
      <div class="guided-choices">
        <button type="button" class="btn" data-sample="selfRepresented">Look at a sample case first</button>
      </div>`;
    if (id === "case") {
      const J = Jurisdictions.list();
      const guess = CaseKinds.suggest(caseData);
      if (answers.caseKind == null) answers.caseKind = caseData.caseInfo?.caseKind || guess?.id || "";
      const matter = `
        <fieldset class="guided-side guided-matter">
          <legend>What is this for?</legend>
          ${MatterType.TYPES.map(t => `
            <label class="guided-option"><input type="radio" name="guidedMatter" value="${esc(t.id)}"${answers.matter === t.id ? " checked" : ""}>
              <span><strong>${esc(t.label)}</strong><span class="muted">${esc(t.detail)}</span></span></label>`).join("")}
        </fieldset>`;
      if (answers.matter !== "lawsuit") return `${matter}
        <p class="muted">The court tools are hidden for this matter. You can change this any time from Case → Kind of matter.</p>`;
      return `${matter}
        <fieldset class="guided-side">
          <legend>Which side are you on?</legend>
          ${GuidedStart.SIDES.map(s => `
            <label class="guided-option"><input type="radio" name="guidedSide" value="${esc(s.id)}"${answers.side === s.id ? " checked" : ""}>
              <span><strong>${esc(s.label)}</strong><span class="muted">${esc(s.detail)}</span></span></label>`).join("")}
        </fieldset>
        <p class="muted">Copy these from the first page of your papers. Leave anything blank you don't know yet.</p>
        <div class="guided-grid">
          <label>Plaintiff (as written on the papers) <input class="field-input" data-answer="plaintiff" value="${esc(answers.plaintiff || "")}"></label>
          <label>Defendant (as written on the papers) <input class="field-input" data-answer="defendant" value="${esc(answers.defendant || "")}"></label>
          <label>State of the court <select class="field-input" data-answer="jurisdiction">
            <option value="">Not set</option>
            ${J.map(j => `<option value="${esc(j.id)}"${answers.jurisdiction === j.id ? " selected" : ""}>${esc(j.name)}</option>`).join("")}
          </select></label>
          <label>County <input class="field-input" data-answer="county" value="${esc(answers.county || "")}"></label>
          <label>Case number <input class="field-input" data-answer="caseNumber" value="${esc(answers.caseNumber || "")}"></label>
        </div>
        <label class="guided-kind">What is your case about? <select class="field-input" data-answer="caseKind">
          <option value="">Not sure yet</option>
          ${CaseKinds.list().map(k => `<option value="${esc(k.id)}"${answers.caseKind === k.id ? " selected" : ""}>${esc(k.label)}: ${esc(k.detail)}</option>`).join("")}
        </select></label>
        ${guess && !caseData.caseInfo?.caseKind ? `<p class="muted guided-kind-guess">${esc(guess.reason)}</p>` : ""}
        <label class="guided-option"><input type="checkbox" name="guidedSmallClaims"${answers.smallClaims ? " checked" : ""}>
          <span><strong>It's a small claims case</strong><span class="muted">Shows the tools small claims uses: the limit check, statement of claim and hearing kit.</span></span></label>`;
    }
    if (id === "papers" && !MatterType.isCourt(caseData)) return `
        <p>Add the records for this matter: contracts, letters, receipts, photos, statements, applications. SuperSuit reads them so you can search them and find dates and amounts.</p>
        <div class="guided-choices"><button type="button" class="btn btn-primary" data-upload="evidence">Upload records</button></div>
        <input type="file" data-file="evidence" hidden multiple>
        <p class="muted" data-upload-status role="status">${uploaded ? `${uploaded} file${uploaded === 1 ? "" : "s"} added.` : "PDFs, Word files, photos and scans all work."}</p>`;
    if (id === "papers") {
      const complaint = CaseDocs.complaint(caseData);
      const hasComplaint = Boolean(complaint?.pages?.length);
      return `
        <p>Start with the complaint: the paper that started the case. SuperSuit can read its numbered paragraphs into your list of facts and its counts into your claims. You review everything before it's added.</p>
        <div class="guided-choices">
          <button type="button" class="btn ${hasComplaint ? "" : "btn-primary"}" data-upload="complaint">${hasComplaint ? "Add more complaint pages" : "Upload the complaint"}</button>
          ${hasComplaint ? `<button type="button" class="btn btn-primary" data-read-complaint>Read the complaint into facts and counts</button>` : ""}
          <button type="button" class="btn" data-upload="evidence">Upload other papers or evidence</button>
        </div>
        <input type="file" data-file="complaint" hidden multiple accept=".pdf,.doc,.docx,.txt,image/*">
        <input type="file" data-file="evidence" hidden multiple>
        <p class="muted" data-upload-status role="status">${uploaded ? `${uploaded} file${uploaded === 1 ? "" : "s"} added.` : "PDFs, Word files, photos and scans all work. You can add more any time from the Documents panel."}</p>`;
    }
    if (id === "ai") return `
      <p>SuperSuit works without AI. With an AI model it can also read scanned pages, pull facts out of papers and answer questions about your case file.</p>
      <p>You choose where it runs: <strong>on your own computer</strong> with LM Studio (nothing leaves your machine), or with a <strong>cloud provider</strong> using your own key.</p>
      <p class="guided-ai-status" data-ai-status>${aiAvailable ? "An AI model is connected." : "No AI model is connected yet."}</p>
      <div class="guided-choices"><button type="button" class="btn" data-ai-settings>Open AI settings</button></div>`;
    const kind = CaseKinds.current(caseData);
    const kindHtml = kind && kind.id !== "other" ? `<p>For ${esc(kind.label.toLowerCase())} cases, the <strong>${esc(kind.tool)}</strong> tool keeps the dates, amounts and letters for that kind of case in one place.</p>
      <div class="guided-choices"><button type="button" class="btn btn-primary" data-kind-tool>Open ${esc(kind.tool)}</button></div>` : "";
    return `
      ${kindHtml}
      <p>Your case is set up. From here you can add papers and evidence, enter facts and dates, and organize discovery, all in one place.</p>
      <p class="muted">You can open this guide again from Case → Guided start.</p>
      <p>No papers yet? <strong>Case interview</strong> asks you about what happened, one question at a time, and turns your answers into facts, people and evidence to collect.</p>
      <div class="guided-choices"><button type="button" class="btn btn-primary" data-tour>Show me around</button> <button type="button" class="btn" data-interview>Tell me what happened</button></div>`;
  };

  const readAnswers = () => {
    const side = wrap.querySelector('input[name="guidedSide"]:checked');
    if (side) answers.side = side.value;
    const matter = wrap.querySelector('input[name="guidedMatter"]:checked');
    if (matter) answers.matter = matter.value;
    const sc = wrap.querySelector('input[name="guidedSmallClaims"]');
    if (sc) answers.smallClaims = sc.checked;
    wrap.querySelectorAll("[data-answer]").forEach(el => { answers[el.dataset.answer] = el.value; });
  };

  const saveAnswers = () => {
    readAnswers();
    if (answers.matter && answers.matter !== MatterType.of(caseData)) setMatterType(answers.matter);
    if (answers.matter !== "lawsuit") return;
    const before = JSON.stringify([caseData.partyRole, caseData.caseInfo]);
    const probe = JSON.parse(JSON.stringify({ partyRole: caseData.partyRole, caseInfo: caseData.caseInfo || {} }));
    const kindChanged = str(caseData.caseInfo?.caseKind) !== str(answers.caseKind);
    if (!GuidedStart.apply(probe, answers).length && !kindChanged) return;
    checkpointCase("entering the case details in the guided start");
    GuidedStart.apply(caseData, answers);
    if (kindChanged) CaseKinds.set(caseData, answers.caseKind);
    if (JSON.stringify([caseData.partyRole, caseData.caseInfo]) !== before) { saveCaseState(); renderAll(); }
  };

  const upload = async (input, kind) => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    const status = wrap.querySelector("[data-upload-status]");
    if (status) status.textContent = `Adding ${files.length} file${files.length === 1 ? "" : "s"}…`;
    const before = new Set(CaseDocs.ofKind(caseData, "exhibit"));
    await handleFiles(files, "exhibits");
    const added = CaseDocs.ofKind(caseData, "exhibit").filter(d => !before.has(d));
    if (kind === "complaint" && added.length) {
      checkpointCase("marking the uploaded complaint");
      added.forEach(doc => CaseDocs.setKind(caseData, doc, "complaint"));
      saveCaseState();
      renderAllNow();
    }
    uploaded += added.length;
    draw();
  };

  const draw = () => {
    const last = step === steps.length - 1;
    wrap.innerHTML = `${progress()}<h3 class="guided-title">${esc(steps[step].title)}</h3><div class="guided-body">${body()}</div>
      <div class="guided-nav">
        ${step > 0 ? `<button type="button" class="btn" data-back>Back</button>` : ""}
        <span class="guided-spacer"></span>
        ${last ? `<button type="button" class="btn btn-primary" data-finish>Done</button>` : `<button type="button" class="btn btn-primary" data-next>${step === 0 ? "Start" : "Next"}</button>`}
      </div>`;
    const on = (sel, fn) => wrap.querySelectorAll(sel).forEach(el => el.addEventListener("click", fn));
    on("[data-next]", () => { if (steps[step].id === "case") saveAnswers(); step++; draw(); });
    on("[data-back]", () => { if (steps[step].id === "case") readAnswers(); step--; draw(); });
    on("[data-finish]", () => finish("done"));
    on("[data-sample]", e => { finish("sample"); loadSampleMatter(e.currentTarget.dataset.sample); });
    on("[data-upload]", e => wrap.querySelector(`[data-file="${e.currentTarget.dataset.upload}"]`).click());
    wrap.querySelectorAll('input[name="guidedMatter"]').forEach(r => r.addEventListener("change", () => { readAnswers(); draw(); }));
    wrap.querySelectorAll("[data-file]").forEach(input => input.addEventListener("change", () => upload(input, input.dataset.file)));
    on("[data-read-complaint]", () => ingestComplaint());
    on("[data-ai-settings]", async () => {
      await openAiSettings();
      await checkAiAvailability();
      draw();
    });
    on("[data-tour]", () => { finish("tour"); setTimeout(() => startGuidedTour(), 50); });
    on("[data-kind-tool]", () => {
      const kind = CaseKinds.current(caseData);
      finish("kind");
      if (kind && typeof window[kind.open] === "function") setTimeout(() => window[kind.open](), 50);
    });
    on("[data-interview]", () => { finish("interview"); setTimeout(() => openCaseInterview(), 50); });
    const first = wrap.querySelector(".guided-body input, .guided-body select, [data-next], [data-finish]");
    if (first) first.focus();
  };

  draw();
  try { localStorage.setItem("opencase.guidedStart", "opened"); } catch {}
  const result = await openDialog({ title: "Guided start", content: wrap, actions: [{ label: "Close", value: "close" }] });
  if (steps[step] && steps[step].id === "case") saveAnswers();
  renderAll();
  return result;
};
