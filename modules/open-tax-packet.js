// Function Module: Tax-time packet (#1117). Pick a year, see the totals from each records area and what's still
// missing, then download the CSVs with a cover page as a zip, or put the cover page in a draft. Logic in tax-packet.js.
window.taxPacketFarm = function taxPacketFarm() { return typeof recordsFarmShown === "function" ? recordsFarmShown() : true; };
window.taxPacketDefaultYear = function taxPacketDefaultYear() { return TaxPacket.years(caseData)[0] || String(new Date().getFullYear() - 1); };

window.draftTaxPacket = function draftTaxPacket(year, owner = "") {
  const p = TaxPacket.build(caseData, year, { farm: taxPacketFarm() });
  if (p.error) return p;
  const title = `Records for ${p.year}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${exportDocText(TaxPacket.coverHtml(p, { owner }))}</div>`);
  saveCaseState();
  return { title };
};

/** Cover page plus one CSV per area, as a zip; returns the file names */
window.downloadTaxPacket = function downloadTaxPacket(year, owner = "") {
  const p = TaxPacket.build(caseData, year, { farm: taxPacketFarm() });
  if (p.error) { notify(p.error, "error"); return null; }
  if (typeof fflate === "undefined") { notify(tr("The zip library didn't load. Check your connection and reload the page."), "error"); return null; }
  const enc = new TextEncoder(), files = { [`records-${p.year}.html`]: enc.encode(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Records for ${esc(p.year)}</title></head><body>${exportDocText(TaxPacket.coverHtml(p, { owner }))}</body></html>`) };
  p.files.forEach(f => { files[f.name] = enc.encode(exportDocText(f.text)); });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([fflate.zipSync(files, { level: 6 })], { type: "application/zip" }));
  a.download = `records-${p.year}.zip`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return Object.keys(files);
};

window.renderTaxPacket = function renderTaxPacket(wrap, year) {
  const e = esc, M = TaxPacket.money, p = TaxPacket.build(caseData, year, { farm: taxPacketFarm() });
  const ys = [...new Set([...TaxPacket.years(caseData), String(year)])].sort().reverse();
  const row = (label, val, open) => `<tr><th scope="row">${e(label)}</th><td>${val}</td><td>${open ? `<button type="button" class="btn btn-sm" data-tp-open="${e(open)}" aria-label="Open ${e(label)}">Open</button>` : ""}</td></tr>`;
  const rows = [];
  if (p.money) rows.push(row("Money in and out", `in ${e(M(p.money.income))} · out ${e(M(p.money.expenses))}${p.money.unsorted.count ? ` · ${p.money.unsorted.count} not sorted` : ""}`, "openPayments"));
  if (p.mileage) rows.push(row("Mileage", p.mileage.rows.length ? p.mileage.rows.map(r => `${e(r.vehicle)}: ${r.miles} mi`).join(" · ") : "None logged", "openVehicleLog"));
  if (p.payroll) rows.push(row("Pay", p.payroll.rows.length ? `${p.payroll.rows.length} worker${p.payroll.rows.length === 1 ? "" : "s"} · gross ${e(M(p.payroll.rows.reduce((s, r) => s + r.gross, 0)))}` : "None", "openPayrollRecords"));
  if (p.equipment) rows.push(row("Equipment", `${p.equipment.bought.length} bought · ${p.equipment.gone.length} sold or gone · repairs ${e(M(p.equipment.upkeepTotal))}`, "openEquipment"));
  if (p.programs) rows.push(row("Program payments", p.programs.rows.length ? e(M(p.programs.total)) : "None", "openFarmPrograms"));
  if (p.sales) rows.push(row("Sales settlements", p.sales.rows.length ? `net ${e(M(p.sales.gross - p.sales.discounts))}` : "None", "openFarmMarketing"));
  if (p.forms) rows.push(row("Tax forms received", p.forms.byForm.length ? p.forms.byForm.map(o => `${e(o.form)} × ${o.count}`).join(" · ") + (p.forms.unconfirmed ? ` · ${p.forms.unconfirmed} to check` : "") : p.forms.unconfirmed ? `${p.forms.unconfirmed} to check` : "None read yet", "openTaxForms"));
  if (p.insurance) rows.push(row("Insurance premiums", p.insurance.rows.length ? `${p.insurance.rows.length} polic${p.insurance.rows.length === 1 ? "y" : "ies"}` : "None entered", "openInsurancePolicies"));
  wrap.innerHTML = `
    <p class="field-hint">The year's records a tax preparer usually asks for, from what you've recorded. These are records, not tax advice.</p>
    <div class="tp-top"><label>Year <select class="field-input" id="tpYear">${ys.map(y => `<option${y === String(year) ? " selected" : ""}>${e(y)}</option>`).join("")}</select></label>
      <label>Name on the cover <input class="field-input" id="tpOwner" value="${e(caseData?.taxPacket?.owner || "")}" placeholder="You or your business"></label></div>
    <table class="tp-table"><tbody>${rows.join("")}</tbody></table>
    ${p.missing.length ? `<div class="tp-missing"><strong>Still to fill in</strong>${p.missing.map(m => `<p>${e(m)}</p>`).join("")}</div>` : ""}
    <div class="tp-actions"><span class="tp-files">${p.files.length} file${p.files.length === 1 ? "" : "s"}</span><button type="button" class="btn btn-sm" data-tp-act="draft">Cover page to draft</button><button type="button" class="btn btn-primary btn-sm" data-tp-act="zip"${p.files.length ? "" : " disabled"}>Download files (.zip)</button></div>`;
};

window.openTaxPacket = async function openTaxPacket() {
  const wrap = document.createElement("div");
  wrap.className = "tax-packet";
  let year = taxPacketDefaultYear(), next = null;
  const draw = () => renderTaxPacket(wrap, year);
  draw();
  wrap.addEventListener("change", ev => {
    if (ev.target.id === "tpYear") { year = ev.target.value; draw(); }
    else if (ev.target.id === "tpOwner") { caseData.taxPacket = { owner: ev.target.value.trim() }; saveCaseState(); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const owner = wrap.querySelector("#tpOwner").value.trim();
    if (b.dataset.tpAct === "draft") { const r = draftTaxPacket(year, owner); notify(r.error || `Drafted "${r.title}".`, r.error ? "error" : "success"); }
    else if (b.dataset.tpAct === "zip") { const f = downloadTaxPacket(year, owner); if (f) notify(`Downloaded ${f.length} files.`, "success"); }
    else if (b.dataset.tpOpen) { next = b.dataset.tpOpen; wrap.closest("dialog")?.close("close"); }
  });
  await openDialog({ title: "Tax-time packet", content: wrap, actions: [{ label: "Close", value: "close" }] });
  if (next && typeof window[next] === "function") window[next]();
};
