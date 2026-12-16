// Discovery from the gaps (#576): for each element nothing proves yet, suggest an admission request, an
// interrogatory and a document request, within the court's limits. Accepting one adds it to our discovery,
// linked to the element on the case board. The logic is in discovery-gaps.js.
const dgEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.discoveryGapsUI = { busy: false, box: null };

/** The chronology facts the model works from (most recent first, capped for small models) */
function dgFacts() {
  return (caseData.timeline || []).filter(t => t && t.event).slice(-60).map(t => `${t.date ? t.date + ": " : ""}${t.event}${t.status ? ` [${t.status}]` : ""}`);
}

/** Template suggestions for every gap, or the elements named; no AI needed */
window.suggestGapDiscovery = function suggestGapDiscovery(elementIds = null) {
  const added = DiscoveryGaps.suggestTemplates(caseData, elementIds);
  if (added.length) { saveCaseState(); renderAll(); }
  return added;
};

/** Asks the AI to word discovery from the case's facts for every gap (or the elements named) */
window.suggestGapDiscoveryAI = async function suggestGapDiscoveryAI(elementIds = null, { outside = false } = {}) {
  const list = DiscoveryGaps.gaps(caseData).filter(g => !elementIds || elementIds.includes(g.id));
  if (!list.length) return { added: [], error: "Every element has proof or is already asked about." };
  const ctx = getDocumentContext();
  const ask = () => streamFetchJSON({ model: MODEL_NAME, temperature: 0.2, response_format: DiscoveryGaps.SCHEMA,
    messages: DiscoveryGaps.messages(caseData, list, { facts: dgFacts(), otherSide: ctx.opposingRole || "the other side" }) }, "Discovery from the gaps");
  try {
    const raw = window.agentPool ? await agentPool.run(() => ask(), { label: "Discovery from the gaps", group: "discovery-gaps", outside }) : await ask();
    if (!raw) return { added: [], error: "Stopped." };
    const added = DiscoveryGaps.suggest(caseData, DiscoveryGaps.clean(raw, caseData, list, "ai"));
    saveCaseState(); renderAll();
    return { added };
  } catch (err) {
    return { added: [], error: `Couldn't get suggestions: ${err.message}` };
  }
};

