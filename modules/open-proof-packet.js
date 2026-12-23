// Function Module: Proof packet (#1124). Type who or what the problem is about, pick dates, tick the records to use,
// then put the dated list in a draft or download it as a CSV. Logic in proof-packet.js.

window.draftProofPacket = function draftProofPacket(owner = "") {
  const b = ProofPacket.build(caseData);
  if (!b.rows.length) return { error: "No records match. Change the words or dates." };
  createDraft("letter", b.title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${exportDocText(ProofPacket.html(b, { owner }))}</div>`);
  saveCaseState();
  return { title: b.title, count: b.rows.length };
};

window.downloadProofPacket = function downloadProofPacket() {
  const b = ProofPacket.build(caseData);
  if (!b.rows.length) { notify(tr("No records match. Change the words or dates."), "error"); return null; }
  const a = document.createElement("a"), name = `${b.title.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "records"}.csv`;
  a.href = URL.createObjectURL(new Blob([exportDocText(ProofPacket.csv(b))], { type: "text/csv" }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return name;
};

window.renderProofPacket = function renderProofPacket(wrap) {
  const e = esc, p = ProofPacket.read(caseData), rows = ProofPacket.find(caseData, p), picked = new Set(p.picked);
  const b = ProofPacket.build(caseData), M = ProofPacket.money;
  wrap.querySelector(".pp-results").innerHTML = rows.length ? `
    <div class="pp-bar"><span>${rows.length} found${picked.size ? ` · ${picked.size} picked` : " · none picked, so all are used"}</span>
      <button type="button" class="btn btn-sm btn-link" data-pp-act="all">Pick all</button><button type="button" class="btn btn-sm btn-link" data-pp-act="none">Clear</button></div>
    <ul class="pp-list">${rows.map(r => `<li><label><input type="checkbox" data-pp-key="${e(r.key)}"${picked.has(r.key) ? " checked" : ""}>
      <span class="pp-date">${e(r.date || "no date")}</span><span class="pp-kind">${e(ProofPacket.KINDS[r.kind])}</span>
      <span class="pp-what"><strong>${e(r.title)}</strong>${r.text ? `<span class="pp-text">${e(r.text)}</span>` : ""}</span>
      ${r.amount ? `<span class="pp-amt${r.amount < 0 ? " out" : ""}">${e(M(r.amount))}</span>` : ""}</label></li>`).join("")}</ul>
    <p class="pp-sum">${e(ProofPacket.summaryText(b))}</p>`
    : `<p class="field-hint">${p.query || p.from || p.to ? "No records match. Try a shorter name or wider dates." : "Type a name, company or thing (commas for more than one), or pick dates."}</p>`;
  wrap.querySelectorAll("[data-pp-out]").forEach(x => { x.disabled = !b.rows.length; });
};

window.openProofPacket = async function openProofPacket() {
  const e = esc, p = ProofPacket.read(caseData), wrap = document.createElement("div");
  wrap.className = "proof-packet";
  wrap.innerHTML = `
    <p class="field-hint">Gather every record about one problem (a buyer, a contractor, an insurer, a neighbor) from money, journal, Testify, contracts, equipment, sales and pesticide records, in date order. It lists your records; it doesn't say what they prove.</p>
    <label>Words to look for <input class="field-input" id="ppQuery" value="${e(p.query)}" placeholder="Valley Grain, scale ticket"></label>
    <div class="pp-row"><label>From <input class="field-input" type="date" id="ppFrom" value="${e(p.from)}"></label><label>To <input class="field-input" type="date" id="ppTo" value="${e(p.to)}"></label></div>
    <label>Title <input class="field-input" id="ppTitle" value="${e(p.title)}" placeholder="Records about…"></label>
    <div class="pp-results"></div>
    <div class="pp-actions"><button type="button" class="btn btn-sm" data-pp-out="csv">Download CSV</button><button type="button" class="btn btn-primary btn-sm" data-pp-out="draft">Put in a draft</button></div>`;
  const draw = () => renderProofPacket(wrap);
  draw();
  let timer = null;
  // Save what is typed in the fields now. A click within the 250 ms wait would otherwise
  // redraw (or download) from the old values and lose the typing.
  const flush = () => {
    if (!timer) return false;
    clearTimeout(timer); timer = null;
    const r = ProofPacket.save(caseData, { query: wrap.querySelector("#ppQuery").value, from: wrap.querySelector("#ppFrom").value, to: wrap.querySelector("#ppTo").value, title: wrap.querySelector("#ppTitle").value });
    if (!r.error) saveCaseState();
    return !r.error;
  };
  wrap.addEventListener("input", ev => {
    if (!["ppQuery", "ppFrom", "ppTo", "ppTitle"].includes(ev.target.id)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (flush() && ev.target.id !== "ppTitle") draw(); }, 250);
  });
  wrap.addEventListener("change", ev => {
    if (!ev.target.dataset.ppKey) return;
    flush();
    const keys = new Set(ProofPacket.read(caseData).picked);
    ev.target.checked ? keys.add(ev.target.dataset.ppKey) : keys.delete(ev.target.dataset.ppKey);
    ProofPacket.save(caseData, { picked: [...keys] }); saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    flush();
    if (b.dataset.ppAct === "all") ProofPacket.save(caseData, { picked: ProofPacket.find(caseData, ProofPacket.read(caseData)).map(r => r.key) });
    else if (b.dataset.ppAct === "none") ProofPacket.save(caseData, { picked: [] });
    else if (b.dataset.ppOut === "draft") { const r = draftProofPacket(""); notify(r.error || `Drafted "${r.title}" with ${r.count} records.`, r.error ? "error" : "success"); return; }
    else if (b.dataset.ppOut === "csv") { const n = downloadProofPacket(); if (n) notify(`Downloaded ${n}.`, "success"); return; }
    else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Proof packet", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
