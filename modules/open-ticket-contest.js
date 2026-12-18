// Function Module: Parking or traffic ticket contest (#1031). Tickets with their windows, defenses and stages,
// documents (exhibits) and drafts. Logic in ticket-contest.js.
window.tktEsc = function tktEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a written contest ("contest"), a hearing request ("hearing") or an appeal ("appeal"), for one ticket or all open ones */
window.draftTicketDoc = function draftTicketDoc(which = "contest", id = "") {
  const T = TicketContest, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const map = { contest: ["Ticket contest", T.contestHtml], hearing: ["Ticket hearing request", T.hearingHtml], appeal: ["Ticket appeal", T.appealHtml] };
  if (!map[which]) return { error: "Document is contest, hearing or appeal." };
  if (!t.tickets.length) return { error: "Add a ticket first." };
  const x = id && t.tickets.find(y => y.id === id);
  if (id && !x) return { error: `No ticket ${id}.` };
  const [label, fn] = map[which], title = `${label}${x ? `: ${x.number || x.id}` : ""}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { id, name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the ticket, photos of signs and meters, receipts, permits and notices as exhibits tagged ticket */
window.addTicketDocs = async function addTicketDocs(files) {
  const T = TicketContest;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, T.TAG); ex.ticketContest = { at: new Date().toISOString() }; }
  T.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTicketContest = function renderTicketContest(wrap) {
  const T = TicketContest, e = tktEsc, t = T.read(caseData), A = T.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const flag = (on, s) => (on ? ` <em class="tkt-near">${s}</em>` : "");
  const f = (x, k, l, type = "text") => `<label class="tkt-mini">${l}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-tkt-id="${e(x.id)}" data-tkt-field="${k}" value="${e(x[k])}"></label>`;
  const s = (x, k, l, map) => `<label class="tkt-mini">${l}<select class="field-input" data-tkt-id="${e(x.id)}" data-tkt-field="${k}">${opts(map, x[k])}</select></label>`;
  wrap.innerHTML = `
    ${A.owed ? `<p class="tkt-total">Still owed if nothing changes: <strong>${e(T.money(A.owed))}</strong></p>` : ""}
    <ul class="tkt-list">${t.tickets.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="tkt-row"><span><strong>${e(x.id)}</strong> ${e(T.KINDS[x.kind])} ${e(x.number)}${x.issuedOn ? `, ${e(x.issuedOn)}` : ""}${x.amount ? `: ${e(T.money(x.amount))}` : ""}${r.contestBy && x.stage === "unpaid" ? `, contest by ${e(r.contestBy)}${r.guessed ? " (about)" : ""}` : ""}${flag(r.near, "contest soon")}${flag(r.missed, "window passed")}${flag(r.late, "past due")}${flag(r.notMine, "car not yours then")}${flag(r.appealNear, "appeal window")}</span>
        <span><button type="button" class="btn btn-sm" data-tkt-draft="${e(x.id)}">Draft for ${e(x.id)}</button> <button type="button" class="btn btn-sm" data-tkt-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></div>
      <div class="tkt-fields">${f(x, "agency", "Agency")}${f(x, "place", "Where")}${f(x, "violation", "Violation")}${f(x, "dueOn", "Due date", "date")}${f(x, "contestBy", "Contest by (on the ticket)", "date")}
        ${s(x, "stage", "Stage", T.STAGES)}${f(x, "contestedOn", "Contested on", "date")}${f(x, "hearingOn", "Hearing on", "date")}${s(x, "result", "Result", T.RESULTS)}${f(x, "decidedOn", "Decided on", "date")}${f(x, "soldOn", "Car sold or stolen on", "date")}</div>
      <fieldset class="tkt-defenses"><legend>Reasons that fit</legend>${Object.entries(T.DEFENSES).map(([k, l]) => `<label class="tkt-check"><input type="checkbox" data-tkt-id="${e(x.id)}" data-tkt-defense="${k}"${x.defenses.includes(k) ? " checked" : ""}> ${e(l)}</label>`).join("")}</fieldset></li>`; }).join("") || `<li class="tkt-empty">None yet.</li>`}</ul>
    <div class="tkt-add"><input class="field-input" id="tktNumber" placeholder="Ticket number" aria-label="Ticket number"><label class="tkt-mini">Kind<select class="field-input" id="tktKind">${opts(T.KINDS, "parking")}</select></label>
      <label class="tkt-mini">Written on<input type="date" class="field-input" id="tktIssued"></label><input class="field-input tkt-short" id="tktAmount" inputmode="decimal" placeholder="Amount $" aria-label="Amount"><button type="button" class="btn btn-sm" data-tkt-act="ticket">Add</button></div>
    <div class="tkt-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the ticket, photos of the signs, meter and where the car was, receipts, permits and any notices."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="tkt-files" aria-label="Ticket documents"></label></div>
    <div class="tkt-actions"><button type="button" class="btn btn-primary" data-tkt-doc="contest">Draft: written contest</button><button type="button" class="btn" data-tkt-doc="hearing">Draft: hearing request</button><button type="button" class="btn" data-tkt-doc="appeal">Draft: appeal</button></div>
    <div class="tkt-links"><button type="button" class="btn-link" data-tkt-open="towed">Towed or booted car</button><button type="button" class="btn-link" data-tkt-open="deadlines">Deadlines</button></div>
    <div class="tkt-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTicketContest = async function openTicketContest() {
  const T = TicketContest, wrap = document.createElement("div");
  wrap.className = "ticket-contest";
  const draw = () => renderTicketContest(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".tkt-files")) { const n = await addTicketDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.tktDefense) done(T.updateTicket(caseData, x.dataset.tktId, { defense: x.dataset.tktDefense, on: x.checked }));
    else if (x.dataset.tktId) done(T.updateTicket(caseData, x.dataset.tktId, { [x.dataset.tktField]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.tktAct) {
      const r = T.addTicket(caseData, { number: v("tktNumber"), kind: v("tktKind"), issuedOn: v("tktIssued"), amount: v("tktAmount") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.tktDel) done(T.removeTicket(caseData, b.dataset.tktDel));
    else if (b.dataset.tktDoc || b.dataset.tktDraft) { const r = draftTicketDoc(b.dataset.tktDoc || "contest", b.dataset.tktDraft || ""); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.tktOpen) { wrap.closest("dialog")?.close(); ({ towed: () => openTowedCar?.(), deadlines: () => openDeadlines?.() })[b.dataset.tktOpen]?.(); }
  });
  await openDialog({ title: "Parking or traffic ticket", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
