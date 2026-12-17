// Function Module: Rule 12 defenses (#713). Case → Motion to dismiss (Rule 12): for the side raising defenses, the
// seven defenses with a plain question each and which are waived if left out; for the side answering a motion to
// dismiss, each argument with a response or "amend instead", and the 21-day window to amend.
window.r12Esc = function r12Esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.r12Opts = function r12Opts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Defendant" };
};

window.draftRule12 = function draftRule12() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = r12Opts(), v = Rule12.state(caseData);
  const responding = v.side === "responding";
  const title = responding ? "Response to motion to dismiss" : v.vehicle === "judgment" ? "Motion for judgment on the pleadings" : "Motion to dismiss";
  const heading = responding ? "RESPONSE IN OPPOSITION TO MOTION TO DISMISS" : title.toUpperCase();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const body = responding ? Rule12.responseHtml(caseData, o) : Rule12.outlineHtml(caseData, o);
  createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title };
};

window.renderRule12 = function renderRule12(wrap) {
  const R = Rule12, v = R.state(caseData), o = r12Opts(), e = r12Esc;
  const sel = (attr, opts, val, label) => `<select class="field-input" ${attr} aria-label="${e(label)}">${Object.entries(opts).map(([k, d]) => `<option value="${k}"${val === k ? " selected" : ""}>${e(d)}</option>`).join("")}</select>`;
  const due = R.amendDue(caseData, o);
  const moving = `
    <div class="r12-fields"><label>How you'll raise them ${sel('data-r12="vehicle"', R.VEHICLES, v.vehicle, "How")}</label>
      <label>Filed on <input type="date" class="field-input" data-r12="filedOn" value="${e(v.filedOn)}"></label></div>
    <ol class="r12-defenses">${Object.entries(R.DEFENSES).map(([k, d]) => { const s = v.defenses[k]; return `<li class="${d.waived ? "is-waivable" : ""}">
      <div class="r12-def-head"><strong>${e(d.label)}</strong> <span class="r12-tag">${d.waived ? "Lost if left out" : "Can be raised later"}</span></div>
      <p class="r12-q">${e(d.question)}</p>
      <div class="r12-def-row">${sel(`data-r12-applies="${k}"`, R.APPLIES, s.applies, `Does ${d.label} apply?`)}
        <label><input type="checkbox" data-r12-raised="${k}"${s.raised ? " checked" : ""}> Raised</label></div></li>`; }).join("")}</ol>
    <div class="r12-actions"><button type="button" class="btn btn-primary" data-r12-draft>Outline the motion</button></div>`;
  const responding = `
    <div class="r12-fields"><label>Their motion served on <input type="date" class="field-input" data-r12="servedOn" value="${e(v.servedOn)}"></label>
      <label>Amended complaint filed on <input type="date" class="field-input" data-r12="amendedOn" value="${e(v.amendedOn)}"></label></div>
    ${due && !v.amendedOn ? `<p class="r12-due">Amend without permission by ${e(due)}</p>` : ""}
    <ol class="r12-args">${v.args.map((a, i) => `<li><div class="r12-def-head"><strong>${e(R.DEFENSES[a.ground].label)}</strong>
      <label><input type="checkbox" data-r12-amend="${i}"${a.amend ? " checked" : ""}> Fix by amending</label><button type="button" class="btn btn-small" data-r12-remove="${i}" aria-label="Remove argument ${i + 1}">Remove</button></div>
      <p class="r12-q">${e(a.text)}</p>${a.amend ? "" : `<textarea class="field-input" data-r12-response="${i}" placeholder="Your response, with cites to the complaint" aria-label="Response to argument ${i + 1}">${e(a.response)}</textarea>`}</li>`).join("")}</ol>
    <div class="r12-add">${sel('data-r12-new="ground"', Object.fromEntries(Object.entries(R.DEFENSES).map(([k, d]) => [k, d.label])), "claim", "Ground")}
      <input class="field-input" data-r12-new="text" placeholder="What their motion argues" aria-label="Their argument"><button type="button" class="btn" data-r12-add>Add</button></div>
    <div class="r12-actions"><button type="button" class="btn btn-primary" data-r12-draft>Draft the response</button></div>`;
  wrap.innerHTML = `
    <p class="field-hint">Some defenses can be raised before answering the complaint. Four of them are lost for good if left out of the first motion or the answer.</p>
    <div class="r12-side" role="radiogroup" aria-label="Which side">${Object.entries(R.SIDES).map(([k, d]) => `<label><input type="radio" name="r12side" data-r12="side" value="${k}"${v.side === k ? " checked" : ""}> ${e(d)}</label>`).join("")}</div>
    ${v.side === "responding" ? responding : moving}
    ${R.warnings(caseData, o).map(t => `<p class="field-hint r12-warn">${e(t)}</p>`).join("")}`;
};

window.openRule12 = async function openRule12() {
  const wrap = document.createElement("div");
  wrap.className = "rule-12";
  const draw = () => renderRule12(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, R = Rule12;
    if (t.dataset.r12Applies) R.setDefense(caseData, t.dataset.r12Applies, { applies: t.value });
    else if (t.dataset.r12Raised) R.setDefense(caseData, t.dataset.r12Raised, { raised: t.checked });
    else if (t.dataset.r12Amend != null) R.setArg(caseData, t.dataset.r12Amend, { amend: t.checked });
    else if (t.dataset.r12Response != null) { R.setArg(caseData, t.dataset.r12Response, { response: t.value }); saveCaseState(); return; }
    else if (t.dataset.r12) R.set(caseData, { [t.dataset.r12]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-r12-add")) {
      const out = Rule12.addArg(caseData, { ground: wrap.querySelector('[data-r12-new="ground"]').value, text: wrap.querySelector('[data-r12-new="text"]').value });
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.r12Remove != null) Rule12.removeArg(caseData, btn.dataset.r12Remove);
    else if (btn.hasAttribute("data-r12-draft")) { const out = draftRule12(); notify(`Drafted: ${out.title}.`, "success"); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Motion to dismiss (Rule 12)", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
