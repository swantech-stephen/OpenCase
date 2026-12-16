// Function Module: reviewIngestedDiscovery
/**
 * Lists every request found in a discovery document, grouped by kind, each with a checkbox and editable text.
 * The user also says who served the requests and when, which decides whose turn it is to respond and when the
 * response is due. Resolves { servedBy, servedOn, items } with the requests the user kept (as edited), or null
 * if the review was closed without adding.
 * @param {object[]} proposals from DiscoveryIngest.toProposals
 * @param {{doc: object, docIdx: number, result: object, warnings: string[]}} context
 */
window.reviewIngestedDiscovery = async function reviewIngestedDiscovery(proposals, { doc, docIdx, result, warnings = [] }) {
  const name = doc.id || doc.name || "this document";
  const role = caseData.partyRole;
  const servedBy = PartySide.normalizeSide(result.servedBy, PartySide.theirSide(role));
  const sideOptions = PartySide.SIDES
    .map(side => `<option value="${side}" ${side === servedBy ? "selected" : ""}>${esc(PartySide.label(side, role))}</option>`)
    .join("");
  const days = DiscoveryResponse.responseDays(caseData.caseInfo);
  const responding = proposals.filter(p => p.action === "respond").length;
  const replacing = proposals.filter(p => p.action === "replace").length;

  const groups = DiscoveryIngest.KIND_NAMES.map(kind => {
    const cards = proposals
      .map((proposal, idx) => (proposal.kind === kind ? ingestedRequestCardHtml({ ...proposal, docLabel: name }, idx, docIdx) : ""))
      .filter(Boolean);
    return cards.length ? `<p class="ingest-group">${esc(DiscoveryIngest.KINDS[kind].label)} (${cards.length})</p>${cards.join("")}` : "";
  }).join("");

  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">Found ${esc(DiscoveryIngest.summary(proposals))} in ${esc(name)}${result.isResponse ? ", which looks like a set of answers" : ""}. Nothing is added until you choose Add selected. Edit any text first. Interrogatories and requests for production go to the discovery lists, and requests for admission go to the timeline.</p>
    ${responding ? `<p class="muted">${responding} ${responding === 1 ? "request is" : "requests are"} already in the case with no response, so the response from this document is filled in instead.</p>` : ""}
    ${replacing ? `<p class="muted">${replacing} ${replacing === 1 ? "request has" : "requests have"} a different response in the case. Selected, the response from this document replaces it.</p>` : ""}
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    <div class="ingested-served">
      <div class="field">
        <label class="field-label" for="ingest-served-by">Requests served by</label>
        <select id="ingest-served-by" class="field-input">${sideOptions}</select>
      </div>
      <div class="field">
        <label class="field-label" for="ingest-served-on">Date served (optional)</label>
        <input id="ingest-served-on" type="date" class="field-input" value="${esc(DiscoveryResponse.parseDate(result.servedOn))}">
      </div>
      <small class="muted">When the other side served them, our response is due ${days} ${days === 1 ? "day" : "days"} after this date.</small>
    </div>
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-ingest-all="all">Select all</button>
      <button type="button" class="btn-action" data-ingest-all="none">Select none</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">${groups}</div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-ingest]")];
  const cardOf = (idx) => boxes.find(b => Number(b.dataset.ingest) === idx).closest(".ingested-request");
  const counter = wrap.querySelector(".ingest-count");
  const update = () => {
    counter.textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} selected`;
  };
  boxes.forEach(box => box.addEventListener("change", update));
  wrap.querySelectorAll("[data-ingest-all]").forEach(btn => btn.addEventListener("click", () => {
    boxes.forEach(b => { b.checked = btn.dataset.ingestAll === "all"; });
    update();
  }));
  // A second reading that disagrees (#453): its wording and response go into the card's fields, to edit or add
  wrap.addEventListener("click", (e) => {
    const b = e.target.closest("[data-use-other]");
    if (!b) return;
    const idx = Number(b.dataset.useOther);
    const other = proposals[idx].check && proposals[idx].check.other;
    if (!other) return;
    const card = cardOf(idx);
    const text = card.querySelector('[data-f="text"]');
    if (text && !text.readOnly) text.value = other.text;
    const resp = card.querySelector('[data-f="response"]');
    if (resp) resp.value = other.response;
    const box = boxes[boxes.findIndex(x => Number(x.dataset.ingest) === idx)];
    if (box) box.checked = true;
    b.replaceWith(Object.assign(document.createElement("span"), { className: "muted", textContent: "Using the second reading. Check it against the page." }));
    update();
  });
  // Enter in the date field shouldn't close the dialog
  wrap.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) e.preventDefault(); });
  update();

  const readCard = (idx) => {
    const card = cardOf(idx);
    const value = (field) => card.querySelector(`[data-f="${field}"]`)?.value.trim() ?? "";
    return { ...proposals[idx], kind: value("kind") || proposals[idx].kind, text: value("text"), response: value("response") };
  };

  // A checked request with no text can't be added: say so and keep the dialog open
  for (;;) {
    const choice = await openDialog({
      title: `Ingest ${name}`,
      content: wrap,
      actions: [
        { label: "Cancel", value: "cancel" },
        { label: "Add selected", value: "add", variant: "primary" }
      ]
    });
    if (choice !== "add") return null;
    const items = boxes.filter(b => b.checked).map(b => readCard(Number(b.dataset.ingest)));
    if (items.every(item => item.text)) {
      return {
        servedBy: wrap.querySelector("#ingest-served-by").value,
        servedOn: wrap.querySelector("#ingest-served-on").value,
        items
      };
    }
    notify("A selected request has no text. Write it or uncheck it before adding.", "error");
  }
}
