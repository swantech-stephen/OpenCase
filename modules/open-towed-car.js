// Function Module: Towed car (#838). Where and when it was towed, who ordered it, the fees and running storage total,
// and drafts of a bill request, a dispute letter, a complaint, a small claims outline and a checklist. Logic in towed-car.js.
window.towEsc = function towEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the bill request ("bill"), dispute ("dispute"), complaint ("complaint"), small claims outline ("small") or checklist ("checklist") */
window.draftTowDoc = function draftTowDoc(which = "bill") {
  const T = TowedCar;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "bill" ? ["letter", "Request for itemized tow bill and authorization", T.billRequestHtml(caseData, { name })]
    : which === "dispute" ? ["letter", "Dispute of tow and storage charges", T.disputeHtml(caseData, { name })]
    : which === "complaint" ? ["letter", "Complaint about a tow company", T.complaintHtml(caseData, { name })]
    : which === "small" ? ["brief", "Small claims outline: towed car", T.smallClaimsOutlineHtml(caseData)]
    : which === "checklist" ? ["brief", "Getting a towed car back", T.checklistHtml(caseData)] : [];
  if (!title) return { error: "Document is bill, dispute, complaint, small or checklist." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderTowedCar = function renderTowedCar(wrap) {
  const T = TowedCar, e = towEsc, t = T.read(caseData), tot = T.totals(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-tow="${k}" value="${e(t[k] || "")}"${type === "num" ? ' inputmode="numeric"' : ""}></label>`;
  const amt = (k, label) => `<label>${label} <input class="field-input" data-tow="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}" inputmode="decimal"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-tow="${k}"><option value="">—</option>${Object.entries(opts).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Storage is charged every day. Get the car back as soon as you can, keep every receipt, and dispute the charges after.</p>
    <div class="tow-grid">
      ${sel("state", "State", Object.fromEntries(Object.entries(T.STATES).map(([k, s]) => [k, s.name])))}${inp("towedOn", "Towed on", "date")}${inp("location", "Towed from")}
      ${inp("company", "Tow company")}${inp("plate", "Plate / vehicle")}${sel("orderedBy", "Who ordered it", T.ORDERED)}${sel("signs", "Signs posted?", T.SIGNS)}
      ${amt("towFee", "Tow fee")}${amt("storagePerDay", "Storage per day")}${amt("releaseFee", "Release / gate fee")}${amt("otherFees", "Other fees")}
      ${inp("hearingDays", "Hearing window (days)", "num")}${inp("lienDays", "Lien sale after (days)", "num")}
      ${inp("billAskedOn", "Asked for bill", "date")}${inp("retrievedOn", "Got the car back", "date")}${inp("paidOn", "Paid on", "date")}${inp("disputeOn", "Disputed on", "date")}${inp("complaintOn", "Complaint filed", "date")}</div>
    ${t.towedOn || tot.total ? `<p class="tow-total">${t.towedOn ? `<strong>${tot.storageDays}</strong> storage day${tot.storageDays === 1 ? "" : "s"}${t.retrievedOn ? "" : " so far"} · ` : ""}storage ${e(T.money(tot.storage))} · total <strong>${e(T.money(tot.total))}</strong></p>` : ""}
    <div class="tow-actions">
      <button type="button" class="btn btn-primary" data-tow-doc="bill">Draft: ask for the bill</button>
      <button type="button" class="btn" data-tow-doc="dispute">Draft: dispute the charges</button>
      <button type="button" class="btn" data-tow-doc="complaint">Draft: complaint</button>
      <button type="button" class="btn" data-tow-doc="small">Draft: small claims outline</button>
      <button type="button" class="btn" data-tow-doc="checklist">Draft: what to bring</button>
    </div>
    <div class="tow-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Towing rules are often local (city and county). Information, not legal advice.</p>`;
};

window.openTowedCar = async function openTowedCar() {
  const T = TowedCar, wrap = document.createElement("div");
  wrap.className = "towed-car";
  const draw = () => renderTowedCar(wrap);
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (!x.dataset.tow) return; const r = T.set(caseData, { [x.dataset.tow]: x.value }); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-tow-doc]");
    if (!b) return;
    const r = draftTowDoc(b.dataset.towDoc);
    r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Towed car", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
