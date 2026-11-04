const LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";
const MODEL_NAME = "google/gemma-4-12b-qat";

// Georgia trial courts offered in Case details
const COURT_TYPES = ["Magistrate Court", "State Court", "Superior Court"];

// Who signs the filings: an attorney for the party, or the party themself (pro se)
const FILING_PARTY = { REPRESENTED: "REPRESENTED", SELF: "SELF" };

function createEmptyCase() {
  return {
    stage: "INTAKE",
    partyRole: "PLAINTIFF",
    exhibits: [],
    timeline: [],
    // Counts: each item is { id, title, description, answer }
    counts: [],
    relief: "",
    arguments: [],
    caseInfo: {
      plaintiff: "",
      defendant: "",
      county: "",
      caseNumber: "",
      judge: "",
      courtType: "Superior Court",
      filingParty: FILING_PARTY.REPRESENTED,
      counselName: "",
      counselBarNumber: "",
      counselFirm: "",
      filerAddress: "",
      filerPhone: "",
      filerEmail: "",
      serveOnName: "",
      serveOnAddress: ""
    },
    // Discovery sets: each item is { id, text, response }
    interrogatories: [],
    documentRequests: [],
    drafts: []
  };
}

/**
 * Brings older or imported case data up to the current shape
 */
function normalizeCaseData() {
  migrateClaimToCounts();

  if (!caseData.caseInfo) caseData.caseInfo = {};
  const info = caseData.caseInfo;
  // Cases saved before filing-party mode were all built for self-represented litigants;
  // an empty one gets the same default as a brand-new case
  if (!info.filingParty) info.filingParty = caseHasContent() ? FILING_PARTY.SELF : FILING_PARTY.REPRESENTED;
  if (!info.courtType) info.courtType = "Superior Court";

  if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
  caseData.timeline.forEach(item => {
    // Blank dates used to be stored as the word "Undated", which leaked into pleadings
    if (item && typeof item === "object" && item.date === "Undated") item.date = "";
  });

  Object.keys(DISCOVERY_SETS).forEach(kind => {
    const items = Array.isArray(caseData[kind]) ? caseData[kind] : [];
    caseData[kind] = items
      .filter(item => item && typeof item === "object")
      .map(item => ({
        id: item.id || newDiscoveryId(),
        text: String(item.text ?? ""),
        response: String(item.response ?? "")
      }));
  });

  // The single shared pleading becomes the first entry in the documents list
  if (!Array.isArray(caseData.drafts)) caseData.drafts = [];
  if (caseData.pleading?.html && caseData.drafts.length === 0) {
    const savedAt = caseData.pleading.lastSaved || new Date().toISOString();
    caseData.drafts.push({ id: newDraftId(), type: "pleading", title: "Saved document", html: caseData.pleading.html, createdAt: savedAt, updatedAt: savedAt });
  }
  delete caseData.pleading;
}

/**
 * Cases saved before counts kept the claim as one text box (claimSummary), or as a loose
 * claims list. That text becomes Count I; every count is then cleaned to { id, title, description, answer }.
 */
function migrateClaimToCounts() {
  if (!Array.isArray(caseData.counts)) {
    const legacy = [];
    if (Array.isArray(caseData.claims) && caseData.claims.length > 0) {
      caseData.claims.forEach(claim => {
        if (claim && typeof claim === "object") {
          legacy.push({ title: claim.title || claim.name || claim.claim || "", description: claim.description || claim.body || claim.text || "" });
        } else if (claim) {
          legacy.push({ title: "", description: String(claim) });
        }
      });
    } else if (String(caseData.claimSummary ?? "").trim()) {
      legacy.push({ title: "", description: String(caseData.claimSummary).trim() });
    }
    caseData.counts = legacy;
  }
  delete caseData.claimSummary;
  delete caseData.claims;

  caseData.counts = caseData.counts
    .filter(count => count && typeof count === "object")
    .map(count => ({
      id: count.id || newCountId(),
      title: String(count.title ?? "").trim(),
      description: String(count.description ?? ""),
      answer: String(count.answer ?? "")
    }));
}

let caseData = createEmptyCase();

// Tracks active inline editing { category: 'facts', index: 0 }
let editingState = null;


/**
 * Handles toggling between Defense and Prosecution modes
 */
function handleRoleChange(role) {
  caseData.partyRole = role;
  renderAll();
}

/**
 * Keeps the role dropdown in step with caseData (called from renderAll)
 */
function syncRoleUI() {
  const currentRole = caseData.partyRole || "PLAINTIFF";
  const selectEl = document.getElementById("partyRoleSelect");
  if (selectEl && selectEl.value !== currentRole) {
    selectEl.value = currentRole;
  }
}
/**
 * Moves an exhibit up or down in the array and updates all exhibit identifiers
 * @param {number} index - Current index of the exhibit
 * @param {number} direction - -1 to move up, 1 to move down
 */
function moveExhibit(index, direction) {
  const newIndex = index + direction;

  // Prevent moving out of array bounds
  if (newIndex < 0 || newIndex >= caseData.exhibits.length) return;

  // Swap exhibit elements
  const temp = caseData.exhibits[index];
  caseData.exhibits[index] = caseData.exhibits[newIndex];
  caseData.exhibits[newIndex] = temp;

  // Re-index exhibit IDs (Exhibit 1, Exhibit 2, etc.)
  reindexExhibits();

  // Save state and re-render UI
   
  renderAll();
  logAI("Exhibits Reordered", `Moved exhibit to position ${newIndex + 1}.`);
}

/**
 * Re-assigns Exhibit IDs based on current array order
 */
function reindexExhibits() {
  caseData.exhibits.forEach((ex, idx) => {
    ex.id = `Exhibit ${idx + 1}`;
  });
}
/**
 * Helper to refresh all UI views at once
 */
function renderAll() {
  syncRoleUI();
  renderMatterHeader();
  renderExhibits();
  renderAnswer();
  renderActionItems();
  renderCaseInfo();
  renderTimeline();
  renderCounts();
  renderRelief();
  renderDiscovery();
  renderDrafts();
  applyAiAvailability();
  saveCaseState();
}

/**
 * App bar title, sample badge, getting-started card and role-specific labels
 */
function renderMatterHeader() {
  const info = caseData.caseInfo || {};
  const titleEl = document.getElementById("matterTitle");
  if (titleEl) {
    const caption = info.plaintiff || info.defendant
      ? `${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}`
      : "New case";
    titleEl.innerHTML = `${esc(caption)}${caseData.isSample ? '<span class="sample-badge">Sample</span>' : ""}`;
    document.title = caption === "New case" ? "OpenCase" : `${caption} – OpenCase`;
  }

  document.getElementById("gettingStarted")?.classList.toggle("hidden", caseHasContent());

  const pleadingItem = document.getElementById("newPleadingMenuItem");
  if (pleadingItem) {
    pleadingItem.textContent = caseData.partyRole === "DEFENDANT" ? "Answer and counterclaim" : "Complaint";
  }
}
/**
 * Renders the Basic Case Information Form.
 */
function renderCaseInfo() {
  const container = document.getElementById("caseInfoContainer");
  if (!container) return;

  if (!caseData.caseInfo) caseData.caseInfo = createEmptyCase().caseInfo;
  const info = caseData.caseInfo;
  const isRepresented = info.filingParty === FILING_PARTY.REPRESENTED;
  const ourSide = caseData.partyRole === "DEFENDANT" ? "Defendant" : "Plaintiff";

  container.innerHTML = `
    <div class="field-grid">
      <div class="field">
        <label class="field-label" for="info-courtType">Court</label>
        <select id="info-courtType" class="field-input" onchange="updateCaseInfoField('courtType', this.value)">
          ${COURT_TYPES.map(court => `<option ${info.courtType === court ? "selected" : ""}>${esc(court)}</option>`).join("")}
        </select>
      </div>
      ${caseField("county", "County", { placeholder: "e.g. Fulton County" })}
      ${caseField("caseNumber", "Case / docket number", { placeholder: "Leave blank until filed" })}
      ${caseField("judge", "Presiding judge", { placeholder: "e.g. Hon. Alex Smith" })}
    </div>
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
        ${caseField("counselBarNumber", "Georgia Bar No.")}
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
  `;
}

/**
 * One labelled Case details input bound to caseData.caseInfo[field]
 */
function caseField(field, label, { type = "text", placeholder = "", multiline = false } = {}) {
  const value = caseData.caseInfo?.[field] || "";
  const id = `info-${field}`;
  const input = multiline
    ? `<textarea id="${id}" class="field-input" rows="2" placeholder="${esc(placeholder)}" oninput="updateCaseInfoField('${field}', this.value)">${esc(value)}</textarea>`
    : `<input id="${id}" type="${type}" class="field-input" value="${esc(value)}" placeholder="${esc(placeholder)}" oninput="updateCaseInfoField('${field}', this.value)" />`;
  return `<div class="field"><label class="field-label" for="${id}">${esc(label)}</label>${input}</div>`;
}

function setFilingParty(value) {
  updateCaseInfoField("filingParty", value);
  renderCaseInfo();
}

/**
 * Syncs case info input updates directly into application state (on every keystroke,
 * so a re-render elsewhere never discards what was typed).
 */
function updateCaseInfoField(field, value) {
  if (!caseData.caseInfo) caseData.caseInfo = {};
  caseData.caseInfo[field] = value.trim();
  if (field === "plaintiff" || field === "defendant") renderMatterHeader();
  saveCaseState();
}

// Log AI activity to right panel
function logAI(action, reasoning) {
  const logDiv = document.getElementById("agentLog");
  if (!logDiv) return;
  const entry = document.createElement("div");
  entry.className = action === "Error" ? "log-entry is-error" : "log-entry";
  // Reasoning can be model output or file names, so it is always escaped
  entry.innerHTML = `
    <div class="log-title">${esc(action)}</div>
    <div class="log-reasoning">${esc(reasoning)}</div>
    <div class="log-time">${new Date().toLocaleTimeString()}</div>
  `;
  logDiv.prepend(entry);
}

/**
 * Computes pending user actions based on exhibits requiring context
 */
function getActionItems() {
  const actions = [];
  
  caseData.exhibits.forEach((ex, idx) => {
    if (!ex.userDescription || ex.userDescription.trim() === "") {
      actions.push({
        type: "EXHIBIT_DESCRIPTION_MISSING",
        exhibitIndex: idx,
        exhibitId: ex.id,
        // Grouped exhibits keep the file name on each page, not on the exhibit
        sourceFile: ex.sourceFile || ex.pages?.[0]?.sourceFile || "",
        title: `Add user description to ${ex.id}`
      });
    }
  });

  return actions;
}

/**
 * Renders the pending action items panel in HTML
 */
function renderActionItems() {
  const actionListEl = document.getElementById("actionItemsList");
  if (!actionListEl) return;

  const items = getActionItems();

  if (caseData.exhibits.length === 0) {
    actionListEl.innerHTML = `<p class="notice-warning">No evidence yet. Add files in the Evidence panel to start building the case.</p>`;
    return;
  }
  if (items.length === 0) {
    actionListEl.innerHTML = `<p class="notice-success">All exhibits have a description.</p>`;
    return;
  }

  actionListEl.innerHTML = `
    <p class="notice-warning">${items.length} exhibit${items.length > 1 ? "s need" : " needs"} a description:</p>
    ${items.map(item => `
      <div class="action-item-card">
        <strong>${esc(item.exhibitId)}</strong>${item.sourceFile ? ` <span class="muted">(${esc(item.sourceFile)})</span>` : ""}
        <div class="input-group">
          <label class="visually-hidden" for="action-input-${item.exhibitIndex}">Description for ${esc(item.exhibitId)}</label>
          <input type="text" class="field-input" id="action-input-${item.exhibitIndex}" placeholder="What is this document and why does it matter?" />
          <button type="button" class="btn" onclick="submitExhibitAction(${item.exhibitIndex})">Save</button>
        </div>
      </div>
    `).join("")}
  `;
}
/**
 * Migrates existing flat exhibits into the new grouped structure 
 * where existing data becomes "Page 1" of that exhibit.
 */
function migrateExhibitsToGroupedFormat() {
  if (!caseData || !Array.isArray(caseData.exhibits)) return;

  let migrated = false;

  caseData.exhibits.forEach((ex, idx) => {
    // Check if exhibit is in the old flat format (has imageBase64 or rawText directly on the object)
    if (!ex.pages || !Array.isArray(ex.pages)) {
      migrated = true;

      // Wrap legacy single-file properties into Page 1
      ex.pages = [
        {
          pageLabel: `${ex.id || `Exhibit ${idx + 1}`}, Pg 1`,
          sourceFile: ex.sourceFile || `Document ${idx + 1}`,
          imageBase64: ex.imageBase64 || null,
          rawText: ex.rawText || ex.textExtract || ""
        }
      ];

      // Clean up legacy top-level page properties while keeping exhibit-level metadata
      delete ex.imageBase64;
      delete ex.rawText;
      delete ex.sourceFile;
    }
  });

  if (migrated) {
    reindexExhibits();
     
    logAI("Data Migration", "Converted existing exhibits to grouped structure with Page 1.");
  }
}

/**
 * Handles action item resolution directly from the Action List component
 */
async function submitExhibitAction(index) {
  const inputEl = document.getElementById(`action-input-${index}`);
  const val = inputEl ? inputEl.value.trim() : "";

  if (!val) {
    notify("Describe the exhibit before saving.", "error");
    inputEl?.focus();
    return;
  }

  if (caseData.exhibits[index]) {
    caseData.exhibits[index].userDescription = val;
     
    renderAll();
    logAI("User Notes Updated", `Updated notes for ${caseData.exhibits[index].id}.`);
    if (typeof reimportExhibit === "function") {
      await reimportExhibit(index);
    }
  }
}

// File drop & processing initialization
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");

const answerDropZone = document.getElementById("answerDropZone");
const answerFileInput = document.getElementById("answerInput");

/**
 * Helper to register drop zone events for a specific target element and category mode
 */
function setupDropZone(zoneEl, inputEl, mode) {
  if (!zoneEl || !inputEl) return;

  zoneEl.addEventListener("click", (e) => {
    if (e.target === zoneEl || zoneEl.contains(e.target)) {
      inputEl.click();
    }
  });
  // Drop zones are role="button": open the file picker from the keyboard too
  zoneEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputEl.click();
    }
  });
  zoneEl.addEventListener("dragover", (e) => { e.preventDefault(); zoneEl.classList.add("hover"); });
  zoneEl.addEventListener("dragleave", () => zoneEl.classList.remove("hover"));
  zoneEl.addEventListener("drop", (e) => {
    e.preventDefault();
    zoneEl.classList.remove("hover");
    // Copy the list: it isn't readable once the event ends
    handleFiles([...e.dataTransfer.files], mode);
  });

  inputEl.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleFiles([...e.target.files], mode); // copied, since clearing the input empties its list
      e.target.value = ""; // Reset so the same file can be re-selected if needed
    }
  });
}

// Bind Exhibit upload listeners
setupDropZone(dropZone, fileInput, 'exhibits');

// Bind Answer upload listeners
setupDropZone(answerDropZone, answerFileInput, 'answer');

document.addEventListener("DOMContentLoaded", loadCaseState);

// --- Original files: kept byte-for-byte on the server and linked from every page made from them ---

const ORIGINALS_URL = "/api/originals";
const originalRefs = new WeakMap(); // File -> reference returned by the server

