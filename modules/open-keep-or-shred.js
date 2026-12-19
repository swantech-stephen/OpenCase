// Function Module: Keep or shred (#1122). Set how many years you keep each kind of record, see what's older than
// that, log what you shredded or archived, and put a hold on while a dispute is open. Logic in keep-or-shred.js.
window.ksEsc = function ksEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.keepOrShredFarm = function keepOrShredFarm() { return typeof recordsFarmShown === "function" ? recordsFarmShown() : true; };

window.draftKeepOrShredLog = function draftKeepOrShredLog(owner = "") {
  const title = "Records keeping and disposal log";
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${KeepOrShred.logHtml(caseData, { owner })}</div>`);
  saveCaseState();
  return { title };
};

window.renderKeepOrShred = function renderKeepOrShred(wrap) {
  const e = ksEsc, s = KeepOrShred.status(caseData, { farm: keepOrShredFarm() }), p = KeepOrShred.read(caseData);
  const held = s.hold.length > 0;
  const rows = s.rows.map(r => `<tr>
      <th scope="row">${e(r.label)}<span class="ks-sub">${r.total ? `${r.total} on file${r.oldest ? `, oldest ${e(r.oldest)}` : ""}` : "None on file"}</span></th>
      <td><input class="field-input ks-years" type="number" min="0" max="100" step="0.5" data-ks-kind="${e(r.id)}" value="${r.years || ""}" placeholder="Keep" aria-label="Years to keep ${e(r.label)}"></td>
      <td class="ks-state">${!r.years ? `<span class="ks-muted">Kept</span>` : r.older ? `<span class="ks-ready">${r.older} before ${e(r.cutoff)}</span>` : `<span class="ks-muted">None due</span>`}${r.clearedThrough ? `<span class="ks-sub">cleared through ${e(r.clearedThrough)}</span>` : ""}</td>
      <td>${r.older && !held ? `<button type="button" class="btn btn-sm" data-ks-clear="${e(r.id)}" data-ks-through="${e(r.cutoff)}" aria-label="Log ${e(r.label)} as cleared">Log cleared</button>` : ""}</td></tr>`).join("");
  const log = p.cleared.slice().sort((a, b) => b.on.localeCompare(a.on)).map(x => `<li>${e(x.on)}: ${e((KeepOrShred.KINDS.find(k => k.id === x.kind) || {}).label || x.kind)} through ${e(x.through)}, ${e(KeepOrShred.HOWS[x.how].toLowerCase())}${x.note ? ` (${e(x.note)})` : ""} <button type="button" class="btn btn-sm btn-link" data-ks-undo="${e(x.id)}" aria-label="Remove this log entry">Remove</button></li>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">Choose how many years you keep each kind of record. Blank means keep it. The periods are your choice: check what your tax preparer, lender, insurer, program or state asks of you. OpenCase never deletes anything here; this is a log of what you cleared.</p>
    <div class="ks-hold${held ? " on" : ""}">
      <label><input type="checkbox" id="ksHold"${p.hold ? " checked" : ""}> Hold: a lawsuit, claim or dispute is open or expected</label>
      <input class="field-input" id="ksHoldNote" value="${e(p.holdNote)}" placeholder="What it's about (optional)">
      ${held ? `<p>${s.hold.map(e).join(" ")} Nothing is listed as ready to clear while there's a hold; getting rid of records during a dispute can be held against you.</p>` : ""}
    </div>
    <table class="ks-table"><thead><tr><th scope="col">Kind</th><th scope="col">Years</th><th scope="col">Older than that</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="ks-log"><strong>Disposal log</strong>${log ? `<ul>${log}</ul>` : `<p class="ks-muted">Nothing cleared yet.</p>`}</div>
    <div class="ks-actions"><button type="button" class="btn btn-sm" data-ks-act="draft">Log to draft</button></div>`;
};

window.openKeepOrShred = async function openKeepOrShred() {
  const wrap = document.createElement("div");
  wrap.className = "keep-or-shred";
  const draw = () => renderKeepOrShred(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.ksKind) { const r = KeepOrShred.setYears(caseData, t.dataset.ksKind, t.value); if (r.error) notify(r.error, "error"); }
    else if (t.id === "ksHold" || t.id === "ksHoldNote") KeepOrShred.setHold(caseData, wrap.querySelector("#ksHold").checked, wrap.querySelector("#ksHoldNote").value);
    else return;
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ksClear) {
      const msg = document.createElement("p");
      msg.textContent = `Records dated through ${b.dataset.ksThrough}. How did you clear them?`;
      const how = await openDialog({ title: "Log as cleared", content: msg,
        actions: [...Object.entries(KeepOrShred.HOWS).map(([value, label]) => ({ label, value })), { label: "Cancel", value: "" }] });
      if (!how) return;
      const r = KeepOrShred.logCleared(caseData, { kind: b.dataset.ksClear, through: b.dataset.ksThrough, how });
      notify(r.error || "Logged.", r.error ? "error" : "success");
    } else if (b.dataset.ksUndo) KeepOrShred.removeCleared(caseData, b.dataset.ksUndo);
    else if (b.dataset.ksAct === "draft") { const r = draftKeepOrShredLog(""); notify(`Drafted "${r.title}".`, "success"); return; }
    else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Keep or shred", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
