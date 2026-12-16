// Offers of judgment (#504): the window that logs offers made and received, keeps the deadline to accept on the
// calendar, drafts an offer or an acceptance, and compares the result with each unaccepted offer. The logic is in
// offers-of-judgment.js.
/** The jurisdiction whose offer-of-judgment rule applies ("US", "GA", …) */
window.offerOfJudgmentLaw = function offerOfJudgmentLaw() { try { return Jurisdictions.forCase(caseData).id || ""; } catch { return ""; } };
const ojLaw = () => offerOfJudgmentLaw();
const ojToday = () => DiscoveryResponse.todayIso();
const ojNames = () => { const ctx = getDocumentContext(); return { party: ctx.activeParty || "", other: ctx.opposingParty || "" }; };

/** Adds (no id) or edits an offer, logs a new one in Settlement, and keeps the calendar in step */
window.saveOfferOfJudgment = function saveOfferOfJudgment(fields, id = null) {
  const out = id ? OffersOfJudgment.update(caseData, id, fields) : OffersOfJudgment.add(caseData, fields);
  if (out.error) return out;
  if (!id && typeof Settlement !== "undefined") {
    const s = Settlement.addOffer(caseData, { date: out.offer.madeOn, from: out.offer.from, amount: (out.offer.amount / 100).toFixed(2), terms: `Offer of judgment ${out.offer.id}${out.offer.terms ? `: ${out.offer.terms}` : ""}` });
    s.offerOfJudgment = out.offer.id;
  }
  OffersOfJudgment.refresh(caseData, ojLaw(), ojToday());
  OffersOfJudgment.syncCalendar(caseData, ojLaw());
  saveCaseState();
  renderAll();
  return out;
};

/** Saves the result to compare against: { amount, date, noLiability } */
window.saveOfferResult = function saveOfferResult(fields) {
  caseData.offerResult = { amount: fields.noLiability ? 0 : OffersOfJudgment.cents(fields.amount), date: /^\d{4}-\d{2}-\d{2}$/.test(fields.date || "") ? fields.date : "", noLiability: !!fields.noLiability };
  saveCaseState();
  return caseData.offerResult;
};

