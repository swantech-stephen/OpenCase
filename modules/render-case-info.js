// Function Module: renderCaseInfo
window.renderCaseInfo = function renderCaseInfo() {
  const container = document.getElementById("caseInfoContainer");
  if (!container) return;

  if (!caseData.caseInfo) caseData.caseInfo = createEmptyCase().caseInfo;
  const info = caseData.caseInfo;
  const isRepresented = info.filingParty === FILING_PARTY.REPRESENTED;
  const ourSide = caseData.partyRole === "DEFENDANT" ? "Defendant" : "Plaintiff";

  const jurisdiction = Jurisdictions.forInfo(info);

  container.innerHTML = `
    <div class="field-grid">
      <div class="field">
        <label class="field-label" for="info-jurisdiction">Jurisdiction</label>
        <select id="info-jurisdiction" class="field-input" onchange="setJurisdiction(this.value)">
          ${Jurisdictions.list().map(j => `<option value="${esc(j.id)}" ${jurisdiction.id === j.id ? "selected" : ""}>${esc(j.name)}</option>`).join("")}
        </select>
        ${jurisdiction.fromMemory ? `<p class="field-hint jurisdiction-unchecked">${esc(jurisdiction.name)}'s court rules here were entered from memory and haven't been checked yet. Deadlines and limits say so where they use them. Check them against <a href="${esc(jurisdiction.sources[0])}" target="_blank" rel="noopener">the official rules</a>.</p>` : ""}
      </div>
      <div class="field">
        <label class="field-label" for="info-courtType">Court</label>
        <select id="info-courtType" class="field-input" onchange="updateCaseInfoField('courtType', this.value)">
          ${Jurisdictions.courtTypes(jurisdiction).map(court => `<option ${info.courtType === court ? "selected" : ""}>${esc(court)}</option>`).join("")}
        </select>
      </div>
      ${caseField("county", jurisdiction.locationLabel, { placeholder: jurisdiction.locationPlaceholder })}
      ${Jurisdictions.usesDistrict(jurisdiction) ? caseField("courtDistrict", jurisdiction.districtLabel, { placeholder: jurisdiction.districtPlaceholder || "" }) : ""}
      ${caseField("caseNumber", "Case / docket number", { placeholder: "Leave blank until filed" })}
      ${caseField("judge", "Presiding judge", { placeholder: "e.g. Hon. Alex Smith" })}
    </div>
    ${rulesNoteHtml(jurisdiction)}
    <div class="field-grid">
      ${caseField("plaintiff", "Plaintiff(s)", { placeholder: "Full legal name" })}
      ${caseField("defendant", "Defendant(s)", { placeholder: "Full legal name" })}
    </div>

    <p class="subsection-title">Who is filing for the ${ourSide.toLowerCase()}?</p>
    <div class="radio-row" role="radiogroup" aria-label="Who is filing">
      <label><input type="radio" name="filingParty" value="${FILING_PARTY.REPRESENTED}" ${isRepresented ? "checked" : ""} onchange="setFilingParty(this.value)"> An attorney (represented)</label>
      <label><input type="radio" name="filingParty" value="${FILING_PARTY.SELF}" ${!isRepresented ? "checked" : ""} onchange="setFilingParty(this.value)"> The ${ourSide.toLowerCase()} (self-represented / pro se)</label>
    </div>

    ${isRepresented ? `
      <p class="subsection-title">Counsel for ${ourSide}</p>
      <div class="field-grid">
        ${caseField("counselName", "Attorney name")}
        ${caseField("counselBarNumber", jurisdiction.barLabel)}
        ${caseField("counselFirm", "Firm")}
      </div>
    ` : `
      <p class="subsection-title">${ourSide}'s contact details</p>
    `}
    <div class="field-grid">
      ${caseField("filerAddress", "Mailing address", { multiline: true, placeholder: "Street\nCity, State ZIP" })}
      ${caseField("filerPhone", "Telephone", { type: "tel" })}
      ${caseField("filerEmail", "Email", { type: "email" })}
    </div>

    <p class="subsection-title">Serve documents on</p>
    <div class="field-grid">
      ${caseField("serveOnName", "Name", { placeholder: `The ${ourSide === "Plaintiff" ? "defendant" : "plaintiff"} or their attorney` })}
      ${caseField("serveOnAddress", "Address", { multiline: true, placeholder: "Street\nCity, State ZIP" })}
    </div>
    ${discoveryDocOptionsHtml(info)}
  `;
}
