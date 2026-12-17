// Function Module: renderDiscoverySet
window.renderDiscoverySet = function renderDiscoverySet(kind) {
  const set = DISCOVERY_SETS[kind];
  const container = document.getElementById(set.containerId);
  if (!container) return;

  const role = caseData.partyRole;
  const items = caseData[kind] || [];
  const filter = sideFilters[kind] || "all";
  const counts = PartySide.sideCounts(items, role);
  const waitingOnThem = PartySide.awaitingTheirResponse(kind, items, role).length;
  const waitingOnUs = PartySide.awaitingOurResponse(kind, items, role).length;

  // Numbers run separately for each side, the way they do in the documents each side serves; a request keeps the
  // number it was served with (DiscoveryResponse.servedNumbers)
  const numbers = DiscoveryResponse.servedNumbers(items, role);
  const problems = DiscoveryResponse.isKind(kind) ? DiscoveryResponse.numberingProblems(caseData, kind) : {};
  const problemText = ["theirs", "ours"].map(key => {
    const p = problems[key];
    if (!p || (!p.duplicates.length && !p.gaps.length)) return "";
    const list = ns => ns.map(n => `No. ${n}`).join(", ");
    const parts = [];
    if (p.duplicates.length) parts.push(`${list(p.duplicates)} ${p.duplicates.length === 1 ? "is" : "are"} used twice`);
    if (p.gaps.length) parts.push(`${list(p.gaps)} ${p.gaps.length === 1 ? "is" : "are"} missing`);
    return `${key === "theirs" ? "Their" : "Our"} ${set.plural}: ${parts.join("; ")}.`;
  }).filter(Boolean).join(" ");

  const summary = items.length
    ? `${items.length} ${items.length === 1 ? set.noun : set.plural}: ${counts.ours} ours, ${counts.theirs} from the other side. ${waitingOnThem} waiting on their response, ${waitingOnUs} waiting on yours.`
    : `No ${set.plural} yet.`;

  let html = `
    <div class="section-header">
      <span class="muted">${esc(summary)}</span>
      <span class="row-actions">
        ${counts.ours ? "" : `<button type="button" class="btn" onclick="addStandardDiscoveryItems('${kind}')">${icon("plus")} Add standard ${set.plural}</button>`}
        <button type="button" class="btn" onclick="draftDiscoveryWithAI('${kind}')" title="Propose ${esc(set.plural)} from the counts, timeline and exhibits, for you to review">${icon("plus")} AI draft</button>
        ${counts.theirs ? `<button type="button" class="btn" onclick="suggestDiscoveryResponses('${kind}')" title="Propose responses to the other side's unanswered ${esc(set.plural)}, for you to review">${icon("plus")} Suggest responses</button>
        <button type="button" class="btn" onclick="draftDiscoveryResponses('${kind}')" title="Create our ${esc(kind === "interrogatories" ? "answers to their interrogatories" : "responses to their requests for production")}">${icon("file")} Draft our responses</button>` : ""}
        <button type="button" class="btn" onclick="DISCOVERY_SETS.${kind}.generate()" title="Includes only our ${esc(set.plural)}">${icon("file")} Create document</button>
      </span>
    </div>
    ${kind === "interrogatories" && items.length ? interrogatoryCountLine() : ""}
    ${problemText ? `<p class="discovery-numbering-warning" role="status">${icon("info")} ${esc(problemText)} Edit an item to set the number it was served with${kind === "documentRequests" || kind === "interrogatories" ? ", or ask the agent to check the discovery document for missed requests" : ""}.</p>` : ""}
  `;
  html += `
    <div class="timeline-add-box discovery-add-box">
      <div class="discovery-add-main">
        <div class="field discovery-field">
          <label class="field-label" for="new-dsc-${kind}">New ${esc(set.noun)}: ${esc(set.textLabel.toLowerCase())}</label>
          <textarea id="new-dsc-${kind}" class="field-input" rows="2" placeholder="${esc(set.textPlaceholder)}"></textarea>
        </div>
        <button type="button" class="btn btn-primary" onclick="addDiscoveryItem('${kind}')">${icon("plus")} Add ${esc(set.noun)}</button>
      </div>
      ${addMoreOptions(kind, `
        ${sideSelect(`new-dsc-side-${kind}`, PartySide.defaultSide(kind, role, "manual"), "Served by")}
        ${servedOnField(`new-dsc-served-${kind}`, "")}`, "Who served it, date served")}
    </div>
  `;

  html += items.length ? `<div class="list-controls">${sideFilterBar(kind, items)}${listOrderSelect(kind)}</div>` : "";

  const order = listOrderOf(kind);
  const filtered = items.map((item, idx) => idx).filter(idx => filter === "all" || PartySide.filterBySide([items[idx]], filter, role).length);
  const shown = ListOrder.sort(filtered, order, idx => numbers[idx]);
  // Newest first shows the stored list reversed, so "up" on screen is later in the list
  const canMove = ListOrder.manual(order);
  const upDir = order === "newest" ? 1 : -1;
  if (items.length && shown.length === 0) {
    html += `<p class="muted" style="text-align: center; padding: 10px;">No ${esc(set.plural)} on this side.</p>`;
  }

  html += shown.map(idx => {
    const item = items[idx];
    const isEditing = editingState?.category === kind && editingState?.index === idx;
    const number = `${set.itemLabel} No. ${numbers[idx]}`;
    const theirs = PartySide.isTheirs(item, role);
    const status = PartySide.normalizeDiscoveryStatus(kind, item.status, item.response);
    const up = visibleNeighbor(kind, items, idx, upDir);
    const down = visibleNeighbor(kind, items, idx, -upDir);

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          ${sideSelect("edit-dsc-side", item.servedBy, "Served by")}
          <div class="field discovery-field discovery-number-field">
            <label class="field-label" for="edit-dsc-number">${esc(set.itemLabel)} No.</label>
            <input id="edit-dsc-number" class="field-input" type="number" min="1" step="1" value="${DiscoveryResponse.storedNumber(item) || ""}" placeholder="${numbers[idx]}" title="The number it was served with. Leave empty to number it after the one before it.">
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-dsc-text">${number}: ${esc(set.textLabel)}</label>
            <textarea id="edit-dsc-text" class="field-input" rows="3">${esc(item.text)}</textarea>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-dsc-status">${theirs ? "Your response status" : "Their response status"}</label>
            <select id="edit-dsc-status" class="field-input">${discoveryStatusOptions(kind, status)}</select>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-dsc-response">${theirs ? "Your response" : "Their response"}</label>
            <textarea id="edit-dsc-response" class="field-input" rows="3" placeholder="${theirs ? "Leave blank until you respond" : "Leave blank until they answer"}">${esc(item.response)}</textarea>
          </div>
          ${servedOnField("edit-dsc-served", item.servedOn, item.extendedTo)}
          <div class="field discovery-field" style="margin-top: 4px;">
            <label class="field-checkbox" style="display: flex; align-items: center; gap: 6px; cursor: pointer;">
              <input type="checkbox" id="edit-dsc-filed" ${item.filed ? "checked" : ""} />
              <span>Mark as filed with court (locks against accidental edits)</span>
            </label>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveDiscoveryItem('${kind}', ${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    const responded = Boolean(item.response.trim());
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${number}</strong>
              ${sideBadge(item)}
              ${responseBadge(kind, item)}
              ${filedBadge(item)}
            </div>
            <div class="discovery-text">${esc(item.text)}</div>
            ${responded ? `<div class="discovery-response"><strong>${theirs ? "Your response" : "Response"}:</strong> ${esc(item.response).replace(/#\[([^\]]+)\]/g, (match, tag) => exhibitTagHtml(tag))}</div>` : ""}
            ${sourceTagsHtml(item)}
            ${kind === "documentRequests" && theirs ? requestExhibitsHtml(idx) : ""}
            ${deadlineLineHtml(kind, item)}
            ${findResponseHtml(kind, idx, item)}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon ${item.filed ? "is-filed-btn" : ""}" onclick="toggleFiledItem('${kind}', ${idx})" title="${item.filed ? `Unlock filed ${number}` : `Mark ${number} as filed (locks against accidental edits)`}">${icon(item.filed ? "lock" : "unlock", item.filed ? "Unlock" : "Lock")}</button>
            ${canMove ? `<button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, ${upDir})" ${up < 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${number} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, ${-upDir})" ${down < 0 ? "disabled" : ""} title="Move down">${icon("down", `Move ${number} down`)}</button>` : ""}
            ${commentButtonHtml(kind, idx, number)}
            ${findResponseButtonHtml(kind, idx, item)}
            <button type="button" class="btn-action btn-icon" onclick="editItem('${kind}', ${idx})" title="Edit">${icon("edit", `Edit ${number}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveDiscoveryItem('${kind}', ${idx})" title="Delete">${icon("trash", `Delete ${number}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = html;
}