/** Drafts the offer (which = "offer") or the notice of acceptance ("acceptance") */
window.draftOfferOfJudgment = function draftOfferOfJudgment(id, which = "offer") {
  const o = OffersOfJudgment.find(caseData, id);
  if (!o) return notify(`No offer of judgment ${id}.`, "error");
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const { party, other } = ojNames();
  const title = which === "acceptance" ? "NOTICE OF ACCEPTANCE OF OFFER OF JUDGMENT" : "OFFER OF JUDGMENT";
  const body = which === "acceptance" ? OffersOfJudgment.acceptanceHtml(caseData, o, { lawId: ojLaw(), party, other }) : OffersOfJudgment.offerHtml(caseData, o, { lawId: ojLaw(), party, other });
  const html = `<div data-template="offer-of-judgment" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft("offer-of-judgment", which === "acceptance" ? `Acceptance of Offer of Judgment ${o.id}` : `Offer of Judgment ${o.id}`, html);
  return caseData.drafts[0];
};

window.openOffersOfJudgment = async function openOffersOfJudgment() {
  const wrap = document.createElement("div");
  wrap.className = "ojd";
  const law = ojLaw();
  const rule = OffersOfJudgment.ruleOf(law);
  let editing = null;
  OffersOfJudgment.refresh(caseData, law, ojToday());
  const form = (o) => {
    const v = o || { from: "them", madeOn: ojToday(), servedBy: "email" };
    return `<div class="ojd-form" role="group" aria-label="${o ? `Edit ${esc(o.id)}` : "New offer of judgment"}"><div class="ojd-row">
      <label>From <select class="field-input" name="from"><option value="them"${v.from === "them" ? " selected" : ""}>The other side</option><option value="us"${v.from === "us" ? " selected" : ""}>Us</option></select></label>
      <label>Served on <input class="field-input" type="date" name="madeOn" value="${esc(v.madeOn || "")}"></label>
      <label>Served by <select class="field-input" name="servedBy">${Object.entries(OffersOfJudgment.SERVED).map(([k, t]) => `<option value="${k}"${v.servedBy === k ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label>Amount <input class="field-input" name="amount" inputmode="decimal" value="${o ? (o.amount / 100).toFixed(2) : ""}" placeholder="$"></label>
      ${o ? `<label>Status <select class="field-input" name="status">${Object.entries(OffersOfJudgment.STATUSES).map(([k, t]) => `<option value="${k}"${o.status === k ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label>Decided on <input class="field-input" type="date" name="decidedOn" value="${esc(o.decidedOn || "")}"></label>` : ""}
    </div>
    <label class="ojd-check"><input type="checkbox" name="includesCosts"${v.includesCosts ? " checked" : ""}> The amount includes costs accrued so far</label>
    <label>Other terms <textarea class="field-input" name="terms" rows="2">${esc(v.terms || "")}</textarea></label>
    <div class="ojd-actions"><button type="button" class="btn btn-primary ojd-save">${o ? "Save changes" : "Add offer"}</button>${o ? `<button type="button" class="btn ojd-cancel">Cancel</button>` : ""}</div></div>`;
  };
  const draw = () => {
    const offers = OffersOfJudgment.list(caseData);
    const res = caseData.offerResult || {};
    wrap.innerHTML = `<p class="field-hint">A formal offer to let judgment be entered for an amount${rule ? ` (${esc(rule.cite)}, <a href="${rule.source}" target="_blank" rel="noopener">the rule</a>)` : ""}. ${rule ? esc(rule.shift) : "This court's rule isn't on record here; check it for the time to accept and what it can shift."}</p>
      ${editing ? "" : `<details class="ojd-new"${offers.length ? "" : " open"}><summary class="btn">Log an offer of judgment</summary>${form(null)}</details>`}
      <ol class="ojd-list">${offers.map(o => {
        if (editing === o.id) return `<li class="ojd-entry">${form(o)}</li>`;
        const d = OffersOfJudgment.deadline(o, law);
        const cmp = OffersOfJudgment.comparison(caseData, o, null, law);
        return `<li class="ojd-entry" data-id="${esc(o.id)}">
          <div class="ojd-head"><strong>${esc(o.id)}</strong> ${o.from === "us" ? "Our offer" : "Their offer"}: ${OffersOfJudgment.money(o.amount)} <span class="ojd-badge ojd-${o.status}">${esc(OffersOfJudgment.STATUSES[o.status])}</span></div>
          <p class="ojd-meta">${o.madeOn ? `Served ${esc(DiscoveryResponse.formatDate(o.madeOn))}` : "No service date"}${d.date ? ` · last day to accept ${esc(DiscoveryResponse.formatDate(d.date))} (${esc(d.text)})` : d.text ? ` · ${esc(d.text)}` : ""}</p>
          ${cmp.applies != null ? `<p class="ojd-cmp ${cmp.applies ? "ojd-applies" : ""}">${esc(cmp.why)} ${cmp.applies ? `The rule could shift ${cmp.fees ? "fees and expenses" : "costs"} from ${esc(DiscoveryResponse.formatDate(cmp.since))} on to ${cmp.payer === "us" ? "you" : "them"}.${cmp.ours ? ` Your Time &amp; costs since then: costs ${OffersOfJudgment.money(cmp.ours.costs)}${cmp.fees ? `, fees ${OffersOfJudgment.money(cmp.ours.fees)}` : ""}.` : ""}` : "The rule wouldn't shift anything for this offer."}</p>` : ""}
          <div class="ojd-actions">
            <button type="button" class="btn btn-sm ojd-edit">Edit</button>
            ${o.from === "us" ? `<button type="button" class="btn btn-sm ojd-draft-offer">Draft the offer</button>` : ""}
            ${o.from === "them" && o.status === "open" ? `<button type="button" class="btn btn-sm ojd-draft-accept">Draft an acceptance</button>` : ""}
            <button type="button" class="btn btn-sm ojd-remove" aria-label="Delete ${esc(o.id)}">Delete</button>
          </div></li>`;
      }).join("") || `<li class="muted">No offers of judgment yet.</li>`}</ol>
      ${offers.some(o => ["rejected", "expired"].includes(o.status)) ? `<fieldset class="ojd-result"><legend>The result, to compare</legend><div class="ojd-row">
        <label>Judgment amount <input class="field-input" name="resultAmount" inputmode="decimal" value="${res.amount != null && !res.noLiability ? (res.amount / 100).toFixed(2) : ""}"></label>
        <label>Date <input class="field-input" type="date" name="resultDate" value="${esc(res.date || "")}"></label>
        <label class="ojd-check"><input type="checkbox" name="noLiability"${res.noLiability ? " checked" : ""}> No liability (the defendant won)</label>
        <button type="button" class="btn ojd-result-save">Compare</button></div></fieldset>` : ""}
      <div class="ojd-actions"><button type="button" class="btn btn-sm" data-oj-open="openSettlement">Settlement log</button><button type="button" class="btn btn-sm" data-oj-open="openNegotiation">Practice negotiating</button><button type="button" class="btn btn-sm" data-oj-open="openTimeCosts">Time &amp; costs</button></div>
      <p class="field-hint">The rules shown were entered from memory; check the rule's text. These are numbers, not advice about whether to make or accept an offer.</p>`;
  };
  const fieldsOf = box => { const o = {}; box.querySelectorAll("[name]").forEach(el => { o[el.name] = el.type === "checkbox" ? el.checked : el.value; }); return o; };
  wrap.addEventListener("click", ev => {
    const id = ev.target.closest(".ojd-entry")?.dataset.id;
    if (ev.target.closest(".ojd-save")) { const out = saveOfferOfJudgment(fieldsOf(ev.target.closest(".ojd-form")), editing); if (out.error) return notify(out.error, "error"); editing = null; return draw(); }
    if (ev.target.closest(".ojd-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".ojd-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".ojd-remove")) { OffersOfJudgment.remove(caseData, id); OffersOfJudgment.syncCalendar(caseData, law); saveCaseState(); renderAll(); return draw(); }
    if (ev.target.closest(".ojd-draft-offer")) { wrap.closest("dialog")?.close(); return draftOfferOfJudgment(id, "offer"); }
    if (ev.target.closest(".ojd-draft-accept")) { wrap.closest("dialog")?.close(); return draftOfferOfJudgment(id, "acceptance"); }
    if (ev.target.closest(".ojd-result-save")) { const f = fieldsOf(ev.target.closest(".ojd-result")); saveOfferResult({ amount: f.resultAmount, date: f.resultDate, noLiability: f.noLiability }); return draw(); }
    const open = ev.target.closest("[data-oj-open]");
    if (open && typeof window[open.dataset.ojOpen] === "function") { wrap.closest("dialog")?.close(); return window[open.dataset.ojOpen](); }
  });
  draw();
  await openDialog({ title: "Offers of judgment", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
