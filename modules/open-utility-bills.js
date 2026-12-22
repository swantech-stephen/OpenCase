// Function Module: Utility bills (#1214). Read power, gas, water, phone or internet bills, see usage by month and what
// stands out, put a disconnection date on the calendar, and hand the bills to Utility shutoff or the phone, internet
// or cable bill dispute. Logic in utility-bills.js.

const ubPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** Reads one bill exhibit and keeps it: { bill } or { error } */
window.readUtilityBill = async function readUtilityBill(exhibit, { useModel = window.readerUseModel ? readerUseModel("utility") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = ubPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = UtilityBills.readText(pages), readBy = "text";
  let fromModel = null;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: UtilityBills.messages(pages), temperature: 0, response_format: UtilityBills.SCHEMA }, `Reading the bill ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Utility bill · ${exhibit.id}`, group: "utility-bills", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      fromModel = UtilityBills.fromModel(parsed, pages);
      const merged = UtilityBills.merge(reading, fromModel);
      if (Object.keys(merged.fields).length > Object.keys(reading.fields).length) { reading = merged; readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  if (reading.fields.amountDue == null && reading.fields.usage == null) return { error: `No amount due or usage was found in ${exhibit.id}.` };
  const out = UtilityBills.add(caseData, reading, { exhibitUid: journalExhibitUid(exhibit), cite: exhibit.id, readBy });
  if (out && out.bill && window.ToCheck) ToCheck.setAlt(out.bill, fromModel ? ToCheck.disagree("utility", fromModel, reading) : null, "model");
  if (out && out.bill && window.askAgainDisagreements) await askAgainDisagreements({ kind: "utility", recordId: out.bill.id, outside });
  CaseDocs.addTag(caseData, exhibit, "utility-bill");
  saveCaseState();
  return out;
};

/** Hands a bill to Utility shutoff (its disconnection date and past due) or the phone/internet bill dispute */
window.useUtilityBill = function useUtilityBill(billId, where) {
  const b = UtilityBills.list(caseData).find(x => x.id === billId);
  if (!b) return { error: `No bill ${billId}.` };
  if (where === "shutoff") {
    const r = UtilityShutoff.set(caseData, UtilityBills.toShutoff(b));
    if (r && r.error) return r;
    saveCaseState();
    return { done: `Utility shutoff now has ${b.fields.provider || "the utility"}${b.fields.disconnectOn ? ` and the ${b.fields.disconnectOn} shutoff date` : ""}.`, open: "openUtilityShutoff" };
  }
  if (where === "telecom") {
    const r = TelecomBill.addBill(caseData, UtilityBills.toTelecom(b));
    if (r.error && !/already a bill/.test(r.error)) return r;
    TelecomBill.attachDocs(caseData, [b.exhibitUid].filter(Boolean));
    saveCaseState();
    return { done: `The ${UtilityBills.monthOf(b)} bill is in Phone, internet or cable bill.`, open: "openTelecomBill" };
  }
  return { error: "where is shutoff or telecom." };
};

window.renderUtilityBills = function renderUtilityBills(wrap) {
  const e = esc, U = UtilityBills, all = CaseDocs.exhibits(caseData) || [];
  const kept = new Set(U.list(caseData).map(b => b.exhibitUid));
  const looks = all.map((ex, i) => ({ ex, i })).filter(x => !kept.has(journalExhibitUid(x.ex)) && U.looksLike(ubPages(x.ex).slice(0, 2).map(p => p.text).join("\n")));
  const order = [...looks.map(x => x.i), ...all.map((_, i) => i).filter(i => !looks.some(x => x.i === i))];
  const idxOf = b => all.findIndex(x => journalExhibitUid(x) === b.exhibitUid);
  const q = (b, k) => (b.quotes[k] ? ` title="${e(`“${b.quotes[k].quote}” ${b.quotes[k].cite}`)}"` : "");
  const accounts = U.accounts(U.list(caseData)).map(bs => {
    const f = bs[bs.length - 1].fields, { months, points } = U.analyze(bs), max = Math.max(1, ...months.map(m => m.usage || 0));
    const flagged = new Set(points.map(p => p.billId));
    return `<section class="ub-account"><h3 class="ub-h">${e(f.provider || "Utility")}${f.service ? ` · ${e(U.SERVICE_LABEL[f.service] || f.service)}` : ""}${f.account ? ` <span class="ub-meta">account ending ${e(f.account)}</span>` : ""}</h3>
      <div class="ub-table-wrap"><table class="ub-table"><thead><tr><th>Bill</th><th>Month</th><th>Usage</th><th></th><th>Reading</th><th>Amount due</th><th>Past due</th><th>Due</th><th>Disconnection</th><th></th></tr></thead><tbody>${bs.map(b => {
        const m = months.find(x => x.id === b.id), i = idxOf(b), F = b.fields;
        return `<tr class="${flagged.has(b.id) ? "ub-flag" : ""}"><td>${i >= 0 ? `<button type="button" class="btn-link" data-ub-view="${i}">${e(all[i].id)}</button>` : e(b.cite)}</td><td>${e(m.month)}</td>
          <td class="ub-num"${q(b, "usage")}>${F.usage != null ? e(U.show("usage", F.usage, F)) : ""}</td><td class="ub-bar-cell">${F.usage != null ? `<span class="ub-bar" style="width:${Math.round((F.usage / max) * 100)}%"></span>` : ""}</td>
          <td${q(b, "readingType")}>${F.readingType === "estimated" ? `<span class="ub-est">Estimated</span>` : F.readingType ? "Actual" : ""}</td>
          <td class="ub-num"${q(b, "amountDue")}>${e(U.show("amountDue", F.amountDue))}</td><td class="ub-num"${q(b, "pastDue")}>${e(U.show("pastDue", F.pastDue))}</td><td${q(b, "dueDate")}>${e(F.dueDate || "")}</td>
          <td${q(b, "disconnectOn")}>${F.disconnectOn ? `<strong class="ub-cut">${e(F.disconnectOn)}</strong>` : ""}</td>
          <td class="ub-acts">${F.disconnectOn ? `<button type="button" class="btn btn-small" data-ub-use="shutoff" data-ub-bill="${e(b.id)}">Use in Utility shutoff</button>` : ""}${["phone", "internet"].includes(F.service) ? `<button type="button" class="btn btn-small" data-ub-use="telecom" data-ub-bill="${e(b.id)}">Add to the bill dispute</button>` : ""}<button type="button" class="btn-link ub-x" data-ub-remove="${e(b.id)}" aria-label="Remove ${e(b.cite)}">×</button></td></tr>`;
      }).join("")}</tbody></table></div>
      ${points.length ? `<ul class="ub-points">${points.map(p => `<li>${e(p.what)}</li>`).join("")}</ul>` : bs.length > 1 ? `<p class="ub-ok">Nothing stands out across these bills.</p>` : ""}</section>`;
  }).join("");
  wrap.innerHTML = `
    <p class="field-hint">Read each bill, then look across the months. A disconnection date goes on the calendar. What stands out is something to ask the provider about, not a finding.</p>
    <div class="ub-row"><label>Bill <select class="field-input" data-ub-ex>${order.map(i => `<option value="${i}">${e(all[i].id)}${all[i].name || all[i].userDescription ? ` · ${e(all[i].name || all[i].userDescription)}` : ""}${looks.some(x => x.i === i) ? " (looks like one)" : ""}</option>`).join("") || `<option value="">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn" data-ub-read${all.length ? "" : " disabled"}>Read the bill</button>${looks.length > 1 ? `<button type="button" class="btn" data-ub-readall>Read all ${looks.length}</button>` : ""}</div>
    ${accounts || `<p class="field-hint">No bills read yet.</p>`}`;
};

window.openUtilityBills = async function openUtilityBills() {
  const wrap = document.createElement("div");
  wrap.className = "utility-bills";
  const draw = () => renderUtilityBills(wrap);
  draw();
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.ubView) return openPageViewer("exhibit", Number(b.dataset.ubView), 0, b);
    if (b.dataset.ubRemove) { UtilityBills.remove(caseData, b.dataset.ubRemove); saveCaseState(); renderDeadlines?.(); return draw(); }
    if (b.hasAttribute("data-ub-read") || b.hasAttribute("data-ub-readall")) {
      const all = CaseDocs.exhibits(caseData) || [];
      const list = b.hasAttribute("data-ub-readall") ? [...wrap.querySelectorAll("[data-ub-ex] option")].filter(o => /looks like one/.test(o.textContent)).map(o => all[Number(o.value)]) : [all[Number(wrap.querySelector("[data-ub-ex]").value)]];
      b.disabled = true; b.textContent = "Reading…";
      for (const ex of list) { const r = await readUtilityBill(ex); if (r.error) notify(r.error, "error"); }
      renderDeadlines?.();
      return draw();
    }
    if (b.dataset.ubUse) {
      const r = useUtilityBill(b.dataset.ubBill, b.dataset.ubUse);
      if (r.error) return notify(r.error, "error");
      renderDeadlines?.();
      notify(r.done, "success");
    }
  });
  await openDialog({ title: "Utility bills", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