async function sha256Hex(file) {
  // crypto.subtle only exists on https and localhost; the server hashes the upload either way
  if (!window.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Uploads the file exactly as chosen. Returns { id, name, type, size, sha256, lastModified, uploadedAt },
 * or null (after telling the user) if it couldn't be kept; the pages are still added then.
 */
async function storeOriginal(file) {
  try {
    const headers = {
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      "X-File-Type": file.type || "application/octet-stream",
      "X-File-Last-Modified": String(file.lastModified || "")
    };
    const sha256 = await sha256Hex(file);
    if (sha256) headers["X-File-Sha256"] = sha256;

    const res = await fetch(ORIGINALS_URL, { method: "POST", headers, body: file });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || `Upload failed (HTTP ${res.status})`);
    return result.original;
  } catch (err) {
    logAI("Original Not Saved", `${file.name}: ${err.message}`);
    notify(`Couldn't keep the original of ${file.name}: ${err.message} The pages were still added.`, "error");
    return null;
  }
}

/** Distinct original files behind an exhibit's or the answer's pages, in page order */
function originalsOf(item) {
  const found = new Map();
  (item?.pages || []).forEach(page => {
    if (page?.original?.id && !found.has(page.original.id)) found.set(page.original.id, page.original);
  });
  return [...found.values()];
}

/** Download buttons for the toolbar of an exhibit or the answer; empty for cases saved before originals */
function originalDownloadButtons(item) {
  const originals = originalsOf(item);
  return originals.map(orig => {
    const label = originals.length === 1 ? "Original" : orig.name;
    const detail = `${orig.name} · ${formatFileSize(orig.size)}${orig.sha256 ? ` · SHA-256 ${orig.sha256}` : ""}`;
    return `<a class="btn-action" href="${ORIGINALS_URL}/${encodeURIComponent(orig.id)}" download title="Download the original file: ${esc(detail)}">${icon("download")} ${esc(label)}</a>`;
  }).join("");
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// --- Exhibit metadata: read from the untouched original; shown in the sidebar and printed in the binder ---

const metadataRefs = new WeakMap(); // File -> metadata record read at upload
const openMetadataPanels = new Set(); // panels the user expanded, so they stay open when the list redraws

/** Metadata record for a file as it is uploaded; null (after logging) if even the file details failed */
async function readFileMetadata(file, original) {
  try {
    // Without a stored original there's no server hash, so take one here
    const sha256 = original ? undefined : await sha256Hex(file).catch(() => null);
    return await ExhibitMetadata.extractMetadata(file, original, { sha256 });
  } catch (err) {
    logAI("Metadata Not Read", `${file.name}: ${err.message}`);
    return null;
  }
}

function metadataList(exhibit) {
  return Array.isArray(exhibit?.metadata) ? exhibit.metadata.filter(m => m && typeof m === "object") : [];
}

/** Stored record for one original file, wherever it was saved (it stays with its file if a page moves) */
function findMetadataRecord(originalId) {
  for (const ex of caseData.exhibits || []) {
    const found = metadataList(ex).find(m => m.originalId === originalId);
    if (found) return found;
  }
  return null;
}

/** Records to show for an exhibit: one per original file behind its pages, plus any kept without a stored original */
function exhibitMetadataRecords(exhibit) {
  const records = [];
  originalsOf(exhibit).forEach(orig => {
    const record = findMetadataRecord(orig.id);
    if (record) records.push(record);
  });
  metadataList(exhibit).filter(m => !m.originalId).forEach(m => records.push(m));
  return records;
}

/** Saves (or replaces) the record for its original file on this exhibit */
function setExhibitMetadata(exhibit, record) {
  (caseData.exhibits || []).forEach(ex => {
    if (record.originalId && Array.isArray(ex.metadata)) ex.metadata = ex.metadata.filter(m => m?.originalId !== record.originalId);
  });
  exhibit.metadata = [...metadataList(exhibit), record];
}

/** Adds the metadata read at upload to the exhibit that received the file's first page */
function addMetadataToExhibit(exhibit, file) {
  const record = metadataRefs.get(file);
  if (!record) return;
  const known = metadataList(exhibit).some(m => record.originalId
    ? m.originalId === record.originalId
    : !m.originalId && m.file?.name === record.file.name && m.file?.size === record.file.size);
  if (!known) exhibit.metadata = [...metadataList(exhibit), record];
}

/** True when an exhibit has a stored original but no metadata read from it yet (cases saved before this existed) */
function exhibitNeedsMetadata(exhibit) {
  return originalsOf(exhibit).some(orig => !findMetadataRecord(orig.id));
}

/**
 * Reads the metadata again from the stored originals of one exhibit ("Read metadata"),
 * or of every exhibit that is missing it when no index is given.
 */
async function readExhibitMetadata(exIndex) {
  const targets = exIndex === undefined
    ? caseData.exhibits.filter(exhibitNeedsMetadata)
    : [caseData.exhibits[exIndex]].filter(Boolean);
  if (targets.length === 0) return;
  if (targets.every(ex => originalsOf(ex).length === 0)) {
    notify("This exhibit has no stored original file to read. Metadata is read from the original when a file is uploaded.", "error");
    return;
  }

  let read = 0;
  let failed = 0;
  for (const ex of targets) {
    for (const orig of originalsOf(ex)) {
      if (exIndex === undefined && findMetadataRecord(orig.id)) continue;
      try {
        const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(orig.id)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setExhibitMetadata(ex, await ExhibitMetadata.extractMetadata(await res.blob(), orig));
        read++;
      } catch (err) {
        failed++;
        logAI("Metadata Not Read", `${orig.name}: ${err.message}`);
      }
    }
  }
  renderAll();
  if (failed) notify(`Couldn't download ${failed} original file${failed === 1 ? "" : "s"} to read. ${read ? `Read ${read}.` : ""}`.trim(), "error");
  else notify(`Read the metadata of ${read} file${read === 1 ? "" : "s"}.`);
}

function toggleMetadataPanel(el) {
  if (el.open) openMetadataPanels.add(el.dataset.key);
  else openMetadataPanels.delete(el.dataset.key);
}

/** Collapsible "File metadata" panel for the exhibit card; empty when nothing was recorded */
function exhibitMetadataPanel(exhibit) {
  const records = exhibitMetadataRecords(exhibit);
  if (records.length === 0) return "";
  const key = records[0].originalId || records[0].file?.name || exhibit.id;
  const files = records.map(record => {
    const { rows, note } = ExhibitMetadata.describe(record);
    return `
      <div class="meta-file">
        ${records.length > 1 ? `<strong class="meta-file-name">${esc(record.file?.name || "File")}</strong>` : ""}
        <dl class="meta-list">
          ${rows.map(r => `<dt>${esc(r.label)}</dt><dd${r.mono ? ' class="is-mono"' : ""}>${esc(r.value)}</dd>`).join("")}
        </dl>
        ${note ? `<p class="meta-note">${esc(note)}</p>` : ""}
      </div>`;
  }).join("");
  return `
    <details class="meta-panel" data-key="${esc(key)}" ${openMetadataPanels.has(key) ? "open" : ""} ontoggle="toggleMetadataPanel(this)">
      <summary>${icon("info")} File metadata <span class="muted">· ${records.length} file${records.length === 1 ? "" : "s"}</span></summary>
      ${files}
    </details>`;
}

/** For the binder: which page of an exhibit prints each file's metadata (the first page made from that file) */
function binderMetadataByPage(exhibit) {
  const byPage = new Map();
  const add = (pageIdx, record) => byPage.set(pageIdx, [...(byPage.get(pageIdx) || []), record]);
  const placed = new Set();
  (exhibit.pages || []).forEach((page, pageIdx) => {
    const id = page?.original?.id;
    if (!id || placed.has(id)) return;
    placed.add(id);
    const record = findMetadataRecord(id);
    if (record) add(pageIdx, record);
  });
  metadataList(exhibit).filter(m => !m.originalId).forEach(m => add(0, m));
  return byPage;
}

/** Compact black-on-white block of file details under an exhibit page's title */
function binderMetadataBlock(records) {
  if (!records || records.length === 0) return "";
  return records.map(record => {
    const { rows, note } = ExhibitMetadata.describe(record);
    return `
      <div class="meta-block">
        <div class="meta-block-title">File details${records.length > 1 ? `: ${esc(record.file?.name || "")}` : ""}</div>
        <div class="meta-grid">
          ${rows.map(r => `<div class="meta-item${r.mono ? " is-wide" : ""}"><span class="meta-label">${esc(r.label)}</span><span class="meta-value${r.mono ? " is-mono" : ""}">${esc(r.value)}</span></div>`).join("")}
        </div>
        ${note ? `<div class="meta-note">${esc(note)}</div>` : ""}
      </div>`;
  }).join("");
}

/** Records which stored file (and which page of it) a page image or text came from */
function linkPageToOriginal(file, pagePayload) {
  const original = originalRefs.get(file);
  if (original) pagePayload.original = { ...original };
}

/**
 * Main File Handler: Converts documents/PDF pages into Exhibit or Answer pages
 */
async function handleFiles(files, mode = 'exhibits') {
  for (let file of files) {
    const ext = file.name.split('.').pop().toLowerCase();

    // Keep the untouched file on the server before it is converted into page images and text
    const original = await storeOriginal(file);
    if (original) originalRefs.set(file, original);

    // Read the metadata from the same untouched file, not from the re-encoded page images
    if (mode === 'exhibits') {
      const metadata = await readFileMetadata(file, original);
      if (metadata) metadataRefs.set(file, metadata);
    }

    if (ext === 'pdf') {
      await processPdfByPage(file, mode);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await processImageFile(file, mode);
    } else {
      await processTextOrDocxFile(file, mode);
    }
  }

  // Clear target pointers after processing complete file batch
  targetAppendExhibitIndex = null;

  // A newly uploaded answer is read straight away; the user reviews what it would change
  if (mode === 'answer' && typeof autoReadAnswer === "function") await autoReadAnswer();
}

/**
 * Helper: Adds a page payload to the answer document (answer drop zone), or to an existing
 * target exhibit or a new exhibit group
 */
async function attachPageToExhibitGroup(file, pagePayload, mode = 'exhibits') {
  linkPageToOriginal(file, pagePayload);
  if (mode === 'answer') {
    attachPageToAnswer(file, pagePayload);
    return;
  }

  let targetExhibit;

  // Option A: Append to target exhibit if its "Page" button was clicked
  if (targetAppendExhibitIndex !== null && caseData.exhibits[targetAppendExhibitIndex]) {
    targetExhibit = caseData.exhibits[targetAppendExhibitIndex];
    // CLEAR IT IMMEDIATELY so future Drag-and-Drops don't append to this index
    targetAppendExhibitIndex = null; 
  } 
  // Option B: Multi-page PDF group tracking
  else if (window._currentPdfGroup) {
    targetExhibit = window._currentPdfGroup;
  } 
  // Option C: Create a brand new exhibit group
  else {
    targetExhibit = {
      id: `Exhibit ${caseData.exhibits.length + 1}`,
      userDescription: "",
      description: `Imported document: ${file.name}`,
      relevance: "Pending AI analysis...",
      pages: []
    };
    caseData.exhibits.push(targetExhibit);
  }

  // Ensure pages array exists
  if (!targetExhibit.pages) targetExhibit.pages = [];
  addMetadataToExhibit(targetExhibit, file);

  // Re-calculate page label based on position
  pagePayload.pageLabel = `${targetExhibit.id}, Pg ${targetExhibit.pages.length + 1}`;
  targetExhibit.pages.push(pagePayload);

  reindexExhibits();
   
  renderAll();

  // Trigger optional AI processing (skipped when no model is connected, instead of logging a failure per file)
  if (aiAvailable && typeof analyzeAndStoreExhibit === "function") {
    const exIdx = caseData.exhibits.indexOf(targetExhibit);
    await analyzeAndStoreExhibit(targetExhibit, exIdx);
  }
}

/**
 * Adds an uploaded page to the other side's answer document, creating it on the first upload.
 * Later uploads add pages to the same answer.
 */
function attachPageToAnswer(file, pagePayload) {
  if (!caseData.answer) {
    caseData.answer = {
      id: "Answer",
      userDescription: "",
      attorneyDescription: "",
      description: `Answer document: ${file.name}`,
      pages: []
    };
  }
  if (!Array.isArray(caseData.answer.pages)) caseData.answer.pages = [];

  pagePayload.pageLabel = `Answer, Pg ${caseData.answer.pages.length + 1}`;
  caseData.answer.pages.push(pagePayload);
  renderAll();
}

/**
 * Splits PDF into individual page images and groups them under a single Exhibit or Answer
 */
async function processPdfByPage(file, mode) {
  try {
    logAI("PDF Processing", `Loading PDF document: ${file.name}...`);
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    if (mode === 'exhibits') {
      // Create a new exhibit group for this PDF if not manually target-appending
      if (targetAppendExhibitIndex === null) {
        window._currentPdfGroup = {
          id: `Exhibit ${caseData.exhibits.length + 1}`,
          userDescription: "",
          description: `PDF Document: ${file.name} (${pdf.numPages} pages)`,
          relevance: "Pending AI analysis...",
          pages: []
        };
        caseData.exhibits.push(window._currentPdfGroup);
      }
    }

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      logAI("Rendering Page", `Extracting ${file.name} (Page ${pageNum}/${pdf.numPages})...`);

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      await page.render({ canvasContext: ctx, viewport: viewport }).promise;

      // Extract text content if present
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');

      // Convert page canvas to Base64 image
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);

      await attachPageToExhibitGroup(file, {
        sourceFile: `${file.name} (Pg ${pageNum})`,
        imageBase64: imageBase64,
        rawText: pageText,
        originalPage: pageNum
      }, mode);
    }

    delete window._currentPdfGroup;
  } catch (err) {
    logAI("Error", `PDF processing failed: ${err.message}`);
    delete window._currentPdfGroup;
  }
}

/**
 * Handles standalone images (.png, .jpg)
 */
async function processImageFile(file, mode) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      await attachPageToExhibitGroup(file, {
        sourceFile: file.name,
        imageBase64: e.target.result,
        rawText: ""
      }, mode);
      resolve();
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Handles DOCX and Plain Text files
 */
async function processTextOrDocxFile(file, mode) {
  const ext = file.name.split('.').pop().toLowerCase();
  let extractedText = "";

  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
    extractedText = result.value;
  } else {
    extractedText = await file.text();
  }

  await attachPageToExhibitGroup(file, {
    sourceFile: file.name,
    imageBase64: null,
    rawText: extractedText
  }, mode);
}

/**
 * Sanitizes input text to prevent prompt injection and tokenizer loops
 */
function sanitizePromptText(text) {
  if (!text) return "";
  return text
    .replace(/[\x00-\x1F\x7F-\x9F]/g, " ") 
    .replace(/\\/g, "/")                   
    .replace(/"/g, "'")                   
    .replace(/\s+/g, " ")                  
    .trim()
    .substring(0, 1500);                   
}

/**
 * Exhibit Grouping & Page Management
 */

// Move an entire exhibit container up or down
function moveExhibitGroup(exIndex, direction) {
  const newIndex = exIndex + direction;
  if (newIndex < 0 || newIndex >= caseData.exhibits.length) return;

  const temp = caseData.exhibits[exIndex];
  caseData.exhibits[exIndex] = caseData.exhibits[newIndex];
  caseData.exhibits[newIndex] = temp;

  reindexExhibits();
   
  renderExhibits();
}

// Re-index Exhibits and update page number strings
function reindexExhibits() {
  caseData.exhibits.forEach((ex, idx) => {
    ex.id = `Exhibit ${idx + 1}`;
    if (Array.isArray(ex.pages)) {
      ex.pages.forEach((pg, pIdx) => {
        pg.pageLabel = `${ex.id}, Pg ${pIdx + 1}`;
      });
    }
  });
}

// Move a specific page up or down INSIDE an exhibit group
function movePage(exIndex, pageIndex, direction) {
  const pages = caseData.exhibits[exIndex].pages;
  const newIndex = pageIndex + direction;
  if (newIndex < 0 || newIndex >= pages.length) return;

  const temp = pages[pageIndex];
  pages[pageIndex] = pages[newIndex];
  pages[newIndex] = temp;

  reindexExhibits();
   
  renderExhibits();
}

// Delete a single page from an exhibit (or remove group if empty)
async function removePage(exIndex, pageIndex) {
  const exhibit = caseData.exhibits[exIndex];
  if (!exhibit) return;
  const isLastPage = exhibit.pages.length === 1;
  const confirmed = await confirmDialog({
    title: `Delete page ${pageIndex + 1} of ${exhibit.id}?`,
    message: isLastPage ? `This is the only page, so ${exhibit.id} will be removed and later exhibits renumbered.` : "",
    confirmLabel: "Delete page",
    danger: true
  });
  if (!confirmed) return;

  exhibit.pages.splice(pageIndex, 1);

  // If no pages left, delete the entire exhibit container
  if (exhibit.pages.length === 0) {
    caseData.exhibits.splice(exIndex, 1);
  }

  reindexExhibits();
  renderAll();
}

// Trigger file prompt to append pages directly into an existing exhibit
let targetAppendExhibitIndex = null;
function triggerAddPageToExhibit(exIndex) {
  targetAppendExhibitIndex = exIndex;
  document.getElementById('fileInput').click();
}
/**
 * Extracts the first valid JSON object from a string, ignoring trailing garbage
 */
function extractFirstJSONObject(str) {
  const firstOpen = str.indexOf('{');
  const lastClose = str.lastIndexOf('}');
  
  if (firstOpen !== -1 && lastClose > firstOpen) {
    return str.substring(firstOpen, lastClose + 1);
  }
  return str;
}

/**
 * Streams completion tokens from LM Studio in real time and updates the AI Thought Log
 */
async function streamFetchJSON(payload, actionTitle) {
  // Every AI call comes through here. Cloud providers go through the server (which holds the key).
  if (aiSettings.provider !== "lmstudio") return cloudFetchJSON(payload, actionTitle);

  payload.stream = true;
  payload.model = activeAiModel();

  let res;
  try {
    res = await fetch(LM_STUDIO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    throw new Error("Couldn't reach LM Studio. Start its local server and load a model, or pick another provider in AI settings.");
  }

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`LM Studio HTTP ${res.status}: ${errorText}`);
  }

  const logDiv = document.getElementById("agentLog");
  let streamEntry = null;
  let streamContentEl = null;

  if (logDiv) {
    streamEntry = document.createElement("div");
    streamEntry.className = "log-entry active-stream";
    streamEntry.innerHTML = `
      <div class="log-title">${esc(actionTitle)} <span class="pulse-dot muted">(streaming…)</span></div>
      <div class="stream-text"></div>
      <div class="log-time">${new Date().toLocaleTimeString()}</div>
    `;
    logDiv.prepend(streamEntry);
    streamContentEl = streamEntry.querySelector(".stream-text");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let fullContent = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;

      const dataStr = trimmed.replace(/^data:\s*/, "");
      if (dataStr === "[DONE]") continue;

      try {
        const parsedChunk = JSON.parse(dataStr);
        const delta = parsedChunk.choices?.[0]?.delta?.content || "";
        if (delta) {
          fullContent += delta;
          if (streamContentEl) {
            streamContentEl.textContent = fullContent;
          }
        }
      } catch (e) {
        // Ignore incomplete SSE chunk parses
      }
    }
  }

  if (streamEntry) {
    const dot = streamEntry.querySelector(".pulse-dot");
    if (dot) dot.remove();
  }

  return parseModelJSON(fullContent);
}

/**
 * Same as streamFetchJSON for OpenAI, Anthropic, Gemini and custom endpoints. These answer in one piece
 * (no token stream), so the Thought Log entry shows the finished reply.
 */
async function cloudFetchJSON(payload, actionTitle) {
  const logDiv = document.getElementById("agentLog");
  let streamEntry = null;
  if (logDiv) {
    streamEntry = document.createElement("div");
    streamEntry.className = "log-entry active-stream";
    streamEntry.innerHTML = `
      <div class="log-title">${esc(actionTitle)} <span class="pulse-dot muted">(waiting for ${esc(activeAiLabel())}…)</span></div>
      <div class="stream-text"></div>
      <div class="log-time">${new Date().toLocaleTimeString()}</div>
    `;
    logDiv.prepend(streamEntry);
  }

  try {
    const content = await cloudChat(payload);
    if (streamEntry) streamEntry.querySelector(".stream-text").textContent = content;
    return parseModelJSON(content);
  } finally {
    streamEntry?.querySelector(".pulse-dot")?.remove();
  }
}

/** Parses a model reply as JSON, tolerating code fences and surrounding text. */
function parseModelJSON(fullContent) {
  let cleanContent = fullContent.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
  cleanContent = extractFirstJSONObject(cleanContent);

  try {
    return JSON.parse(cleanContent);
  } catch (err) {
    const fallbackClean = cleanContent.replace(/[\r\n]+/g, " ");
    return JSON.parse(fallbackClean);
  }
}
async function reanalyzeExhibit(exhibitIndex) {
  const exhibit = caseData.exhibits[exhibitIndex];
  if (!exhibit) return;

  // 1. Reset AI fields so the UI reflects that analysis is in progress
  exhibit.relevance = "Re-analyzing exhibit with AI...";
  exhibit.isAnalyzing = true; 
  
   
  renderAll();

  // 2. Force AI re-analysis
  if (typeof analyzeAndStoreExhibit === "function") {
    try {
      await analyzeAndStoreExhibit(exhibit, exhibitIndex);
    } catch (err) {
      console.error("Failed to reanalyze exhibit:", err);
      exhibit.relevance = "Failed to re-analyze. Click reanalyze to try again.";
    } finally {
      exhibit.isAnalyzing = false;
       
      renderAll();
    }
  }
}
/**
 * Sends multimodal/text payload to LM Studio for exhibit analysis.
 * Processes pages in small chunks to prevent VRAM/context limits in LM Studio.
 */
async function analyzeAndStoreExhibit(exhibitObj) {
  const indexerSchema = {
    type: "json_schema",
    json_schema: {
      name: "exhibit_analysis",
      strict: true,
      schema: {
        type: "object",
        properties: {
          description: { type: "string", description: "Detailed description of images/text across all pages of this exhibit" }
        },
        required: ["description"]
      }
    }
  };

  // Strip heavy base64 image data from caseData to avoid context overflow
  const lightCaseData = {
    ...caseData,
    exhibits: (caseData.exhibits || []).map(e => ({
      id: e.id,
      description: e.description
    }))
  };

  const pages = exhibitObj.pages && exhibitObj.pages.length > 0 
    ? exhibitObj.pages 
    : [{ rawText: exhibitObj.rawText || "", imageBase64: exhibitObj.imageBase64 || null }];

  // Reduced from 4 to 2 pages per call to prevent LM Studio OOM errors
  const MAX_PAGES_PER_CHUNK = 2; 
  const chunkedDescriptions = [];

  try {
    for (let i = 0; i < pages.length; i += MAX_PAGES_PER_CHUNK) {
      const pageChunk = pages.slice(i, i + MAX_PAGES_PER_CHUNK);
      
      const contentBlocks = [
        {
          type: "text",
          text: `CASE CONTEXT:\n${JSON.stringify(lightCaseData, null, 2)}`
        },
        {
          type: "text",
          text: `You are a OpenCourt evidence analyzer inspecting ${exhibitObj.id} (Pages ${i + 1} to ${i + pageChunk.length} of ${pages.length}). Analyze all attached text and image evidence for this segment considering the case context above:`
        }
      ];

      pageChunk.forEach((pg, idx) => {
        const pageNum = i + idx + 1;
        const cleanOCRText = sanitizePromptText(pg.rawText || pg.extractedText || "");
        
        contentBlocks.push({
          type: "text",
          text: `\n--- PAGE ${pageNum} ---\nText: ${cleanOCRText || "[No extracted text]"}`
        });

        if (pg.imageBase64) {
          contentBlocks.push({
            type: "image_url",
            image_url: { url: pg.imageBase64 }
          });
        }
      });

      const parsedChunk = await streamFetchJSON({
        model: MODEL_NAME,
        messages: [{ role: "user", content: contentBlocks }],
        temperature: 0.1, // Reduced temperature for stable JSON output
        response_format: indexerSchema
      }, `Indexing ${exhibitObj.id} (Pages ${i + 1}-${i + pageChunk.length})`);

      if (parsedChunk) {
        if (parsedChunk.description) chunkedDescriptions.push(`[Pages ${i + 1}-${i + pageChunk.length}]: ${parsedChunk.description}`);
      }
    }

    const finalExhibit = {
      ...exhibitObj,
      userDescription: exhibitObj.userDescription || "",
      description: chunkedDescriptions.join("\n\n") || "No description generated.",
      isAnalyzing: false
    };

    const existingIdx = caseData.exhibits.findIndex(e => e.id === exhibitObj.id);
    if (existingIdx !== -1) {
      caseData.exhibits[existingIdx] = finalExhibit;
    } else {
      caseData.exhibits.push(finalExhibit);
    }

     
    renderAll();

  } catch (err) {
    logAI("Error", `Analysis failed for ${exhibitObj.id}: ${err.message}`);
    exhibitObj.isAnalyzing = false;
    renderAll();
  }
}

// --- The other side's answer: uploaded in its own drop zone, kept apart from the exhibits ----

