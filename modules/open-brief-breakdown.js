// Function Module: openBriefBreakdown (issue #271) — Motions & trial → Break down their brief.
// Pick their motion or brief, then each claim shows Supported / Contradicted / Not in the record / Citation
// problem with the page it was checked against, and a response outline drawn from what doesn't hold up.
window.openBriefBreakdown = async function openBriefBreakdown(runId) {
  const wrap = document.createElement("div");
  wrap.className = "brief-breakdown";
  // A run id, or a document ref to break down ("Discovery 4": its latest run, else that document picked)
  const pickRef = runId && !(caseData.briefBreakdowns || []).some(r => r.id === runId) && DocBrowser.find(caseData, runId) ? DocBrowser.find(caseData, runId).ref : "";
  let current = (caseData.briefBreakdowns || []).find(r => r.id === runId || (pickRef && r.ref === pickRef)) || (pickRef ? null : (caseData.briefBreakdowns || [])[0] || null);
  let busy = false, status = "";
  const docs = DocBrowser.list(caseData);
  const pageLink = label => label ? `<button type="button" class="link-btn" data-ref="${esc(label)}">${esc(label)}</button>` : "";

  const claimHtml = c => {
    const st = BriefBreakdown.STATUS[c.status] || { label: c.status === "checking" ? "Checking…" : c.status };
    return `<li class="bb-claim is-${esc(c.status)}">
      <div class="bb-claim-head"><span class="bb-status">${esc(st.label)}</span><span class="bb-type muted">${c.type === "law" ? "Law" : "Fact"} · ${pageLink(c.page)}</span></div>
      <blockquote>${esc(c.quote)}</blockquote>
      ${c.cites.length ? `<div class="muted">They cite: ${esc(c.cites.join("; "))}</div>` : ""}
      ${c.checkedPage ? `<div class="bb-checked">Checked against ${pageLink(c.checkedPage)}: “${esc(c.checkedQuote)}”</div>` : ""}
      ${c.activity ? `<div class="muted">${esc(c.activity)}</div>` : ""}
      ${c.note ? `<div class="bb-note">${esc(c.note)}</div>` : ""}
      ${(c.citations || []).filter(x => x.url).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.citation)}</a>`).join(" · ")}
    </li>`;
  };

  const draw = () => {
    const saved = caseData.briefBreakdowns || [];
    wrap.innerHTML = `
      <p class="muted">Pick their motion or brief. Every claim of fact is checked against your record by a subagent, every claim of law through the citation check, and you get a response outline from what doesn't hold up.</p>
      <div class="bb-pick">
        <select class="field-input" data-doc aria-label="Their motion or brief">
          ${docs.map(d => `<option value="${esc(d.ref)}"${(current ? current.ref : pickRef) === d.ref ? " selected" : ""}>${esc(d.ref)}${d.title ? ` · ${esc(d.title.slice(0, 70))}` : ""}</option>`).join("")}
        </select>
        <button type="button" class="btn btn-primary" data-run${busy || !docs.length ? " disabled" : ""}>${busy ? "Working…" : "Break it down"}</button>
      </div>
      ${saved.length > 1 ? `<label class="muted">Earlier: <select class="field-input" data-saved>${saved.map(r => `<option value="${esc(r.id)}"${current && current.id === r.id ? " selected" : ""}>${esc(r.ref)} · ${esc(new Date(r.at).toLocaleString())}</option>`).join("")}</select></label>` : ""}
      ${status ? `<p class="bb-progress" role="status">${esc(status)}</p>` : ""}
      ${current ? `
        <h3 class="bb-heading">${esc(current.title)}</h3>
        <p class="muted">${esc(BriefBreakdown.summary(current.claims))}</p>
        <ol class="bb-claims">${current.claims.map(claimHtml).join("")}</ol>
        ${!busy && current.claims.length ? `<div class="bb-actions"><button type="button" class="btn" data-copy>Copy response outline</button><button type="button" class="btn" data-download>Download outline</button><button type="button" class="btn btn-primary" data-respond>Draft the response</button></div>` : ""}` : ""}`;
    wrap.querySelectorAll("[data-ref]").forEach(b => b.addEventListener("click", () => goToExhibitRef(b.dataset.ref)));
    const saved2 = wrap.querySelector("[data-saved]");
    if (saved2) saved2.addEventListener("change", () => { current = (caseData.briefBreakdowns || []).find(r => r.id === saved2.value) || current; draw(); });
    const runBtn = wrap.querySelector("[data-run]");
    if (runBtn) runBtn.addEventListener("click", async () => {
      busy = true; status = "Starting…"; current = null; draw();
      try {
        current = await runBriefBreakdown(wrap.querySelector("[data-doc]").value, { onProgress: (text, run) => { status = text; current = run; draw(); } });
        status = current.claims.length ? "" : "No claims were found in that document.";
      } catch (err) { status = err.message; }
      busy = false; draw();
    });
    wrap.querySelector("[data-respond]")?.addEventListener("click", () => openMotionBuilder("respond", current.ref));
    const copy = wrap.querySelector("[data-copy]");
    if (copy) copy.addEventListener("click", async () => { await navigator.clipboard.writeText(BriefBreakdown.outline(current)).catch(() => {}); notify("Response outline copied."); });
    const dl = wrap.querySelector("[data-download]");
    if (dl) dl.addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([BriefBreakdown.outline(current)], { type: "text/plain" }));
      a.download = `response-outline-${current.ref.replace(/\W+/g, "-").toLowerCase()}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };
  draw();
  await openDialog({ title: "Break down their brief", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
