// Function Module: draftDiscoveryResponses
/**
 * "Draft our responses": the entry point for the menu, the lists and Actions Required.
 * kind is "interrogatories", "documentRequests" or "admissions". If any of the other side's items still have
 * no response, a short list is shown first. The user can fill them in, ask for suggestions, or create the
 * document anyway, in which case blank response lines are printed for them.
 */
window.draftDiscoveryResponses = async function draftDiscoveryResponses(kind) {
  if (!DiscoveryResponse.isKind(kind)) return;
  const k = DiscoveryResponse.KINDS[kind];
  const list = DiscoveryResponse.entries(caseData, kind);

  if (list.length === 0) {
    await openDialog({
      title: `No ${k.plural} to respond to`,
      message: `The other side has not served any ${k.plural} on this case. Add theirs in the list, with "Served by" set to the other side, or upload what was served.`,
      actions: [{ label: "Close", value: "cancel", variant: "primary" }]
    });
    return;
  }

  const missing = list.filter(entry => entry.needsResponse);
  if (missing.length === 0) {
    await generateDiscoveryResponses(kind);
    return;
  }

  const shown = missing.slice(0, 8);
  const days = DiscoveryResponse.responseDays(caseData.caseInfo);
  const today = DiscoveryResponse.todayIso();
  const due = missing
    .map(entry => DiscoveryResponse.deadline({ servedOn: entry.servedOn, days, today }))
    .filter(info => info.state !== "unknown")
    .sort((a, b) => a.due.localeCompare(b.due))[0];

  const content = document.createElement("div");
  content.className = "response-missing";
  content.innerHTML = `
    <ul class="response-missing-list">
      ${shown.map(entry => `<li><strong>${esc(k.itemLabel)} No. ${entry.number}:</strong> ${esc(entry.text.replace(/#\[[^\]]*\]/g, "").trim().slice(0, 140))}</li>`).join("")}
    </ul>
    ${missing.length > shown.length ? `<p class="muted">and ${missing.length - shown.length} more.</p>` : ""}
    ${due ? `<p class="muted">${esc(DiscoveryResponse.deadlineText(due))}</p>` : ""}
  `;

  const choice = await openDialog({
    title: `${missing.length} of ${list.length} ${list.length === 1 ? k.noun : k.plural} still ${missing.length === 1 ? "has" : "have"} no response`,
    message: "You can fill them in first. If you continue now, blank response lines are printed for these, to fill in by hand.",
    content,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Fill them in", value: "fill" },
      { label: "Suggest responses", value: "suggest" },
      { label: "Continue with blank lines", value: "continue", variant: "primary" }
    ]
  });

  if (choice === "fill") {
    goToResponses(kind);
  } else if (choice === "suggest") {
    // Check again after the suggestions, since some items may now be answered
    const applied = await suggestDiscoveryResponses(kind);
    if (applied) await draftDiscoveryResponses(kind);
  } else if (choice === "continue") {
    await generateDiscoveryResponses(kind);
  }
}
