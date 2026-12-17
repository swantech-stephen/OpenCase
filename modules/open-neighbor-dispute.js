// Function Module: Neighbor dispute (#829). The problem, the neighbor, an incident log, damage with estimates, points
// to check, the time limit, and drafts of a first letter, a demand, a mediation request and a small claims outline.
// Logic in neighbor-dispute.js.
window.ndEsc = function ndEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the first letter ("letter"), a demand ("demand"), a mediation request ("mediation") or the small claims outline ("court") */
window.draftNeighborDoc = function draftNeighborDoc(which = "letter") {
  const N = NeighborDispute, t = N.read(caseData);
  if (!t.kind) return { error: "Pick what the problem is first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "letter" ? ["letter", "Letter to neighbor", N.letterHtml(caseData, { name })]
    : which === "demand" ? ["letter", "Demand to neighbor", N.demandHtml(caseData, { name })]
    : which === "mediation" ? ["letter", "Request for mediation", N.mediationHtml(caseData, { name })]
    : which === "court" ? ["brief", "Outline: small claims against neighbor", N.smallClaimsOutlineHtml(caseData)] : [];
  if (!title) return { error: "Document is letter, demand, mediation or court." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderNeighborDispute = function renderNeighborDispute(wrap) {
  const N = NeighborDispute, e = ndEsc, t = N.read(caseData), d = N.dates(caseData), sum = N.total(caseData);
  const inp = (k, label, type = "text", cls = "") => `<label${cls ? ` class="${cls}"` : ""}>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-nd="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-nd="${k}"><option value="">—</option>${Object.entries(opts).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const row = (list, x, text) => `<li class="nd-item"><span>${text}</span><button type="button" class="btn btn-small" data-nd-del="${list}:${e(x.id)}">Remove</button></li>`;
  wrap.innerHTML = `
    <p class="field-hint">Most neighbor problems end with a calm letter or free mediation. If not, small claims court is built for this. Keep photos, estimates and a log.</p>
    <div class="nd-grid">
      ${sel("kind", "Problem", Object.fromEntries(Object.entries(N.KINDS).map(([k, x]) => [k, x.label])))}${sel("state", "State", N.STATES)}
      ${inp("neighbor", "Neighbor")}${inp("neighborAddress", "Neighbor's address")}
      ${inp("description", "What happened", "text", "nd-wide")}
      ${inp("startedOn", "Started", "date")}${inp("damageOn", "Damage date", "date")}
      ${sel("survey", "Survey", { yes: "Have one", ordered: "Ordered", no: "None" })}${sel("hoa", "HOA?", { yes: "Yes", no: "No" })}
      ${inp("ordinance", "Local rule (if any)", "text", "nd-wide")}
      ${inp("letterSentOn", "First letter sent", "date")}${inp("demandSentOn", "Demand sent", "date")}
      <label>Days to reply <input class="field-input" data-nd="replyDays" value="${t.replyDays}" inputmode="numeric"></label>
      ${inp("mediationOn", "Mediation", "date")}${inp("filedOn", "Filed in court", "date")}</div>
    ${d.replyBy || d.limitBy || sum ? `<p class="nd-total">${[d.replyBy && `reply due <strong>${e(d.replyBy)}</strong>`, d.limitBy && `time limit about <strong>${e(d.limitBy)}</strong>`, sum && `damage <strong>${e(N.money(sum))}</strong>`].filter(Boolean).join(" · ")}</p>` : ""}
    <h3 class="nd-h">Each time it happened</h3>
    <ul class="nd-list">${t.incidents.map(i => row("incidents", i, `<strong>${e(i.on)}</strong>${i.time ? ` ${e(i.time)}` : ""} ${e(i.what)}${i.proof ? ` <span class="nd-meta">${e(i.proof)}</span>` : ""}`)).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="nd-add" data-nd-add="incident"><input type="date" class="field-input" name="on" title="Date"><input type="time" class="field-input" name="time" title="Time"><input class="field-input" name="what" placeholder="What happened"><input class="field-input" name="proof" placeholder="Photo, video, report #"><button type="button" class="btn" data-nd-go="incident">Add</button></div>
    <h3 class="nd-h">Damage and cost</h3>
    <ul class="nd-list">${t.damages.map(x => row("damages", x, `${e(x.label)} <span class="nd-meta">${e(N.money(x.amount))}${x.source ? ` · ${e(x.source)}` : ""}</span>`)).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="nd-add" data-nd-add="damage"><input class="field-input" name="label" placeholder="Roof repair, fence, cleanup…"><input class="field-input" name="amount" placeholder="Amount" inputmode="decimal"><input class="field-input" name="source" placeholder="Estimate from…"><button type="button" class="btn" data-nd-go="damage">Add</button></div>
    <div class="nd-actions">
      <button type="button" class="btn btn-primary" data-nd-doc="letter">Draft: friendly first letter</button>
      <button type="button" class="btn" data-nd-doc="demand">Draft: demand</button>
      <button type="button" class="btn" data-nd-doc="mediation">Draft: ask for mediation</button>
      <button type="button" class="btn" data-nd-doc="court">Draft: small claims outline</button>
    </div>
    <div class="nd-warn">${N.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Local rules and state law vary. Information, not legal advice.</p>`;
};

window.openNeighborDispute = async function openNeighborDispute() {
  const N = NeighborDispute, wrap = document.createElement("div");
  wrap.className = "neighbor-dispute";
  const draw = () => renderNeighborDispute(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.nd) done(N.set(caseData, { [x.dataset.nd]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.ndDoc) { const r = draftNeighborDoc(b.dataset.ndDoc); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.ndDel) { const [list, id] = b.dataset.ndDel.split(":"); N.remove(caseData, list, id); return done(); }
    if (b.dataset.ndGo) {
      const row = wrap.querySelector(`[data-nd-add="${b.dataset.ndGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.ndGo === "incident" ? N.addIncident(caseData, { on: v("on"), time: v("time"), what: v("what"), proof: v("proof") })
        : N.addDamage(caseData, { label: v("label"), amount: v("amount"), source: v("source") }));
    }
  });
  await openDialog({ title: "Neighbor dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