function renderAnswer() {
  const listEl = document.getElementById("answerList");
  if (!listEl) return;

  const answer = caseData.answer;
  if (!answer || !Array.isArray(answer.pages) || answer.pages.length === 0) {
    listEl.innerHTML = `<p class="panel-hint" style="margin-top: 12px;">No answer uploaded yet.</p>`;
    return;
  }

  if (editingState?.category === 'answer') {
    listEl.innerHTML = `
      <div class="exhibit-card is-editing">
        <strong>Editing the answer</strong>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-userDesc">Description</label>
          <textarea id="edit-ans-userDesc" class="field-input" rows="2">${esc(answer.userDescription)}</textarea>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-attdesc">Attorney notes</label>
          <textarea id="edit-ans-attdesc" class="field-input" rows="2">${esc(answer.attorneyDescription)}</textarea>
        </div>
        <div class="field" style="margin-top: 8px;">
          <label class="field-label" for="edit-ans-desc">Summary</label>
          <textarea id="edit-ans-desc" class="field-input" rows="2">${esc(answer.description)}</textarea>
        </div>
        <div class="exhibit-toolbar">
          <button type="button" class="btn btn-primary" onclick="saveAnswerDetails()">Save</button>
          <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
        </div>
      </div>
    `;
    return;
  }

  const pageCount = answer.pages.length;
  const pagesHtml = answer.pages.map((page, pIdx) => {
    const label = page.pageLabel || `Answer, Pg ${pIdx + 1}`;
    const preview = page.textExtract || page.rawText || "";
    return `
      <div class="page-card">
        <div class="page-card-head">
          <strong>${icon("file")} ${esc(label)}</strong>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="moveAnswerPage(${pIdx}, -1)" ${pIdx === 0 ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveAnswerPage(${pIdx}, 1)" ${pIdx === pageCount - 1 ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="removeAnswerPage(${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
          </span>
        </div>
        ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
        ${page.imageBase64 ? `<img class="page-thumb" src="${esc(page.imageBase64)}" alt="${esc(label)}" />` : ""}
        ${!page.imageBase64 && preview ? `<p class="page-text">${esc(preview)}</p>` : ""}
      </div>
    `;
  }).join("");

  listEl.innerHTML = `
    <div class="exhibit-card">
      <div class="exhibit-card-head">
        <span class="exhibit-badge">Answer</span>
        <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn-action" onclick="document.getElementById('answerInput')?.click()" title="Add pages to the answer">${icon("plus")} Page</button>
        ${originalDownloadButtons(answer)}
        <button type="button" class="btn-action" data-requires-ai onclick="readTheAnswer()" title="Update the timeline and counts from what the answer says">${icon("refresh")} Read the answer</button>
        <button type="button" class="btn-action" onclick="editItem('answer')" title="Edit description and notes">${icon("edit")} Edit</button>
        <button type="button" class="btn-action btn-danger" onclick="confirmRemoveAnswer()" title="Delete the answer">${icon("trash")} Delete</button>
      </div>
      ${answer.userDescription
        ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(answer.userDescription)}</p>`
        : `<p class="exhibit-note is-empty">No description yet.</p>`}
      ${answer.attorneyDescription ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(answer.attorneyDescription)}</p>` : ""}
      ${answer.description ? `<p class="exhibit-note"><strong>Summary:</strong> ${esc(answer.description)}</p>` : ""}
      ${answer.readAt ? `<p class="exhibit-note">Last read ${esc(new Date(answer.readAt).toLocaleString())}</p>` : ""}
      <div class="pages-container">
        ${pagesHtml}
      </div>
    </div>
  `;
}

/** Page labels follow page order, so they are rebuilt after any move or delete */
function relabelAnswerPages() {
  (caseData.answer?.pages || []).forEach((page, idx) => { page.pageLabel = `Answer, Pg ${idx + 1}`; });
}

function moveAnswerPage(pageIndex, direction) {
  const pages = caseData.answer?.pages;
  const target = pageIndex + direction;
  if (!pages || target < 0 || target >= pages.length) return;
  [pages[pageIndex], pages[target]] = [pages[target], pages[pageIndex]];
  relabelAnswerPages();
  renderAll();
}

async function removeAnswerPage(pageIndex) {
  const pages = caseData.answer?.pages;
  if (!pages?.[pageIndex]) return;
  const isLastPage = pages.length === 1;
  const confirmed = await confirmDialog({
    title: `Delete page ${pageIndex + 1} of the answer?`,
    message: isLastPage ? "This is the only page, so the answer will be removed." : "",
    confirmLabel: "Delete page",
    danger: true
  });
  if (!confirmed) return;
  pages.splice(pageIndex, 1);
  if (pages.length === 0) delete caseData.answer;
  relabelAnswerPages();
  renderAll();
}

async function confirmRemoveAnswer() {
  if (!caseData.answer) return;
  const confirmed = await confirmDialog({
    title: "Delete the answer?",
    message: "All of its pages will be removed from this case.",
    confirmLabel: "Delete answer",
    danger: true
  });
  if (!confirmed) return;
  delete caseData.answer;
  if (editingState?.category === 'answer') editingState = null;
  renderAll();
}

function saveAnswerDetails() {
  const answer = caseData.answer;
  if (answer) {
    answer.userDescription = document.getElementById("edit-ans-userDesc")?.value.trim() || "";
    answer.attorneyDescription = document.getElementById("edit-ans-attdesc")?.value.trim() || "";
    answer.description = document.getElementById("edit-ans-desc")?.value.trim() || "";
  }
  editingState = null;
  renderAll();
}

