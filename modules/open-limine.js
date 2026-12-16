// Motions in limine (#501): topics from the case, the motion and proposed order, and the rulings. Logic in limine.js.
const mlEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.addLimineTopic = function addLimineTopic(fields) {
  const r = Limine.add(caseData, fields || {});
  if (r.motion) { saveCaseState(); renderAll(); }
  return r;
};

window.ruleOnLimine = function ruleOnLimine(id, ruling) {
  const r = Limine.rule(caseData, id, ruling || {});
  if (r.motion) { saveCaseState(); renderAll(); }
  return r;
};

window.draftLimine = function draftLimine({ ids, order = false } = {}) {
  const ms = Limine.list(caseData).filter(m => !ids || ids.includes(m.id));
  if (!ms.length) return { error: "Add a topic first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const one = ms.length === 1;
  const name = one ? `Motion in Limine: ${ms[0].what.slice(0, 60)}` : "Omnibus Motion in Limine";
  const title = order ? "[PROPOSED] ORDER ON MOTION IN LIMINE" : one ? "MOTION IN LIMINE" : "OMNIBUS MOTION IN LIMINE";
  const sel = ms.map(m => m.id);
  const inner = order ? Limine.proposedOrder(caseData, { ids: sel }) : Limine.body(caseData, { ids: sel, filer: ctx.activeParty || "The movant" });
  createDraft(order ? "limine-order" : "limine", order ? `Proposed Order on ${name}` : name,
    `<div data-template="limine" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${inner}${order ? "" : chrome.signatureBlock(ctx) + chrome.certificateOfService(ctx, one ? "Motion in Limine" : "Omnibus Motion in Limine")}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], issues: ms.flatMap(m => Limine.check(m).map(t => `${m.id}: ${t}`)) };
};

window.printLimineRulings = function printLimineRulings() {
  const html = Limine.rulingsHtml(caseData);
  if (!html) return notify("No motions in limine yet.", "warning");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print.", "error");
  w.document.write(`<!doctype html><title>Rulings in limine</title><style>body{font-family:Georgia,serif;margin:32px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px;text-align:left;vertical-align:top}</style>${html}`);
  w.document.close(); w.focus(); w.print();
};

window.openLimine = function openLimine() {
  const L = Limine;
  const wrap = document.createElement("div");
  wrap.className = "ml";
  const law = () => L.lawOf(caseData);
  const groundOpts = sel => Object.entries(L.GROUNDS).map(([id, g]) => `<option value="${id}"${id === sel ? " selected" : ""}>${mlEsc(g.label)}</option>`).join("");
  const draw = () => {
    const ms = L.list(caseData), sug = L.suggest(caseData), closed = (caseData.limine && caseData.limine.discoveryClosedOn) || "";
    wrap.innerHTML = `<p class="field-hint">Before trial you can ask the judge to rule on evidence ahead of time: keep something out, or confirm something gets in. ${mlEsc(L.CHECK)}</p>
      <label class="ml-closed">Discovery closed on <input type="date" class="field-input" name="closed" value="${mlEsc(closed)}"> <span class="field-hint">to find productions that came late</span></label>
      ${sug.length ? `<h4>Found in the case</h4><ul class="ml-suggest">${sug.map((t, i) => `<li><strong>${mlEsc(L.GROUNDS[t.ground].label)}:</strong> ${mlEsc(t.what)}<br><span class="field-hint">${mlEsc(t.why)}</span>
        <button type="button" class="btn" data-sug="${i}">Add</button></li>`).join("")}</ul>` : ""}
      <details class="ml-add"${ms.length || sug.length ? "" : " open"}><summary>Add a topic</summary>
        <div class="ml-form"><select class="field-input" name="ground" aria-label="Ground">${groundOpts("prejudice")}</select>
          <input class="field-input" name="what" placeholder="What evidence (for example, Plaintiff's 2015 arrest)">
          <textarea class="field-input" name="why" rows="2" placeholder="Why, from the record"></textarea>
          <input class="field-input" name="cites" placeholder="Record cites, separated by ; (Exhibit 3; Answer p. 2)">
          <button type="button" class="btn" data-act="add">Add topic</button></div></details>
      ${ms.length ? `<h4>Topics</h4><table class="ml-table"><thead><tr><th><input type="checkbox" class="ml-all" aria-label="Select all" checked></th><th>Topic</th><th>Rule</th><th>Ruling</th><th></th></tr></thead><tbody>
        ${ms.map(m => { const issues = L.check(m); return `<tr data-m="${m.id}"><td><input type="checkbox" class="ml-pick" aria-label="Include ${mlEsc(m.id)}" checked></td>
          <td><strong>${m.direction === "admit" ? "Admit" : "Exclude"}:</strong> ${mlEsc(m.what)}${m.cites.length ? `<br><span class="field-hint">${mlEsc(m.cites.join("; "))}</span>` : ""}${issues.length ? `<br><span class="ml-issue">${mlEsc(issues.join(" "))}</span>` : ""}</td>
          <td>${mlEsc(L.ruleFor(m.ground, law()))}</td>
          <td><select class="field-input" name="result" aria-label="Ruling on ${mlEsc(m.id)}">${Object.entries(L.RESULTS).map(([k, v]) => `<option value="${k}"${k === m.ruling.result ? " selected" : ""}>${mlEsc(v)}</option>`).join("")}</select>
            <input type="date" class="field-input" name="rdate" value="${mlEsc(m.ruling.date)}" aria-label="Ruling date">
            <input class="field-input" name="rnotes" value="${mlEsc(m.ruling.notes)}" placeholder="What the judge said" aria-label="Ruling notes"></td>
          <td><button type="button" class="btn-action btn-danger" data-act="remove" aria-label="Delete ${mlEsc(m.id)}">✕</button></td></tr>`; }).join("")}
        </tbody></table>
        <div class="ml-actions"><button type="button" class="btn btn-primary" data-act="draft">Draft the motion</button>
          <button type="button" class="btn" data-act="order">Draft a proposed order</button>
          <button type="button" class="btn" data-act="print">Print the rulings</button></div>` : `<p class="muted">No topics yet.</p>`}`;
  };
  const picked = () => [...wrap.querySelectorAll("tr[data-m]")].filter(tr => tr.querySelector(".ml-pick").checked).map(tr => tr.dataset.m);
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.name === "closed") { Limine.state(caseData).discoveryClosedOn = el.value; saveCaseState(); return draw(); }
    if (el.classList.contains("ml-all")) { wrap.querySelectorAll(".ml-pick").forEach(b => { b.checked = el.checked; }); return; }
    const tr = el.closest("tr[data-m]");
    if (tr && ["result", "rdate", "rnotes"].includes(el.name)) {
      ruleOnLimine(tr.dataset.m, { result: tr.querySelector("[name=result]").value, date: tr.querySelector("[name=rdate]").value, notes: tr.querySelector("[name=rnotes]").value });
    }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.sug != null) {
      const r = addLimineTopic(Limine.suggest(caseData)[Number(b.dataset.sug)]);
      if (r.error) notify(r.error, "error");
      return draw();
    }
    const act = b.dataset.act;
    if (act === "add") {
      const f = wrap.querySelector(".ml-form");
      const r = addLimineTopic({ ground: f.querySelector("[name=ground]").value, what: f.querySelector("[name=what]").value, why: f.querySelector("[name=why]").value, cites: f.querySelector("[name=cites]").value });
      if (r.error) return notify(r.error, "error");
      return draw();
    }
    if (act === "remove") { Limine.remove(caseData, b.closest("tr").dataset.m); saveCaseState(); renderAll(); return draw(); }
    if (act === "print") return printLimineRulings();
    if (act === "draft" || act === "order") {
      const ids = picked();
      if (!ids.length) return notify("Tick at least one topic.", "error");
      const out = draftLimine({ ids, order: act === "order" });
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      notify(out.issues.length ? `Drafted. Still to fill in: ${out.issues.join(" ")}` : "Drafted. Find it under Drafts.", out.issues.length ? "warning" : "success");
    }
  });
  draw();
  openDialog({ title: "Motions in limine", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
