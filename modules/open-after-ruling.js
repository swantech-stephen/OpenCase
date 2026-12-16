// Function Module: openAfterRuling, draftAfterRulingMotion (after a ruling against you). The logic is in after-ruling.js.

/** The motion for the ruling's chosen path, as a draft; returns it */
window.draftAfterRulingMotion = function draftAfterRulingMotion(id) {
  const r = AfterRuling.find(caseData, id);
  if (!r) return null;
  const ctx = getDocumentContext();
  const role = (caseData.partyRole || "PLAINTIFF") === "DEFENDANT" ? "Defendant" : "Plaintiff";
  const title = AfterRuling.title(r);
  const body = AfterRuling.motionHtml(caseData, r, { fmt: d => DiscoveryResponse.formatDate(d), role, we: ctx.activeParty || "" });
  const sign = `<p style="margin-top: 24pt;">Respectfully submitted,<br><br>____________________________________<br>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>`;
  createDraft("after-ruling", title,
    `<div data-template="after-ruling" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2;">${docCaption(ctx, title.toUpperCase())}<h2 style="text-align: center; font-size: 12pt;">${esc(title.toUpperCase())}</h2>${body}${sign}${docCertificateOfService(ctx, title)}</div>`);
  return caseData.drafts[0];
};

window.openAfterRuling = function openAfterRuling() {
  const content = document.createElement("div");
  content.className = "after-ruling";
  const done = openDialog({ title: "After a ruling", content, actions: [{ label: "Close", value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);
  let error = "", groundError = {};

  const when = (p, today) => {
    if (!p.due) return p.cite ? "check your court's rules for the time" : "look up your court's rule now";
    const n = Math.round((Date.parse(`${p.due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    return `by ${fmt(p.due)} (${n < 0 ? `${-n} days ago` : n === 0 ? "today" : `${n} days left`})`;
  };

  const render = () => {
    const today = DiscoveryResponse.todayIso();
    const rows = AfterRuling.list(caseData);
    content.innerHTML = `
      <p class="ar-intro">When the judge rules against you, the time to respond is short and counts from the day the order or judgment was <strong>entered</strong> on the docket. Here's what you can ask for and by when. Whether to grant it is up to the court; for a final judgment, consider getting a lawyer's view quickly.</p>
      ${rows.map(r => {
        const paths = AfterRuling.paths(caseData, r);
        if (!r.path && paths[0]) r.path = paths[0].id;
        return `<section class="ar-ruling" data-ar-id="${esc(r.id)}">
          <h3>${esc(r.title)} <span class="ar-meta">${r.kind === "judgment" ? "judgment" : "order"}, entered ${esc(fmt(r.enteredOn))}${r.filedOn ? ` · motion filed ${esc(fmt(r.filedOn))}` : ""}</span></h3>
          <ul class="ar-paths">${paths.map(p => `<li class="${p.due && p.due < today ? "ar-past" : ""}">
            <label><input type="radio" name="ar-path-${esc(r.id)}" value="${esc(p.id)}" data-ar-path${p.id === r.path ? " checked" : ""}> <strong>${esc(p.label)}</strong> ${esc(when(p, today))}</label>
            <div class="ar-explain">${esc(p.explain)}${p.cite ? ` <span class="ar-cite">${esc(p.cite)}</span>` : ""}</div></li>`).join("")}</ul>
          <div class="ar-grounds"><strong>What's wrong with it</strong>
            ${r.grounds.length ? `<ol>${r.grounds.map((g, i) => `<li><em>${esc(AfterRuling.GROUNDS[g.type].label)}:</em> ${esc(g.text)} <button type="button" class="btn btn-small" data-ar-ground-remove="${i}" aria-label="Remove">✕</button></li>`).join("")}</ol>` : `<p class="field-hint">Courts reconsider for specific reasons, not to hear the same argument again. Name each error.</p>`}
            <div class="ar-ground-form">
              <select data-ar-ground-type aria-label="Reason">${Object.entries(AfterRuling.GROUNDS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("")}</select>
              <textarea data-ar-ground-text rows="2" placeholder="What the order says, what it should have said, and where the record shows it"></textarea>
              ${groundError[r.id] ? `<p class="notice-error" role="alert">${esc(groundError[r.id])}</p>` : ""}
              <button type="button" class="btn btn-small" data-ar-ground-add>Add reason</button>
            </div>
          </div>
          <div class="ar-row-actions">
            <button type="button" class="btn btn-primary btn-small" data-ar-draft>Draft the motion</button>
            <label>Filed on <input type="date" data-ar-filed value="${esc(r.filedOn)}"></label>
            <button type="button" class="btn btn-small" data-ar-remove>Remove</button>
          </div>
        </section>`;
      }).join("")}
      <fieldset class="ar-form"><legend>A ruling against you</legend>
        <label>Which order or judgment <input data-ar-title placeholder="e.g. Order denying motion to compel"></label>
        <div class="ar-two">
          <label>It is <select data-ar-kind><option value="order">An order (the case goes on)</option><option value="judgment">A judgment (it ends the case)</option></select></label>
          <label>Entered on <input type="date" data-ar-entered></label>
        </div>
        <label>What it decided (optional) <textarea data-ar-summary rows="2" placeholder="e.g. denied the motion to compel because the requests were overbroad."></textarea></label>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-ar-add>Add ruling</button>
      </fieldset>`;
  };
  render();

  content.addEventListener("change", ev => {
    const sec = ev.target.closest("[data-ar-id]");
    if (!sec) return;
    const id = sec.dataset.arId;
    if (ev.target.matches("[data-ar-path]")) AfterRuling.edit(caseData, id, { path: ev.target.value });
    else if (ev.target.matches("[data-ar-filed]")) { AfterRuling.edit(caseData, id, { filedOn: ev.target.value }); renderAll?.(); }
    else return;
    saveCaseState(); render();
  });
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.matches("[data-ar-add]")) {
      const v = s => content.querySelector(s).value;
      const res = AfterRuling.add(caseData, { title: v("[data-ar-title]"), kind: v("[data-ar-kind]"), enteredOn: v("[data-ar-entered]"), summary: v("[data-ar-summary]") });
      error = res.error || "";
      if (!res.error) { saveCaseState(); renderAll?.(); notify?.("Ruling added. Its time limit is on your deadlines."); }
      render(); return;
    }
    const sec = btn.closest("[data-ar-id]");
    if (!sec) return;
    const id = sec.dataset.arId;
    if (btn.matches("[data-ar-ground-add]")) {
      const res = AfterRuling.addGround(caseData, id, sec.querySelector("[data-ar-ground-type]").value, sec.querySelector("[data-ar-ground-text]").value);
      groundError[id] = res.error || "";
      if (!res.error) saveCaseState();
      render();
    } else if (btn.matches("[data-ar-ground-remove]")) {
      AfterRuling.find(caseData, id).grounds.splice(Number(btn.dataset.arGroundRemove), 1); saveCaseState(); render();
    } else if (btn.matches("[data-ar-draft]")) { draftAfterRulingMotion(id); saveCaseState(); renderAll?.(); notify?.("Motion added to your drafts."); }
    else if (btn.matches("[data-ar-remove]")) { AfterRuling.remove(caseData, id); saveCaseState(); renderAll?.(); render(); }
  });
  return done;
};
