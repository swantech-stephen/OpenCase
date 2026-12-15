// Lawyer consult packet window (issue #349). ConsultPacket (consult-packet.js) builds it; this edits the questions
// and key exhibits, and prints it or downloads it as a zip with the cited pages.

window.consultPacketHtml = function consultPacketHtml() {
  return ConsultPacket.html(ConsultPacket.build(caseData));
};

/** Opens the packet in a new window and its print dialog (Save as PDF there) */
window.printConsultPacket = function printConsultPacket() {
  const w = window.open("", "_blank");
  if (!w) return notify(tr("Your browser blocked the new window. Allow pop-ups for OpenCase."), "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Consultation packet</title><style>body{margin:0.8in} table{border-collapse:collapse;width:100%;margin-bottom:12px} th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top;font-size:10pt} h2{font-size:13pt;margin-top:18px;border-bottom:1px solid #000}</style></head><body>${consultPacketHtml()}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
};

/** The packet plus the cited pages (images where the page has one, its text otherwise), as a zip */
window.downloadConsultPacket = function downloadConsultPacket() {
  if (typeof fflate === "undefined") return notify(tr("The zip library didn't load. Check your connection and reload the page."), "error");
  const packet = ConsultPacket.build(caseData);
  const enc = new TextEncoder();
  const files = { "consultation-packet.html": enc.encode(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Consultation packet</title></head><body>${ConsultPacket.html(packet)}</body></html>`) };
  const exhibits = CaseDocs.exhibits(caseData);
  ConsultPacket.citedPages(packet).forEach(({ label, page }) => {
    const p = (exhibits.find(e => e.id === label)?.pages || [])[page - 1];
    if (!p) return;
    const base = `pages/${label.replace(/[^\w .-]+/g, "_")} - page ${page}`;
    const m = /^data:image\/([a-z+.-]+);base64,(.*)$/is.exec(String(p.imageBase64 || ""));
    if (m) files[`${base}.${m[1] === "jpeg" ? "jpg" : m[1].replace(/\W/g, "")}`] = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
    else if (String(p.rawText || "").trim()) files[`${base}.txt`] = enc.encode(p.rawText);
  });
  const zip = fflate.zipSync(files, { level: 6 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = `consultation-packet-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return Object.keys(files);
};

window.openConsultPacket = function openConsultPacket() {
  const c = ConsultPacket.data(caseData);
  const content = document.createElement("div");
  content.className = "consult-packet-editor";
  const draw = () => {
    const packet = ConsultPacket.build(caseData);
    const chosen = new Set(c.exhibits.length ? c.exhibits : packet.exhibits.map(x => x.label));
    content.innerHTML = `
      <p class="field-hint">${esc(tr("One packet for an hour with a lawyer: your questions first, then the case, claims, deadlines, discovery problems, key exhibits and the chronology. You write the questions; the packet gives no opinions."))}</p>
      <h4>${esc(tr("Your questions for the lawyer"))}</h4>
      <ol class="cp-questions">${c.questions.map((q, i) => `<li data-cq="${esc(q.id)}"><span class="cp-q">${esc(q.text)}</span>${q.drafted ? ` <span class="cp-drafted">${esc(tr("suggested"))}</span>` : ""}
        <span class="cp-q-buttons"><button type="button" class="btn-action" data-cq-up ${i ? "" : "disabled"} aria-label="${esc(tr("Move up"))}">↑</button><button type="button" class="btn-action" data-cq-down ${i < c.questions.length - 1 ? "" : "disabled"} aria-label="${esc(tr("Move down"))}">↓</button><button type="button" class="btn-action" data-cq-drop aria-label="${esc(tr("Remove"))}">✕</button></span></li>`).join("")}</ol>
      <div class="cp-add"><input class="field-input" data-cp="question" placeholder="${esc(tr("Type a question and press Enter"))}" aria-label="${esc(tr("New question"))}"><button type="button" class="btn" data-cp-add>${esc(tr("Add"))}</button></div>
      <label class="cp-goal">${esc(tr("What you hope to get out of the consultation (optional)"))}<textarea class="field-input" rows="2" data-cp="goal">${esc(c.goal)}</textarea></label>
      <h4>${esc(tr("Key exhibits"))}</h4>
      <div class="cp-exhibits">${CaseDocs.exhibits(caseData).map(ex => `<label><input type="checkbox" data-cp-ex="${esc(ex.id)}"${chosen.has(ex.id) ? " checked" : ""}> ${esc(ex.id)}${ex.userDescription ? ` <span class="muted">${esc(ex.userDescription)}</span>` : ""}</label>`).join("") || `<p class="muted">${esc(tr("No exhibits yet."))}</p>`}</div>
      <p class="cp-actions">
        <button type="button" class="btn btn-primary" data-cp-print>${esc(tr("Print or save as PDF"))}</button>
        <button type="button" class="btn" data-cp-zip>${esc(tr("Download zip with cited pages"))}</button>
        <button type="button" class="btn" data-cp-draft>${esc(tr("Ask the agent to suggest questions"))}</button>
      </p>
      <details class="cp-preview"><summary>${esc(tr("Preview"))}</summary>${ConsultPacket.html(packet)}</details>`;
    const add = () => { const box = content.querySelector('[data-cp="question"]'); if (ConsultPacket.addQuestion(caseData, box.value)) { saveCaseState(); draw(); content.querySelector('[data-cp="question"]').focus(); } };
    content.querySelector("[data-cp-add]").onclick = add;
    content.querySelector('[data-cp="question"]').onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    content.querySelectorAll("[data-cq]").forEach(li => {
      const id = li.dataset.cq;
      li.querySelector("[data-cq-up]").onclick = () => { ConsultPacket.moveQuestion(caseData, id, -1); saveCaseState(); draw(); };
      li.querySelector("[data-cq-down]").onclick = () => { ConsultPacket.moveQuestion(caseData, id, 1); saveCaseState(); draw(); };
      li.querySelector("[data-cq-drop]").onclick = () => { ConsultPacket.removeQuestion(caseData, id); saveCaseState(); draw(); };
    });
    content.querySelector('[data-cp="goal"]').onchange = e => { c.goal = e.target.value; saveCaseState(); };
    content.querySelectorAll("[data-cp-ex]").forEach(cb => cb.onchange = () => { c.exhibits = [...content.querySelectorAll("[data-cp-ex]:checked")].map(x => x.dataset.cpEx); saveCaseState(); draw(); });
    content.querySelector("[data-cp-print]").onclick = printConsultPacket;
    content.querySelector("[data-cp-zip]").onclick = downloadConsultPacket;
    content.querySelector("[data-cp-draft]").onclick = () => { content.closest("dialog")?.close(); runAgentSkill("consult-packet"); };
  };
  draw();
  const shown = openDialog({ title: tr("Lawyer consult packet"), content, actions: [{ label: tr("Close"), value: "close" }] });
  content.closest("dialog")?.classList.add("consult-packet-dialog");
  return shown;
};
