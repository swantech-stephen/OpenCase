// Function Module: Roommate or co-tenant dispute (#1010). The place, roommates and shares, shared costs, payments
// between roommates, the deposit, balances, documents (exhibits) and drafts. Logic in roommate-dispute.js.
window.rmdEsc = function rmdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a demand to a roommate ("demand", to: P1), a roommate agreement ("agreement") or a notice to the landlord ("landlord", person: P1) */
window.draftRoommateDisputeDoc = function draftRoommateDisputeDoc(which = "demand", opts = {}) {
  const R = RoommateDispute, t = R.read(caseData), name = t.myName || getDocumentContext?.().activeParty?.name || "", A = R.analysis(caseData);
  const to = opts.to || A.owing[0]?.id || "", person = opts.person || "";
  const [title, html] = which === "demand" ? [`Demand to roommate: ${R.nameOf(caseData, to || "[roommate]")}`, R.demandHtml(caseData, { to, name })]
    : which === "agreement" ? [`Roommate agreement: ${t.address || "home"}`, R.agreementHtml(caseData, { name })]
    : which === "landlord" ? [`Roommate leaving: notice to ${t.landlord || "landlord"}`, R.landlordHtml(caseData, { person, name })] : [];
  if (!title) return { error: "Document is demand, agreement or landlord." };
  if (which === "demand" && !A.owing.length) return { error: "No roommate owes a balance by these numbers." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the lease, receipts, bills and payment-app screenshots as exhibits tagged roommate-dispute */
window.addRoommateDisputeDocs = async function addRoommateDisputeDocs(files) {
  const R = RoommateDispute;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const address = R.read(caseData).address;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, R.TAG); ex.roommateDispute = { address, at: new Date().toISOString() }; }
  R.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderRoommateDispute = function renderRoommateDispute(wrap) {
  const R = RoommateDispute, e = rmdEsc, t = R.read(caseData), A = R.analysis(caseData), N = id => e(R.nameOf(caseData, id));
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-rmd="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const cash = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-rmd="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}"></label>`;
  const who = (cur, blank = "") => `${blank ? `<option value="">${e(blank)}</option>` : ""}<option value="me"${cur === "me" ? " selected" : ""}>${e(t.myName || "You")}</option>${t.people.map(x => `<option value="${e(x.id)}"${x.id === cur ? " selected" : ""}>${e(x.name)}</option>`).join("")}`;
  const kinds = Object.entries(R.KINDS).map(([v, x]) => `<option value="${v}">${e(x)}</option>`).join("");
  wrap.innerHTML = `
    <h4 class="rmd-first">The place</h4>
    <div class="rmd-grid">${txt("myName", "Your name")}${txt("address", "Address")}${txt("landlord", "Landlord")}${cash("deposit", "Deposit ($)")}${cash("depositBack", "Deposit refunded ($)")}
      <label>Refund went to <select class="field-input" data-rmd="depositTo">${who(t.depositTo, "No refund yet")}</select></label></div>
    <h4>Roommates</h4>
    <ul class="rmd-list">${t.people.map(x => `<li><span><strong>${e(x.id)}</strong> ${e(x.name)}: ${x.share}%${x.onLease ? ", on the lease" : ", not on the lease"}${x.outOn ? `, moved out ${e(x.outOn)}` : ""}</span><span class="rmd-row-actions"><label class="rmd-mini">Moved out<input type="date" class="field-input" data-rmd-person="${e(x.id)}" value="${e(x.outOn)}"></label><button type="button" class="btn btn-sm" data-rmd-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></li>`).join("") || `<li class="rmd-empty">None yet.</li>`}
      <li class="rmd-me"><span>${e(t.myName || "You")}: ${100 - t.people.reduce((s, x) => s + x.share, 0)}% (what's left)</span></li></ul>
    <div class="rmd-add"><input class="field-input" id="rmdName" placeholder="Roommate's name" aria-label="Roommate's name"><input class="field-input rmd-short" id="rmdShare" inputmode="numeric" placeholder="Share %" aria-label="Share percent">
      <select class="field-input rmd-short" id="rmdLease" aria-label="On the lease"><option value="yes">On the lease</option><option value="no">Not on the lease</option></select><button type="button" class="btn btn-sm" data-rmd-act="person">Add</button></div>
    <h4>Shared costs</h4>
    <ul class="rmd-list">${t.costs.map(c => `<li><span><strong>${e(c.id)}</strong> ${e(c.month)} ${e(R.KINDS[c.kind])}${c.what ? `: ${e(c.what)}` : ""} ${e(R.money(c.amount))}, paid by ${N(c.paidBy)}${c.chargeTo ? `, all on ${N(c.chargeTo)}` : ""}</span><button type="button" class="btn btn-sm" data-rmd-del="${e(c.id)}" aria-label="Remove ${e(c.id)}">Remove</button></li>`).join("") || `<li class="rmd-empty">None yet.</li>`}</ul>
    <div class="rmd-add"><input class="field-input rmd-short" id="rmdMonth" placeholder="YYYY-MM" aria-label="Month"><select class="field-input rmd-short" id="rmdKind" aria-label="Kind of cost">${kinds}</select><input class="field-input" id="rmdWhat" placeholder="What (optional)" aria-label="What"><input class="field-input rmd-short" id="rmdAmount" inputmode="decimal" placeholder="Amount $" aria-label="Amount">
      <select class="field-input rmd-short" id="rmdPaidBy" aria-label="Paid by">${who("me")}</select><select class="field-input rmd-short" id="rmdChargeTo" aria-label="Who owes it">${who("", "Split by shares")}</select><button type="button" class="btn btn-sm" data-rmd-act="cost">Add</button></div>
    <h4>Payments between you</h4>
    <ul class="rmd-list">${t.payments.map(y => `<li><span><strong>${e(y.id)}</strong> ${e(y.date)} ${N(y.from)} paid ${N(y.to)} ${e(R.money(y.amount))}${y.note ? ` (${e(y.note)})` : ""}</span><button type="button" class="btn btn-sm" data-rmd-del="${e(y.id)}" aria-label="Remove ${e(y.id)}">Remove</button></li>`).join("") || `<li class="rmd-empty">None yet.</li>`}</ul>
    <div class="rmd-add"><label class="rmd-mini">Date<input type="date" class="field-input" id="rmdPayDate"></label><select class="field-input rmd-short" id="rmdFrom" aria-label="From">${who(t.people[0]?.id || "me")}</select><select class="field-input rmd-short" id="rmdTo" aria-label="To">${who("me")}</select>
      <input class="field-input rmd-short" id="rmdPayAmount" inputmode="decimal" placeholder="Amount $" aria-label="Payment amount"><input class="field-input" id="rmdNote" placeholder="Venmo, Zelle, cash…" aria-label="How paid"><button type="button" class="btn btn-sm" data-rmd-act="payment">Add</button></div>
    ${t.costs.length ? `<h4>Balances</h4><ul class="rmd-list rmd-bal">${A.rows.map(r => `<li><span>${e(r.name)} (${r.share}%): share of costs ${e(R.money(r.owes))}, ${r.net < 0 ? `<strong>owes ${e(R.money(-r.net))}</strong>` : r.net > 0 ? `is owed ${e(R.money(r.net))}` : "even"}</span></li>`).join("")}</ul>` : ""}
    <div class="rmd-grid rmd-demand"><label>Demand sent on <input type="date" class="field-input" data-rmd="demandOn" value="${e(t.demandOn)}"></label><label>Days to pay <input class="field-input" inputmode="numeric" data-rmd="replyDays" value="${t.replyDays}"></label></div>
    <div class="rmd-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the lease, bills, receipts and payment-app screenshots."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="rmd-files" aria-label="Roommate documents"></label></div>
    <div class="rmd-actions">${A.owing.map(o => `<button type="button" class="btn btn-primary" data-rmd-doc="demand" data-rmd-to="${e(o.id)}">Draft: demand to ${N(o.id)}</button>`).join("")}<button type="button" class="btn" data-rmd-doc="agreement">Draft: roommate agreement</button>${t.people.length ? `<button type="button" class="btn" data-rmd-doc="landlord">Draft: tell the landlord</button>` : ""}</div>
    <div class="rmd-links"><button type="button" class="btn-link" data-rmd-open="deposit">Security deposit</button><button type="button" class="btn-link" data-rmd-open="small">Small claims</button><button type="button" class="btn-link" data-rmd-open="deadlines">Deadlines</button></div>
    <div class="rmd-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRoommateDispute = async function openRoommateDispute() {
  const R = RoommateDispute, wrap = document.createElement("div");
  wrap.className = "roommate-dispute";
  const draw = () => renderRoommateDispute(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".rmd-files")) { const n = await addRoommateDisputeDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.rmdPerson) done(R.updatePerson(caseData, x.dataset.rmdPerson, { outOn: x.value }));
    else if (x.dataset.rmd) done(R.set(caseData, { [x.dataset.rmd]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.rmdAct === "person") done(R.addPerson(caseData, { name: v("rmdName"), share: v("rmdShare"), onLease: v("rmdLease") }));
    else if (b.dataset.rmdAct === "cost") done(R.addCost(caseData, { month: v("rmdMonth"), kind: v("rmdKind"), what: v("rmdWhat"), amount: v("rmdAmount"), paidBy: v("rmdPaidBy"), chargeTo: v("rmdChargeTo") }));
    else if (b.dataset.rmdAct === "payment") done(R.addPayment(caseData, { date: v("rmdPayDate"), from: v("rmdFrom"), to: v("rmdTo"), amount: v("rmdPayAmount"), note: v("rmdNote") }));
    else if (b.dataset.rmdDel) done(R.remove(caseData, b.dataset.rmdDel));
    else if (b.dataset.rmdDoc) { const r = draftRoommateDisputeDoc(b.dataset.rmdDoc, { to: b.dataset.rmdTo }); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.rmdOpen) { wrap.closest("dialog")?.close(); ({ deposit: () => openSecurityDeposit?.(), small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.rmdOpen]?.(); }
  });
  await openDialog({ title: "Roommate or co-tenant dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
