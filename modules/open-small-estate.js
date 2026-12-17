// Function Module: Small estate (#821). The person who died, heirs, assets and what counts toward the state's limit,
// the waiting period, and drafts of the affidavit outline and letters to each holder. Logic in small-estate.js.
window.seEsc = function seEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the affidavit outline ("affidavit") or a letter to an asset's holder ("letter", with assetId) */
window.draftSmallEstateDoc = function draftSmallEstateDoc(which = "affidavit", assetId = "") {
  const E = SmallEstate, t = E.read(caseData);
  if (!t.name && !t.assets.length) return { error: "Enter the person who died and their assets first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  let kind, title, html;
  if (which === "affidavit") [kind, title, html] = ["brief", `Outline: small estate affidavit${t.name ? ` for ${t.name}` : ""}`, E.affidavitOutlineHtml(caseData)];
  else if (which === "letter") {
    const a = t.assets.find(x => x.id === assetId);
    if (!a) return { error: "Pick an asset." };
    [kind, title, html] = ["letter", `Letter to ${a.holder || E.KINDS[a.kind]} about ${a.description}`, E.assetLetterHtml(caseData, a.id, { name })];
  } else return { error: "Document is affidavit or letter." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderSmallEstate = function renderSmallEstate(wrap) {
  const E = SmallEstate, e = seEsc, t = E.read(caseData), r = E.review(caseData);
  const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">For collecting a loved one's property without full probate when the estate is small. The court or clerk decides; check the current limit.</p>
    <div class="se-grid">
      <label>State where they lived <select class="field-input" data-se="state"><option value="">Choose…</option>${Object.entries(E.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      <label>Name <input class="field-input" data-se="name" value="${e(t.name)}"></label>
      <label>Date of death <input type="date" class="field-input" data-se="diedOn" value="${e(t.diedOn)}"></label>
      <label>County <input class="field-input" data-se="county" value="${e(t.county)}"></label>
      <label>A will? <select class="field-input" data-se="will">${opts({ unknown: "Not sure", yes: "Yes", no: "No" }, t.will)}</select></label></div>
    <h3 class="se-h">Heirs</h3>
    <ul class="se-list">${t.heirs.map(h => `<li class="se-item se-line"><span>${e(h.name)} <span class="se-meta">${e(E.RELATIONS[h.relation])}</span></span><button type="button" class="btn btn-small" data-se-del="heirs:${e(h.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="se-add" data-se-add="heir"><input class="field-input" name="name" placeholder="Heir's name"><select class="field-input" name="relation">${opts(E.RELATIONS, "child")}</select><button type="button" class="btn" data-se-go="heir">Add</button></div>
    <h3 class="se-h">What they owned</h3>
    <ul class="se-list">${t.assets.map(a => `<li class="se-item se-line"><span><strong>${e(a.description)}</strong> <span class="se-meta">${e(E.money(a.value))}${a.holder ? ` · ${e(a.holder)}` : ""}</span></span>
      <label class="se-check"><input type="checkbox" data-se-outside="${e(a.id)}"${a.outside ? " checked" : ""}> Beneficiary or joint owner</label>
      <button type="button" class="btn btn-small" data-se-letter="${e(a.id)}">Draft letter</button><button type="button" class="btn btn-small" data-se-del="assets:${e(a.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="se-add" data-se-add="asset"><select class="field-input" name="kind">${opts(E.KINDS, "bank")}</select><input class="field-input" name="description" placeholder="Description"><input class="field-input" name="holder" placeholder="Held by (bank, employer…)"><input class="field-input" name="value" placeholder="Value" inputmode="decimal"><button type="button" class="btn" data-se-go="asset">Add</button></div>
    ${t.assets.length ? `<p class="se-total">Counts toward the limit: <strong>${e(E.money(r.total))}</strong>${r.limit != null ? ` of ${e(E.money(r.limit))}` : ""}${r.outside ? ` · passes outside probate: ${e(E.money(r.outside))}` : ""}${r.earliest ? ` · earliest date: <strong>${e(r.earliest)}</strong>` : ""}</p>` : ""}
    <div class="se-actions"><button type="button" class="btn btn-primary" data-se-doc>Draft: affidavit outline</button></div>
    <div class="se-warn">${E.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Use the court's or state's official form where there is one. Information, not legal advice.</p>`;
};

window.openSmallEstate = async function openSmallEstate() {
  const E = SmallEstate, wrap = document.createElement("div");
  wrap.className = "small-estate";
  const draw = () => renderSmallEstate(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const drafted = r => (r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"));
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.se) done(E.set(caseData, { [x.dataset.se]: x.value }));
    else if (x.dataset.seOutside) done(E.updateAsset(caseData, x.dataset.seOutside, { outside: x.checked }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-se-doc")) return drafted(draftSmallEstateDoc("affidavit"));
    if (b.dataset.seLetter) return drafted(draftSmallEstateDoc("letter", b.dataset.seLetter));
    if (b.dataset.seDel) { const [list, id] = b.dataset.seDel.split(":"); E.remove(caseData, list, id); return done(); }
    if (b.dataset.seGo) {
      const row = wrap.querySelector(`[data-se-add="${b.dataset.seGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.seGo === "heir" ? E.addHeir(caseData, { name: v("name"), relation: v("relation") })
        : E.addAsset(caseData, { kind: v("kind"), description: v("description"), holder: v("holder"), value: v("value") }));
    }
  });
  await openDialog({ title: "Small estate", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