/** Accepts a suggestion: adds it to our discovery, linked to its element */
window.acceptGapDiscovery = function acceptGapDiscovery(id) {
  const out = DiscoveryGaps.accept(caseData, id);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.dismissGapDiscovery = function dismissGapDiscovery(id) {
  const ok = DiscoveryGaps.dismiss(caseData, id);
  if (ok) saveCaseState();
  return ok;
};

const DG_KIND = { rfa: "Admission request", interrogatory: "Interrogatory", rfp: "Document request" };
const DG_KINDS = { rfa: "Admission requests", interrogatory: "Interrogatories", rfp: "Document requests" };

function drawDiscoveryGaps() {
  const wrap = discoveryGapsUI.box;
  if (!wrap) return;
  const gaps = DiscoveryGaps.gaps(caseData);
  const lim = DiscoveryGaps.limits(caseData);
  const pend = DiscoveryGaps.pending(caseData);
  const limText = k => { const l = lim[k]; return l.limit == null ? `${l.used} served, no set limit` : `${l.left} of ${l.limit} left${l.cite ? ` (${l.cite})` : ""}`; };
  wrap.innerHTML = `
    <p class="field-hint">Elements of your claims that nothing proves yet. For each, a request to admit pins the fact down, an interrogatory finds out their side of it, and a document request gets the papers. Accepting one adds it to your discovery and links it to the element; the proof chart shows it as asked until they respond. Drafting help only: check the court's rules and edit the wording before serving.</p>
    <ul class="dg-limits">${Object.keys(DG_KIND).map(k => `<li><strong>${dgEsc(DG_KINDS[k])}</strong>: ${dgEsc(limText(k))}</li>`).join("")}</ul>
    ${gaps.length ? `<div class="dg-actions">
        <button type="button" class="btn btn-sm" data-templates>Suggest from templates</button>
        <button type="button" class="btn btn-sm btn-primary" data-ai ${discoveryGapsUI.busy ? "disabled" : ""}>${discoveryGapsUI.busy ? "Drafting…" : "Draft from the facts with AI"}</button>
      </div>` : `<p class="empty-state">No gaps: every element has proof or is waiting on a response. Add elements on the case board to see more.</p>`}
    ${gaps.map(g => {
      const mine = pend.filter(s => s.elementId === g.id);
      return `<section class="dg-gap" data-el="${dgEsc(g.id)}">
        <h3><span class="dg-ref">${dgEsc(g.ref)}</span> ${dgEsc(g.text)} <span class="board-badge status-${dgEsc(g.status)}">${dgEsc(CaseBoard.STATUSES[g.status].label)}</span></h3>
        ${g.asked.length ? `<p class="muted">Asked already: ${g.asked.map(dgEsc).join("; ")}</p>` : ""}
        ${mine.length ? `<ul class="dg-list">${mine.map(s => `<li data-id="${dgEsc(s.id)}">
            <div class="dg-kind">${dgEsc(DG_KIND[s.kind])}${s.source === "ai" ? ` <span class="muted">· AI</span>` : ""}</div>
            <div class="dg-text">${dgEsc(s.kind === "rfa" ? `Admit that ${DiscoveryGaps.lowerFirst(s.text)}` : s.text)}</div>
            ${s.why ? `<div class="muted dg-why">${dgEsc(s.why)}</div>` : ""}
            <div class="dg-row"><button type="button" class="btn btn-sm btn-primary" data-accept ${lim[s.kind].left === 0 ? `disabled title="The limit for ${dgEsc(DG_KINDS[s.kind].toLowerCase())} is reached"` : ""}>Add to discovery</button>
              <button type="button" class="btn btn-sm" data-dismiss>Dismiss</button></div></li>`).join("")}</ul>`
          : `<p class="muted">No suggestions yet. <button type="button" class="btn btn-sm" data-templates-one>Suggest for this element</button></p>`}
      </section>`;
    }).join("")}`;
}

window.openDiscoveryGaps = function openDiscoveryGaps() {
  const wrap = document.createElement("div");
  wrap.className = "dg";
  discoveryGapsUI.box = wrap;
  wrap.addEventListener("click", async ev => {
    const li = ev.target.closest("li[data-id]");
    if (ev.target.closest("[data-templates]")) {
      const added = suggestGapDiscovery();
      if (!added.length) notify("Nothing new to suggest from the templates.", "info");
    } else if (ev.target.closest("[data-templates-one]")) {
      suggestGapDiscovery([ev.target.closest("[data-el]").dataset.el]);
    } else if (ev.target.closest("[data-ai]")) {
      discoveryGapsUI.busy = true; drawDiscoveryGaps();
      const r = await suggestGapDiscoveryAI();
      discoveryGapsUI.busy = false;
      if (r.error) notify(r.error, "error");
      else if (!r.added.length) notify("The AI's suggestions were all already served or suggested.", "info");
    } else if (ev.target.closest("[data-accept]") && li) {
      const out = acceptGapDiscovery(li.dataset.id);
      if (out.error) notify(out.error, "error"); else notify(`Added to your ${out.kind === "rfa" ? "chronology as a fact to admit" : out.kind === "rfp" ? "document requests" : "interrogatories"}.`, "success");
    } else if (ev.target.closest("[data-dismiss]") && li) {
      dismissGapDiscovery(li.dataset.id);
    } else return;
    drawDiscoveryGaps();
  });
  drawDiscoveryGaps();
  openDialog({ title: "Discovery from the gaps", content: wrap, actions: [{ label: "Close", value: "close" }] }).then?.(() => { discoveryGapsUI.box = null; });
};