function renderExhibits() {
  const listEl = document.getElementById("exhibitList");
  if (!listEl) return;

  if (!caseData.exhibits || caseData.exhibits.length === 0) {
    listEl.innerHTML = `<p class="panel-hint" style="margin-top: 12px;">No exhibits yet.</p>`;
    return;
  }

  const missingMetadata = caseData.exhibits.filter(exhibitNeedsMetadata).length;
  const metadataNotice = missingMetadata ? `
    <div class="meta-notice">
      <span>${missingMetadata} exhibit${missingMetadata === 1 ? " has" : "s have"} an original file but no metadata yet.</span>
      <button type="button" class="btn-action" onclick="readExhibitMetadata()">${icon("info")} Read metadata</button>
    </div>` : "";

  listEl.innerHTML = metadataNotice + caseData.exhibits.map((ex, exIdx) => {
    const isEditing = editingState?.category === 'exhibits' && editingState?.index === exIdx;
    const isFirstEx = exIdx === 0;
    const isLastEx = exIdx === caseData.exhibits.length - 1;
    const pageCount = (ex.pages || []).length;

    if (isEditing) {
      return `
        <div class="exhibit-card is-editing">
          <strong>Editing ${esc(ex.id)}</strong>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-userDesc">Description</label>
            <textarea id="edit-ex-userDesc" class="field-input" rows="2">${esc(ex.userDescription)}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-attdesc">Attorney notes</label>
            <textarea id="edit-ex-attdesc" class="field-input" rows="2">${esc(ex.attorneyDescription)}</textarea>
          </div>
          <div class="field" style="margin-top: 8px;">
            <label class="field-label" for="edit-ex-desc">AI summary</label>
            <textarea id="edit-ex-desc" class="field-input" rows="2">${esc(ex.description)}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveInlineEdit('exhibits', ${exIdx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    // Render individual pages inside this exhibit group
    const pagesHtml = (ex.pages || []).map((page, pIdx) => {
      const isFirstPg = pIdx === 0;
      const isLastPg = pIdx === ex.pages.length - 1;
      const label = page.pageLabel || `Pg ${pIdx + 1}`;
      const preview = page.textExtract || page.rawText || "";

      return `
        <div class="page-card">
          <div class="page-card-head">
            <strong>${icon("file")} ${esc(label)}</strong>
            <span class="row-actions">
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, -1)" ${isFirstPg ? "disabled" : ""} title="Move page up">${icon("up", `Move ${label} up`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePage(${exIdx}, ${pIdx}, 1)" ${isLastPg ? "disabled" : ""} title="Move page down">${icon("down", `Move ${label} down`)}</button>
              <button type="button" class="btn-action btn-icon" onclick="movePageToAnotherExhibit(${exIdx}, ${pIdx})" title="Move page to another exhibit">${icon("move", `Move ${label} to another exhibit`)}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="removePage(${exIdx}, ${pIdx})" title="Delete page">${icon("trash", `Delete ${label}`)}</button>
            </span>
          </div>
          ${page.sourceFile ? `<small class="page-source">${esc(page.sourceFile)}</small>` : ""}
          ${page.imageBase64 ? `<img class="page-thumb" src="${esc(page.imageBase64)}" alt="${esc(label)}" />` : ""}
          ${!page.imageBase64 && preview ? `<p class="page-text">${esc(preview)}</p>` : ""}
        </div>
      `;
    }).join("");

    return `
      <div class="exhibit-card">
        <div class="exhibit-card-head">
          <span class="exhibit-badge">${esc(ex.id)}</span>
          <span class="muted">${pageCount} page${pageCount === 1 ? "" : "s"}</span>
        </div>
        <div class="exhibit-toolbar">
          <button type="button" class="btn-action" onclick="moveExhibitGroup(${exIdx}, -1)" ${isFirstEx ? "disabled" : ""} title="Move exhibit up">${icon("up")} Up</button>
          <button type="button" class="btn-action" onclick="moveExhibitGroup(${exIdx}, 1)" ${isLastEx ? "disabled" : ""} title="Move exhibit down">${icon("down")} Down</button>
          <button type="button" class="btn-action" onclick="triggerAddPageToExhibit(${exIdx})" title="Add a page to this exhibit">${icon("plus")} Page</button>
          ${originalDownloadButtons(ex)}
          ${originalsOf(ex).length ? `<button type="button" class="btn-action" onclick="readExhibitMetadata(${exIdx})" title="Read the dates, device, author and other details stored inside the original file">${icon("info")} Read metadata</button>` : ""}
          <button type="button" class="btn-action" data-requires-ai onclick="reanalyzeExhibit(${exIdx})" title="Run the AI analysis again">${icon("refresh")} Re-analyze</button>
          <button type="button" class="btn-action" onclick="editItem('exhibits', ${exIdx})" title="Edit description and notes">${icon("edit")} Edit</button>
          <button type="button" class="btn-action btn-danger" onclick="confirmRemoveExhibit(${exIdx})" title="Delete this exhibit">${icon("trash")} Delete</button>
        </div>

        ${ex.userDescription
          ? `<p class="exhibit-note"><strong>Description:</strong> ${esc(ex.userDescription)}</p>`
          : `<p class="exhibit-note is-empty">No description yet.</p>`}
        ${ex.attorneyDescription
          ? `<p class="exhibit-note"><strong>Attorney notes:</strong> ${esc(ex.attorneyDescription)}</p>`
          : ""}
        ${ex.description ? `<p class="exhibit-note"><strong>AI summary:</strong> ${esc(ex.description)}</p>` : ""}
        ${exhibitMetadataPanel(ex)}
        <div class="pages-container">
          ${pagesHtml}
        </div>
      </div>
    `;
  }).join("");
}

async function confirmRemoveExhibit(exIndex) {
  const ex = caseData.exhibits[exIndex];
  if (!ex) return;
  const confirmed = await confirmDialog({
    title: `Delete ${ex.id}?`,
    message: `This removes ${ex.id} and its ${(ex.pages || []).length} page(s) from the case. Later exhibits are renumbered.`,
    confirmLabel: "Delete exhibit",
    danger: true
  });
  if (confirmed) removeItem('exhibits', exIndex);
}

/**
 * Generates and triggers print for a complete, structured court case binder
 * with strict single-page exhibit layout and section page breaks.
 */
/**
 * The most recently edited complaint (or our answer, for the defense) in Documents, if any.
 * "pleading" is the type older cases' single saved pleading was migrated to.
 */
function latestPleadingDraft() {
  const ourType = caseData.partyRole === "DEFENDANT" ? "answer" : "complaint";
  const drafts = (caseData.drafts || []).slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return drafts.find(d => d.type === ourType) || drafts.find(d => d.type === "pleading") || null;
}

function exportPrintableBinder() {
  if (!caseHasContent()) {
    notify("Add case details, evidence or a chronology before exporting a binder.", "error");
    return;
  }

  flushActiveDraft();
  const info = caseData.caseInfo || {};
  const reliefText = Array.isArray(caseData.relief) ? caseData.relief.join("\n") : (caseData.relief || "");

  // 1. The binder opens with our pleading (the complaint, or our answer when we're the defendant).
  // Until one has been created, it opens with the caption instead.
  const pleadingDraft = latestPleadingDraft();
  const captionHeaderHtml = pleadingDraft ? `
    <div class="binder-section page-break binder-pleading">
      ${sanitizeHTML(pleadingDraft.html)}
    </div>
  ` : `
    <div class="header" style="text-align: center; margin-bottom: 24px;">
      <h2 style="margin: 0; font-size: 14pt; text-transform: uppercase;">In the ${esc(info.courtType || 'Superior Court')} of ${esc(info.county || '[County]')}</h2>
      <p style="margin: 2px 0 16px; font-weight: bold; font-size: 11pt;">State of Georgia</p>

      <table style="width: 100%; border-collapse: collapse; border: none; margin-bottom: 20px; font-size: 11pt;">
        <tr style="border: none;">
          <td style="width: 55%; border: none; padding: 0; text-align: left; vertical-align: top;">
            <strong>${esc(info.plaintiff || '[Plaintiff Name]')}</strong>,<br />
            <span style="margin-left: 20px;">Plaintiff,</span><br /><br />
            v.<br /><br />
            <strong>${esc(info.defendant || '[Defendant Name]')}</strong>,<br />
            <span style="margin-left: 20px;">Defendant.</span>
          </td>
          <td style="width: 5%; border: none; padding: 0; text-align: center; border-right: 2px solid #000; vertical-align: middle;">
            )<br />)<br />)<br />)<br />)<br />)
          </td>
          <td style="width: 40%; border: none; padding-left: 15px; text-align: left; vertical-align: top;">
            <strong>Case No.:</strong> ${esc(info.caseNumber || 'Not yet assigned')}<br /><br />
            <strong>Judge:</strong> ${esc(info.judge || 'Not yet assigned')}<br /><br />
            <strong>Date Generated:</strong> ${new Date().toLocaleDateString()}
          </td>
        </tr>
      </table>
    </div>
  `;

  // 2. Build Table of Contents & Exhibits Section
  let tocRows = "";
  let exhibitsHtml = "";

  caseData.exhibits.forEach((ex, exIdx) => {
    const pageCount = (ex.pages || []).length;
    tocRows += `
      <tr>
        <td><strong>${esc(ex.id)}</strong></td>
        <td>${esc(ex.userDescription || 'No description provided.')}</td>
        <td style="text-align: center;">${pageCount} Page${pageCount !== 1 ? 's' : ''}</td>
      </tr>
    `;

    const metadataByPage = binderMetadataByPage(ex);
    exhibitsHtml += `
      <div class="binder-section page-break">
        <div class="exhibit-header">
          <h2>${esc(ex.id)}</h2>
          <span class="badge">${pageCount} Page${pageCount !== 1 ? 's' : ''}</span>
        </div>
        <div class="pages-list">
          ${(ex.pages || []).map((page, pIdx) => {
            const pageLabel = page.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
            const imgId = `img_${exIdx}_${pIdx}`;
            const pageText = page.textExtract || page.rawText || "";

            return `
              <div class="page-entry${metadataByPage.has(pIdx) ? " has-meta" : ""}">
                <div class="page-content-wrapper">
                  <div class="page-title-bar" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <div class="page-title">${esc(pageLabel)} <small style="font-weight: normal; color: #555;">(${esc(page.sourceFile || '')})</small></div>
                    ${page.imageBase64 ? `
                      <label class="no-print invert-toggle-label" style="font-size: 9pt; font-weight: normal; background: #eef2ff; border: 1px solid #c7d2fe; padding: 2px 6px; border-radius: 4px; cursor: pointer;">
                        <input type="checkbox" class="invert-checkbox" data-img="${imgId}"> Invert dark-mode colors
                      </label>
                    ` : ''}
                  </div>
                  ${binderMetadataBlock(metadataByPage.get(pIdx))}
                  ${page.imageBase64
                    ? `<div class="img-wrapper"><img id="${imgId}" class="printable-img" src="${esc(page.imageBase64)}" alt="${esc(pageLabel)}" /></div>`
                    : (pageText ? `<div class="text-page">${esc(pageText)}</div>` : '')}
                </div>
                <div class="flip-page-number">${esc(ex.id)} • Page ${pIdx + 1}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  });

  // 3. Build Timeline Section
  const timelineHtml = (caseData.timeline || []).length > 0 ? `
    <div class="binder-section page-break">
      <h3>Chronology</h3>
      <table>
        <thead>
          <tr>
            <th style="width: 20%;">Date</th>
            <th>Event and cited exhibits</th>
            <th style="width: 16%;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${caseData.timeline.map(item => {
            const rawEvent = typeof item === 'object' ? (item.event || '') : item;
            const formattedEvent = esc(rawEvent).replace(
              /#\[([^\]]+)\]/g,
              (match, tag) => `<span class="exhibit-tag">${tag}</span>`
            );
            const status = TIMELINE_STATUS_LABELS[item.status] || item.status || '';
            return `
              <tr>
                <td><strong>${esc(item.date || 'Undated')}</strong></td>
                <td>${formattedEvent}${item.response ? `<div class="response">Response: ${esc(item.response)}</div>` : ''}</td>
                <td>${esc(status)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  ` : '';

  // Counts, each with the answer or defense when there is one
  const answerLabel = caseData.partyRole === "DEFENDANT" ? "Defendant's answer" : "Answer or defense";
  const countsHtml = (caseData.counts || []).length > 0
    ? caseData.counts.map((count, idx) => `
        <div class="claim-box"><strong>${esc(countHeading(count, idx))}</strong>\n${countTextHtml(count.description)}${count.answer.trim() ? `\n\n<strong>${answerLabel}:</strong> ${esc(count.answer)}` : ""}</div>`).join("")
    : '<div class="claim-box"><em>No counts entered yet.</em></div>';

  // 4. Construct Final HTML
  const binderHTML = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Case Binder - ${esc(info.caseNumber || `${info.plaintiff || ''} v. ${info.defendant || ''}`)}</title>
      <style>
        @page { size: letter; margin: 0.4in; }
        body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; line-height: 1.3; font-size: 10.5pt; margin: 0; padding: 15px; }

        .binder-section { margin-bottom: 20px; }
        h2 { font-size: 15pt; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 10px; margin-top: 0; }
        h3 { font-size: 12pt; margin-bottom: 8px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }

        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9.5pt; }
        th, td { border: 1px solid #999; padding: 5px 8px; text-align: left; vertical-align: top; }
        th { background-color: #f2f2f2; font-weight: bold; }

        .claim-box, .relief-box { background: #f9f9f9; border-left: 4px solid #333; padding: 10px; margin-bottom: 15px; white-space: pre-wrap; }
        .exhibit-tag { background: #eee; border: 1px solid #999; padding: 0 5px; border-radius: 3px; font-weight: bold; font-size: 0.85em; }
        .response { margin-top: 3px; font-style: italic; color: #444; }

        .exhibit-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .badge { background: #000; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 8.5pt; font-weight: bold; }

        /* Enforce single-page bounding box for exhibit pages */
        .page-entry {
          position: relative;
          height: 9.3in;
          max-height: 9.3in;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-sizing: border-box;
          overflow: hidden;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }

        .page-content-wrapper { flex-grow: 1; display: flex; flex-direction: column; overflow: hidden; }
        .page-title { font-weight: bold; font-size: 10.5pt; }
        .img-wrapper { text-align: center; flex-grow: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .img-wrapper img { max-width: 100%; max-height: 6.2in; object-fit: contain; border: 1px solid #ccc; transition: filter 0.2s ease; }
        /* File details: black on white whatever the app theme is */
        .meta-block { background: #fff; color: #000; border: 1px solid #000; padding: 5px 8px; margin: 2px 0 8px; max-height: 2.3in; overflow: hidden; }
        .meta-block + .meta-block { margin-top: 0; }
        .meta-block-title { font-weight: bold; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 4px; }
        .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 12px; }
        .meta-item { font-size: 8pt; line-height: 1.25; min-width: 0; }
        .meta-item.is-wide { grid-column: 1 / -1; }
        .meta-label { display: block; color: #333; font-size: 7pt; text-transform: uppercase; letter-spacing: 0.03em; }
        .meta-value { display: block; color: #000; overflow-wrap: anywhere; }
        .meta-value.is-mono { font-family: 'Courier New', Courier, monospace; font-size: 7.5pt; }
        .meta-note { font-size: 8pt; font-style: italic; color: #333; margin-top: 4px; }
        .has-meta .img-wrapper img { max-height: 5in; }
        .text-page { flex-grow: 1; white-space: pre-wrap; font-family: 'Courier New', Courier, monospace; font-size: 10pt; border: 1px solid #ccc; padding: 14px; overflow: hidden; }

        /* Inversion styles */
        img.inverted {
          filter: invert(0.92) hue-rotate(180deg) !important;
          -webkit-filter: invert(0.92) hue-rotate(180deg) !important;
        }

        .flip-page-number {
          text-align: right;
          font-weight: bold;
          font-size: 10pt;
          font-family: monospace;
          border-top: 1.5px solid #000;
          padding-top: 4px;
          margin-top: 6px;
          text-transform: uppercase;
        }

        .page-break { page-break-before: always !important; break-before: page !important; }

        .toolbar { background: #e9eff7; border: 1px solid #c9d6e8; padding: 10px; margin-bottom: 15px; text-align: center; border-radius: 4px; }
        .toolbar button { padding: 6px 12px; font-size: 12px; font-weight: bold; cursor: pointer; border-radius: 4px; border: 1px solid #1f3a5f; background: #fff; color: #1f3a5f; margin: 0 2px; }
        .toolbar button.primary { background: #1f3a5f; color: #fff; }

        @media print {
          .no-print { display: none !important; }
          body { padding: 0; }
          .page-entry { height: 9.6in; max-height: 9.6in; }
          .img-wrapper img { max-height: 6.8in; }
          .has-meta .img-wrapper img { max-height: 5.6in; }
        }
      </style>
    </head>
    <body>
      <div class="toolbar no-print">
        <button class="primary" onclick="window.print()">Print / Save as PDF</button>
        <button onclick="setAllInvert(true)">Invert all images</button>
        <button onclick="setAllInvert(false)">Reset images</button>
      </div>

      ${captionHeaderHtml}

      <div class="binder-section page-break">
        <h3>Exhibit Index</h3>
        <table>
          <thead>
            <tr>
              <th style="width: 20%;">Exhibit #</th>
              <th>Description</th>
              <th style="width: 15%; text-align: center;">Pages</th>
            </tr>
          </thead>
          <tbody>
            ${tocRows || '<tr><td colspan="3">No exhibits.</td></tr>'}
          </tbody>
        </table>
      </div>

      <div class="binder-section page-break">
        <h3>Counts</h3>
        ${countsHtml}
      </div>

      <div class="binder-section" style="margin-top: 24px;">
        <h3>Prayer for Relief</h3>
        <div class="relief-box">${reliefText ? esc(reliefText) : '<em>No prayer for relief entered yet.</em>'}</div>
      </div>

      ${timelineHtml}

      ${exhibitsHtml}

      <script>
        document.querySelectorAll('.invert-checkbox').forEach(chk => {
          chk.addEventListener('change', () => {
            document.getElementById(chk.dataset.img)?.classList.toggle('inverted', chk.checked);
          });
        });

        function setAllInvert(shouldInvert) {
          document.querySelectorAll('.invert-checkbox').forEach(chk => {
            chk.checked = shouldInvert;
            chk.dispatchEvent(new Event('change'));
          });
        }
      </script>
    </body>
    </html>
  `;

  // Shown in-app in a sandboxed frame: no pop-up to block, and the binder can't reach this page
  const dialog = document.getElementById("binderModal");
  const frame = document.getElementById("binderFrame");
  frame.srcdoc = binderHTML;
  if (!dialog.open) dialog.showModal();
}
// Global temporary store for current AI drafts
let currentDrafts = {
  relief: ""
};

/**
 * Generate Prayer for Relief draft
 */
async function generateReliefDraft() {
  const container = document.getElementById("relief-draft-container");
  const draftTextEl = document.getElementById("relief-draft-text");

  container.style.display = "block";
  draftTextEl.innerText = "⏳ Drafting Prayer for Relief based on case details...";

  const lightCaseData = {
    ...caseData,
    exhibits: (caseData.exhibits || []).map(e => ({ id: e.id, description: e.description, relevance: e.relevance }))
  };

  const prompt = `
You are a legal drafting assistant for a Court filing.
Based on the case details below, draft a formal "Prayer for Relief" stating specifically what remedies, monetary damages, or actions the plaintiff is seeking from the court.

CASE DATA:
${JSON.stringify(lightCaseData, null, 2)}
  `.trim();

  try {
    const response = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1
    }, "Drafting Prayer for Relief");

    const draftContent = typeof response === "string" ? response : (response.content || response.text || JSON.stringify(response));

    currentDrafts.relief = draftContent;
    draftTextEl.innerText = draftContent;
  } catch (err) {
    draftTextEl.innerText = "❌ Failed to generate draft: " + err.message;
  }
}

/**
 * Accept AI draft and update case state
 */
function acceptDraft(field) {
  if (!currentDrafts[field]) return;

  // Update caseData field
  caseData[field] = currentDrafts[field];
  
  // Save and re-render app state
   
  renderAll();
}

/**
 * Discard AI draft and hide comparison container
 */
function discardDraft(type) {
  if (type === 'relief') {
    document.getElementById("relief-draft-container").style.display = "none";
    currentDrafts.relief = "";
  }
}
let currentInputTarget = null;
let hashtagStartIndex = -1;

/**
 * Attaches '#' hashtag autocomplete listener to timeline text inputs
 */
function attachHashtagAutocomplete(inputEl) {
  inputEl.addEventListener('input', handleTimelineInput);
  inputEl.addEventListener('keydown', handleTimelineKeydown);
  inputEl.addEventListener('blur', () => {
    // Delay hiding so clicks on the dropdown register
    setTimeout(() => hideTagDropdown(), 200);
  });
}

function handleTimelineInput(e) {
  const input = e.target;
  const cursor = input.selectionStart;
  const textBeforeCursor = input.value.substring(0, cursor);
  
  // Look for '#' symbol right before or surrounding current cursor position
  const lastHashIdx = textBeforeCursor.lastIndexOf('#');

  if (lastHashIdx !== -1) {
    const query = textBeforeCursor.substring(lastHashIdx + 1);
    // Ensure no space between # and current query (unless intentionally typing)
    if (!query.includes(' ') || query.length < 15) {
      currentInputTarget = input;
      hashtagStartIndex = lastHashIdx;
      showTagDropdown(input, query.toLowerCase());
      return;
    }
  }
  
  hideTagDropdown();
}

function showTagDropdown(input, query) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (!dropdown || !caseData || !caseData.exhibits) return;

  // Build tag options list from exhibit groups + individual pages
  let options = [];

  caseData.exhibits.forEach(ex => {
    // Add exhibit group tag
    options.push({ tag: `${ex.id}`, label: `${ex.id}`, info: `${(ex.pages || []).length} pages` });

    // Add individual page tags
    (ex.pages || []).map((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
      options.push({ tag: `${pageLabel}`, label: pageLabel, info: pg.sourceFile || '' });
    });
  });

  // Filter options based on typed query after '#'
  const filtered = options.filter(opt => opt.tag.toLowerCase().includes(query));

  if (filtered.length === 0) {
    hideTagDropdown();
    return;
  }

  // Render items
  dropdown.innerHTML = filtered.map((opt, idx) => `
    <div class="tag-dropdown-item ${idx === 0 ? "active" : ""}" role="option" data-tag="#[${esc(opt.tag)}]">
      <span>${esc(opt.label)}</span>
      <small>${esc(opt.info)}</small>
    </div>
  `).join('');

  // Attach click listeners to options
  dropdown.querySelectorAll('.tag-dropdown-item').forEach(item => {
    item.addEventListener('mousedown', (evt) => {
      evt.preventDefault();
      insertTag(item.getAttribute('data-tag'));
    });
  });

  // Position dropdown near the input element
  const rect = input.getBoundingClientRect();
  dropdown.style.left = `${rect.left + window.scrollX}px`;
  dropdown.style.top = `${rect.bottom + window.scrollY + 4}px`;
  dropdown.style.width = `${Math.max(rect.width, 240)}px`;
  dropdown.classList.remove('hidden');
}

function insertTag(tagText) {
  if (!currentInputTarget || hashtagStartIndex === -1) return;

  const val = currentInputTarget.value;
  const cursor = currentInputTarget.selectionStart;

  // Replace text from '#' up to cursor with full tag format e.g. #[Exhibit 1, Pg 2]
  const before = val.substring(0, hashtagStartIndex);
  const after = val.substring(cursor);

  currentInputTarget.value = `${before}${tagText} ${after}`;
  currentInputTarget.focus();

  // Fire change event so case state updates saved values
  currentInputTarget.dispatchEvent(new Event('input'));
  hideTagDropdown();
}

function hideTagDropdown() {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

function handleTimelineKeydown(e) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (dropdown && !dropdown.classList.contains('hidden')) {
    const items = [...dropdown.querySelectorAll('.tag-dropdown-item')];
    const current = items.findIndex(item => item.classList.contains('active'));

    if (e.key === 'Escape') {
      hideTagDropdown();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
      e.preventDefault();
      const next = (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((item, idx) => item.classList.toggle('active', idx === next));
      items[next].scrollIntoView({ block: 'nearest' });
    } else if ((e.key === 'Enter' || e.key === 'Tab') && current !== -1) {
      e.preventDefault();
      insertTag(items[current].getAttribute('data-tag'));
    }
    return;
  }

  // Enter in the new-event description adds the event
  if (e.key === 'Enter' && e.target.id === 'new-tl-event') {
    e.preventDefault();
    addTimelineItem();
  }
}
/**
 * Autonomous Micro-Task Loop with Streamed Model Decisions
 */
async function runOrchestrator(notification = null) {
  const exhibitSummaries = caseData.exhibits.map(e => ({
    id: e.id,
    source: e.sourceFile,
    userDescription: e.userDescription || "None provided",
    description: e.description,
    relevance: e.relevance
  }));

  const payloadContext = {
    stage: caseData.stage,
    timeline: caseData.timeline,
    counts: countsForAi(),
    arguments: caseData.arguments,
    available_exhibits: exhibitSummaries
  };

  const isDefense = caseData.partyRole === "DEFENDANT";
  let systemInstruction = isDefense ? `
  You are an autonomous legal orchestrator Defending a Court case step-by-step.
  ` : `
  You are an autonomous legal orchestrator Prosecuting a Court case step-by-step.
  `;
  systemInstruction += `
  Review the current case JSON state. Select EXACTLY ONE micro-action.

  Micro-Actions:
  1. "REIMPORT_EXHIBIT": Re-evaluate evidence with current context. In the payload, set "targets" as an array of 1 or 2 items. You can choose:
   - Option A (Cross-Exhibit Comparison): Two different 1-page exhibits (e.g. [{"exhibit": "1", "pages": [1]}, {"exhibit": "2", "pages": [1]}]).
   - Option B (Single Exhibit Multi-Page): Up to two pages from the same exhibit (e.g. [{"exhibit": "1", "pages": [1, 2]}]).
   Include a targeted "question" to guide the visual focus.
  2. "COMPLETE": Select when facts, statutory exemptions, and defense pleadings are fully structured. Set payload to empty string.
`;
  if (notification !=null){
    notification = `WARNING: `+ notification + `\nDO NOT ATTEMPT THAT AGAIN.\n `;
    systemInstruction =  notification + systemInstruction;
  }
  
  const orchestratorSchema = {
    type: "json_schema",
    json_schema: {
      name: "case_orchestrator_decision",
      strict: true,
      schema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["REIMPORT_EXHIBIT", "COMPLETE"],
            description: notification,
          },
          reasoning: { type: "string", description: "Why this action was chosen." },
          payload: {
          type: "object",
          description: "Payload for REIMPORT_EXHIBIT action",
          properties: {
            targets: {
              type: "array",
              description: "List of 1 to 2 exhibit targets to re-evaluate concurrently (e.g. two 1-page exhibits, or two pages of one exhibit). Max 2 pages total.",
              items: {
                type: "object",
                properties: {
                  exhibit: { type: "string", description: "Exhibit ID or number e.g. '1', 'Exhibit 1', or 'Exhibit A'" },
                  pages: { 
                    type: "array", 
                    items: { type: "integer" },
                    description: "1-based page numbers to analyze e.g. [1] or [1, 2]" 
                  }
                },
                required: ["exhibit", "pages"]
              }
            },
            question: { 
              type: "string", 
              description: "Targeted focus question for the exhibit analysis, or empty string if none" 
            }
          },
          required: ["targets", "question"]
        }
        },
        required: ["action", "reasoning", "payload"]
      }
    }
  };

  try {
    const decision = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: JSON.stringify(payloadContext, null, 2) }
      ],
      temperature: 0.9, // higher temperature for more orchestrational randomness
      response_format: orchestratorSchema
    }, "Orchestration Reasoning");

    logAI(`Executing Action: ${decision.action}`, decision.reasoning || "Running micro-step");
    await executeMicroAction(decision);

  } catch (err) {
    logAI("Error", `Orchestrator fault: ${err.message}`);
  }
}

async function executeMicroAction(decision) {
  let payload = decision.payload;

  if (typeof payload === "string" && (payload.startsWith("{") || payload.startsWith("["))) {
    try { payload = JSON.parse(payload); } catch (e) { /* keep string */ }
  }

  switch (decision.action) {
    case "ASK_QUESTION":
      document.getElementById("aiQuestionText").innerText = typeof payload === "string" ? payload : (payload.question || JSON.stringify(payload));
      document.getElementById("aiPromptBox").classList.remove("hidden");
      break;
    case "REIMPORT_EXHIBIT": {
      let targets = [];
      let question = "";

      // 1. Flexible Payload Normalization
      if (typeof payload === "object" && payload !== null) {
        question = payload.question || "";
        
        if (Array.isArray(payload.targets) && payload.targets.length > 0) {
          targets = payload.targets;
        } else if (payload.exhibit) {
          // Fallback for single-exhibit payload shape
          let parsedPages = [1];
          if (Array.isArray(payload.pages)) {
            parsedPages = payload.pages.map(p => parseInt(p, 10)).filter(n => !isNaN(n));
          } else if (typeof payload.pages === "number") {
            parsedPages = [payload.pages];
          } else if (typeof payload.pages === "string") {
            const matches = payload.pages.match(/\d+/g);
            if (matches) parsedPages = matches.map(n => parseInt(n, 10));
          }

          targets = [{
            exhibit: payload.exhibit,
            pages: parsedPages
          }];
        }
      } else if (typeof payload === "string") {
        try {
          const parsed = JSON.parse(payload);
          question = parsed.question || "";
          if (Array.isArray(parsed.targets)) {
            targets = parsed.targets;
          } else if (parsed.exhibit) {
            targets = [{ exhibit: parsed.exhibit, pages: parsed.pages || [1] }];
          }
        } catch (e) {
          targets = [{ exhibit: payload, pages: [1] }];
        }
      }

      if (targets.length === 0) {
        logAI("Re-import Skipped", "No valid exhibit targets provided in payload.");
        setTimeout(() => runOrchestrator(), 100);
        break;
      }

      // Cap at 2 targets total per turn
      const cappedTargets = targets.slice(0, 2);

      // 2. Process each target exhibit
      for (const item of cappedTargets) {
        const rawRefStr = String(item.exhibit || "").trim();
        const digitsMatch = rawRefStr.match(/\d+/);
        const extractedNum = digitsMatch ? digitsMatch[0] : null;

        const targetIndex = caseData.exhibits.findIndex((e, idx) => {
          const eId = String(e.id || "").toLowerCase().trim();
          const cleanRef = rawRefStr.toLowerCase();

          if (eId === cleanRef) return true;
          if (extractedNum !== null) {
            const targetNum = parseInt(extractedNum, 10);
            if (targetNum === idx + 1 || targetNum === idx) return true;
            if (eId.includes(String(targetNum))) return true;
          }
          return false;
        });

        if (targetIndex !== -1) {
          const ex = caseData.exhibits[targetIndex];
          
          // Check & increment loop limit per exhibit
          ex.reimportCount = (ex.reimportCount || 0) + 1;

          if (ex.reimportCount > 3) {
            const blockMsg = `Orchestration Loop Blocked. Exhibit "${ex.id}" re-imported ${ex.reimportCount - 1} times already. Skipping to prevent infinite loop.`;
            logAI("Orchestration Loop Blocked", blockMsg);
            continue;
          }

          // Normalize pages array for target call
          let targetPages = item.pages;
          if (!Array.isArray(targetPages)) {
            targetPages = typeof targetPages === "number" ? [targetPages] : [1];
          }

          // Execute reimport with focused exhibit, question, and page list
          await reimportExhibit(targetIndex, question, targetPages);
        } else {
          logAI("Re-import Skipped", `Exhibit target "${rawRefStr}" not found in case exhibits.`);
        }
      }

      // Resume orchestrator loop for next action after processing all targets
      setTimeout(() => runOrchestrator(), 500);
      break;
    }

    case "COMPLETE":
      logAI("Finished", "Case preparation complete. All exhibits mapped.");
      break;

    default:
      logAI("Warning", `Unknown action "${decision.action}" requested.`);
      break;
  }
}

/**
 * Records the user's answer to the orchestrator's question and lets it take the next step
 */
async function handleUserSubmit() {
  const inputEl = document.getElementById("userInput");
  const answer = inputEl?.value.trim();
  if (!answer) {
    notify("Type an answer first.", "error");
    inputEl?.focus();
    return;
  }

  const question = document.getElementById("aiQuestionText")?.innerText || "";
  if (!Array.isArray(caseData.arguments)) caseData.arguments = [];
  caseData.arguments.push({ question, answer, answeredAt: new Date().toISOString() });
  saveCaseState();

  inputEl.value = "";
  document.getElementById("aiPromptBox")?.classList.add("hidden");
  logAI("Answer Recorded", answer);
  await runOrchestrator({ type: "USER_ANSWER", question, answer });
}

document.getElementById("userInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleUserSubmit();
});

/**
 * Re-evaluates an exhibit with optional targeted page selection and focus questions.
 * @param {number} index - Index of exhibit in caseData.exhibits
 * @param {string|null} question - Targeted question or focus instruction
 * @param {Array<number>|number|null} pageNumbers - 1-based page index or array of pages (e.g., [1, 2]). Defaults to all if null.
 */
async function reimportExhibit(index, question = null, pageNumbers = null) {
  const ex = caseData.exhibits[index];
  if (!ex) return;

  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";

  // Normalize pages array from exhibit
  const allPages = ex.pages && ex.pages.length > 0 
    ? ex.pages 
    : [{ rawText: ex.rawText || "", imageBase64: ex.imageBase64 || null }];

  // 1. Resolve targeted page indices (1-based -> 0-based)
  let targetPagesWithIndices = [];

  if (pageNumbers !== null && pageNumbers !== undefined) {
    const requested = Array.isArray(pageNumbers) ? pageNumbers : [pageNumbers];
    
    // Filter and map valid page numbers
    requested.forEach(pNum => {
      const idx = parseInt(pNum, 10) - 1; // Convert 1-based to 0-based
      if (idx >= 0 && idx < allPages.length) {
        targetPagesWithIndices.push({
          pageNumber: idx + 1,
          pageData: allPages[idx]
        });
      }
    });
  }

  // Fallback to all pages if no specific valid pages were provided
  if (targetPagesWithIndices.length === 0) {
    targetPagesWithIndices = allPages.map((pg, idx) => ({
      pageNumber: idx + 1,
      pageData: pg
    }));
  }

  const targetedPageListStr = targetPagesWithIndices.map(p => `Page ${p.pageNumber}`).join(", ");
  const logMessage = question 
    ? `Re-indexing ${ex.id} (${targetedPageListStr}) with focus question: "${question}"` 
    : `Re-indexing ${ex.id} (${targetedPageListStr}) using active case context...`;

  logAI("Re-analyzing Exhibit", logMessage);

  const indexerSchema = {
    type: "json_schema",
    json_schema: {
      name: "exhibit_analysis",
      strict: true,
      schema: {
        type: "object",
        properties: {
          description: { 
            type: "string", 
            description: "An exact, detailed factual description of the document format, dates, participants, text contents, and visible images across these specific pages." 
          },
          relevance: { 
            type: "string", 
            description: "Direct answer to the targeted focus question and legal relevance to the case strategy." 
          }
        },
        required: ["description"]
      }
    }
  };

  const lightCaseData = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    stage: caseData.stage,
    timeline: caseData.timeline || [],
    counts: countsForAi(),
    exhibits: (caseData.exhibits || []).map(e => ({
      id: e.id,
      description: e.description
    }))
  };

  const MAX_PAGES_PER_CHUNK = 2; 
  const chunkedDescriptions = [];
  const chunkedRelevances = [];

  try {
    // 2. Process selected pages in chunks of MAX_PAGES_PER_CHUNK
    for (let i = 0; i < targetPagesWithIndices.length; i += MAX_PAGES_PER_CHUNK) {
      const pageChunk = targetPagesWithIndices.slice(i, i + MAX_PAGES_PER_CHUNK);
      const pageRangeLabel = pageChunk.map(p => `Page ${p.pageNumber}`).join(" & ");

      const contentBlocks = [
        {
          type: "text",
          text: `CASE CONTEXT:\n${JSON.stringify(lightCaseData, null, 2)}`
        },
        {
          type: "text",
          text: `You are a Magistrate Court evidence analyzer inspecting ${ex.id} (${pageRangeLabel} of ${allPages.length}). 
CRITICAL REQUIREMENT: In the 'description' field, provide a complete factual summary of what this document segment physically is (dates, sender/receiver, photos, verbatim text, details). DO NOT summarize your task in the description field.`
        }
      ];

      if (ex.userDescription) {
        contentBlocks.push({
          type: "text",
          text: `USER NOTES / DESCRIPTION: '${ex.userDescription}'`
        });
      }

      if (question && String(question).trim().length > 0) {
        contentBlocks.push({
          type: "text",
          text: `TARGETED QUESTION (Answer this ONLY in the 'relevance' field, NOT in description):\n"${question.trim()}"`
        });
      }

      // Attach text and image_url for each selected page in the chunk
      pageChunk.forEach(pItem => {
        const pageNum = pItem.pageNumber;
        const pg = pItem.pageData;
        const cleanOCRText = sanitizePromptText(pg.rawText || pg.extractedText || "");
        
        contentBlocks.push({
          type: "text",
          text: `\n--- PAGE ${pageNum} ---\nText: ${cleanOCRText || "[No extracted text]"}`
        });

        if (pg.imageBase64) {
          contentBlocks.push({
            type: "image_url",
            image_url: { url: pg.imageBase64 }
          });
        }
      });

      const parsedChunk = await streamFetchJSON({
        model: MODEL_NAME,
        messages: [{ role: "user", content: contentBlocks }],
        temperature: 0.1,
        response_format: indexerSchema
      }, `Re-indexing ${ex.id} (${pageRangeLabel})`);

      if (parsedChunk) {
        if (parsedChunk.description) {
          chunkedDescriptions.push(`[${pageRangeLabel}]: ${parsedChunk.description}`);
        }
        if (parsedChunk.relevance) {
          chunkedRelevances.push(`[${pageRangeLabel}]: ${parsedChunk.relevance}`);
        }
      }
    }

    const newDescriptionStr = chunkedDescriptions.join("\n\n").trim();
    const newRelevanceStr = chunkedRelevances.join("\n\n").trim();

    // 3. Preserve overall description state if only analyzing a subset of pages
    let finalDescription = ex.description || "";
    if (targetPagesWithIndices.length === allPages.length) {
      finalDescription = newDescriptionStr.length > 30 ? newDescriptionStr : (ex.description || "No description generated.");
    } else if (newDescriptionStr.length > 0) {
      finalDescription = `${finalDescription}\n\n--- Updated Targeted Re-analysis (${targetedPageListStr}) ---\n${newDescriptionStr}`.trim();
    }

    let finalRelevance = ex.relevance || "";
    if (newRelevanceStr.length > 0) {
      finalRelevance = `${newRelevanceStr}\n\n${finalRelevance}`.trim();
    }

    caseData.exhibits[index] = {
      ...ex,
      description: finalDescription,
      relevance: finalRelevance,
      lastAnalyzedQuestion: question || ex.lastAnalyzedQuestion || null,
      lastAnalyzedPages: targetPagesWithIndices.map(p => p.pageNumber),
      isAnalyzing: false
    };

    saveCaseState();
    renderAll();
    logAI("Re-index Complete", `Successfully updated ${ex.id} (${targetedPageListStr}) description and relevance.`);
    
  } catch (err) {
    logAI("Error", `Re-analysis failed for ${ex.id}: ${err.message}`);
    if (caseData.exhibits[index]) {
      caseData.exhibits[index].isAnalyzing = false;
    }
    renderAll();
  }
}

// Case is kept in IndexedDB (via idb-keyval) rather than localStorage, which
// overflows its ~5MB quota once exhibit page images are attached.
// The key is per user so a shared browser never shows one account's case to another.
const LEGACY_CASE_STORAGE_KEY = "magistrateCaseData"; // pre-per-user key; cleared on load
let caseStorageKey = null;    // "opencase:case:<userId>", set once we know who is logged in
let caseStateLoaded = false;  // blocks saves until the stored case has been restored
let saveCaseTimer = null;
let cloudSyncHash = null;     // fingerprint of the case at the last cloud save/load
let cloudSyncedAt = null;     // when that cloud save/load happened (ISO string)
let saveStatusTimer = null;

function saveCaseState() {
  if (!caseStateLoaded || !caseStorageKey || !window.idbKeyval) return;

  // Debounce: renderAll can fire several times for a single user action
  clearTimeout(saveCaseTimer);
  renderSaveStatus("saving");
  saveCaseTimer = setTimeout(() => {
    idbKeyval.set(caseStorageKey, { caseData, cloudSyncHash, cloudSyncedAt })
      .then(() => renderSaveStatus())
      .catch(err => {
        console.error("Failed to save case locally:", err);
        renderSaveStatus("error");
        logAI("Error", `Could not save case in this browser: ${err.message}`);
      });
  }, 250);
}

/**
 * App bar chip: whether the case is saved, and whether the cloud copy is current
 */
function renderSaveStatus(state) {
  const el = document.getElementById("saveStatus");
  if (!el) return;

  if (state === "saving") {
    el.textContent = "Saving…";
    el.className = "status-chip";
    return;
  }
  if (state === "error") {
    el.textContent = "Not saved in this browser";
    el.className = "status-chip is-warn";
    return;
  }

  // Comparing with the cloud copy fingerprints the whole case, so don't do it on every keystroke
  clearTimeout(saveStatusTimer);
  saveStatusTimer = setTimeout(() => {
    if (!caseHasContent()) {
      el.textContent = "Nothing to save yet";
      el.className = "status-chip is-off";
      return;
    }
    const inSync = fingerprintCase(caseData) === cloudSyncHash;
    el.textContent = inSync
      ? `Saved to cloud${cloudSyncedAt ? ` · ${formatDateTime(cloudSyncedAt)}` : ""}`
      : "Saved in this browser · not in cloud yet";
    el.className = `status-chip ${inSync ? "is-ok" : "is-warn"}`;
  }, 400);
}

/**
 * Restores the logged-in user's last saved case on page load
 */
async function loadCaseState() {
  let restoredFromCloud = false;
  checkAiAvailability();
  try {
    const me = await fetch('/api/auth/me').then(res => (res.ok ? res.json() : null));
    if (me?.user?.id) caseStorageKey = `opencase:case:${me.user.id}`;

    if (window.idbKeyval) {
      await idbKeyval.del(LEGACY_CASE_STORAGE_KEY);
      const stored = caseStorageKey ? await idbKeyval.get(caseStorageKey) : null;
      if (stored && Array.isArray(stored.caseData?.exhibits)) {
        caseData = stored.caseData;
        cloudSyncHash = stored.cloudSyncHash ?? null;
        cloudSyncedAt = stored.cloudSyncedAt ?? null;
        migrateExhibitsToGroupedFormat();
      } else if (caseStorageKey) {
        // No copy in this browser (new device, or after logout): pick up the cloud copy
        restoredFromCloud = await restoreCaseFromCloud();
      }
    }
  } catch (err) {
    console.error("Failed to load saved case:", err);
  }

  normalizeCaseData();
  caseStateLoaded = true;
  renderAll();
  if (restoredFromCloud) markCloudSynced();
}

/**
 * Fetches this account's cloud case as a JSON string, or null if none is saved yet
 */
async function fetchCloudCasePayload() {
  const res = await fetch('/api/case/load');
  const result = await res.json().catch(() => ({}));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(result.error || `Load failed (HTTP ${res.status})`);
  return result.isCompressed ? decompressString(result.caseData) : result.caseData;
}

async function restoreCaseFromCloud() {
  const payload = await fetchCloudCasePayload();
  if (!payload) return false;

  const restored = JSON.parse(payload);
  if (!Array.isArray(restored?.exhibits)) return false;

  caseData = restored;
  migrateExhibitsToGroupedFormat();
  return true;
}

/**
 * Cheap fingerprint of the case, used to tell whether local edits differ from the cloud copy
 */
function fingerprintCase(data) {
  const str = JSON.stringify(data);
  let hash = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${str.length}`;
}

function markCloudSynced() {
  cloudSyncHash = fingerprintCase(caseData);
  cloudSyncedAt = new Date().toISOString();
  saveCaseState();
}

function caseHasContent() {
  const info = caseData.caseInfo || {};
  return caseData.exhibits.length > 0
    || (caseData.answer?.pages || []).length > 0
    || (caseData.timeline || []).length > 0
    || (caseData.drafts || []).length > 0
    || Object.keys(DISCOVERY_SETS).some(kind => (caseData[kind] || []).length > 0)
    || (caseData.counts || []).length > 0
    || (Array.isArray(caseData.relief) ? caseData.relief.length > 0 : Boolean(caseData.relief))
    || ['plaintiff', 'defendant', 'county', 'caseNumber', 'judge'].some(field => info[field]);
}

function hasUnsyncedChanges() {
  flushActiveDraft();
  return caseHasContent() && fingerprintCase(caseData) !== cloudSyncHash;
}

/**
 * Replaces the current case with an empty one (Reset All). The empty case is saved
 * locally, so the cloud copy isn't automatically restored over it on the next load.
 */
function startEmptyCase() {
  closeDraftEditor();
  caseData = createEmptyCase();
  editingState = null;
  renderAll();
}

/**
 * Removes this user's case from the browser (used on logout)
 */
async function clearLocalCaseState() {
  clearTimeout(saveCaseTimer);
  caseStateLoaded = false; // stop any further autosave before the page goes away
  try {
    if (window.idbKeyval && caseStorageKey) await idbKeyval.del(caseStorageKey);
  } catch (err) {
    console.error("Failed to clear saved case:", err);
  }
}

/**
 * Loads one of the fictional matters from sample-matters.js (for demos and onboarding)
 */
async function loadSampleMatter(key) {
  const sample = SAMPLE_MATTERS[key] || DEMO_CASES[key];
  if (!sample) return;

  if (caseHasContent()) {
    const confirmed = await confirmDialog({
      title: "Replace the current case?",
      message: `Loading the sample "${sample.label}" replaces the case in this browser. Save it to the cloud first if you want to keep it.`,
      confirmLabel: "Load sample",
      danger: true
    });
    if (!confirmed) return;
  }

  closeDraftEditor();
  caseData = structuredClone(sample.data);
  editingState = null;
  normalizeCaseData();
  renderAll();
  notify(`Loaded the sample matter. Every name and detail in it is fictional.`, "success");
}

// --- AI availability: AI controls are disabled, not left to fail, when no model is reachable ---

let aiAvailable = false;

async function checkAiAvailability() {
  await fetchAiSettings();
  const usingLocal = aiSettings.provider === "lmstudio";
  if (usingLocal) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(LM_STUDIO_URL.replace(/\/chat\/completions$/, "/models"), { signal: controller.signal });
      clearTimeout(timer);
      aiAvailable = res.ok;
    } catch {
      aiAvailable = false;
    }
  } else {
    // Cloud providers are not pinged on every load; "Test connection" in AI settings checks the key
    aiAvailable = cloudProviderConfigured();
  }

  const statusEl = document.getElementById("aiStatus");
  if (statusEl) {
    statusEl.textContent = aiAvailable ? "AI: connected" : "AI: not connected";
    statusEl.className = `status-chip ${aiAvailable ? "is-ok" : "is-off"}`;
    statusEl.title = aiAvailable
      ? `Using ${activeAiModel()}${usingLocal ? "" : ` (${activeAiLabel()})`}`
      : usingLocal
        ? "AI features are off. Start a local model in LM Studio, or choose another provider in AI settings."
        : `AI features are off. Add ${aiSettings.provider === "custom" ? "an endpoint address" : "an API key"} in AI settings.`;
  }
  applyAiAvailability();
}

function applyAiAvailability() {
  document.querySelectorAll("[data-requires-ai]").forEach(el => {
    if (el.dataset.titleOriginal === undefined) el.dataset.titleOriginal = el.title || "";
    el.disabled = !aiAvailable;
    el.title = aiAvailable ? el.dataset.titleOriginal : "Needs a connected AI model";
  });
}
function renderFacts() {
  document.getElementById("factsList").innerHTML = caseData.facts.map((f, idx) => {
    const isEditing = editingState?.category === 'facts' && editingState?.index === idx;

    if (isEditing) {
      return `
        <li style="margin-bottom: 6px; list-style: none;">
          <div style="display: flex; gap: 6px; width: 100%;">
            <input id="edit-fact-val" type="text" value="${f.replace(/"/g, '&quot;')}" style="flex:1; background:var(--surface-2); color:var(--text); border:1px solid var(--border-strong); border-radius:4px; padding:4px;" />
            <button class="btn-action" onclick="saveInlineEdit('facts', ${idx})">💾</button>
            <button class="btn-action btn-danger" onclick="cancelInlineEdit()">❌</button>
          </div>
        </li>
      `;
    }

    return `
      <li style="margin-bottom: 6px;">
        <span>${f}</span>
        <span class="action-btns" style="margin-left: 8px;">
          <button class="btn-action" onclick="editItem('facts', ${idx})">✏️</button>
          <button class="btn-action btn-danger" onclick="removeItem('facts', ${idx})">🗑️</button>
        </span>
      </li>
    `;
  }).join("");
}

/**
 * Renders the timeline UI list, including Request for Admission responses & statuses.
 */
function renderTimeline() {
  const container = document.getElementById("timelineList");
  if (!container) return;

  const items = caseData.timeline || [];

  // 1. Form for adding a new event (including the other side's admission status)
  let html = `
    <div class="timeline-add-box">
      <div class="timeline-add-grid">
        <div class="field">
          <label class="field-label" for="new-tl-date">Date</label>
          <input id="new-tl-date" class="field-input" type="text" placeholder="e.g. Oct 12, 2025" />
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-event">What happened</label>
          <input id="new-tl-event" class="field-input timeline-detail-input" type="text" placeholder="Type # to cite an exhibit" />
        </div>
        <button type="button" class="btn btn-primary" onclick="addTimelineItem()">${icon("plus")} Add event</button>
      </div>
      <div class="timeline-add-grid">
        <div class="field">
          <label class="field-label" for="new-tl-status">Other side's position</label>
          <select id="new-tl-status" class="field-input">${timelineStatusOptions("Pending")}</select>
        </div>
        <div class="field">
          <label class="field-label" for="new-tl-response">Their response or your notes (optional)</label>
          <input id="new-tl-response" class="field-input" type="text" />
        </div>
      </div>
    </div>
  `;

  if (items.length === 0) {
    html += `<p class="muted" style="text-align: center; padding: 10px;">No events yet.</p>`;
  } else {
    // 2. Existing events
    html += items.map((t, idx) => {
      const isEditing = editingState?.category === 'timeline' && editingState?.index === idx;
      const isFirst = idx === 0;
      const isLast = idx === items.length - 1;

      const dateVal = typeof t === 'object' ? (t.date || '') : '';
      const eventVal = typeof t === 'object' ? (t.event || '') : t;
      const responseVal = typeof t === 'object' ? (t.response || '') : '';
      const statusVal = typeof t === 'object' ? (t.status || 'Pending') : 'Pending';

      if (isEditing) {
        return `
          <div class="timeline-item is-editing">
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-date">Date</label>
                <input id="edit-tl-date" class="field-input" type="text" value="${esc(dateVal)}" />
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-event">What happened</label>
                <input id="edit-tl-event" class="field-input timeline-detail-input" type="text" value="${esc(eventVal)}" />
              </div>
            </div>
            <div class="timeline-add-grid">
              <div class="field">
                <label class="field-label" for="edit-tl-status">Other side's position</label>
                <select id="edit-tl-status" class="field-input">${timelineStatusOptions(statusVal)}</select>
              </div>
              <div class="field">
                <label class="field-label" for="edit-tl-response">Their response or your notes</label>
                <input id="edit-tl-response" class="field-input" type="text" value="${esc(responseVal)}" />
              </div>
            </div>
            <div class="exhibit-toolbar">
              <button type="button" class="btn btn-primary" onclick="saveInlineEdit('timeline', ${idx})">Save</button>
              <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
            </div>
          </div>
        `;
      }

      // Escape first, then turn #[Exhibit …] citations into tags
      const formattedEvent = esc(eventVal).replace(
        /#\[([^\]]+)\]/g,
        (match, tag) => `<span class="exhibit-tag">${icon("tag")}${tag}</span>`
      );
      const statusClass = TIMELINE_STATUS_BADGES[statusVal] || "";

      return `
        <div class="timeline-item">
          <div class="timeline-row">
            <div class="timeline-main">
              <span class="timeline-date ${dateVal ? "" : "is-undated"}">${dateVal ? esc(dateVal) : "Undated"}</span>
              <span class="timeline-event">${formattedEvent}</span>
              <span class="badge ${statusClass}">${esc(TIMELINE_STATUS_LABELS[statusVal] || statusVal)}</span>
            </div>
            <span class="row-actions">
              <button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, -1)" ${isFirst ? "disabled" : ""} title="Move up">${icon("up", "Move event up")}</button>
              <button type="button" class="btn-action btn-icon" onclick="moveTimelineItem(${idx}, 1)" ${isLast ? "disabled" : ""} title="Move down">${icon("down", "Move event down")}</button>
              <button type="button" class="btn-action btn-icon" onclick="editItem('timeline', ${idx})" title="Edit">${icon("edit", "Edit event")}</button>
              <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveTimelineItem(${idx})" title="Delete">${icon("trash", "Delete event")}</button>
            </span>
          </div>
          ${responseVal ? `<div class="timeline-response"><strong>Response:</strong> <em>${esc(responseVal)}</em></div>` : ''}
        </div>
      `;
    }).join("");
  }

  container.innerHTML = html;
  saveCaseState(); // add/move/edit timeline actions re-render here without going through renderAll

  container.querySelectorAll('.timeline-detail-input').forEach(input => {
    attachHashtagAutocomplete(input);
  });
}

// Admission status values are stored as-is for compatibility; these are the display names
const TIMELINE_STATUS_LABELS = { Pending: "Not yet answered", Admitted: "Admitted", Denied: "Denied", Objection: "Objected" };
const TIMELINE_STATUS_BADGES = { Admitted: "badge-success", Denied: "badge-danger", Objection: "badge-warning" };

function timelineStatusOptions(selected) {
  return Object.entries(TIMELINE_STATUS_LABELS)
    .map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`)
    .join("");
}

async function confirmRemoveTimelineItem(index) {
  const item = caseData.timeline[index];
  if (!item) return;
  const confirmed = await confirmDialog({
    title: "Delete this event?",
    message: `${item.date ? `${item.date}: ` : ""}${item.event || ""}`,
    confirmLabel: "Delete event",
    danger: true
  });
  if (confirmed) removeItem('timeline', index);
}

/**
 * Adds a new item including Admission status and response notes.
 */
function addTimelineItem() {
  const dateEl = document.getElementById("new-tl-date");
  const eventEl = document.getElementById("new-tl-event");
  const statusEl = document.getElementById("new-tl-status");
  const responseEl = document.getElementById("new-tl-response");

  if (!dateEl || !eventEl) return;

  const dateVal = dateEl.value.trim();
  const eventVal = eventEl.value.trim();
  const statusVal = statusEl ? statusEl.value : "Pending";
  const responseVal = responseEl ? responseEl.value.trim() : "";

  if (!eventVal) {
    notify("Describe what happened before adding the event.", "error");
    eventEl.focus();
    return;
  }

  if (!caseData.timeline) caseData.timeline = [];

  caseData.timeline.push({
    date: dateVal,
    event: eventVal,
    status: statusVal,
    response: responseVal
  });

  renderTimeline();
}


/**
 * Moves a timeline event up or down in the array.
 * @param {number} index - Index of the item to move
 * @param {number} direction - (-1 for up, 1 for down)
 */
function moveTimelineItem(index, direction) {
  if (!caseData.timeline) return;

  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= caseData.timeline.length) return;

  // Swap positions
  const temp = caseData.timeline[index];
  caseData.timeline[index] = caseData.timeline[targetIndex];
  caseData.timeline[targetIndex] = temp;

   
  renderTimeline();
}
// --- Counts: the claims in the case, each with an answer or defense ----------------------------
// Each count is { id, title, description, answer }, kept in caseData.counts. The count number is
// its place in the list, so reordering renumbers them. Exhibits are cited in the description
// with #[Exhibit 1], the same way as in the chronology. For a plaintiff the answer is what the
// defendant said back; for a defendant the counts are the plaintiff's, and the answer is ours.

function newCountId() {
  return `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** "COUNT I – BREACH OF CONTRACT" (just "COUNT I" when the count has no title) */
function countHeading(count, index) {
  return `COUNT ${getRoman(index + 1)}${count.title ? ` – ${count.title.toUpperCase()}` : ""}`;
}

/** Count text for the binder: escaped, with #[Exhibit …] citations shown as tags */
function countTextHtml(text) {
  return esc(text).replace(/#\[([^\]]+)\]/g, (match, tag) => `<span class="exhibit-tag">${tag}</span>`);
}

/** The paragraphs a pleading prints for a count: one per line of its description */
function countParagraphs(text) {
  return String(text || "").split("\n").map(line => line.trim()).filter(Boolean);
}

/** Counts without their ids, for the prompts sent to the AI */
function countsForAi() {
  return (caseData.counts || []).map((count, idx) => ({
    number: idx + 1,
    title: count.title,
    description: count.description,
    answer: count.answer
  }));
}

function renderCounts() {
  const container = document.getElementById("countsList");
  if (!container) return;

  const items = caseData.counts || [];
  const isDefense = caseData.partyRole === "DEFENDANT";
  const answerLabel = isDefense ? "Your answer or defense" : "Their answer or defense";
  const answerPlaceholder = isDefense
    ? "e.g. Denied. Defendant paid every invoice that was due…"
    : "Leave blank until they answer";
  const answeredCount = items.filter(item => item.answer.trim()).length;

  let html = `
    <div class="section-header">
      <span class="muted">${items.length ? `${items.length} ${items.length === 1 ? "count" : "counts"}, ${answeredCount} answered` : "No counts yet."}</span>
      <span class="row-actions">
        <button type="button" class="btn-action" data-requires-ai onclick="generateCountsDraft()">${icon("refresh")} Draft with AI</button>
      </span>
    </div>
  `;

  html += items.map((item, idx) => {
    const isEditing = editingState?.category === "counts" && editingState?.index === idx;
    const label = `Count ${getRoman(idx + 1)}`;

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          <div class="field">
            <label class="field-label" for="edit-count-title">${label}: name of the count</label>
            <input id="edit-count-title" class="field-input" type="text" value="${esc(item.title)}" placeholder="e.g. Breach of contract" />
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-count-description">What the count says. Type # to cite an exhibit</label>
            <textarea id="edit-count-description" class="field-input count-detail-input" rows="5">${esc(item.description)}</textarea>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-count-answer">${answerLabel}</label>
            <textarea id="edit-count-answer" class="field-input" rows="3" placeholder="${esc(answerPlaceholder)}">${esc(item.answer)}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveCount(${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    const answered = Boolean(item.answer.trim());
    // Escape first, then turn #[Exhibit …] citations into tags
    const description = esc(item.description).replace(
      /#\[([^\]]+)\]/g,
      (match, tag) => `<span class="exhibit-tag">${icon("tag")}${tag}</span>`
    );
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${label}${item.title ? ` – ${esc(item.title)}` : ""}</strong>
              <span class="badge ${answered ? "badge-success" : ""}">${answered ? "Answered" : "Not yet answered"}</span>
            </div>
            <div class="discovery-text">${description}</div>
            ${answered ? `<div class="discovery-response"><strong>${isDefense ? "Your answer" : "Their answer"}:</strong> ${esc(item.answer)}</div>` : ""}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${label} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveCount(${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Move down">${icon("down", `Move ${label} down`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="editItem('counts', ${idx})" title="Edit">${icon("edit", `Edit ${label}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveCount(${idx})" title="Delete">${icon("trash", `Delete ${label}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  html += `
    <div class="timeline-add-box discovery-add-box">
      <div class="field">
        <label class="field-label" for="new-count-title">New count: name</label>
        <input id="new-count-title" class="field-input" type="text" placeholder="e.g. Breach of contract" />
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-description">What the count says, in plain words. Type # to cite an exhibit</label>
        <textarea id="new-count-description" class="field-input count-detail-input" rows="4" placeholder="e.g. Defendant failed to pay five invoices for work we completed…"></textarea>
      </div>
      <div class="field discovery-field">
        <label class="field-label" for="new-count-answer">${answerLabel} (optional)</label>
        <textarea id="new-count-answer" class="field-input" rows="2" placeholder="${esc(answerPlaceholder)}"></textarea>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn btn-primary" onclick="addCount()">${icon("plus")} Add count</button>
      </div>
    </div>
  `;

  container.innerHTML = html;
  container.querySelectorAll(".count-detail-input").forEach(input => attachHashtagAutocomplete(input));
}

/** Re-renders the counts and saves; add/move/edit go through here rather than renderAll */
function refreshCounts() {
  renderCounts();
  applyAiAvailability();
  renderMatterHeader();
  saveCaseState();
}

function addCount() {
  const title = document.getElementById("new-count-title")?.value.trim() || "";
  const description = document.getElementById("new-count-description")?.value.trim() || "";
  const answer = document.getElementById("new-count-answer")?.value.trim() || "";
  if (!title && !description) {
    notify("Name the count or say what it is about before adding it.", "error");
    document.getElementById("new-count-title")?.focus();
    return;
  }
  caseData.counts.push({ id: newCountId(), title, description, answer });
  refreshCounts();
  document.getElementById("new-count-title")?.focus();
}

function saveCount(index) {
  const count = caseData.counts?.[index];
  if (!count) return;
  const title = document.getElementById("edit-count-title")?.value.trim() || "";
  const description = document.getElementById("edit-count-description")?.value.trim() || "";
  if (!title && !description) {
    notify("The count can't be empty. Delete it instead if it's no longer needed.", "error");
    return;
  }
  count.title = title;
  count.description = description;
  count.answer = document.getElementById("edit-count-answer")?.value.trim() || "";
  editingState = null;
  refreshCounts();
}

function moveCount(index, direction) {
  const items = caseData.counts;
  const target = index + direction;
  if (!items || target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
  if (editingState?.category === "counts") editingState = null;
  refreshCounts();
}

async function confirmRemoveCount(index) {
  const count = caseData.counts?.[index];
  if (!count) return;
  const confirmed = await confirmDialog({
    title: `Delete Count ${getRoman(index + 1)}?`,
    message: count.title || count.description,
    confirmLabel: "Delete count",
    danger: true
  });
  if (!confirmed) return;
  caseData.counts.splice(index, 1);
  if (editingState?.category === "counts") editingState = null;
  refreshCounts();
}

function renderRelief() {
  const reliefEl = document.getElementById("reliefSummaryView");
  if (!reliefEl) return;

  // Handles either string array or raw text format
  const currentVal = Array.isArray(caseData.relief)
    ? caseData.relief.join("\n")
    : (caseData.relief || '');

  reliefEl.innerHTML = `
    <div class="section-header">
      <label class="field-label" for="edit-relief-val">What you are asking the court for, one item per line</label>
      <button type="button" class="btn-action" data-requires-ai onclick="generateReliefPackage()">${icon("refresh")} Draft with AI</button>
    </div>
    <textarea id="edit-relief-val" class="field-input" rows="5" placeholder="e.g. Damages of $48,500&#10;Court costs" oninput="saveReliefText()">${esc(currentVal)}</textarea>
    <p class="autosave-hint">Saved automatically. Each line becomes a lettered item in the prayer for relief.</p>
  `;
}

function saveReliefText() {
  const val = document.getElementById("edit-relief-val")?.value || "";
  // Split into lines if non-empty, otherwise keep string
  caseData.relief = val.includes("\n")
    ? val.split("\n").filter(line => line.trim().length > 0)
    : val;
  renderMatterHeader();
  saveCaseState();
}

/**
 * Drafts the counts via LLM. It refines the counts already entered (and anything typed in the
 * add-count boxes), keeping each count's id and answer, and adds any new counts it finds.
 */
async function generateCountsDraft() {
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const notes = {
    title: document.getElementById("new-count-title")?.value.trim() || "",
    description: document.getElementById("new-count-description")?.value.trim() || ""
  };

  logAI("Drafting Counts", `Drafting counts for ${isDefense ? "Defense" : "Plaintiff"}...`);

  const exhibitSummaries = (caseData.exhibits || []).map(e => ({
    id: e.id,
    file: e.sourceFile,
    description: e.userDescription || e.description || "No description"
  }));

  const payloadContext = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    courtInfo: caseData.caseInfo || {},
    userNotes: notes.title || notes.description ? notes : undefined,
    currentCounts: countsForAi(),
    timeline: caseData.timeline || [],
    exhibits: exhibitSummaries
  };

  const systemInstruction = `
You are an expert Georgia legal assistant drafting the counts (causes of action) of a court filing.
Role Context: ${isDefense ? "DEFENDANT (the counts are the claims in the Plaintiff's Complaint; also draft the Defendant's answer to each count)" : "PLAINTIFF (drafting the counts of the Complaint)"}.

Instructions:
- Return the full list of counts in order: refine the currentCounts and add any further counts the userNotes, timeline and exhibits support.
- Give each count a short title, such as "Breach of Contract".
- Write each description as clear, professional allegations, one allegation per line.
- Cite exhibits as #[Exhibit 1] where they support an allegation.
- Reference relevant Georgia statutes (O.C.G.A.) where appropriate.
${isDefense ? "- Write each answer as the Defendant's admission, denial or defense to that count, based only on the facts given." : ""}
`;

  const countProperties = {
    title: { type: "string", description: "Short name of the count, e.g. Breach of Contract." },
    description: { type: "string", description: "The allegations of the count, one per line." }
  };
  if (isDefense) countProperties.answer = { type: "string", description: "The Defendant's answer or defense to this count." };

  const schema = {
    type: "json_schema",
    json_schema: {
      name: "generate_counts",
      strict: true,
      schema: {
        type: "object",
        properties: {
          counts: {
            type: "array",
            items: {
              type: "object",
              properties: countProperties,
              required: Object.keys(countProperties),
              additionalProperties: false
            }
          }
        },
        required: ["counts"],
        additionalProperties: false
      }
    }
  };

  try {
    const result = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: JSON.stringify(payloadContext, null, 2) }
      ],
      temperature: 0.1,
      response_format: schema
    }, "Drafting Counts");

    if (result && Array.isArray(result.counts) && result.counts.length > 0) {
      // Drafts land on the same-numbered count, so ids and answers already entered are kept
      result.counts.forEach((drafted, idx) => {
        const title = String(drafted.title ?? "").trim();
        const description = String(drafted.description ?? "").trim();
        if (!title && !description) return;
        const draftedAnswer = isDefense ? String(drafted.answer ?? "").trim() : "";
        const existing = caseData.counts[idx];
        if (existing) {
          existing.title = title;
          existing.description = description;
          if (draftedAnswer && !existing.answer.trim()) existing.answer = draftedAnswer;
        } else {
          caseData.counts.push({ id: newCountId(), title, description, answer: draftedAnswer });
        }
      });
      editingState = null;
      refreshCounts();
      logAI("Success", "Counts drafted and updated!");
    }
  } catch (err) {
    logAI("Count Generation Error", err.message);
    notify("Couldn't draft the counts: " + err.message, "error");
  }
}

/**
 * Generates/Refines the Prayer for Relief / Damages List via LLM
 */
async function generateReliefPackage() {
  const currentRelief = document.getElementById("edit-relief-val")?.value || (Array.isArray(caseData.relief) ? caseData.relief.join("\n") : caseData.relief || "");
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";

  logAI("Generating Prayer for Relief", `Refining remedies for ${isDefense ? 'Defense' : 'Plaintiff'}...`);

  const payloadContext = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    courtInfo: caseData.caseInfo || {},
    counts: countsForAi(),
    userDraft: currentRelief,
  };

  const systemInstruction = `
You are an expert Georgia legal assistant drafting a formal Prayer for Relief / Demand for Remedies.
Role Context: ${isDefense ? "DEFENDANT (Seeking dismissal with prejudice, judgment, costs under O.C.G.A. § 9-15-14, and counterclaim damages)" : "PLAINTIFF (Seeking compensatory damages, punitive damages O.C.G.A. § 51-12-5.1, pre/post-judgment interest, and litigation expenses O.C.G.A. § 13-6-11)"}.

Instructions:
- Take the user's notes/draft and convert them into an itemized, formal legal Prayer for Relief.
- Format each remedy cleanly as a distinct itemized string.
`;

  const schema = {
    type: "json_schema",
    json_schema: {
      name: "generate_relief_list",
      strict: true,
      schema: {
        type: "object",
        properties: {
          reliefList: {
            type: "array",
            items: { type: "string" },
            description: "An array of formal, itemized remedies requested."
          }
        },
        required: ["reliefList"]
      }
    }
  };

  try {
    const result = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: JSON.stringify(payloadContext, null, 2) }
      ],
      temperature: 0.1,
      response_format: schema
    }, "Generating Prayer for Relief");

    if (result && Array.isArray(result.reliefList)) {
      caseData.relief = result.reliefList;
       
      renderRelief();
      logAI("Success", "Prayer for Relief generated and updated!");
    }
  } catch (err) {
    logAI("Relief Generation Error", err.message);
    notify("Couldn't draft the relief: " + err.message, "error");
  }
}

/**
 * Prompts the user to pick a target exhibit group and moves the page into it.
 * @param {number} sourceExIdx - Index of the current exhibit group
 * @param {number} pageIdx - Index of the page within the source group
 */
async function movePageToAnotherExhibit(sourceExIdx, pageIdx) {
  const sourceGroup = caseData.exhibits[sourceExIdx];
  const pageToMove = sourceGroup.pages[pageIdx];

  // Every other exhibit is a possible destination
  const options = caseData.exhibits
    .map((ex, idx) => ({ value: String(idx), label: `${ex.id} (${(ex.pages || []).length} page${(ex.pages || []).length === 1 ? "" : "s"})${ex.userDescription ? `: ${ex.userDescription}` : ""}` }))
    .filter(opt => Number(opt.value) !== sourceExIdx);

  if (options.length === 0) {
    notify("There's no other exhibit to move this page to. Add another exhibit first.", "error");
    return;
  }

  const selection = await chooseDialog({
    title: `Move ${pageToMove.pageLabel || `page ${pageIdx + 1}`}`,
    label: "Move to",
    options,
    confirmLabel: "Move page"
  });
  if (selection === null) return; // User cancelled

  const targetExIdx = Number(selection);

  // Perform the transfer
  const targetGroup = caseData.exhibits[targetExIdx];
  
  // Remove page from source
  sourceGroup.pages.splice(pageIdx, 1);
  
  // Add page to target
  targetGroup.pages.push(pageToMove);

  // If source exhibit is now empty, remove the empty container
  if (sourceGroup.pages.length === 0) {
    caseData.exhibits.splice(sourceExIdx, 1);
  }

  // Update indexes, save state, and refresh UI
  reindexExhibits();
   
  renderAll();

  logAI("Page Moved", `Moved page from ${sourceGroup.id} to ${targetGroup.id}.`);
}

/**
 * Streams text chunk-by-chunk directly into a targeted DOM container
 * @param {string} targetElementId - ID of element receiving text
 * @param {string} textChunk - The incoming SSE delta chunk
 */
function streamToContainer(targetElementId, textChunk) {
  const container = document.getElementById(targetElementId);
  if (!container) return;

  // Remove placeholder italic text if present on first chunk
  const placeholder = container.querySelector("em");
  if (placeholder) {
    container.innerHTML = "";
  }

  // Append incoming token directly
  container.innerText += textChunk;

  // Auto-scroll thought log or scrollable containers to stay at the bottom
  container.scrollTop = container.scrollHeight;
}
/**
 * Universal Entry Modifier Handlers
 */
function removeItem(category, index) {
  if (Array.isArray(caseData[category])) {
    caseData[category].splice(index, 1);
    
    // Re-index remaining exhibit IDs sequentially if an exhibit was deleted
    if (category === 'exhibits') {
      reindexExhibits();
    }
    
    refreshView(category);
  }
}

function editItem(category, index) {
  editingState = { category, index };
  refreshView(category);
}

function cancelInlineEdit() {
  const previousCategory = editingState?.category;
  editingState = null;
  if (previousCategory) refreshView(previousCategory);
}

function saveInlineEdit(category, index) {
  if (category === 'facts') {
    const val = document.getElementById("edit-fact-val")?.value.trim();
    if (val) caseData.facts[index] = val;
  } else if (category === 'relief') {
    const val = document.getElementById("edit-relief-val")?.value.trim();
    caseData.relief = val || "";
  }
   else if (category === 'timeline') {
  const dateEl = document.getElementById("edit-tl-date");
    const eventEl = document.getElementById("edit-tl-event");
    const statusEl = document.getElementById("edit-tl-status");
    const responseEl = document.getElementById("edit-tl-response");

    caseData.timeline[index] = {
      date: dateEl ? dateEl.value.trim() : "",
      event: eventEl.value.trim(),
      status: statusEl ? statusEl.value : "Pending",
      response: responseEl ? responseEl.value.trim() : ""
    };

  editingState = null;
  renderTimeline();
} else if (category === 'exhibits') {
    const userDesc = document.getElementById("edit-ex-userDesc")?.value.trim();
    const desc = document.getElementById("edit-ex-desc")?.value.trim();
    const attorneyNotes = document.getElementById("edit-ex-attdesc")?.value.trim();

    // relevance is set by the AI analysis and has no field in this form, so leave it alone
    if (caseData.exhibits[index]) {
      caseData.exhibits[index].userDescription = userDesc || "";
      caseData.exhibits[index].description = desc || "";
      caseData.exhibits[index].attorneyDescription = attorneyNotes || "";
    }
  }

  editingState = null;
  renderAll();
   
}

function refreshView(category) {
  renderAll();
   
}

function startCase() {
  logAI("Starting Case", "Initializing orchestrator with Gemma 4 Vision...");
  runOrchestrator();
}

// --- UTILITY: Compress String -> Base64 ---
async function compressString(str) {
  const byteArray = new TextEncoder().encode(str);
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  writer.write(byteArray);
  writer.close();

  const compressedArrayBuffer = await new Response(cs.readable).arrayBuffer();
  const bytes = new Uint8Array(compressedArrayBuffer);
  
  // Convert Uint8Array to base64 string
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// --- UTILITY: Decompress Base64 -> String ---
async function decompressString(base64Str) {
  const binaryStr = atob(base64Str);
  const bytes = Uint8Array.from(binaryStr, c => c.charCodeAt(0));
  
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();

  const decompressedArrayBuffer = await new Response(ds.readable).arrayBuffer();
  return new TextDecoder().decode(decompressedArrayBuffer);
}

// --- CLOUD SAVE ---
/**
 * Compresses the case and saves it to the server. Throws on failure.
 */
async function saveCaseToCloud() {
  const rawData = exportCaseJSON(true);

  // Convert the data URL string into plain text through a FileReader, exactly as a file download does
  const blob = await (await fetch(rawData)).blob();
  const cleanJsonText = await blob.text();

  console.log(`Original Size: ${(cleanJsonText.length / 1024 / 1024).toFixed(2)} MB`);

  // Compress the identical text that reader.readAsText produces
  const compressedData = await compressString(cleanJsonText);
  console.log(`Compressed Size: ${(compressedData.length / 1024 / 1024).toFixed(2)} MB`);

  const res = await fetch('/api/case/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseData: compressedData, isCompressed: true })
  });

  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || `Save failed (HTTP ${res.status})`);
  markCloudSynced();
}

document.getElementById('cloudSaveBtn')?.addEventListener('click', async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    await saveCaseToCloud();
    notify("Saved to the cloud.", "success");
  } catch (err) {
    notify(`Couldn't save to the cloud: ${err.message}`, "error");
  } finally {
    button.disabled = false;
  }
});

// --- CLOUD LOAD ---
document.getElementById('cloudLoadBtn')?.addEventListener('click', async () => {
  try {
    if (hasUnsyncedChanges()) {
      const confirmed = await confirmDialog({
        title: "Replace this case with the cloud copy?",
        message: "This case has changes that aren't in the cloud. Loading the cloud copy discards them.",
        confirmLabel: "Load cloud copy",
        danger: true
      });
      if (!confirmed) return;
    }

    const payload = await fetchCloudCasePayload();
    if (!payload) return notify("No case has been saved to the cloud for this account yet.", "error");

    // Direct call with decompressed payload
    if (processCaseData(payload, "your cloud copy")) markCloudSynced();
  } catch (err) {
    notify(`Couldn't load the cloud copy: ${err.message}`, "error");
  }
});
// Global Helper Function for Roman Numerals
function getRoman(num) {
  const map = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII' };
  return map[num] || num;
}

// Function to trigger native browser Print / Save as PDF
function exportPleadingToPDF(paperContainer) {
  const printFrame = document.createElement('iframe');
  printFrame.style.position = 'fixed';
  printFrame.style.right = '0';
  printFrame.style.bottom = '0';
  printFrame.style.width = '0';
  printFrame.style.height = '0';
  printFrame.style.border = '0';
  document.body.appendChild(printFrame);

  const frameDoc = printFrame.contentWindow.document;
  frameDoc.open();
  frameDoc.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Legal Pleading</title>
        <style>
          @page {
            size: letter portrait;
            margin: 1in;
          }
          body {
            font-family: 'Times New Roman', Times, serif;
            font-size: 12pt;
            color: #000;
            margin: 0;
            padding: 0;
            background: #fff;
          }
          p {
            margin: 6pt 0;
          }
        </style>
      </head>
      <body>
        ${paperContainer.innerHTML}
      </body>
    </html>
  `);
  frameDoc.close();

  setTimeout(() => {
    printFrame.contentWindow.focus();
    printFrame.contentWindow.print();
    setTimeout(() => {
      document.body.removeChild(printFrame);
    }, 1000);
  }, 250);
}

// Helper to inject a dynamic sticky formatting toolbar above the paper
function injectPleadingToolbar(paperContainer) {
  let toolbar = document.getElementById("pleadingToolbar");
  if (!toolbar) {
    toolbar = document.createElement("div");
    toolbar.id = "pleadingToolbar";
    toolbar.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px;
      background: var(--editor-toolbar-bg);
      border: 1px solid var(--editor-toolbar-border);
      border-radius: 6px 6px 0 0;
      margin-bottom: -1px;
      font-family: Arial, sans-serif;
      font-size: 13px;
      position: sticky;
      top: 0px;
      z-index: 100;
      box-shadow: var(--shadow);
    `;

    const buttons = [
      { label: '<b>B</b>', cmd: 'bold', title: 'Bold' },
      { label: '<i>I</i>', cmd: 'italic', title: 'Italic' },
      { label: '<u>U</u>', cmd: 'underline', title: 'Underline' },
      { type: 'separator' },
      { label: 'Left', cmd: 'justifyLeft', title: 'Align Left' },
      { label: 'Center', cmd: 'justifyCenter', title: 'Align Center' },
      { label: 'Right', cmd: 'justifyRight', title: 'Align Right' },
      { label: 'Justify', cmd: 'justifyFull', title: 'Justify Text' },
      { type: 'separator' },
      { label: '• List', cmd: 'insertUnorderedList', title: 'Bullet List' },
      { label: '1. List', cmd: 'insertOrderedList', title: 'Numbered List' },
      { label: 'Indent', cmd: 'indent', title: 'Increase Indent' },
      { label: 'Outdent', cmd: 'outdent', title: 'Decrease Indent' },
      { type: 'separator' },
      { label: 'Indent ¶', custom: 'toggleIndent', title: 'Toggle Legal Paragraph Indent (36pt)' },
      { label: 'Line Space', custom: 'toggleLineSpacing', title: 'Toggle 1.5x / 2.0x Spacing' },
      { type: 'separator' },
      { label: 'Save PDF', custom: 'savePDF', title: 'Export / Save Document as PDF' }
    ];

    buttons.forEach(btn => {
      if (btn.type === 'separator') {
        const sep = document.createElement("span");
        sep.style.cssText = "border-left: 1px solid var(--editor-btn-border); margin: 0 4px;";
        toolbar.appendChild(sep);
        return;
      }

      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = btn.label;
      button.title = btn.title;
      button.style.cssText = `
        background: ${btn.custom === 'savePDF' ? 'var(--editor-save-bg)' : 'var(--editor-btn-bg)'};
        color: ${btn.custom === 'savePDF' ? 'var(--on-solid)' : 'var(--editor-btn-text)'};
        border: 1px solid ${btn.custom === 'savePDF' ? 'var(--editor-save-bg)' : 'var(--editor-btn-border)'};
        font-weight: ${btn.custom === 'savePDF' ? 'bold' : 'normal'};
        border-radius: 4px;
        padding: 4px 8px;
        cursor: pointer;
        font-size: 12px;
        line-height: 1.2;
      `;

      button.addEventListener("mousedown", (e) => e.preventDefault());

      button.addEventListener("click", () => {
        if (btn.cmd) {
          document.execCommand(btn.cmd, false, null);
        } else if (btn.custom === 'toggleIndent') {
          const selection = window.getSelection();
          if (selection.rangeCount > 0) {
            let node = selection.anchorNode;
            while (node && node !== paperContainer && node.nodeName !== 'P' && node.nodeName !== 'DIV') {
              node = node.parentNode;
            }
            if (node && node !== paperContainer) {
              node.style.textIndent = node.style.textIndent === '36pt' ? '0pt' : '36pt';
            }
          }
        } else if (btn.custom === 'toggleLineSpacing') {
          const innerDoc = paperContainer.firstElementChild;
          if (innerDoc) {
            innerDoc.style.lineHeight = innerDoc.style.lineHeight === '1.5' ? '2.0' : '1.5';
          }
        } else if (btn.custom === 'savePDF') {
          exportPleadingToPDF(paperContainer);
        }
      });

      toolbar.appendChild(button);
    });

    paperContainer.parentNode.insertBefore(toolbar, paperContainer);
  }
}

// --- Shared building blocks for generated court documents ---------------------------------
// Every user-entered value goes through esc(); nothing is invented when a field is empty.

/**
 * Case details the document generators need
 */
function getDocumentContext() {
  const info = caseData.caseInfo || {};
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const plaintiff = (info.plaintiff || "").trim();
  const defendant = (info.defendant || "").trim();

  // "Cobb County" / "cobb" -> "Cobb" (as typed) and "COBB" (for captions)
  const countyName = (info.county || "").trim().replace(/\s+county$/i, "").trim();

  return {
    info,
    isDefense,
    plaintiff,
    defendant,
    countyName,
    county: countyName.toUpperCase(),
    court: (info.courtType || "Superior Court").toUpperCase(),
    caseNo: (info.caseNumber || "").trim(),
    represented: info.filingParty === FILING_PARTY.REPRESENTED,
    activeParty: isDefense ? defendant : plaintiff,
    opposingParty: isDefense ? plaintiff : defendant,
    activeRole: isDefense ? "Defendant" : "Plaintiff",
    opposingRole: isDefense ? "Plaintiff" : "Defendant"
  };
}

/**
 * Stops generation until the details a filing can't do without are filled in.
 * Resolves true when the document can be generated.
 */
async function preflightDocument(ctx, docName, { needsCaseNumber = false, needsClaim = false, needsRelief = false } = {}) {
  const missing = [];
  if (!ctx.plaintiff) missing.push({ label: "Plaintiff", field: "info-plaintiff" });
  if (!ctx.defendant) missing.push({ label: "Defendant", field: "info-defendant" });
  if (!ctx.countyName) missing.push({ label: "County", field: "info-county" });
  if (needsCaseNumber && !ctx.caseNo) missing.push({ label: "Case / docket number", field: "info-caseNumber" });
  if (ctx.represented && !ctx.info.counselName) missing.push({ label: "Attorney name", field: "info-counselName" });
  if (ctx.represented && !ctx.info.counselBarNumber) missing.push({ label: "Georgia Bar No.", field: "info-counselBarNumber" });
  if (needsClaim && !(caseData.counts || []).some(count => count.title || count.description.trim())) {
    missing.push({ label: "At least one count", field: "new-count-title" });
  }
  const hasRelief = Array.isArray(caseData.relief) ? caseData.relief.length > 0 : Boolean((caseData.relief || "").trim());
  if (needsRelief && !hasRelief) missing.push({ label: "Prayer for relief", field: "edit-relief-val" });

  if (missing.length === 0) return true;

  const choice = await openDialog({
    title: `Some details are needed for the ${docName}`,
    message: `Fill these in first, so nothing in the document is made up:\n• ${missing.map(m => m.label).join("\n• ")}`,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Go to the first one", value: "go", variant: "primary" }
    ]
  });
  if (choice === "go") {
    const el = document.getElementById(missing[0].field);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  }
  return false;
}

function docCourtHeader(ctx) {
  const court = ctx.court.includes("COURT") ? ctx.court : `${ctx.court} COURT`;
  return `
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        IN THE ${esc(court)} OF ${esc(ctx.county)} COUNTY<br>
        STATE OF GEORGIA
      </div>`;
}

function docCaption(ctx, captionTitle = "") {
  return `
      <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
        <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
          <strong>${esc(ctx.plaintiff.toUpperCase())}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
          v.<br><br>
          <strong>${esc(ctx.defendant.toUpperCase())}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
        </div>
        <div style="width: 45%; padding-left: 15px;">
          <strong>CIVIL ACTION FILE NO.:</strong><br>
          ${ctx.caseNo ? esc(ctx.caseNo) : "____________________"}
          ${captionTitle ? `<br><br><strong>${esc(captionTitle)}</strong>` : ""}
        </div>
      </div>`;
}

function docTitleBlock(title) {
  return `
      <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
        ${esc(title)}
      </div>`;
}

/** "Plaintiff, Pro Se," or "Plaintiff, by and through undersigned counsel," */
function docAppearance(ctx) {
  return ctx.represented
    ? `${ctx.activeRole}, by and through undersigned counsel,`
    : `${ctx.activeRole}, Pro Se,`;
}

function docAddressLines(value, placeholders) {
  const lines = String(value || "").split("\n").map(line => line.trim()).filter(Boolean);
  return lines.length ? lines.map(esc) : placeholders;
}

/** Name block under a signature line: counsel's details, or the pro se party */
function docSignerLines(ctx) {
  const info = ctx.info;
  if (ctx.represented) {
    return [
      `<strong>${esc(info.counselName)}</strong>`,
      `Georgia Bar No. ${esc(info.counselBarNumber)}`,
      ...(info.counselFirm ? [esc(info.counselFirm)] : []),
      `Attorney for ${ctx.activeRole}`
    ];
  }
  return [`<strong>${esc(ctx.activeParty)}</strong>, ${ctx.activeRole} Pro Se`];
}

function docSignatureBlock(ctx) {
  const info = ctx.info;
  const lines = [
    ...docSignerLines(ctx),
    ...docAddressLines(info.filerAddress, ["[Street Address]", "[City, State ZIP]"]),
    `Telephone: ${info.filerPhone ? esc(info.filerPhone) : "[Phone]"}`,
    `Email: ${info.filerEmail ? esc(info.filerEmail) : "[Email]"}`
  ];
  return `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        ${lines.join("<br>\n        ")}
      </div>
      <div style="clear: both;"></div>`;
}

function docCertificateOfService(ctx, docTitle) {
  const info = ctx.info;
  const serveName = info.serveOnName || ctx.opposingParty;
  const serveAddress = docAddressLines(info.serveOnAddress, ["[Address]", "[City, State ZIP]"]);
  return `
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 18pt;">
          CERTIFICATE OF SERVICE
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          I hereby certify that I have this day served a true and correct copy of the foregoing <strong>${esc(docTitle)}</strong> upon ${ctx.opposingRole} by depositing a copy in the United States Mail in a properly addressed envelope with adequate postage affixed thereto, or via electronic service as agreed, addressed to:
        </p>

        <div style="margin-left: 72pt; margin-top: 18pt; margin-bottom: 24pt; line-height: 1.4;">
          <strong>${esc(serveName)}</strong><br>
          ${serveAddress.join("<br>")}
        </div>

        <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
          This _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          ${docSignerLines(ctx).join("<br>")}
        </div>
        <div style="clear: both;"></div>
      </div>`;
}

/** Timeline event text for a pleading: escaped, with #[Exhibit …] citations shown as (Exhibit …) */
function docFactText(text) {
  return esc(text).split("#[").join("(").split("]").join(")");
}

/** "COMPLAINT AND DEMAND FOR JURY TRIAL" -> "Complaint and Demand for Jury Trial" */
function docDisplayTitle(upperTitle) {
  const small = new Set(["and", "for", "of", "to", "the", "a", "an"]);
  return upperTitle.toLowerCase().split(" ").map((word, i) =>
    i > 0 && small.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)
  ).join(" ");
}

// --- Documents (drafts): every generated document is kept, never overwritten -----------------

let activeDraftId = null;

function newDraftId() {
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createDraft(type, title, html) {
  if (!Array.isArray(caseData.drafts)) caseData.drafts = [];
  const now = new Date().toISOString();
  const sameTitleCount = caseData.drafts.filter(d => d.title === title || d.title.startsWith(`${title} (`)).length;
  const draft = {
    id: newDraftId(),
    type,
    title: sameTitleCount ? `${title} (${sameTitleCount + 1})` : title,
    html,
    createdAt: now,
    updatedAt: now
  };
  caseData.drafts.unshift(draft);
  renderDrafts();
  saveCaseState();
  logAI("Document Created", draft.title);
  openDraft(draft.id);
}

function openDraft(id) {
  const draft = (caseData.drafts || []).find(d => d.id === id);
  const dialog = document.getElementById("pleadingModal");
  const paper = document.getElementById("pleadingPaper");
  if (!draft || !dialog || !paper) return;

  flushActiveDraft();
  activeDraftId = id;
  paper.innerHTML = sanitizeHTML(draft.html);
  draft.html = paper.innerHTML; // normalized form, so opening alone doesn't count as an edit
  injectPleadingToolbar(paper);
  paper.oninput = () => flushActiveDraft();
  document.getElementById("pleadingTitle").textContent = draft.title;

  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".editor-body").scrollTop = 0;
}

/**
 * Copies the editor's content into the open draft
 */
function flushActiveDraft() {
  const paper = document.getElementById("pleadingPaper");
  const draft = (caseData.drafts || []).find(d => d.id === activeDraftId);
  if (!draft || !paper || draft.html === paper.innerHTML) return;

  draft.html = paper.innerHTML;
  draft.updatedAt = new Date().toISOString();
  saveCaseState();
}

function closeDraftEditor() {
  flushActiveDraft();
  activeDraftId = null;
  const dialog = document.getElementById("pleadingModal");
  if (dialog?.open) dialog.close();
  renderDrafts();
}

// Esc closes the editor without going through closeDraftEditor
document.getElementById("pleadingModal")?.addEventListener("close", () => {
  flushActiveDraft();
  activeDraftId = null;
  renderDrafts();
});

function printActiveDraft() {
  flushActiveDraft();
  exportPleadingToPDF(document.getElementById("pleadingPaper"));
}

function renderDrafts() {
  const list = document.getElementById("draftsList");
  if (!list) return;

  const drafts = caseData.drafts || [];
  if (drafts.length === 0) {
    list.innerHTML = `<li class="muted">No documents yet. Use <strong>New document</strong> to create one from the case details.</li>`;
    return;
  }

  // Ids go in data attributes (not inline JS), since imported case files could contain anything
  list.innerHTML = drafts.map(d => `
    <li class="draft-row">
      <div>
        <div class="draft-title">${icon("file")} ${esc(d.title)}</div>
        <div class="draft-meta">Last edited ${esc(formatDateTime(d.updatedAt))}</div>
      </div>
      <span class="row-actions">
        <button type="button" class="btn" data-open-draft="${esc(d.id)}">Open</button>
        <button type="button" class="btn btn-icon btn-danger" data-delete-draft="${esc(d.id)}" title="Delete">${icon("trash", `Delete ${d.title}`)}</button>
      </span>
    </li>
  `).join("");
}

document.getElementById("draftsList")?.addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-draft]");
  if (openBtn) return openDraft(openBtn.dataset.openDraft);
  const deleteBtn = e.target.closest("[data-delete-draft]");
  if (deleteBtn) confirmDeleteDraft(deleteBtn.dataset.deleteDraft);
});

async function confirmDeleteDraft(id) {
  const draft = (caseData.drafts || []).find(d => d.id === id);
  if (!draft) return;
  const confirmed = await confirmDialog({
    title: "Delete this document?",
    message: `"${draft.title}" will be removed from this case.`,
    confirmLabel: "Delete document",
    danger: true
  });
  if (!confirmed) return;
  caseData.drafts = caseData.drafts.filter(d => d.id !== id);
  renderDrafts();
  saveCaseState();
}

function formatDateTime(iso) {
  const date = new Date(iso);
  return isNaN(date) ? "" : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

// --- Complaint / Answer ---------------------------------------------------------------------

async function generateLegalPleading() {
  const ctx = getDocumentContext();
  const { isDefense } = ctx;
  const docName = isDefense ? "answer" : "complaint";
  if (!(await preflightDocument(ctx, docName, { needsClaim: !isDefense, needsRelief: !isDefense }))) return;

  const counts = caseData.counts || [];
  // Magistrate Court has no jury trials, so the complaint there carries no jury demand
  const isJuryDemand = !isDefense && !ctx.court.includes("MAGISTRATE");
  const docTitle = isDefense
    ? "DEFENDANT'S ANSWER AND AFFIRMATIVE DEFENSES"
    : (isJuryDemand ? "COMPLAINT AND DEMAND FOR JURY TRIAL" : "COMPLAINT");

  let paragraphCount = 1;
  let sectionCount = 0;
  const section = (title) => `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        ${getRoman(++sectionCount)}. ${title}
      </div>`;
  const para = (text) => `
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> ${text}</p>`;

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, docTitle)}
      ${docTitleBlock(docTitle)}

      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} and files this ${isDefense ? 'Answer and Affirmative Defenses' : 'Complaint'} against ${ctx.opposingRole}, respectfully showing the Court as follows:
      </p>
  `;

  // DEFENSE-SPECIFIC: AFFIRMATIVE DEFENSES SECTION
  if (isDefense) {
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        AFFIRMATIVE DEFENSES
      </div>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>FIRST DEFENSE (Failure to State a Claim):</strong> Plaintiff's Complaint fails to state a claim upon which relief can be granted under Georgia law.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>SECOND DEFENSE (Lack of Causation / Fault of Others):</strong> Any loss, injury, or damage alleged by Plaintiff was not caused by Defendant, but was instead proximately caused by Plaintiff's own conduct, negligence, or third parties beyond Defendant's control.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>THIRD DEFENSE (Failure to Mitigate):</strong> Plaintiff failed to exercise ordinary care to avoid or mitigate the alleged damages claimed in this action.</p>
      <p style="text-indent: 36pt; margin: 6pt 0;"><strong>FOURTH DEFENSE (Statutory Bar / Accord and Satisfaction):</strong> Defendant reserves all statutory defenses under the Georgia Civil Practice Act, O.C.G.A. § 9-11-8(c), pending full completion of discovery.</p>
    `;
  }

  // JURISDICTION AND VENUE
  const jurisdiction = Array.isArray(caseData.jurisdiction)
    ? caseData.jurisdiction
    : (typeof caseData.jurisdiction === 'string' && caseData.jurisdiction.trim() ? [caseData.jurisdiction.trim()] : []);

  html += section("JURISDICTION AND VENUE");
  if (jurisdiction.length > 0) {
    jurisdiction.forEach(jText => { html += para(esc(jText)); });
  } else if (isDefense) {
    html += para("Defendant admits jurisdiction solely for the purposes of this action, while denying all liability and allegations of wrongdoing.");
    html += para("Venue is proper in this Court pursuant to Georgia law.");
  } else {
    html += para("Plaintiff is a resident of the State of Georgia and submits to the jurisdiction of this Court.");
    html += para(`Defendant is subject to the personal jurisdiction and venue of this Court as Defendant resides in, transacts business in, or committed the unlawful acts within ${esc(ctx.countyName)} County, Georgia.`);
    html += para("This Court has subject matter jurisdiction over the claims and amount in controversy asserted herein.");
  }

  // STATEMENT OF FACTS (from the chronology)
  html += section("STATEMENT OF FACTS");
  const facts = (caseData.timeline || []).length > 0
    ? caseData.timeline.map(t => {
        const event = typeof t === 'object' ? (t.event || t.description || "") : t;
        return `${t.date ? `On or about ${t.date}, ` : ""}${event}`;
      })
    : (caseData.facts || []);

  if (facts.length > 0) {
    facts.forEach(fact => { html += para(docFactText(fact)); });
  } else {
    html += para(isDefense
      ? "Defendant denies all factual allegations contained in Plaintiff's Complaint except as explicitly admitted herein."
      : "Plaintiff incorporates by reference all relevant facts associated with this claim.");
  }

  // COUNTS: the complaint states them; the answer responds to each one
  if (counts.length > 0) {
    html += section(isDefense ? "RESPONSE TO THE COUNTS OF THE COMPLAINT" : "CAUSES OF ACTION / CLAIMS");

    counts.forEach((count, idx) => {
      html += `
      <div style="font-weight: bold; text-align: center; margin-top: 16pt; margin-bottom: 8pt; text-transform: uppercase;">
        ${esc(countHeading(count, idx))}
      </div>`;
      if (isDefense) {
        html += para(`Defendant incorporates by reference all preceding paragraphs as if fully set forth herein.`);
        const answerLines = countParagraphs(count.answer);
        if (answerLines.length > 0) {
          answerLines.forEach(line => { html += para(docFactText(line)); });
        } else {
          html += para(`[Defendant's response to Count ${getRoman(idx + 1)} has not been entered.]`);
        }
      } else {
        html += para(`${ctx.activeRole} re-alleges and incorporates by reference all preceding paragraphs as if fully set forth herein.`);
        countParagraphs(count.description).forEach(line => { html += para(docFactText(line)); });
      }
    });
  }

  // DEMAND FOR JURY TRIAL
  if (isJuryDemand) {
    html += section("DEMAND FOR JURY TRIAL");
    html += `
      <p style="text-indent: 36pt; margin: 6pt 0;">
        ${ctx.activeRole} hereby demands a trial by jury on all issues and causes of action so triable as a matter of right pursuant to Georgia law.
      </p>`;
  }

  // PRAYER FOR RELIEF
  html += section("PRAYER FOR RELIEF");
  html += `
      <p style="text-indent: 36pt; margin: 6pt 0;">
        WHEREFORE, ${ctx.activeRole} respectfully prays that this Court grant judgment in favor of ${ctx.activeRole} and against ${ctx.opposingRole}, and award the following relief:
      </p>`;

  let prayerItems = Array.isArray(caseData.relief)
    ? caseData.relief
    : (typeof caseData.relief === 'string' && caseData.relief.trim() ? [caseData.relief] : []);
  if (prayerItems.length === 0 && isDefense) {
    // Standard relief for an answer when none was entered
    prayerItems = [
      "That Plaintiff's Complaint be dismissed with prejudice;",
      "That judgment be entered in favor of Defendant on all counts;",
      "Award of reasonable attorney fees and expenses of litigation pursuant to O.C.G.A. § 9-15-14;",
      "Such other and further relief as this Court deems just and proper."
    ];
  }

  const cleanedList = [];
  prayerItems.forEach(item => {
    let cleanItem = String(item).trim();
    if (cleanItem.toUpperCase().startsWith("WHEREFORE")) {
      const commaIdx = cleanItem.indexOf(",");
      if (commaIdx !== -1) cleanItem = cleanItem.substring(commaIdx + 1).trim();
    }

    cleanItem.split(";").forEach(sub => {
      let trimmed = sub.trim();
      if (trimmed.startsWith("(") && trimmed.indexOf(")") !== -1) {
        trimmed = trimmed.substring(trimmed.indexOf(")") + 1).trim();
      }
      if (trimmed.toLowerCase().startsWith("and ")) {
        trimmed = trimmed.substring(4).trim();
      }
      while (trimmed.endsWith(";") || trimmed.endsWith(".") || trimmed.toLowerCase().endsWith(" and")) {
        trimmed = trimmed.toLowerCase().endsWith(" and")
          ? trimmed.substring(0, trimmed.length - 3).trim()
          : trimmed.substring(0, trimmed.length - 1).trim();
      }
      if (trimmed) cleanedList.push(trimmed);
    });
  });

  cleanedList.forEach((text, index) => {
    const isLast = index === cleanedList.length - 1;
    const isPenultimate = index === cleanedList.length - 2;
    const ending = isLast ? "." : (isPenultimate ? "; and" : ";");
    html += `
      <p style="text-indent: 36pt; margin: 4pt 0; padding-left: 18pt;"><strong>(${String.fromCharCode(97 + index)})</strong> ${esc(text)}${ending}</p>`;
  });

  // Signature block and verification (the party verifies, even when represented)
  html += `
      ${docSignatureBlock(ctx)}

      <!-- Verification Section -->
      <div style="page-break-before: always; margin-top: 36pt;">
        ${docCourtHeader(ctx)}
        ${docCaption(ctx)}

        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin: 18pt 0;">
          VERIFICATION
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          Personally appeared before the undersigned officer authorized to administer oaths, <strong>${esc(ctx.activeParty)}</strong>, who, being first duly sworn, deposes and states under oath that he/she is the ${ctx.activeRole} in the above-captioned civil action, and that the facts, allegations, and matters set forth in the foregoing ${isDefense ? 'Answer' : 'Complaint'} are true and correct to the best of his/her personal knowledge, information, and belief.
        </p>

        <div style="margin-top: 36pt; float: right; width: 300px; text-align: left; line-height: 1.4;">
          ____________________________________<br>
          <strong>${esc(ctx.activeParty)}</strong>, Affiant${ctx.represented ? "" : ` / ${ctx.activeRole} Pro Se`}
        </div>
        <div style="clear: both;"></div>

        <div style="margin-top: 36pt; line-height: 1.6;">
          Sworn to and subscribed before me<br>
          this _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          NOTARY PUBLIC<br>
          My Commission Expires: _______________
        </div>
      </div>
    </div>
  `;

  createDraft(isDefense ? "answer" : "complaint", docDisplayTitle(docTitle), html);
}

async function generateRequestForAdmissions() {
  const ctx = getDocumentContext();
  const { isDefense } = ctx;
  if (!(await preflightDocument(ctx, "requests for admission", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST SET OF REQUESTS FOR ADMISSION TO ${ctx.opposingRole.toUpperCase()}`;

  // Build admission requests from the chronology (escaped; citations shown as (Exhibit …))
  const admissionRequests = [];
  (caseData.timeline || []).forEach(t => {
    const eventStr = typeof t === 'object' ? (t.event || t.description || "") : t;
    if (eventStr) admissionRequests.push(docFactText(`Admit that ${t.date ? `on or about ${t.date}, ` : ""}${eventStr}`));
  });
  if (admissionRequests.length === 0) {
    (caseData.facts || []).forEach(f => admissionRequests.push(docFactText(`Admit that ${f}`)));
  }

  // Standard civil requests when the chronology is empty (generic, no case facts invented)
  if (admissionRequests.length === 0) {
    if (isDefense) {
      admissionRequests.push(`Admit that Plaintiff was subject to the jurisdiction and venue of this Court at the time this action was filed.`);
      admissionRequests.push(`Admit that Plaintiff received written notice or correspondence from Defendant regarding the subject matter of this dispute prior to filing suit.`);
      admissionRequests.push(`Admit that Defendant fulfilled all material legal and contractual obligations owed to Plaintiff regarding the matters alleged in the Complaint.`);
      admissionRequests.push(`Admit that the documents produced by Defendant in this action are authentic copies of business records maintained in the ordinary course of business.`);
    } else {
      admissionRequests.push(`Admit that Defendant was subject to the jurisdiction and venue of this Court at all times relevant to this action.`);
      admissionRequests.push(`Admit that Defendant received written notice from Plaintiff prior to the commencement of this litigation.`);
      admissionRequests.push(`Admit that Defendant engaged in the acts or omissions alleged in Plaintiff's Complaint within this county and state.`);
      admissionRequests.push(`Admit that the documents attached to Plaintiff's pleadings or exhibits are true and authentic copies of the originals.`);
    }
  }

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "REQUESTS FOR ADMISSION")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble & Warning -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to O.C.G.A. § 9-11-36, and propounds this First Set of Requests for Admission to ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong>.
      </p>

      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        You are required to answer each request separately and fully in writing under oath within thirty (30) days after service hereof. Pursuant to O.C.G.A. § 9-11-36(a)(2), each matter of which an admission is requested shall be deemed admitted unless, within thirty (30) days after service, the party to whom the request is directed serves a written answer or objection addressed to the matter.
      </p>

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        REQUESTS FOR ADMISSION
      </div>
  `;

  admissionRequests.forEach((reqText, idx) => {
    let cleanReq = String(reqText).replace(/^Admit that Admit that/i, 'Admit that');
    if (!cleanReq.endsWith('.')) cleanReq += '.';

    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${cleanReq}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 12pt; color: #555;">
        <strong>RESPONSE:</strong> ____________________________________________________________________
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("rfa", docDisplayTitle(docTitle), html);
}

// --- Discovery sets: interrogatories and requests for production ----------------------------
// Each set is a list of { id, text, response } kept in caseData. The Interrogatories and
// Requests for production sections edit these lists, and the document generators print them,
// so the next document created always matches what is in the case.

function newDiscoveryId() {
  return `dsc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Standard interrogatories, addressed to the responding party (plain text, escaped when printed) */
function defaultInterrogatories(ctx) {
  const { isDefense } = ctx;
  const interrogatories = [
    `Identify each person who assisted in answering these interrogatories, including their full name, address, telephone number, and relationship to ${ctx.opposingRole}.`,
    `Identify all persons known to ${ctx.opposingRole} who have personal knowledge of any facts, circumstances, or events alleged in the pleadings, specifying the substance of their knowledge.`,
    `Set forth in detail ${isDefense ? "Plaintiff's factual and legal basis for each cause of action or claim for damages asserted in the Complaint" : "Defendant's factual and legal basis for each defense or affirmative defense raised in Defendant's Answer"}.`,
    `Identify all written communications, electronic records, text messages, emails, or notes between Plaintiff and Defendant regarding the subject matter of this action.`
  ];

  // Claim-specific interrogatories
  const claimTitles = (caseData.counts || []).map(count => count.title).filter(Boolean);

  if (claimTitles.length > 0) {
    claimTitles.forEach(claimTitle => {
      interrogatories.push(isDefense
        ? `State all facts, evidence, calculations, and witness testimony upon which Plaintiff relies to support the claim for: ${claimTitle}.`
        : `State all facts, evidence, and witness testimony upon which Defendant relies to refute or contest Plaintiff's claim for: ${claimTitle}.`);
    });
  } else {
    interrogatories.push(isDefense
      ? `State all facts, itemizations, calculations, and witness testimony upon which Plaintiff relies to calculate all alleged monetary damages.`
      : `State all facts, evidence, and witness testimony upon which Defendant relies to contest or deny liability for the damages Plaintiff claims in this action.`);
  }

  interrogatories.push(isDefense
    ? `Identify every document, receipt, estimate, or financial record that Plaintiff intends to introduce to substantiate the alleged monetary loss.`
    : `Itemize and detail all damages, offsets, or calculations Defendant contends should apply to reduce or bar Plaintiff's recovery in this matter.`);

  return interrogatories;
}

/** Standard requests for production (plain text, escaped when printed) */
function defaultDocumentRequests(ctx) {
  const { isDefense } = ctx;
  const documentRequests = [
    `All documents, correspondence, text messages, emails, or written notes between Plaintiff and Defendant relating to the allegations in the Complaint or Answer.`,
    `All photographs, video recordings, audio recordings, or visual media in ${ctx.opposingRole}'s possession depicting or capturing the property, scene, or events in dispute.`
  ];

  if (caseData.exhibits && caseData.exhibits.length > 0) {
    documentRequests.push(`All underlying contracts, receipts, records, or original files corresponding to the Exhibits tagged or identified in the case file.`);
  }

  documentRequests.push(`All written statements, affidavits, or recorded reports from any witness or third party concerning the incidents giving rise to this lawsuit.`);

  if (isDefense) {
    documentRequests.push(`All invoices, repair estimates, purchase receipts, or valuation documents supporting Plaintiff's calculated claim for damages.`);
    documentRequests.push(`All records showing Plaintiff's ownership of, or other interest in, any property at issue in this action.`);
  } else {
    documentRequests.push(`All insurance policies, liability agreements, or indemnification contracts that may satisfy or cover all or part of any judgment entered in this action.`);
    documentRequests.push(`All internal logs, work orders, notices, or records Defendant maintained regarding the subject matter of this action.`);
  }

  return documentRequests;
}

const DISCOVERY_SETS = {
  interrogatories: {
    containerId: "interrogatoriesList",
    noun: "interrogatory",
    plural: "interrogatories",
    itemLabel: "Interrogatory",
    textLabel: "Question",
    textPlaceholder: "e.g. Identify every person who inspected the property…",
    documentLabel: "interrogatories",
    defaults: defaultInterrogatories,
    generate: () => generateInterrogatories()
  },
  documentRequests: {
    containerId: "documentRequestsList",
    noun: "request",
    plural: "requests for production",
    itemLabel: "Request",
    textLabel: "Documents requested",
    textPlaceholder: "e.g. All invoices issued for the Crestview Commons property…",
    documentLabel: "requests for production",
    defaults: defaultDocumentRequests,
    generate: () => generateRequestForDocuments()
  }
};

function renderDiscovery() {
  Object.keys(DISCOVERY_SETS).forEach(renderDiscoverySet);
}

function renderDiscoverySet(kind) {
  const set = DISCOVERY_SETS[kind];
  const container = document.getElementById(set.containerId);
  if (!container) return;

  const items = caseData[kind] || [];
  let html = `
    <div class="section-header">
      <span class="muted">${items.length ? `${items.length} ${items.length === 1 ? set.noun : set.plural}, ${items.filter(i => i.response.trim()).length} answered` : `No ${set.plural} yet.`}</span>
      <span class="row-actions">
        ${items.length ? "" : `<button type="button" class="btn" onclick="addStandardDiscoveryItems('${kind}')">${icon("plus")} Add standard ${set.plural}</button>`}
        <button type="button" class="btn" onclick="draftDiscoveryWithAI('${kind}')" title="Propose ${esc(set.plural)} from the counts, timeline and exhibits, for you to review">${icon("plus")} AI draft</button>
        <button type="button" class="btn" onclick="DISCOVERY_SETS.${kind}.generate()">${icon("file")} Create document</button>
      </span>
    </div>
  `;

  html += items.map((item, idx) => {
    const isEditing = editingState?.category === kind && editingState?.index === idx;
    const number = `${set.itemLabel} No. ${idx + 1}`;

    if (isEditing) {
      return `
        <div class="timeline-item is-editing">
          <div class="field">
            <label class="field-label" for="edit-dsc-text">${number}: ${esc(set.textLabel)}</label>
            <textarea id="edit-dsc-text" class="field-input" rows="3">${esc(item.text)}</textarea>
          </div>
          <div class="field discovery-field">
            <label class="field-label" for="edit-dsc-response">Their response</label>
            <textarea id="edit-dsc-response" class="field-input" rows="3" placeholder="Leave blank until they answer">${esc(item.response)}</textarea>
          </div>
          <div class="exhibit-toolbar">
            <button type="button" class="btn btn-primary" onclick="saveDiscoveryItem('${kind}', ${idx})">Save</button>
            <button type="button" class="btn" onclick="cancelInlineEdit()">Cancel</button>
          </div>
        </div>
      `;
    }

    const answered = Boolean(item.response.trim());
    return `
      <div class="timeline-item">
        <div class="timeline-row">
          <div class="discovery-main">
            <div class="discovery-heading">
              <strong>${number}</strong>
              <span class="badge ${answered ? "badge-success" : ""}">${answered ? "Answered" : "Not yet answered"}</span>
            </div>
            <div class="discovery-text">${esc(item.text)}</div>
            ${answered ? `<div class="discovery-response"><strong>Response:</strong> ${esc(item.response)}</div>` : ""}
          </div>
          <span class="row-actions">
            <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Move up">${icon("up", `Move ${number} up`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="moveDiscoveryItem('${kind}', ${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Move down">${icon("down", `Move ${number} down`)}</button>
            <button type="button" class="btn-action btn-icon" onclick="editItem('${kind}', ${idx})" title="Edit">${icon("edit", `Edit ${number}`)}</button>
            <button type="button" class="btn-action btn-icon btn-danger" onclick="confirmRemoveDiscoveryItem('${kind}', ${idx})" title="Delete">${icon("trash", `Delete ${number}`)}</button>
          </span>
        </div>
      </div>
    `;
  }).join("");

  html += `
    <div class="timeline-add-box discovery-add-box">
      <div class="field">
        <label class="field-label" for="new-dsc-${kind}">New ${esc(set.noun)}: ${esc(set.textLabel.toLowerCase())}</label>
        <textarea id="new-dsc-${kind}" class="field-input" rows="2" placeholder="${esc(set.textPlaceholder)}"></textarea>
      </div>
      <div class="exhibit-toolbar">
        <button type="button" class="btn btn-primary" onclick="addDiscoveryItem('${kind}')">${icon("plus")} Add ${esc(set.noun)}</button>
      </div>
    </div>
  `;

  container.innerHTML = html;
}

/** Re-renders one set and saves; add/move/edit go through here rather than renderAll */
function refreshDiscoverySet(kind) {
  renderDiscoverySet(kind);
  renderMatterHeader();
  saveCaseState();
}

function addDiscoveryItem(kind) {
  const input = document.getElementById(`new-dsc-${kind}`);
  const text = input?.value.trim();
  if (!text) {
    notify(`Write the ${DISCOVERY_SETS[kind].noun} before adding it.`, "error");
    input?.focus();
    return;
  }
  caseData[kind].push({ id: newDiscoveryId(), text, response: "" });
  refreshDiscoverySet(kind);
  document.getElementById(`new-dsc-${kind}`)?.focus();
}

function addStandardDiscoveryItems(kind) {
  const set = DISCOVERY_SETS[kind];
  const added = set.defaults(getDocumentContext()).map(text => ({ id: newDiscoveryId(), text, response: "" }));
  caseData[kind].push(...added);
  refreshDiscoverySet(kind);
  logAI("Discovery Updated", `Added ${added.length} standard ${set.plural}.`);
}

function saveDiscoveryItem(kind, index) {
  const item = caseData[kind]?.[index];
  if (!item) return;
  const text = document.getElementById("edit-dsc-text")?.value.trim();
  if (!text) {
    notify(`The ${DISCOVERY_SETS[kind].noun} can't be empty. Delete it instead if it's no longer needed.`, "error");
    return;
  }
  item.text = text;
  item.response = document.getElementById("edit-dsc-response")?.value.trim() || "";
  editingState = null;
  refreshDiscoverySet(kind);
}

function moveDiscoveryItem(kind, index, direction) {
  const items = caseData[kind];
  const target = index + direction;
  if (!items || target < 0 || target >= items.length) return;
  [items[index], items[target]] = [items[target], items[index]];
  refreshDiscoverySet(kind);
}

async function confirmRemoveDiscoveryItem(kind, index) {
  const set = DISCOVERY_SETS[kind];
  const item = caseData[kind]?.[index];
  if (!item) return;
  const confirmed = await confirmDialog({
    title: `Delete ${set.itemLabel} No. ${index + 1}?`,
    message: item.text,
    confirmLabel: `Delete ${set.noun}`,
    danger: true
  });
  if (!confirmed) return;
  caseData[kind].splice(index, 1);
  if (editingState?.category === kind) editingState = null;
  refreshDiscoverySet(kind);
}

/**
 * The list a discovery document prints. An empty list is filled with the standard set first,
 * so the document and the case section stay the same.
 */
function discoveryItemsForDocument(kind, ctx) {
  if (caseData[kind].length === 0) {
    caseData[kind] = DISCOVERY_SETS[kind].defaults(ctx).map(text => ({ id: newDiscoveryId(), text, response: "" }));
    refreshDiscoverySet(kind);
    notify(`Added the standard ${DISCOVERY_SETS[kind].plural} to the case. Edit them there and create the document again to update it.`, "info");
  }
  return caseData[kind];
}

/** Response block under a numbered discovery item: the saved answer, or space to write one */
function docDiscoveryResponse(response) {
  const answer = (response || "").trim();
  return answer
    ? `<strong>RESPONSE:</strong> ${esc(answer).replace(/\n/g, "<br>")}`
    : `<strong>RESPONSE:</strong><br><br><br>`;
}

/**
 * Generates First Set of Interrogatories (Adapts for PLAINTIFF or DEFENDANT)
 */
async function generateInterrogatories() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "interrogatories", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST SET OF INTERROGATORIES TO ${ctx.opposingRole.toUpperCase()}`;
  const interrogatories = discoveryItemsForDocument("interrogatories", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "INTERROGATORIES")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to O.C.G.A. § 9-11-33, and propounds the following First Set of Interrogatories to ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong>, to be answered separately, fully, and under oath within thirty (30) days of service hereof.
      </p>

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        INTERROGATORIES
      </div>
  `;

  interrogatories.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>INTERROGATORY NO. ${idx + 1}:</strong> ${esc(item.text)}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        ${docDiscoveryResponse(item.response)}
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("interrogatories", docDisplayTitle(docTitle), html);
}

/**
 * Generates First Request for Production of Documents (Adapts for PLAINTIFF or DEFENDANT)
 */
async function generateRequestForDocuments() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "requests for production", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS TO ${ctx.opposingRole.toUpperCase()}`;
  const documentRequests = discoveryItemsForDocument("documentRequests", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "REQUEST FOR PRODUCTION OF DOCUMENTS")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to O.C.G.A. § 9-11-34, and requests that ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong> produce and permit inspection and copying of the documents and items set forth below within thirty (30) days of service hereof.
      </p>

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        REQUESTS FOR PRODUCTION
      </div>
  `;

  documentRequests.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${esc(item.text)}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        ${docDiscoveryResponse(item.response)}
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("rfp", docDisplayTitle(docTitle), html);
}
