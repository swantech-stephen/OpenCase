// Function Module: Ask for a mistrial (#746). Trial → Ask for a mistrial: log what happened in front of the jury,
// what was asked (objection, curative instruction, mistrial) and the ruling; a short script and the written motion.
window.miEsc = function miEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.miOpts = function miOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" }; };
window.miToday = function miToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

window.draftMistrialMotion = function draftMistrialMotion(id) {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), heading = "MOTION FOR MISTRIAL", body = Mistrial.motionHtml(caseData, id, miOpts());
  if (!body) return { error: `No event ${id}.` };
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft("motion", "Motion for Mistrial", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title: "Motion for Mistrial", id: draft && draft.id };
};

window.renderMistrial = function renderMistrial(wrap) {
  const X = Mistrial, e = miEsc, o = miOpts(), rows = X.review(caseData, o);
  const sel = (obj, cur, f) => `<select class="field-input" data-mi-f="${f}">${Object.entries(obj).map(([k, v]) => `<option value="${e(k)}"${k === cur ? " selected" : ""}>${e(v)}</option>`).join("")}</select>`;
  wrap.innerHTML = `
    <p class="field-hint">When something reaches the jury that an instruction can't undo, object right away, ask to be heard outside the jury's presence, and move for a mistrial. Waiting usually waives it.</p>
    ${rows.map(r => `<div class="mi-row mi-${e(r.status)}" data-mi="${e(r.id)}">
      <div class="mi-head"><strong>${e(X.KINDS[r.kind])}</strong><span class="field-hint">${e(r.day)}${r.time ? ` ${e(r.time)}` : ""}</span></div>
      <p class="mi-what">${e(r.what)}${r.who ? ` <span class="field-hint">(${e(r.who)})</span>` : ""}</p>
      <div class="mi-fields">
        <label>Objected on <input type="date" class="field-input" data-mi-f="objectedOn" value="${e(r.objectedOn)}"></label>
        <label>Curative instruction ${sel(X.CURATIVE, r.curative, "curative")}</label>
        <label>Moved for mistrial on <input type="date" class="field-input" data-mi-f="motionOn" value="${e(r.motionOn)}"></label>
        <label>Ruling ${sel(X.RULINGS, r.ruling, "ruling")}</label>
        ${r.curative === "given" && r.motionOn ? `<label>Renewed on <input type="date" class="field-input" data-mi-f="renewedOn" value="${e(r.renewedOn)}"></label>` : ""}
      </div>
      <p class="mi-next">${e(r.next)}</p>
      <div class="mi-actions"><button type="button" class="btn btn-small" data-mi-script>Copy what to say</button><button type="button" class="btn btn-small" data-mi-draft>Draft the written motion</button><button type="button" class="btn btn-small btn-link" data-mi-remove>Remove</button></div>
    </div>`).join("")}
    <fieldset class="mi-new"><legend>Log what happened</legend>
      <label>Kind ${sel(X.KINDS, "other", "kind").replace('data-mi-f="kind"', "data-mi-new-kind")}</label>
      <label>When <input type="date" class="field-input" data-mi-new-day value="${e(miToday())}"></label>
      <label class="mi-wide">What the jury saw or heard <textarea class="field-input" rows="2" data-mi-new-what placeholder="e.g. Their lawyer told the jury my insurance already paid for the repairs"></textarea></label>
      <label>Who <input class="field-input" data-mi-new-who placeholder="e.g. Defense counsel in opening"></label>
      <div class="mi-remedies field-hint" data-mi-remedies>${X.remedies("other").map(t => `<p>${e(t)}</p>`).join("")}</div>
      <button type="button" class="btn btn-primary" data-mi-add>Log it</button>
    </fieldset>
    <div class="mi-warn">${X.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="mi-actions"><button type="button" class="btn btn-small" data-mi-errors>Trial errors for a new trial or appeal</button></div>`;
};

window.openMistrial = async function openMistrial() {
  const wrap = document.createElement("div");
  wrap.className = "mistrial";
  const draw = () => renderMistrial(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, row = t.closest("[data-mi]");
    if (t.hasAttribute("data-mi-new-kind")) { wrap.querySelector("[data-mi-remedies]").innerHTML = Mistrial.remedies(t.value).map(x => `<p>${miEsc(x)}</p>`).join(""); return; }
    if (!row || !t.dataset.miF) return;
    Mistrial.edit(caseData, row.dataset.mi, { [t.dataset.miF]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const row = btn.closest("[data-mi]");
    if (btn.hasAttribute("data-mi-add")) {
      const q = s => wrap.querySelector(s).value;
      const r = Mistrial.add(caseData, { kind: q("[data-mi-new-kind]"), day: q("[data-mi-new-day]"), what: q("[data-mi-new-what]"), who: q("[data-mi-new-who]") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    } else if (btn.hasAttribute("data-mi-script") && row) navigator.clipboard?.writeText(Mistrial.scriptText(caseData, row.dataset.mi, miOpts())).then(() => notify("Copied.", "success"), () => {});
    else if (btn.hasAttribute("data-mi-draft") && row) { const r = draftMistrialMotion(row.dataset.mi); if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); }
    else if (btn.hasAttribute("data-mi-remove") && row) { Mistrial.remove(caseData, row.dataset.mi); saveCaseState(); draw(); }
    else if (btn.hasAttribute("data-mi-errors")) { wrap.closest("dialog")?.close(); openTrialErrors(); }
  });
  await openDialog({ title: "Ask for a mistrial", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
