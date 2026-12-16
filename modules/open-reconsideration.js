// Ask the judge to reconsider (#532): the window for motions after a ruling or verdict. Logic in reconsideration.js.
const rcEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rcToday = () => new Date().toISOString().slice(0, 10);

window.addReconsideration = function addReconsideration(fields) {
  const m = Reconsideration.add(caseData, fields || {});
  saveCaseState(); renderAll();
  return m;
};

window.updateReconsideration = function updateReconsideration(id, fields) {
  const m = Reconsideration.update(caseData, id, fields || {});
  if (m) { saveCaseState(); renderAll(); }
  return m;
};

window.addReconsiderationGround = function addReconsiderationGround(id, ground) {
  const g = Reconsideration.addGround(caseData, id, ground || {});
  if (g) saveCaseState();
  return g;
};

window.draftReconsideration = function draftReconsideration(id, { order = false } = {}) {
  const m = Reconsideration.get(caseData, id);
  if (!m) return { error: "No such motion." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const k = Reconsideration.KINDS[m.kind];
  const title = order ? `[PROPOSED] ORDER ON ${k.title.toUpperCase()}` : k.title.toUpperCase();
  const inner = order ? Reconsideration.proposedOrder(caseData, m) : Reconsideration.body(caseData, m, { filer: ctx.activeParty || "The movant" });
  createDraft(order ? "reconsideration-order" : "reconsideration", order ? `Proposed Order on ${k.title}` : k.title,
    `<div data-template="reconsideration" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${inner}${order ? "" : chrome.signatureBlock(ctx) + chrome.certificateOfService(ctx, k.title)}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], issues: Reconsideration.check(caseData, m, { today: rcToday() }) };
};

window.openReconsideration = function openReconsideration() {
  const R = Reconsideration;
  const wrap = document.createElement("div");
  wrap.className = "rc";
  const docs = () => CaseDocs.exhibits(caseData).map(x => ({ v: x.id, label: `${x.id}${x.name ? `: ${x.name}` : ""}` }));
  const kindOpts = sel => Object.entries(R.KINDS).map(([id, k]) => `<option value="${id}"${id === sel ? " selected" : ""}>${rcEsc(k.label)}</option>`).join("");
  const card = m => {
    const d = R.deadline(caseData, m), issues = R.check(caseData, m, { today: rcToday() }), gs = R.groundsFor(m.kind);
    return `<section class="rc-card" data-m="${m.id}">
      <div class="rc-head"><select class="field-input" name="kind" aria-label="Kind of motion">${kindOpts(m.kind)}</select>
        <button type="button" class="btn-action btn-danger" data-act="remove" aria-label="Delete ${rcEsc(m.id)}">✕</button></div>
      <div class="rc-grid">
        <label>Ruling or judgment <input class="field-input" name="title" value="${rcEsc(m.ruling.title)}" placeholder="Order denying motion to compel"></label>
        <label>Entered on <input type="date" class="field-input" name="date" value="${rcEsc(m.ruling.date)}"></label>
        <label>Days to file <input type="number" min="1" class="field-input" name="days" value="${m.days || ""}" placeholder="${d.days || "from your rule"}"></label>
      </div>
      <label>What the ruling says (its own words) <textarea class="field-input" name="quote" rows="2">${rcEsc(m.ruling.quote)}</textarea></label>
      <p class="rc-deadline" role="status">${d.due ? `File by <strong>${rcEsc(d.due)}</strong>${d.rolled ? ` (moved from ${rcEsc(d.rolled)})` : ""}` : d.missing === "date" ? "Enter the date the ruling was entered." : "No fixed period here: enter the days from your court's rule."}${d.cite ? ` · ${rcEsc(d.cite)}` : ""}. ${rcEsc(d.note)}</p>
      ${d.appeal ? `<p class="rc-appeal"><strong>Appeal deadline:</strong> ${rcEsc(d.appeal)}</p>` : ""}
      <h4>Grounds</h4>
      <ol class="rc-grounds">${m.grounds.map(g => `<li><strong>${rcEsc((R.GROUNDS[g.kind] || {}).label || g.kind)}</strong>: ${rcEsc(g.text)}${g.cites.length ? ` <span class="muted">(${rcEsc(g.cites.join("; "))})</span>` : ""}
        <button type="button" class="btn-action" data-act="drop-ground" data-g="${g.id}" aria-label="Remove ground">✕</button></li>`).join("")}</ol>
      <div class="rc-add-ground">
        <select class="field-input" name="gkind" aria-label="Ground">${gs.map(g => `<option value="${g.id}">${rcEsc(g.label)}</option>`).join("")}</select>
        <p class="field-hint rc-ask">${rcEsc(gs[0] ? gs[0].ask : "")}</p>
        <textarea class="field-input" name="gtext" rows="2" placeholder="Explain it"></textarea>
        <input class="field-input" name="gcites" list="rc-cites" placeholder="Record cites, separated by ; (Exhibit 3; Tr. 12:4-9)">
        <button type="button" class="btn" data-act="add-ground">Add ground</button>
      </div>
      ${issues.length ? `<ul class="rc-issues">${issues.map(i => `<li class="rc-${i.level}">${rcEsc(i.text)}</li>`).join("")}</ul>` : `<p class="rc-ok">Ready to draft.</p>`}
      <label>Relief requested (optional) <input class="field-input" name="relief" value="${rcEsc(m.relief)}"></label>
      <div class="rc-actions"><button type="button" class="btn btn-primary" data-act="draft">Draft the motion</button>
        <button type="button" class="btn" data-act="order">Draft a proposed order</button>
        <label>Filed on <input type="date" class="field-input" name="filedOn" value="${rcEsc(m.filedOn)}"></label></div>
    </section>`;
  };
  const draw = () => {
    const ms = R.list(caseData);
    wrap.innerHTML = `<p class="field-hint">After a ruling or verdict you disagree with, you can usually ask the same judge to look again, but the window is short and some of these motions change the time to appeal. ${rcEsc(R.CHECK)}</p>
      <div class="rc-new"><select class="field-input" name="newKind" aria-label="New motion">${kindOpts("reconsider")}</select>
        <button type="button" class="btn btn-primary" data-act="new">Start a motion</button></div>
      <datalist id="rc-cites">${docs().map(o => `<option value="${rcEsc(o.v)}">${rcEsc(o.label)}</option>`).join("")}</datalist>
      ${ms.length ? ms.map(card).join("") : `<p class="muted">No motions yet.</p>`}`;
  };
  const fieldOf = el => el.closest("[data-m]")?.dataset.m;
  wrap.addEventListener("change", ev => {
    const el = ev.target, id = fieldOf(el);
    if (!id) return;
    if (el.name === "gkind") { el.closest(".rc-add-ground").querySelector(".rc-ask").textContent = (R.GROUNDS[el.value] || {}).ask || ""; return; }
    if (["gtext", "gcites"].includes(el.name)) return;
    const f = el.name === "title" || el.name === "date" || el.name === "quote" ? { ruling: { [el.name]: el.value } } : { [el.name]: el.value };
    updateReconsideration(id, f);
    draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    const id = fieldOf(b), act = b.dataset.act;
    if (act === "new") { addReconsideration({ kind: wrap.querySelector("[name=newKind]").value }); return draw(); }
    if (act === "remove") { R.remove(caseData, id); saveCaseState(); renderAll(); return draw(); }
    if (act === "drop-ground") { R.removeGround(caseData, id, b.dataset.g); saveCaseState(); return draw(); }
    if (act === "add-ground") {
      const box = b.closest(".rc-add-ground");
      const g = addReconsiderationGround(id, { kind: box.querySelector("[name=gkind]").value, text: box.querySelector("[name=gtext]").value, cites: box.querySelector("[name=gcites]").value });
      if (!g) return notify("Choose a ground.", "error");
      return draw();
    }
    if (act === "draft" || act === "order") {
      const out = draftReconsideration(id, { order: act === "order" });
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      const errs = out.issues.filter(i => i.level === "error").length;
      notify(errs ? `Drafted, with ${errs} thing${errs === 1 ? "" : "s"} still to fill in.` : "Drafted. Find it under Drafts.", errs ? "warning" : "success");
    }
  });
  draw();
  openDialog({ title: "Ask the judge to reconsider", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
