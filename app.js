const LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";
const MODEL_NAME = "google/gemma-4-12b-qat";

function createEmptyCase() {
  return {
    stage: "INTAKE",
    partyRole: "PLAINTIFF",
    exhibits: [],
    timeline: [],
    claimSummary: "",
    relief: "",
    arguments: [],
    caseInfo: {
      plaintiff: "",
      defendant: "",
      county: "",
      caseNumber: "",
      judge: "",
      courtType: "Superior Court"
    },
    pleading: {
    }
  };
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
  renderExhibits();
  renderActionItems();
  renderCaseInfo();
  renderTimeline();
  renderClaim();
  renderRelief();
  saveCaseState();
}
/**
 * Renders the Basic Case Information Form.
 */
function renderCaseInfo() {
  const container = document.getElementById("caseInfoContainer") || document.getElementById("factsContainer");
  if (!container) return;

  if (!caseData.caseInfo) {
    caseData.caseInfo = { plaintiff: "", defendant: "", county: "", caseNumber: "", judge: "", courtType: "Magistrate Court" };
  }

  const info = caseData.caseInfo;

  container.innerHTML = `
    <div style="background: #181825; border: 1px solid #313244; padding: 12px; border-radius: 6px; margin-bottom: 12px;">
      <strong style="font-size: 0.9rem; color: #a6adc8; display: block; margin-bottom: 10px;">⚖️ Basic Case Information</strong>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
        <div>
          <label style="font-size: 0.75rem; color: #7f849c; display: block;">Plaintiff(s)</label>
          <input type="text" id="info-plaintiff" value="${(info.plaintiff || '').replace(/"/g, '&quot;')}" placeholder="e.g. John Doe" onchange="updateCaseInfoField('plaintiff', this.value)" style="width: 100%; background: #1e1e2e; color: #fff; border: 1px solid #45475a; border-radius: 4px; padding: 6px; font-size: 0.85rem;" />
        </div>
        <div>
          <label style="font-size: 0.75rem; color: #7f849c; display: block;">Defendant(s)</label>
          <input type="text" id="info-defendant" value="${(info.defendant || '').replace(/"/g, '&quot;')}" placeholder="e.g. Jane Smith / Acme Corp" onchange="updateCaseInfoField('defendant', this.value)" style="width: 100%; background: #1e1e2e; color: #fff; border: 1px solid #45475a; border-radius: 4px; padding: 6px; font-size: 0.85rem;" />
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;">
        <div>
          <label style="font-size: 0.75rem; color: #7f849c; display: block;">County</label>
          <input type="text" id="info-county" value="${(info.county || '').replace(/"/g, '&quot;')}" placeholder="e.g. Fulton County" onchange="updateCaseInfoField('county', this.value)" style="width: 100%; background: #1e1e2e; color: #fff; border: 1px solid #45475a; border-radius: 4px; padding: 6px; font-size: 0.85rem;" />
        </div>
        <div>
          <label style="font-size: 0.75rem; color: #7f849c; display: block;">Case / Docket #</label>
          <input type="text" id="info-caseNumber" value="${(info.caseNumber || '').replace(/"/g, '&quot;')}" placeholder="e.g. 24MC-01234" onchange="updateCaseInfoField('caseNumber', this.value)" style="width: 100%; background: #1e1e2e; color: #fff; border: 1px solid #45475a; border-radius: 4px; padding: 6px; font-size: 0.85rem;" />
        </div>
        <div>
          <label style="font-size: 0.75rem; color: #7f849c; display: block;">Presiding Judge</label>
          <input type="text" id="info-judge" value="${(info.judge || '').replace(/"/g, '&quot;')}" placeholder="e.g. Hon. Alex Smith" onchange="updateCaseInfoField('judge', this.value)" style="width: 100%; background: #1e1e2e; color: #fff; border: 1px solid #45475a; border-radius: 4px; padding: 6px; font-size: 0.85rem;" />
        </div>
      </div>
    </div>
  `;
}

/**
 * Syncs case info input updates directly into application state.
 */
function updateCaseInfoField(field, value) {
  if (!caseData.caseInfo) caseData.caseInfo = {};
  caseData.caseInfo[field] = value.trim();
  saveCaseState();
}

// Log AI activity to right panel
function logAI(action, reasoning) {
  const logDiv = document.getElementById("agentLog");
  if (!logDiv) return;
  const entry = document.createElement("div");
  entry.className = "log-entry";
  entry.innerHTML = `
    <div class="log-title">⚡ ${action}</div>
    <div class="log-reasoning">${reasoning}</div>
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

  if (items.length === 0 && caseData.exhibits.length > 0) {
    actionListEl.innerHTML = `
      <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; border-radius: 6px; padding: 10px; font-size: 0.85rem; color: #10b981;">
        ✅ <strong>All actions complete!</strong> All exhibits have user context provided.
      </div>
    `;
    return;
  }
  else if (items.length === 0 && caseData.exhibits.length === 0) {
    actionListEl.innerHTML = `
      <div style="margin-bottom: 12px; font-size: 0.9rem; color: #f59e0b; font-weight: bold;">
        ⚠️ <strong>No Exhibits Uploaded!</strong> You must add exhibits to create a case.
      </div>
    `;
    return;
  }

  actionListEl.innerHTML = `
    <div style="margin-bottom: 12px; font-size: 0.9rem; color: #f59e0b; font-weight: bold;">
      ⚠️ Pending Actions (${items.length} exhibit${items.length > 1 ? 's' : ''} require your input):
    </div>
    ${items.map(item => `
      <div class="action-item-card" style="background: #252640; border-left: 4px solid #f59e0b; border-radius: 4px; padding: 10px; margin-bottom: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <strong style="font-size: 0.85rem; color: #fff;">📌 ${item.exhibitId}${item.sourceFile ? ` (${item.sourceFile})` : ''}</strong>
          <span style="font-size: 0.75rem; color: #f59e0b; background: rgba(245, 158, 11, 0.2); padding: 2px 6px; border-radius: 4px;">User Context Needed</span>
        </div>
        <p style="font-size: 0.8rem; color: #ccc; margin-bottom: 6px;">Provide your notes/description for this exhibit.</p>
        <div style="display: flex; gap: 6px;">
          <input type="text" id="action-input-${item.exhibitIndex}" placeholder="Enter details about this exhibit..." style="flex: 1; background: #1e1e2e; color: #fff; border: 1px solid #444; border-radius: 4px; padding: 6px; font-size: 0.8rem;" />
          <button class="btn-action" onclick="submitExhibitAction(${item.exhibitIndex})" style="background: #6366f1; color: #fff; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Save</button>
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
    alert("Please enter a description before saving.");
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

// Track target category: 'exhibits' or 'answer'
let uploadTargetMode = 'exhibits'; 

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

  zoneEl.addEventListener("dragover", (e) => { 
    e.preventDefault(); 
    zoneEl.classList.add("hover"); 
  });

  zoneEl.addEventListener("dragleave", () => zoneEl.classList.remove("hover"));

  zoneEl.addEventListener("drop", (e) => {
    e.preventDefault();
    zoneEl.classList.remove("hover");
    uploadTargetMode = mode;
    handleFiles(e.dataTransfer.files);
  });

  inputEl.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      uploadTargetMode = mode;
      handleFiles(e.target.files);
      e.target.value = ""; // Reset so the same file can be re-selected if needed
    }
  });
}

// Bind Exhibit upload listeners
setupDropZone(dropZone, fileInput, 'exhibits');

// Bind Answer upload listeners
setupDropZone(answerDropZone, answerFileInput, 'answer');

document.addEventListener("DOMContentLoaded", loadCaseState);

/**
 * Main File Handler: Converts documents/PDF pages into Exhibit or Answer pages
 */
async function handleFiles(files) {
  for (let file of files) {
    const ext = file.name.split('.').pop().toLowerCase();

    if (ext === 'pdf') {
      await processPdfByPage(file);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await processImageFile(file);
    } else {
      await processTextOrDocxFile(file);
    }
  }

  // Clear target pointers after processing complete file batch
  targetAppendExhibitIndex = null;
}

/**
 * Helper: Adds a page payload to either an existing target exhibit or a new exhibit group
 */
async function attachPageToExhibitGroup(file, pagePayload) {
  let targetExhibit;

  // Option A: Append to target exhibit if "➕ Pg" was clicked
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

  // Re-calculate page label based on position
  pagePayload.pageLabel = `${targetExhibit.id}, Pg ${targetExhibit.pages.length + 1}`;
  targetExhibit.pages.push(pagePayload);

  reindexExhibits();
   
  renderAll();

  // Trigger optional AI processing
  if (typeof analyzeAndStoreExhibit === "function") {
    const exIdx = caseData.exhibits.indexOf(targetExhibit);
    await analyzeAndStoreExhibit(targetExhibit, exIdx);
  }
}

/**
 * Helper to attach a processed page to either an exhibit or the answer document based on uploadTargetMode.
 */
async function attachPageToExhibitGroup(file, pageData) {
  if (uploadTargetMode === 'answer') {
    // Ensure caseData.answer object and its pages array exist
    if (!caseData.answer) {
      caseData.answer = {
        id: "Answer",
        userDescription: "",
        attorneyDescription: "",
        description: `Answer Document: ${file.name}`,
        pages: []
      };
    } else if (!caseData.answer.pages) {
      caseData.answer.pages = [];
    }

    caseData.answer.pages.push(pageData);
    saveCaseState();
    renderAnswer();
  } else {
    // Exhibit Target Logic
    let targetGroup = null;

    if (targetAppendExhibitIndex !== null && caseData.exhibits[targetAppendExhibitIndex]) {
      targetGroup = caseData.exhibits[targetAppendExhibitIndex];
    } else if (window._currentPdfGroup) {
      targetGroup = window._currentPdfGroup;
    } else {
      targetGroup = {
        id: `Exhibit ${caseData.exhibits.length + 1}`,
        userDescription: "",
        description: `Uploaded file: ${file.name}`,
        relevance: "Pending AI analysis...",
        pages: []
      };
      caseData.exhibits.push(targetGroup);
    }

    targetGroup.pages.push(pageData);
    saveCaseState();
    renderExhibits();
  }
}

/**
 * Splits PDF into individual page images and groups them under a single Exhibit or Answer
 */
async function processPdfByPage(file) {
  try {
    logAI("PDF Processing", `Loading PDF document: ${file.name}...`);
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    if (uploadTargetMode === 'exhibits') {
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
    } else if (uploadTargetMode === 'answer') {
      // Initialize or reset Answer document group if uploading a new main file
      if (!caseData.answer) {
        caseData.answer = {
          id: "Answer",
          userDescription: "",
          attorneyDescription: "",
          description: `PDF Document: ${file.name} (${pdf.numPages} pages)`,
          pages: []
        };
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
        rawText: pageText
      });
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
async function processImageFile(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      await attachPageToExhibitGroup(file, {
        sourceFile: file.name,
        imageBase64: e.target.result,
        rawText: ""
      });
      resolve();
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Handles DOCX and Plain Text files
 */
async function processTextOrDocxFile(file) {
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
  });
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
function removePage(exIndex, pageIndex) {
  if (confirm(`Delete Page ${pageIndex + 1} from ${caseData.exhibits[exIndex].id}?`)) {
    caseData.exhibits[exIndex].pages.splice(pageIndex, 1);
    
    // If no pages left, delete the entire exhibit container
    if (caseData.exhibits[exIndex].pages.length === 0) {
      caseData.exhibits.splice(exIndex, 1);
    }
    
    reindexExhibits();
     
    renderExhibits();
  }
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
  payload.stream = true;

  const res = await fetch(LM_STUDIO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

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
      <div class="log-title">⚡ ${actionTitle} <span class="pulse-dot" style="color: #6366f1;">● Streaming</span></div>
      <div class="stream-text" style="font-family: monospace; font-size: 0.78rem; opacity: 0.9; white-space: pre-wrap; word-break: break-word; margin-top: 6px; background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; border-left: 2px solid #6366f1;"></div>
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
function renderAnswer() {
  const listEl = document.getElementById("answerList");
  if (!listEl) return;

  const answer = caseData.answer;

  if (!answer || !answer.pages || answer.pages.length === 0) {
    listEl.innerHTML = `<p style="color:#aaa; font-style:italic;">No answer document uploaded yet.</p>`;
    return;
  }

  const isEditing = editingState?.category === 'answer';

  if (isEditing) {
    listEl.innerHTML = `
      <div class="exhibit-card" style="border: 2px solid #6366f1;">
        <strong style="color: #6366f1;">Editing Answer Details</strong>
        <div style="margin-top:8px;">
          <label style="font-size:0.75rem; color:#aaa;">Notes / Description:</label>
          <textarea id="edit-ans-userDesc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${answer.userDescription || ''}</textarea>
          
          <label style="font-size:0.75rem; color:#aaa;">AI Summary:</label>
          <textarea id="edit-ans-desc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${answer.description || ''}</textarea>

          <label style="font-size:0.75rem; color:#aaa;">Attorney Notes:</label>
          <textarea id="edit-ans-attdesc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${answer.attorneyDescription || ''}</textarea>

          <div style="display:flex; gap:6px; margin-top:4px;">
            <button class="btn-action" onclick="saveInlineEdit('answer')">💾 Save</button>
            <button class="btn-action btn-danger" onclick="cancelInlineEdit()">❌ Cancel</button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  // Render individual pages inside the single Answer document
  const pagesHtml = answer.pages.map((page, pIdx) => {
    const isFirstPg = pIdx === 0;
    const isLastPg = pIdx === answer.pages.length - 1;

    return `
      <div class="page-card" style="background: #181825; border: 1px solid #313244; padding: 8px; border-radius: 6px; margin-top: 6px;">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px;">
          <strong style="font-size: 0.8rem; color: #a6adc8;">📄 ${page.pageLabel || `Pg ${pIdx + 1}`}</strong>
          <div style="display:flex; gap:2px;">
            <button class="btn-action" onclick="moveAnswerPage(${pIdx}, -1)" ${isFirstPg ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Page Up">⬆️</button>
            <button class="btn-action" onclick="moveAnswerPage(${pIdx}, 1)" ${isLastPg ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Page Down">⬇️</button>
            <button class="btn-action btn-danger" onclick="removeAnswerPage(${pIdx})" title="Delete Page">🗑️</button>
          </div>
        </div>
        <small style="color:#7f849c; display:block; margin: 2px 0;">(${page.sourceFile})</small>
        ${page.imageBase64 ? `<img src="${page.imageBase64}" style="width:100%; border-radius:4px; margin:4px 0; max-height:120px; object-fit:contain; background:#000;" />` : ''}
        ${page.textExtract ? `<p style="font-size:0.75rem; color:#bac2de; max-height:50px; overflow:hidden; text-overflow:ellipsis;">${page.textExtract}</p>` : ''}
      </div>
    `;
  }).join('');

  listEl.innerHTML = `
    <div class="exhibit-card" style="background:#1e1e2e; border:1px solid #45475a; border-radius:8px; padding:12px; margin-bottom:12px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <div class="exhibit-badge" style="font-weight:bold; font-size:1rem; color:#cba6f7;">📝 Answer (${answer.pages.length} Pgs)</div>
        <div class="action-btns" style="display: flex; gap: 3px;">
          <button class="btn-action" onclick="triggerAddPageToAnswer()" title="Add Page to Answer">➕ Pg</button>
          <button class="btn-action" onclick="reanalyzeAnswer()" title="Force AI Re-analysis">🔄 Reanalyze</button>
          <button class="btn-action" onclick="editItem('answer')" title="Edit Notes">✏️</button>
          <button class="btn-action btn-danger" onclick="removeAnswer()" title="Delete Answer Document">🗑️</button>
        </div>
      </div>

      ${answer.userDescription 
        ? `<p style="margin-top:4px; font-size:0.85rem; color:#f59e0b;"><strong>Notes:</strong> ${answer.userDescription}</p>` 
        : `<p style="margin-top:4px; font-size:0.8rem; color:#6c7086; font-style:italic;">No notes added.</p>`}
      ${answer.attorneyDescription 
        ? `<p style="margin-top:4px; font-size:0.85rem; color:#f59e0b;"><strong>Attorney Notes:</strong> ${answer.attorneyDescription}</p>` 
        : `<p style="margin-top:4px; font-size:0.8rem; color:#6c7086; font-style:italic;">No notes added.</p>`}
      ${answer.description ? `<p style="margin-top:4px; font-size:0.85rem;"><strong>AI Summary:</strong> ${answer.description}</p>` : ''}

      <!-- Nested Pages Container -->
      <div class="pages-container" style="margin-top:10px; border-top:1px dashed #45475a; padding-top:6px;">
        ${pagesHtml}
      </div>
    </div>
  `;
}

function renderExhibits() {
  const listEl = document.getElementById("exhibitList");
  if (!listEl) return;

  if (!caseData.exhibits || caseData.exhibits.length === 0) {
    listEl.innerHTML = `<p style="color:#aaa; font-style:italic;">No exhibits uploaded yet.</p>`;
    return;
  }

  listEl.innerHTML = caseData.exhibits.map((ex, exIdx) => {
    const isEditing = editingState?.category === 'exhibits' && editingState?.index === exIdx;
    const isFirstEx = exIdx === 0;
    const isLastEx = exIdx === caseData.exhibits.length - 1;

    if (isEditing) {
      return `
        <div class="exhibit-card" style="border: 2px solid #6366f1;">
          <strong style="color: #6366f1;">Editing ${ex.id} Details</strong>
          <div style="margin-top:8px;">
            <label style="font-size:0.75rem; color:#aaa;">Exhibit Notes / Description:</label>
            <textarea id="edit-ex-userDesc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${ex.userDescription || ''}</textarea>
            
            <label style="font-size:0.75rem; color:#aaa;">AI Summary:</label>
            <textarea id="edit-ex-desc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${ex.description || ''}</textarea>
            <label style="font-size:0.75rem; color:#aaa;">Attorney Notes:</label>
            <textarea id="edit-ex-attdesc" style="width:100%; margin-bottom:6px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;">${ex.attorneyDescription || ''}</textarea>
            <div style="display:flex; gap:6px; margin-top:4px;">
              <button class="btn-action" onclick="saveInlineEdit('exhibits', ${exIdx})">💾 Save</button>
              <button class="btn-action btn-danger" onclick="cancelInlineEdit()">❌ Cancel</button>
            </div>
          </div>
        </div>
      `;
    }

    // Render individual pages inside this exhibit group
    // Inside renderExhibits() mapping over (ex.pages || []):
const pagesHtml = (ex.pages || []).map((page, pIdx) => {
  const isFirstPg = pIdx === 0;
  const isLastPg = pIdx === ex.pages.length - 1;

  return `
    <div class="page-card" style="background: #181825; border: 1px solid #313244; padding: 8px; border-radius: 6px; margin-top: 6px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px;">
        <strong style="font-size: 0.8rem; color: #a6adc8;">📄 ${page.pageLabel || `Pg ${pIdx + 1}`}</strong>
        <div style="display:flex; gap:2px;">
          <button class="btn-action" onclick="movePage(${exIdx}, ${pIdx}, -1)" ${isFirstPg ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Page Up">⬆️</button>
          <button class="btn-action" onclick="movePage(${exIdx}, ${pIdx}, 1)" ${isLastPg ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Page Down">⬇️</button>
          <button class="btn-action" onclick="movePageToAnotherExhibit(${exIdx}, ${pIdx})" title="Move page to a different Exhibit group">↔️ Move</button>
          <button class="btn-action btn-danger" onclick="removePage(${exIdx}, ${pIdx})" title="Delete Page">🗑️</button>
        </div>
      </div>
      <small style="color:#7f849c; display:block; margin: 2px 0;">(${page.sourceFile})</small>
      ${page.imageBase64 ? `<img src="${page.imageBase64}" style="width:100%; border-radius:4px; margin:4px 0; max-height:120px; object-fit:contain; background:#000;" />` : ''}
      ${page.textExtract ? `<p style="font-size:0.75rem; color:#bac2de; max-height:50px; overflow:hidden; text-overflow:ellipsis;">${page.textExtract}</p>` : ''}
    </div>
  `;
}).join('');

    return `
      <div class="exhibit-card" style="background:#1e1e2e; border:1px solid #45475a; border-radius:8px; padding:12px; margin-bottom:12px;">
        <div class="exhibit-badge" style="font-weight:bold; font-size:1rem; color:#cba6f7;">📂 ${ex.id} (${(ex.pages || []).length} Pgs)</div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <button class="btn-action" onclick="moveExhibitGroup(${exIdx}, -1)" ${isFirstEx ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Entire Exhibit Up">⬆️ Group</button>
            <button class="btn-action" onclick="moveExhibitGroup(${exIdx}, 1)" ${isLastEx ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Entire Exhibit Down">⬇️ Group</button>
            <button class="btn-action" onclick="triggerAddPageToExhibit(${exIdx})" title="Add Page to this Exhibit">➕ Pg</button>  
        <div class="action-btns" style="display: flex; gap: 3px;">
            
        <button class="btn-action" onclick="reanalyzeExhibit(${exIdx})" title="Force AI Re-analysis">
          🔄 Reanalyze
        </button>
            <button class="btn-action" onclick="editItem('exhibits', ${exIdx})" title="Edit Notes">✏️</button>
            <button class="btn-action btn-danger" onclick="removeItem('exhibits', ${exIdx})" title="Delete Entire Group">🗑️</button>
          </div>
        </div>

        ${ex.userDescription 
          ? `<p style="margin-top:4px; font-size:0.85rem; color:#f59e0b;"><strong>Notes:</strong> ${ex.userDescription}</p>` 
          : `<p style="margin-top:4px; font-size:0.8rem; color:#6c7086; font-style:italic;">No notes added.</p>`}
        ${ex.attorneyDescription 
          ? `<p style="margin-top:4px; font-size:0.85rem; color:#f59e0b;"><strong>Attorney Notes:</strong> ${ex.attorneyDescription}</p>` 
          : `<p style="margin-top:4px; font-size:0.8rem; color:#6c7086; font-style:italic;">No notes added.</p>`}
        ${ex.description ? `<p style="margin-top:4px; font-size:0.85rem;"><strong>AI Summary:</strong> ${ex.description}</p>` : ''}
        <!-- Nested Pages Container -->
        <div class="pages-container" style="margin-top:10px; border-top:1px dashed #45475a; padding-top:6px;">
          ${pagesHtml}
        </div>
      </div>
    `;
  }).join("");
}

/**
 * Generates and triggers print for a complete, structured court case binder
 * with strict single-page exhibit layout and section page breaks.
 */
function exportPrintableBinder() {
  if (!caseData || (!caseData.exhibits || caseData.exhibits.length === 0) && !caseData.claimSummary) {
    alert("There is no case data to export to a binder.");
    return;
  }

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert("Pop-up blocked! Please allow pop-ups for this site to generate the printable binder.");
    return;
  }

  const info = caseData.caseInfo || {};

  // 1. Build Legal Caption Header
  const captionHeaderHtml = `
    <div class="header" style="text-align: center; margin-bottom: 24px;">
      <h2 style="margin: 0; font-size: 14pt; text-transform: uppercase;">In the ${info.courtType || 'Magistrate Court'} of ${info.county || '[County]'}</h2>
      <p style="margin: 2px 0 16px; font-weight: bold; font-size: 11pt;">State of Georgia</p>
      
      <table style="width: 100%; border-collapse: collapse; border: none; margin-bottom: 20px; font-size: 11pt;">
        <tr style="border: none;">
          <td style="width: 55%; border: none; padding: 0; text-align: left; vertical-align: top;">
            <strong>${info.plaintiff || '[Plaintiff Name]'}</strong>,<br />
            <span style="margin-left: 20px;">Plaintiff,</span><br /><br />
            v.<br /><br />
            <strong>${info.defendant || '[Defendant Name]'}</strong>,<br />
            <span style="margin-left: 20px;">Defendant.</span>
          </td>
          <td style="width: 5%; border: none; padding: 0; text-align: center; border-right: 2px solid #000; vertical-align: middle;">
            )<br />)<br />)<br />)<br />)<br />)
          </td>
          <td style="width: 40%; border: none; padding-left: 15px; text-align: left; vertical-align: top;">
            <strong>Case No.:</strong> ${info.caseNumber || 'N/A'}<br /><br />
            <strong>Judge:</strong> ${info.judge || 'N/A'}<br /><br />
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
        <td><strong>${ex.id}</strong></td>
        <td>${ex.userDescription || 'No description provided.'}</td>
        <td style="text-align: center;">${pageCount} Page${pageCount !== 1 ? 's' : ''}</td>
      </tr>
    `;

    exhibitsHtml += `
      <div class="binder-section page-break">
        <div class="exhibit-header">
          <h2>${ex.id}</h2>
          <span class="badge">${pageCount} Page${pageCount !== 1 ? 's' : ''}</span>
        </div>
        <div class="pages-list">
          ${(ex.pages || []).map((page, pIdx) => {
            const pageNumText = `${ex.id} • Page ${pIdx + 1}`;
            const imgId = `img_${exIdx}_${pIdx}`;
            const chkId = `chk_${exIdx}_${pIdx}`;

            return `
                <div class="page-entry">
                <div class="page-content-wrapper">
                  <div class="page-title-bar" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <div class="page-title">📄 ${page.pageLabel || `${ex.id}, Pg ${pIdx + 1}`} <small style="font-weight: normal; color: #555;">(${page.sourceFile})</small></div>
                    ${page.imageBase64 ? `
                      <label class="no-print invert-toggle-label" style="font-size: 9pt; font-weight: normal; background: #eef2ff; border: 1px solid #c7d2fe; padding: 2px 6px; border-radius: 4px; cursor: pointer;">
                        <input type="checkbox" id="${chkId}" class="invert-checkbox" onchange="toggleSingleInvert('${imgId}', this.checked)"> 
                        🌗 Invert dark-mode colors
                      </label>
                    ` : ''}
                  </div>
                  ${page.imageBase64 ? `<div class="img-wrapper"><img id="${imgId}" class="printable-img" src="${page.imageBase64}" alt="${page.pageLabel}" /></div>` : ''}
                </div>
                <div class="flip-page-number">${pageNumText}</div>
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
      <h3>📅 Chronological Timeline</h3>
      <table>
        <thead>
          <tr>
            <th style="width: 20%;">Date / Time</th>
            <th>Event & Referenced Exhibits</th>
          </tr>
        </thead>
        <tbody>
          ${caseData.timeline.map(item => {
            const rawEvent = typeof item === 'object' ? (item.event || '') : item;
            const formattedEvent = rawEvent.replace(
              /#\[([^\]]+)\]/g, 
              '<span class="exhibit-badge" style="background:#eee; color:#000; border:1px solid #999; padding:1px 5px; border-radius:3px; font-weight:bold; font-size:0.85em;">🏷️ $1</span>'
            );
            return `
              <tr>
                <td><strong>${item.date || 'Undated'}</strong></td>
                <td>${formattedEvent}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  ` : '';

  // 6. Construct Final HTML
  const binderHTML = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Court Case Binder - ${info.caseNumber || 'Magistrate Court'}</title>
      <style>
        @page { size: letter; margin: 0.4in; }
        body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; line-height: 1.3; font-size: 10.5pt; margin: 0; padding: 15px; }
        
        .binder-section { margin-bottom: 20px; }
        h2 { font-size: 15pt; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 10px; margin-top: 0; }
        h3 { font-size: 12pt; margin-bottom: 8px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }

        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9.5pt; }
        th, td { border: 1px solid #999; padding: 5px 8px; text-align: left; vertical-align: top; }
        th { background-color: #f2f2f2; font-weight: bold; }

        .claim-box { background: #f9f9f9; border-left: 4px solid #333; padding: 10px; margin-bottom: 15px; font-style: italic; }
        .relief-box { background: #f9f9f9; border-left: 4px solid #333; padding: 10px; margin-bottom: 15px; font-style: italic; }
        .meta-box { background: #fafafa; border: 1px solid #ddd; padding: 8px 10px; border-radius: 4px; margin-bottom: 10px; font-size: 9pt; }
        .meta-box p { margin: 2px 0; }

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

        @media print {
          .no-print { display: none !important; }
          body { padding: 0; }
          .page-entry { height: 9.6in; max-height: 9.6in; }
          .img-wrapper img { max-height: 6.8in; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="background:#fff3cd; border:1px solid #ffeeba; padding:10px; margin-bottom:15px; text-align:center; border-radius:4px;">
        <button onclick="window.print()" style="padding:6px 14px; font-size:13px; font-weight:bold; cursor:pointer; background:#10b981; color:#fff; border:none; border-radius:4px;">🖨️ Print / Save as PDF</button>
        <button onclick="setAllInvert(true)" style="margin-left:8px; padding:6px 10px; font-size:12px; font-weight:bold; cursor:pointer; background:#4f46e5; color:#fff; border:none; border-radius:4px;">Invert All Images</button>
        <button onclick="setAllInvert(false)" style="margin-left:4px; padding:6px 10px; font-size:12px; font-weight:bold; cursor:pointer; background:#6b7280; color:#fff; border:none; border-radius:4px;">Reset All</button>
      </div>

      ${captionHeaderHtml}

      <div class="binder-section page-break">
        <h3>📋 Exhibit Index / Table of Contents</h3>
        <table>
          <thead>
            <tr>
              <th style="width: 20%;">Exhibit #</th>
              <th>Description / Content</th>
              <th style="width: 15%; text-align: center;">Pages</th>
            </tr>
          </thead>
          <tbody>
            ${tocRows}
          </tbody>
        </table>
      </div>

      <!-- Statement of Claim Section -->
<div class="binder-section page-break">
  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
    <h3 style="margin: 0;">⚖️ Statement of Claim</h3>
  </div>
  
  <!-- Current User Text -->
  <div id="claim-summary-box" class="claim-box" style="white-space: pre-wrap;">${caseData.claimSummary || '<em>No statement of claim entered yet.</em>'}</div>

  <!-- AI Draft Comparison Box (Hidden by default) -->
  <div id="claim-draft-container" class="ai-draft-container" style="display: none; margin-top: 12px; padding: 12px; border: 1px dashed #3b82f6; background-color: #f0f7ff; border-radius: 6px;">
    <h4 style="margin-top: 0; color: #1d4ed8;">🤖 AI Suggested Statement of Claim:</h4>
    <div id="claim-draft-text" style="white-space: pre-wrap; font-family: inherit; margin-bottom: 12px;">Generating draft...</div>
    <div style="display: flex; gap: 8px;">
      <button onclick="acceptDraft('claimSummary')" style="background-color: #16a34a; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;">✅ Use This Draft</button>
      <button onclick="discardDraft('claim')" style="background-color: #dc2626; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;">❌ Discard</button>
    </div>
  </div>
</div>

<!-- Prayer for Relief Section -->
<div class="binder-section page-break" style="margin-top: 24px;">
  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
    <h3 style="margin: 0;">⚖️ Prayer for Relief</h3>
  </div>

  <!-- Current User Text -->
  <div id="relief-box" class="relief-box" style="white-space: pre-wrap;">${(Array.isArray(caseData.relief) ? caseData.relief.join("\n") : caseData.relief) || '<em>No prayer for relief entered yet.</em>'}</div>

  <!-- AI Draft Comparison Box (Hidden by default) -->
  <div id="relief-draft-container" class="ai-draft-container" style="display: none; margin-top: 12px; padding: 12px; border: 1px dashed #3b82f6; background-color: #f0f7ff; border-radius: 6px;">
    <h4 style="margin-top: 0; color: #1d4ed8;">🤖 AI Suggested Prayer for Relief:</h4>
    <div id="relief-draft-text" style="white-space: pre-wrap; font-family: inherit; margin-bottom: 12px;">Generating draft...</div>
    <div style="display: flex; gap: 8px;">
      <button onclick="acceptDraft('relief')" style="background-color: #16a34a; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;">✅ Use This Draft</button>
      <button onclick="discardDraft('relief')" style="background-color: #dc2626; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer;">❌ Discard</button>
    </div>
  </div>
</div>

      ${timelineHtml}

      ${exhibitsHtml}

      <script>
        function toggleSingleInvert(imgId, isInverted) {
          const img = document.getElementById(imgId);
          if (img) {
            img.classList.toggle('inverted', isInverted);
          }
        }

        function setAllInvert(shouldInvert) {
          const checkboxes = document.querySelectorAll('.invert-checkbox');
          checkboxes.forEach(chk => {
            chk.checked = shouldInvert;
            chk.dispatchEvent(new Event('change'));
          });
        }
      </script>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(binderHTML);
  printWindow.document.close();
}
// Global temporary store for current AI drafts
let currentDrafts = {
  claimSummary: "",
  relief: ""
};

/**
 * Generate Statement of Claim draft
 */
async function generateClaimDraft() {
  const container = document.getElementById("claim-draft-container");
  const draftTextEl = document.getElementById("claim-draft-text");
  
  container.style.display = "block";
  draftTextEl.innerText = "⏳ Drafting Statement of Claim based on case details...";

  // Prepare case context without base64 images
  const lightCaseData = {
    ...caseData,
    exhibits: (caseData.exhibits || []).map(e => ({ id: e.id, description: e.description, relevance: e.relevance }))
  };

  const prompt = `
You are a legal drafting assistant for a Court filing.
Based on the case details below, draft a concise, formal "Statement of Claim".

CASE DATA:
${JSON.stringify(lightCaseData, null, 2)}
  `.trim();

  try {
    const response = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1
    }, "Drafting Statement of Claim");

    // Adjust key extraction depending on your API wrapper return format (string or JSON)
    const draftContent = typeof response === "string" ? response : (response.content || response.text || JSON.stringify(response));
    
    currentDrafts.claimSummary = draftContent;
    draftTextEl.innerText = draftContent;
  } catch (err) {
    draftTextEl.innerText = "❌ Failed to generate draft: " + err.message;
  }
}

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
  if (type === 'claim') {
    document.getElementById("claim-draft-container").style.display = "none";
    currentDrafts.claimSummary = "";
  } else if (type === 'relief') {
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
      options.push({ tag: `${pageLabel}`, label: `📄 ${pageLabel}`, info: pg.sourceFile || '' });
    });
  });

  // Filter options based on typed query after '#'
  const filtered = options.filter(opt => opt.tag.toLowerCase().includes(query));

  if (filtered.length === 0) {
    hideTagDropdown();
    return;
  }

  // Render items
  dropdown.innerHTML = filtered.map(opt => `
    <div class="tag-dropdown-item" data-tag="#[${opt.tag}]">
      <span>${opt.label}</span>
      <small>${opt.info}</small>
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
    if (e.key === 'Escape') {
      hideTagDropdown();
    }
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
    claimSummary: caseData.claimSummary,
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

function handleUserSubmit() {
  // TODO
}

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
    claimSummary: caseData.claimSummary || "",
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

function saveCaseState() {
  if (!caseStateLoaded || !caseStorageKey || !window.idbKeyval) return;

  // Debounce: renderAll can fire several times for a single user action
  clearTimeout(saveCaseTimer);
  saveCaseTimer = setTimeout(() => {
    idbKeyval.set(caseStorageKey, { caseData, cloudSyncHash }).catch(err => {
      console.error("Failed to save case locally:", err);
      logAI("Error", `Could not save case in this browser: ${err.message}`);
    });
  }, 250);
}

/**
 * Restores the logged-in user's last saved case on page load
 */
async function loadCaseState() {
  let restoredFromCloud = false;
  try {
    const me = await fetch('/api/auth/me').then(res => (res.ok ? res.json() : null));
    if (me?.user?.id) caseStorageKey = `opencase:case:${me.user.id}`;

    if (window.idbKeyval) {
      await idbKeyval.del(LEGACY_CASE_STORAGE_KEY);
      const stored = caseStorageKey ? await idbKeyval.get(caseStorageKey) : null;
      if (stored && Array.isArray(stored.caseData?.exhibits)) {
        caseData = stored.caseData;
        cloudSyncHash = stored.cloudSyncHash ?? null;
        migrateExhibitsToGroupedFormat();
      } else if (caseStorageKey) {
        // No copy in this browser (new device, or after logout): pick up the cloud copy
        restoredFromCloud = await restoreCaseFromCloud();
      }
    }
  } catch (err) {
    console.error("Failed to load saved case:", err);
  }

  caseStateLoaded = true;
  renderAll();
  restorePleadingEditor(false);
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
  saveCaseState();
}

function caseHasContent() {
  const info = caseData.caseInfo || {};
  return caseData.exhibits.length > 0
    || (caseData.timeline || []).length > 0
    || Boolean(caseData.claimSummary)
    || (Array.isArray(caseData.relief) ? caseData.relief.length > 0 : Boolean(caseData.relief))
    || ['plaintiff', 'defendant', 'county', 'caseNumber', 'judge'].some(field => info[field]);
}

function hasUnsyncedChanges() {
  return caseHasContent() && fingerprintCase(caseData) !== cloudSyncHash;
}

/**
 * Replaces the current case with an empty one (Reset All). The empty case is saved
 * locally, so the cloud copy isn't automatically restored over it on the next load.
 */
function startEmptyCase() {
  caseData = createEmptyCase();
  editingState = null;

  const paperContainer = document.getElementById("pleadingPaper");
  if (paperContainer) paperContainer.innerHTML = "";
  const modalContainer = document.getElementById("pleadingModal");
  if (modalContainer) modalContainer.style.display = "none";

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
 * Puts a saved pleading back into the editor. Without this, the next export reads the
 * empty editor and overwrites caseData.pleading.html.
 */
function restorePleadingEditor(openEditor) {
  const paperContainer = document.getElementById("pleadingPaper");
  if (!paperContainer || !caseData.pleading?.html) return;

  paperContainer.innerHTML = caseData.pleading.html;
  paperContainer.setAttribute("contenteditable", "true");
  paperContainer.style.outline = "none";
  injectPleadingToolbar(paperContainer);
  paperContainer.oninput = () => savePleadingToCaseData(paperContainer);

  if (openEditor) {
    const modalContainer = document.getElementById("pleadingModal");
    if (modalContainer) modalContainer.style.display = "block";
  }
}

/**
 * Keeps edits made directly in the pleading editor
 */
function savePleadingToCaseData(paperContainer) {
  if (!caseData.pleading) caseData.pleading = {};
  caseData.pleading.html = paperContainer.innerHTML;
  caseData.pleading.lastSaved = new Date().toISOString();
  saveCaseState();
}
function renderFacts() {
  document.getElementById("factsList").innerHTML = caseData.facts.map((f, idx) => {
    const isEditing = editingState?.category === 'facts' && editingState?.index === idx;

    if (isEditing) {
      return `
        <li style="margin-bottom: 6px; list-style: none;">
          <div style="display: flex; gap: 6px; width: 100%;">
            <input id="edit-fact-val" type="text" value="${f.replace(/"/g, '&quot;')}" style="flex:1; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:4px;" />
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

  // 1. Render Top Form for Adding a New Item (including default Admission status)
  let html = `
    <div class="timeline-add-box" style="background: #1e1e2e; border: 1px solid #45475a; padding: 10px; border-radius: 6px; margin-bottom: 12px;">
      <strong style="font-size: 0.85rem; color: #a6adc8; display: block; margin-bottom: 6px;">➕ Add Timeline / Fact Event</strong>
      <div style="display: grid; gap: 6px; grid-template-columns: 1fr 2fr auto;">
        <input id="new-tl-date" type="text" placeholder="Date (e.g., Oct 12, 2023)" style="background:#181825; color:#fff; border:1px solid #313244; border-radius:4px; padding:6px; font-size:0.85rem;" />
        <input id="new-tl-event" class="timeline-detail-input" type="text" placeholder="Event description (type # to tag exhibit...)" style="background:#181825; color:#fff; border:1px solid #313244; border-radius:4px; padding:6px; font-size:0.85rem;" />
        <button class="btn-action" onclick="addTimelineItem()" style="background:#6366f1; color:#fff; font-weight:bold; padding:0 12px;">Add</button>
      </div>
      <div style="display: grid; gap: 6px; grid-template-columns: 1fr 2fr; margin-top: 6px;">
        <select id="new-tl-status" style="background:#181825; color:#fff; border:1px solid #313244; border-radius:4px; padding:6px; font-size:0.85rem;">
          <option value="Pending">Status: Pending</option>
          <option value="Admitted">Status: Admitted</option>
          <option value="Denied">Status: Denied</option>
          <option value="Objection">Status: Objection</option>
        </select>
        <input id="new-tl-response" type="text" placeholder="Admissions Response / Notes (optional)" style="background:#181825; color:#fff; border:1px solid #313244; border-radius:4px; padding:6px; font-size:0.85rem;" />
      </div>
    </div>
  `;

  if (items.length === 0) {
    html += `<p style="color:#7f849c; font-size:0.85rem; text-align:center; padding:10px;">No timeline items added yet.</p>`;
  } else {
    // 2. Render Existing Timeline Items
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
          <div class="timeline-item" style="margin-bottom: 6px; border: 1px solid #6366f1; padding: 8px; border-radius: 4px; background: #1e1e2e;">
            <div style="display: grid; gap: 6px;">
              <div style="display: grid; grid-template-columns: 1fr 2fr; gap: 6px;">
                <input id="edit-tl-date" type="text" placeholder="Date" value="${dateVal.replace(/"/g, '&quot;')}" style="background:#181825; color:#fff; border:1px solid #444; border-radius:4px; padding:6px;" />
                <input id="edit-tl-event" class="timeline-detail-input" type="text" placeholder="Event description" value="${eventVal.replace(/"/g, '&quot;')}" style="background:#181825; color:#fff; border:1px solid #444; border-radius:4px; padding:6px;" />
              </div>
              <div style="display: grid; grid-template-columns: 1fr 2fr; gap: 6px;">
                <select id="edit-tl-status" style="background:#181825; color:#fff; border:1px solid #444; border-radius:4px; padding:6px;">
                  <option value="Pending" ${statusVal === 'Pending' ? 'selected' : ''}>Status: Pending</option>
                  <option value="Admitted" ${statusVal === 'Admitted' ? 'selected' : ''}>Status: Admitted</option>
                  <option value="Denied" ${statusVal === 'Denied' ? 'selected' : ''}>Status: Denied</option>
                  <option value="Objection" ${statusVal === 'Objection' ? 'selected' : ''}>Status: Objection</option>
                </select>
                <input id="edit-tl-response" type="text" placeholder="Admission Response / Notes" value="${responseVal.replace(/"/g, '&quot;')}" style="background:#181825; color:#fff; border:1px solid #444; border-radius:4px; padding:6px;" />
              </div>
              <div style="display:flex; gap:6px; margin-top:2px;">
                <button class="btn-action" onclick="saveInlineEdit('timeline', ${idx})">💾 Save</button>
                <button class="btn-action btn-danger" onclick="cancelInlineEdit()">❌ Cancel</button>
              </div>
            </div>
          </div>
        `;
      }

      // Format #[Exhibit Tag] references as visual badges
      const formattedEvent = eventVal.replace(
        /#\[([^\]]+)\]/g, 
        '<span class="exhibit-badge" style="background:#313244; color:#89b4fa; border:1px solid #45475a; padding:1px 6px; border-radius:4px; font-weight:bold; font-size:0.85em;">🏷️ $1</span>'
      );

      // Status Badge Colors
      let statusBg = '#313244';
      let statusColor = '#a6adc8';
      if (statusVal === 'Admitted') { statusBg = '#052e16'; statusColor = '#4ade80'; }
      else if (statusVal === 'Denied') { statusBg = '#450a0a'; statusColor = '#f87171'; }
      else if (statusVal === 'Objection') { statusBg = '#422006'; statusColor = '#fbbf24'; }

      return `
        <div class="timeline-item" style="margin-bottom: 6px; padding: 8px 10px; background: #181825; border: 1px solid #313244; border-radius: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap; flex-grow: 1;">
              <span class="timeline-date" style="font-weight: bold; color: #a6adc8; min-width: 90px;">${t.date || 'Undated'}</span>
              <span style="color: #cdd6f4;">${formattedEvent}</span>
              <span style="background:${statusBg}; color:${statusColor}; font-size:0.75rem; padding:2px 6px; border-radius:4px; font-weight:bold;">${statusVal}</span>
            </div>
            <div class="action-btns" style="display: flex; gap: 2px; align-items: center;">
              <button class="btn-action" onclick="moveTimelineItem(${idx}, -1)" ${isFirst ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Up">⬆️</button>
              <button class="btn-action" onclick="moveTimelineItem(${idx}, 1)" ${isLast ? 'disabled style="opacity:0.3; cursor:not-allowed;"' : ''} title="Move Down">⬇️</button>
              <button class="btn-action" onclick="editItem('timeline', ${idx})" title="Edit">✏️</button>
              <button class="btn-action btn-danger" onclick="removeItem('timeline', ${idx})" title="Delete">🗑️</button>
            </div>
          </div>
          ${responseVal ? `
            <div style="margin-top: 4px; padding-left: 100px; font-size: 0.82rem; color: #a6adc8;">
              💬 <strong>Response:</strong> <em>${responseVal}</em>
            </div>
          ` : ''}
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
    alert("Please enter an event description.");
    return;
  }

  if (!caseData.timeline) caseData.timeline = [];

  caseData.timeline.push({
    date: dateVal || "Undated",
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
function renderClaim() {
  const claimEl = document.getElementById("claimSummaryView");
  if (!claimEl) return;

  const currentVal = caseData.claimSummary || '';
  const placeholderText = "Enter your statement of claim or describe what you want from this case and click generate";

  claimEl.innerHTML = `
    <div style="background: #181825; border: 1px solid #313244; padding: 12px; border-radius: 6px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <strong style="color: #a6adc8; font-size: 0.9rem;">Statement of Claim / Summary</strong>
        <button class="btn-action" onclick="generateClaimPackage()" style="background: #6366f1; color: white; font-weight: bold; padding: 4px 10px;">
          ✨ Generate Claim
        </button>
      </div>
      <textarea id="edit-claim-val" placeholder="${placeholderText}" style="width:100%; min-height:220px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:10px; font-family: inherit; font-size: 0.9rem; resize: vertical; box-sizing: border-box;">${currentVal}</textarea>
      <div style="display:flex; justify-content: flex-end; gap:6px; margin-top:8px;">
        <button class="btn-action" onclick="saveClaimText()">💾 Save Statement</button>
      </div>
    </div>
  `;
}

function saveClaimText() {
  const val = document.getElementById("edit-claim-val")?.value || "";
  caseData.claimSummary = val;
  saveCaseState();
  alert("Statement of claim saved.");
}

function renderRelief() {
  const reliefEl = document.getElementById("reliefSummaryView");
  if (!reliefEl) return;

  // Handles either string array or raw text format
  const currentVal = Array.isArray(caseData.relief) 
    ? caseData.relief.join("\n") 
    : (caseData.relief || '');

  const placeholderText = "Enter your requested remedies or describe what you want from this case and click generate";

  reliefEl.innerHTML = `
    <div style="background: #181825; border: 1px solid #313244; padding: 12px; border-radius: 6px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <strong style="color: #a6adc8; font-size: 0.9rem;">Prayer for Relief / Damages Sought</strong>
        <button class="btn-action" onclick="generateReliefPackage()" style="background: #6366f1; color: white; font-weight: bold; padding: 4px 10px;">
          ✨ Generate Relief
        </button>
      </div>
      <textarea id="edit-relief-val" placeholder="${placeholderText}" style="width:100%; min-height:220px; background:#1e1e2e; color:#fff; border:1px solid #444; border-radius:4px; padding:10px; font-family: inherit; font-size: 0.9rem; resize: vertical; box-sizing: border-box;">${currentVal}</textarea>
      <div style="display:flex; justify-content: flex-end; gap:6px; margin-top:8px;">
        <button class="btn-action" onclick="saveReliefText()">💾 Save Relief</button>
      </div>
    </div>
  `;
}

function saveReliefText() {
  const val = document.getElementById("edit-relief-val")?.value || "";
  // Split into lines if non-empty, otherwise keep string
  caseData.relief = val.includes("\n") 
    ? val.split("\n").filter(line => line.trim().length > 0) 
    : val;
  saveCaseState();
  alert("Prayer for relief saved.");
}

/**
 * Generates/Refines the Statement of Claim / Summary via LLM
 */
async function generateClaimPackage() {
  const currentClaim = document.getElementById("edit-claim-val")?.value || caseData.claimSummary || "";
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";

  logAI("Generating Statement of Claim", `Refining text for ${isDefense ? 'Defense' : 'Plaintiff'}...`);

  const exhibitSummaries = (caseData.exhibits || []).map(e => ({
    id: e.id,
    file: e.sourceFile,
    description: e.userDescription || e.description || "No description"
  }));

  const payloadContext = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    courtInfo: caseData.caseInfo || {},
    userDraft: currentClaim,
    timeline: caseData.timeline || [],
    claims: caseData.claims || [],
    exhibits: exhibitSummaries
  };

  const systemInstruction = `
You are an expert Georgia legal assistant drafting a court-ready Statement of Claim / Case Summary.
Role Context: ${isDefense ? "DEFENDANT (Drafting Answer summary, Affirmative Defenses, and Counterclaim overview)" : "PLAINTIFF (Drafting Statement of Claim and Causes of Action)"}.

Instructions:
- Take the user's draft/notes and expand them into clear, professional legal narrative prose.
- Incorporate key timeline dates, facts, and tagged exhibit references where applicable.
- Reference relevant Georgia statutes (O.C.G.A.) where appropriate.
`;

  const schema = {
    type: "json_schema",
    json_schema: {
      name: "generate_claim_summary",
      strict: true,
      schema: {
        type: "object",
        properties: {
          claimSummary: {
            type: "string",
            description: "A formal, comprehensive statement of claim or defense summary."
          }
        },
        required: ["claimSummary"]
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
    }, "Generating Statement of Claim");

    if (result && result.claimSummary) {
      caseData.claimSummary = result.claimSummary;
       
      renderClaim();
      logAI("Success", "Statement of Claim generated and updated!");
    }
  } catch (err) {
    logAI("Claim Generation Error", err.message);
    alert("Error generating claim summary: " + err.message);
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
    claimSummary: caseData.claimSummary || "",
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
    alert("Error generating relief remedies: " + err.message);
  }
}

/**
 * Prompts the user to pick a target exhibit group and moves the page into it.
 * @param {number} sourceExIdx - Index of the current exhibit group
 * @param {number} pageIdx - Index of the page within the source group
 */
function movePageToAnotherExhibit(sourceExIdx, pageIdx) {
  const sourceGroup = caseData.exhibits[sourceExIdx];
  const pageToMove = sourceGroup.pages[pageIdx];

  // Build a dropdown options list of all exhibit targets
  const options = caseData.exhibits
    .map((ex, idx) => `${idx + 1}: ${ex.id} (${(ex.pages || []).length} pages)`)
    .filter((_, idx) => idx !== sourceExIdx) // Exclude current exhibit
    .join("\n");

  if (!options) {
    alert("No other exhibit groups exist to move this page to. Create another exhibit first!");
    return;
  }

  const selection = prompt(
    `Move "${pageToMove.pageLabel || `Page ${pageIdx + 1}`}" to which Exhibit?\n\nEnter Exhibit Number (e.g., 1, 2, 3):\n\nAvailable Exhibits:\n${options}`
  );

  if (!selection) return; // User cancelled

  const targetNum = parseInt(selection.trim(), 10);
  const targetExIdx = targetNum - 1;

  if (isNaN(targetExIdx) || targetExIdx < 0 || targetExIdx >= caseData.exhibits.length) {
    alert("Invalid Exhibit number selected.");
    return;
  }

  if (targetExIdx === sourceExIdx) {
    alert("Page is already in that exhibit.");
    return;
  }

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
  if (category === 'claim') {
    caseData.claimSummary = "";
    renderClaim();
     
    return;
  }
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
  } else if (category === 'claim') {
    const val = document.getElementById("edit-claim-val")?.value.trim();
    caseData.claimSummary = val || "";
  }else if (category === 'relief') {
    const val = document.getElementById("edit-relief-val")?.value.trim();
    caseData.relief = val || "";
  }
   else if (category === 'timeline') {
  const dateEl = document.getElementById("edit-tl-date");
    const eventEl = document.getElementById("edit-tl-event");
    const statusEl = document.getElementById("edit-tl-status");
    const responseEl = document.getElementById("edit-tl-response");

    caseData.timeline[index] = {
      date: dateEl ? dateEl.value.trim() || "Undated" : "Undated",
      event: eventEl.value.trim(),
      status: statusEl ? statusEl.value : "Pending",
      response: responseEl ? responseEl.value.trim() : ""
    };

  editingState = null;
  renderTimeline();
} else if (category === 'exhibits') {
    const userDesc = document.getElementById("edit-ex-userDesc")?.value.trim();
    const desc = document.getElementById("edit-ex-desc")?.value.trim();
    const rel = document.getElementById("edit-ex-rel")?.value.trim();
    
    if (caseData.exhibits[index]) {
      caseData.exhibits[index].userDescription = userDesc || "";
      caseData.exhibits[index].description = desc || "";
      caseData.exhibits[index].relevance = rel || "";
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

document.getElementById('cloudSaveBtn')?.addEventListener('click', async () => {
  try {
    await saveCaseToCloud();
    alert('✅ Case compressed and saved to cloud!');
  } catch (err) {
    alert(`❌ Error: ${err.message}`);
  }
});

// --- CLOUD LOAD ---
document.getElementById('cloudLoadBtn')?.addEventListener('click', async () => {
  try {
    const payload = await fetchCloudCasePayload();
    if (!payload) return alert('❌ No cloud case saved yet for this account.');

    // Direct call with decompressed payload
    if (processCaseData(payload, "Cloud Backup")) markCloudSynced();

  } catch (err) {
    alert('❌ Error loading or decompressing case: ' + err.message);
  }
});
// Global Helper Function for Roman Numerals
function getRoman(num) {
  const map = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII' };
  return map[num] || num;
}

// Helper to remove leading digits and dots (e.g., "35. ", "10) ") without Regex
function stripLeadingNumber(str) {
  let s = str.trim();
  let idx = 0;
  while (idx < s.length && s[idx] >= '0' && s[idx] <= '9') {
    idx++;
  }
  if (idx > 0 && idx < s.length && (s[idx] === '.' || s[idx] === ')')) {
    idx++;
  }
  return s.substring(idx).trim();
}

// Sanitizer without any regular expressions
function parseAndSanitizeClaims(claimsInput, claimSummaryInput) {
  let cleanedClaims = [];

  // Case 1: Input is already an array of structured claim objects or strings
  if (Array.isArray(claimsInput) && claimsInput.length > 0) {
    claimsInput.forEach(c => {
      let title = "";
      let bodyStr = "";

      if (typeof c === 'object' && c !== null) {
        title = c.title || c.name || "";
        bodyStr = c.description || c.body || c.text || "";
      } else {
        bodyStr = String(c);
      }

      // Extract title if body starts with "COUNT" or contains a colon
      if (!title && bodyStr.toUpperCase().startsWith("COUNT")) {
        let colonPos = bodyStr.indexOf(":");
        let newlinePos = bodyStr.indexOf("\n");
        let breakPos = -1;

        if (colonPos !== -1 && newlinePos !== -1) {
          breakPos = Math.min(colonPos, newlinePos);
        } else if (colonPos !== -1) {
          breakPos = colonPos;
        } else {
          breakPos = newlinePos;
        }

        if (breakPos !== -1) {
          title = bodyStr.substring(0, breakPos).trim();
          bodyStr = bodyStr.substring(breakPos + 1).trim();
        }
      }

      // Strip "COUNT I:" prefix from titles if present
      let upperTitle = title.toUpperCase();
      if (upperTitle.startsWith("COUNT")) {
        let colonIdx = title.indexOf(":");
        let dashIdx = title.indexOf("-");
        let cutIdx = -1;

        if (colonIdx !== -1 && dashIdx !== -1) {
          cutIdx = Math.min(colonIdx, dashIdx);
        } else if (colonIdx !== -1) {
          cutIdx = colonIdx;
        } else {
          cutIdx = dashIdx;
        }

        if (cutIdx !== -1) {
          title = title.substring(cutIdx + 1).trim();
        }
      }

      // Split body into individual lines/paragraphs
      let lines = bodyStr.split("\n");
      let paragraphs = [];

      lines.forEach(line => {
        let clean = stripLeadingNumber(line);
        let upperLine = clean.toUpperCase();

        // Skip re-allegation lines to prevent duplicate rendering
        if (upperLine.includes("RE-ALLEGES") || upperLine.includes("INCORPORATES BY REFERENCE")) {
          return;
        }

        if (clean.length > 0) {
          let lastChar = clean[clean.length - 1];
          if (lastChar !== '.' && lastChar !== '?' && lastChar !== '!' && lastChar !== '"' && lastChar !== "'") {
            clean += '.';
          }
          paragraphs.push(clean);
        }
      });

      if (title || paragraphs.length > 0) {
        cleanedClaims.push({
          title: title.toUpperCase().trim(),
          paragraphs: paragraphs
        });
      }
    });

    return cleanedClaims;
  }

  // Case 2: Input is a plain block of summary text
  let rawText = claimSummaryInput ? String(claimSummaryInput) : "";
  if (!rawText) return cleanedClaims;

  let lines = rawText.split("\n");
  let currentTitle = "";
  let currentParagraphs = [];

  lines.forEach(line => {
    let trimmed = line.trim();
    if (!trimmed) return;

    let upper = trimmed.toUpperCase();

    // Detect section headers starting with "COUNT"
    if (upper.startsWith("COUNT")) {
      if (currentTitle || currentParagraphs.length > 0) {
        cleanedClaims.push({ title: currentTitle.toUpperCase().trim(), paragraphs: currentParagraphs });
        currentTitle = "";
        currentParagraphs = [];
      }

      let colonIdx = trimmed.indexOf(":");
      let dashIdx = trimmed.indexOf("-");
      let cutIdx = -1;

      if (colonIdx !== -1 && dashIdx !== -1) {
        cutIdx = Math.min(colonIdx, dashIdx);
      } else if (colonIdx !== -1) {
        cutIdx = colonIdx;
      } else {
        cutIdx = dashIdx;
      }

      if (cutIdx !== -1) {
        currentTitle = trimmed.substring(cutIdx + 1).trim();
      } else {
        currentTitle = trimmed;
      }
      return;
    }

    // Skip re-allegation lines
    if (upper.includes("RE-ALLEGES") || upper.includes("INCORPORATES BY REFERENCE")) {
      return;
    }

    let cleanLine = stripLeadingNumber(trimmed);
    if (cleanLine.length > 0) {
      let lastChar = cleanLine[cleanLine.length - 1];
      if (lastChar !== '.' && lastChar !== '?' && lastChar !== '!' && lastChar !== '"' && lastChar !== "'") {
        cleanLine += '.';
      }
      currentParagraphs.push(cleanLine);
    }
  });

  if (currentTitle || currentParagraphs.length > 0) {
    cleanedClaims.push({ title: currentTitle.toUpperCase().trim(), paragraphs: currentParagraphs });
  }

  return cleanedClaims;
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
      background: #f1f3f5;
      border: 1px solid #ced4da;
      border-radius: 6px 6px 0 0;
      margin-bottom: -1px;
      font-family: Arial, sans-serif;
      font-size: 13px;
      position: sticky;
      top: 0px;
      z-index: 100;
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.1);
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
      { label: '📄 Save PDF', custom: 'savePDF', title: 'Export / Save Document as PDF' }
    ];

    buttons.forEach(btn => {
      if (btn.type === 'separator') {
        const sep = document.createElement("span");
        sep.style.cssText = "border-left: 1px solid #adb5bd; margin: 0 4px;";
        toolbar.appendChild(sep);
        return;
      }

      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = btn.label;
      button.title = btn.title;
      button.style.cssText = `
        background: ${btn.custom === 'savePDF' ? '#2b8a3e' : '#ffffff'};
        color: ${btn.custom === 'savePDF' ? '#ffffff' : '#000000'};
        border: 1px solid ${btn.custom === 'savePDF' ? '#2b8a3e' : '#adb5bd'};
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

async function generateLegalPleading() {
  const modalContainer = document.getElementById("pleadingModal");
  if (modalContainer) modalContainer.style.display = "block";

  const rawCourt = caseData.caseInfo?.courtType || "SUPERIOR COURT";
  const caseNo = caseData.caseInfo?.caseNumber || "CASE NO. ____________";
  const plaintiff = caseData.caseInfo?.plaintiff || "JOHN BUCK";
  const defendant = caseData.caseInfo?.defendant || "JANE DOE";

  // Determine Party Role
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const activeParty = isDefense ? defendant : plaintiff;
  const opposingParty = isDefense ? plaintiff : defendant;
  const activeRole = isDefense ? "DEFENDANT" : "PLAINTIFF";
  const opposingRole = isDefense ? "PLAINTIFF" : "DEFENDANT";

  let docTitle = isDefense
    ? "DEFENDANT'S ANSWER, AFFIRMATIVE DEFENSES, AND COUNTERCLAIM"
    : "COMPLAINT AND DEMAND FOR JURY TRIAL";

  const rawCounty = caseData.caseInfo?.county || "UNION";
  let cleanCounty = rawCounty.toUpperCase().trim();
  if (cleanCounty.endsWith("COUNTY")) {
    cleanCounty = cleanCounty.substring(0, cleanCounty.lastIndexOf("COUNTY")).trim();
  }

  const isJuryDemand = docTitle.toUpperCase().includes("JURY");
  let court = rawCourt.toUpperCase().trim();
  if (court.includes("MAGISTRATE") && isJuryDemand) {
    court = "SUPERIOR COURT";
  }

  const paperContainer = document.getElementById("pleadingPaper");
  if (!paperContainer) {
    console.error("Element #pleadingPaper not found.");
    return;
  }

  paperContainer.setAttribute("contenteditable", "true");
  paperContainer.style.outline = "none";
  injectPleadingToolbar(paperContainer);

  function renderPleadingHTML(factsArr, claimsArr, prayerArr, jurisdictionArr = []) {
    let paragraphCount = 1;

    let html = `
      <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
        
        <!-- Court Header -->
        <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
          ${court.includes("COURT") ? court : court + " COURT"} OF ${cleanCounty} COUNTY<br>
          STATE OF GEORGIA
        </div>

        <!-- Pleading Caption -->
        <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
          <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
            <strong>${plaintiff.toUpperCase()}</strong>,<br>
            &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
            v.<br><br>
            <strong>${defendant.toUpperCase()}</strong>,<br>
            &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
          </div>
          <div style="width: 45%; padding-left: 15px;">
            <strong>CIVIL ACTION FILE NO.:</strong><br>
            ${caseNo}<br><br>
            <strong>${docTitle.toUpperCase()}</strong>
          </div>
        </div>

        <!-- Document Header -->
        <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
          ${docTitle.toUpperCase()}
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          COMES NOW ${activeRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, Pro Se, and files this ${isDefense ? 'Answer, Affirmative Defenses, and Counterclaim' : 'Complaint'} against ${opposingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, respectfully showing the Court as follows:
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

    // SECTION I: JURISDICTION AND VENUE
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        I. JURISDICTION AND VENUE
      </div>
    `;

    if (jurisdictionArr && jurisdictionArr.length > 0) {
      jurisdictionArr.forEach(jText => {
        html += `<p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> ${jText}</p>`;
      });
    } else {
      if (isDefense) {
        html += `
          <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> Defendant admits jurisdiction solely for the purposes of this action, while denying all liability and allegations of wrongdoing.</p>
          <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> Venue is proper in this Court pursuant to Georgia law.</p>
        `;
      } else {
        html += `
          <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> Plaintiff is a resident of the State of Georgia and submits to the jurisdiction of this Court.</p>
          <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> Defendant is subject to the personal jurisdiction and venue of this Court as Defendant resides in, transacts business in, or committed the unlawful acts within ${cleanCounty} County, Georgia.</p>
          <p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> This Court has subject matter jurisdiction over the claims and amount in controversy asserted herein.</p>
        `;
      }
    }

    // SECTION II: STATEMENT OF FACTS
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        II. STATEMENT OF FACTS
      </div>
    `;

    if (factsArr && factsArr.length > 0) {
      factsArr.forEach(fact => {
        let cleanFact = String(fact).split("#[").join("(").split("]").join(")");
        html += `<p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> ${cleanFact}</p>`;
      });
    } else {
      html += `<p style="text-indent: 36pt; margin: 6pt 0;"><strong>${paragraphCount++}.</strong> ${isDefense ? 'Defendant denies all factual allegations contained in Plaintiff\'s Complaint except as explicitly admitted herein.' : 'Plaintiff incorporates by reference all relevant facts associated with this claim.'}</p>`;
    }

    // SECTION III: CAUSES OF ACTION / CLAIMS / COUNTERCLAIMS
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        III. ${isDefense ? 'COUNTERCLAIMS & CAUSES OF ACTION' : 'CAUSES OF ACTION / CLAIMS'}
      </div>
    `;

    if (claimsArr && claimsArr.length > 0) {
      claimsArr.forEach((claim, idx) => {
        const title = claim.title || `${isDefense ? 'COUNTERCLAIM' : 'CAUSE OF ACTION'} ${idx + 1}`;
        const paragraphs = claim.paragraphs || [];
        const formattedTitle = `COUNT ${getRoman(idx + 1)}: ${title.toUpperCase()}`;

        html += `
          <div style="font-weight: bold; text-align: center; margin-top: 16pt; margin-bottom: 8pt; text-transform: uppercase;">
            ${formattedTitle}
          </div>
          <p style="text-indent: 36pt; margin: 6pt 0;">
            <strong>${paragraphCount++}.</strong> ${activeRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} re-alleges and incorporates by reference all preceding paragraphs as if fully set forth herein.
          </p>
        `;

        if (paragraphs.length > 0) {
          paragraphs.forEach(pText => {
            html += `
              <p style="text-indent: 36pt; margin: 6pt 0;">
                <strong>${paragraphCount++}.</strong> ${pText}
              </p>
            `;
          });
        }
      });
    }

    // SECTION IV: DEMAND FOR JURY TRIAL
    if (isJuryDemand) {
      html += `
        <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
          IV. DEMAND FOR JURY TRIAL
        </div>
        <p style="text-indent: 36pt; margin: 6pt 0;">
          ${activeRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} hereby demands a trial by jury on all issues and causes of action so triable as a matter of right pursuant to Georgia law.
        </p>
      `;
    }

    // SECTION V: PRAYER FOR RELIEF
    html += `
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; text-transform: uppercase;">
        ${isJuryDemand ? "V." : "IV."} PRAYER FOR RELIEF
      </div>
      <p style="text-indent: 36pt; margin: 6pt 0;">
        WHEREFORE, ${activeRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} respectfully prays that this Court grant judgment in favor of ${activeRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} and against ${opposingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, and award the following relief:
      </p>
    `;

    let letterIdx = 0;
    if (prayerArr && prayerArr.length > 0) {
      let cleanedList = [];

      prayerArr.forEach(item => {
        let cleanItem = String(item).trim();
        let upperItem = cleanItem.toUpperCase();
        if (upperItem.startsWith("WHEREFORE")) {
          let commaIdx = cleanItem.indexOf(",");
          if (commaIdx !== -1) {
            cleanItem = cleanItem.substring(commaIdx + 1).trim();
          }
        }

        let subItems = cleanItem.split(";");
        subItems.forEach(sub => {
          let trimmed = sub.trim();
          if (trimmed.startsWith("(") && trimmed.indexOf(")") !== -1) {
            trimmed = trimmed.substring(trimmed.indexOf(")") + 1).trim();
          }
          if (trimmed.toLowerCase().startsWith("and ")) {
            trimmed = trimmed.substring(4).trim();
          }
          while (
            trimmed.endsWith(";") || 
            trimmed.endsWith(".") || 
            trimmed.toLowerCase().endsWith(" and")
          ) {
            if (trimmed.toLowerCase().endsWith(" and")) {
              trimmed = trimmed.substring(0, trimmed.length - 3).trim();
            } else {
              trimmed = trimmed.substring(0, trimmed.length - 1).trim();
            }
          }
          if (trimmed) cleanedList.push(trimmed);
        });
      });

      cleanedList.forEach((text, index) => {
        let formattedSub = text;
        const isLast = index === cleanedList.length - 1;
        const isPenultimate = index === cleanedList.length - 2;

        if (isLast) formattedSub += ".";
        else if (isPenultimate) formattedSub += "; and";
        else formattedSub += ";";

        html += `<p style="text-indent: 36pt; margin: 4pt 0; padding-left: 18pt;"><strong>(${String.fromCharCode(97 + letterIdx++)})</strong> ${formattedSub}</p>`;
      });
    }

    // Signature Block
    html += `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        <strong>${activeParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se<br>
        [Street Address]<br>
        [City, State, Zip Code]<br>
        Telephone: [Phone Number]<br>
        Email: [Email Address]
      </div>
      <div style="clear: both;"></div>

      <!-- Verification Section -->
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
          ${court.includes("COURT") ? court : court + " COURT"} OF ${cleanCounty} COUNTY<br>
          STATE OF GEORGIA
        </div>

        <div style="display: flex; justify-content: space-between; margin-top: 18pt; margin-bottom: 18pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
          <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
            <strong>${plaintiff.toUpperCase()}</strong>,<br>
            &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
            v.<br><br>
            <strong>${defendant.toUpperCase()}</strong>,<br>
            &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
          </div>
          <div style="width: 45%; padding-left: 15px;">
            <strong>CIVIL ACTION FILE NO.:</strong><br>
            ${caseNo}<br>
          </div>
        </div>

        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin: 18pt 0;">
          VERIFICATION
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          Personally appeared before the undersigned officer authorized to administer oaths, <strong>${activeParty}</strong>, who, being first duly sworn, deposes and states under oath that he/she is the ${isDefense ? 'Defendant' : 'Plaintiff'} in the above-captioned civil action, and that the facts, allegations, and matters set forth in the foregoing ${isDefense ? 'Answer and Counterclaim' : 'Complaint'} are true and correct to the best of his/her personal knowledge, information, and belief.
        </p>

        <div style="margin-top: 36pt; float: right; width: 300px; text-align: left; line-height: 1.4;">
          ____________________________________<br>
          <strong>${activeParty}</strong>, Affiant / ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se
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
    `;

    paperContainer.innerHTML = html;
  }

  const proceduralJurisdiction = [];
  if (Array.isArray(caseData.jurisdiction) && caseData.jurisdiction.length > 0) {
    caseData.jurisdiction.forEach(j => proceduralJurisdiction.push(j));
  } else if (typeof caseData.jurisdiction === 'string' && caseData.jurisdiction.trim().length > 0) {
    proceduralJurisdiction.push(caseData.jurisdiction.trim());
  }

  const proceduralFacts = [];
  if (caseData.timeline && caseData.timeline.length > 0) {
    caseData.timeline.forEach(t => {
      const dateStr = t.date ? `On or about ${t.date}, ` : "";
      const eventStr = typeof t === 'object' ? (t.event || t.description) : t;
      proceduralFacts.push(`${dateStr}${eventStr}`);
    });
  } else if (caseData.facts && caseData.facts.length > 0) {
    caseData.facts.forEach(f => proceduralFacts.push(f));
  }

  const proceduralClaims = parseAndSanitizeClaims(caseData.claims, caseData.claimSummary);

  if (proceduralClaims.length === 0) {
    proceduralClaims.push({
      title: isDefense ? "WRONGFUL LITIGATION & PROPERTY INTERFERENCE" : "UNLAWFUL CONVERSION & PROPERTY DAMAGE",
      paragraphs: [isDefense ? "Plaintiff initiated this action without legal basis, causing direct injury and unnecessary litigation expense to Defendant." : "Defendant intentionally destroyed Plaintiff's property and crops."]
    });
  }

  const proceduralPrayer = [];
  if (Array.isArray(caseData.relief) && caseData.relief.length > 0) {
    caseData.relief.forEach(r => proceduralPrayer.push(r));
  } else if (typeof caseData.relief === 'string') {
    proceduralPrayer.push(caseData.relief);
  } else {
    if (isDefense) {
      proceduralPrayer.push("That Plaintiff's Complaint be dismissed with prejudice;");
      proceduralPrayer.push("That judgment be entered in favor of Defendant on all counts;");
      proceduralPrayer.push("Award of reasonable attorney fees and expenses of litigation pursuant to O.C.G.A. § 9-15-14;");
      proceduralPrayer.push("Such other and further relief as this Court deems just and proper.");
    } else {
      proceduralPrayer.push("Compensatory damages for direct economic loss according to proof;");
      proceduralPrayer.push("Punitive damages for willful misconduct pursuant to O.C.G.A. § 51-12-5.1;");
      proceduralPrayer.push("Pre-judgment and post-judgment interest as allowed by law;");
      proceduralPrayer.push("Court filing costs and necessary expenses of litigation pursuant to O.C.G.A. § 13-6-11.");
    }
  }

  renderPleadingHTML(proceduralFacts, proceduralClaims, proceduralPrayer, proceduralJurisdiction);
}

async function generateRequestForAdmissions() {
  const modalContainer = document.getElementById("pleadingModal");
  if (modalContainer) modalContainer.style.display = "block";

  const rawCourt = caseData.caseInfo?.courtType || "SUPERIOR COURT";
  const caseNo = caseData.caseInfo?.caseNumber || "CASE NO. ____________";
  const plaintiff = caseData.caseInfo?.plaintiff || "JOHN BUCK";
  const defendant = caseData.caseInfo?.defendant || "JANE DOE";

  // Determine Party Role (Defaults to PLAINTIFF if omitted)
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const propoundingParty = isDefense ? defendant : plaintiff;
  const respondingParty = isDefense ? plaintiff : defendant;
  const propoundingRole = isDefense ? "DEFENDANT" : "PLAINTIFF";
  const respondingRole = isDefense ? "PLAINTIFF" : "DEFENDANT";

  const docTitle = `${propoundingRole}'S FIRST SET OF REQUESTS FOR ADMISSION TO ${respondingRole}`;

  const rawCounty = caseData.caseInfo?.county || "UNION";
  let cleanCounty = rawCounty.toUpperCase().trim();
  if (cleanCounty.endsWith("COUNTY")) {
    cleanCounty = cleanCounty.substring(0, cleanCounty.lastIndexOf("COUNTY")).trim();
  }

  let court = rawCourt.toUpperCase().trim();

  const paperContainer = document.getElementById("pleadingPaper");
  if (!paperContainer) {
    console.error("Element #pleadingPaper not found.");
    return;
  }

  paperContainer.setAttribute("contenteditable", "true");
  paperContainer.style.outline = "none";
  injectPleadingToolbar(paperContainer);

  // Build admission requests from timeline or facts
  const admissionRequests = [];

  if (caseData.timeline && caseData.timeline.length > 0) {
    caseData.timeline.forEach(t => {
      const dateStr = t.date ? `on or about ${t.date}, ` : "";
      const eventStr = typeof t === 'object' ? (t.event || t.description) : t;
      admissionRequests.push(`Admit that ${dateStr}${eventStr}`);
    });
  } else if (caseData.facts && caseData.facts.length > 0) {
    caseData.facts.forEach(f => admissionRequests.push(`Admit that ${f}`));
  }

  // Broad, legally sound civil litigation fallbacks when no case timeline/facts are present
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
      
      <!-- Court Header -->
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        ${court.includes("COURT") ? court : court + " COURT"} OF ${cleanCounty} COUNTY<br>
        STATE OF GEORGIA
      </div>

      <!-- Caption -->
      <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
        <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
          <strong>${plaintiff.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
          v.<br><br>
          <strong>${defendant.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
        </div>
        <div style="width: 45%; padding-left: 15px;">
          <strong>CIVIL ACTION FILE NO.:</strong><br>
          ${caseNo}<br><br>
          <strong>REQUESTS FOR ADMISSION</strong>
        </div>
      </div>

      <!-- Title -->
      <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
        ${docTitle}
      </div>

      <!-- Statutory Preamble & Warning -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW, ${propoundingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, Pro Se, pursuant to O.C.G.A. § 9-11-36, and propounds this First Set of Requests for Admission to ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} <strong>${respondingParty.toUpperCase()}</strong>.
      </p>

      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        You are required to answer each request separately and fully in writing under oath within thirty (30) days after service hereof. Pursuant to O.C.G.A. § 9-11-36(a)(2), each matter of which an admission is requested shall be deemed admitted unless, within thirty (30) days after service, the party to whom the request is directed serves a written answer or objection addressed to the matter.
      </p>

      <!-- REQUESTS SECTION -->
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

  // Signature Block
  html += `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se<br>
        [Street Address]<br>
        [City, State, Zip Code]<br>
        Telephone: [Phone Number]<br>
        Email: [Email Address]
      </div>
      <div style="clear: both;"></div>

      <!-- CERTIFICATE OF SERVICE -->
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 18pt;">
          CERTIFICATE OF SERVICE
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          I hereby certify that I have this day served a true and correct copy of the foregoing <strong>${docTitle}</strong> upon ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} by depositing a copy in the United States Mail in a properly addressed envelope with adequate postage affixed thereto, or via electronic service as agreed, addressed to:
        </p>

        <div style="margin-left: 72pt; margin-top: 18pt; margin-bottom: 24pt; line-height: 1.4;">
          <strong>${respondingParty.toUpperCase()}</strong><br>
          [${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} or Counsel's Address]<br>
          [City, State, Zip Code]
        </div>

        <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
          This _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se
        </div>
        <div style="clear: both;"></div>
      </div>
    </div>
  `;

  paperContainer.innerHTML = html;
}

/**
 * Generates First Set of Interrogatories (Adapts for PLAINTIFF or DEFENDANT)
 */
async function generateInteroggatories() {
  const modalContainer = document.getElementById("pleadingModal");
  if (modalContainer) modalContainer.style.display = "block";

  const rawCourt = caseData.caseInfo?.courtType || "SUPERIOR COURT";
  const caseNo = caseData.caseInfo?.caseNumber || "CASE NO. ____________";
  const plaintiff = caseData.caseInfo?.plaintiff || "JOHN BUCK";
  const defendant = caseData.caseInfo?.defendant || "JANE DOE";
  
  // Determine Party Role (Default to PLAINTIFF if not specified)
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const propoundingParty = isDefense ? defendant : plaintiff;
  const respondingParty = isDefense ? plaintiff : defendant;
  const propoundingRole = isDefense ? "DEFENDANT" : "PLAINTIFF";
  const respondingRole = isDefense ? "PLAINTIFF" : "DEFENDANT";

  const docTitle = `${propoundingRole}'S FIRST SET OF INTERROGATORIES TO ${respondingRole}`;

  const rawCounty = caseData.caseInfo?.county || "UNION";
  let cleanCounty = rawCounty.toUpperCase().trim();
  if (cleanCounty.endsWith("COUNTY")) {
    cleanCounty = cleanCounty.substring(0, cleanCounty.lastIndexOf("COUNTY")).trim();
  }

  let court = rawCourt.toUpperCase().trim();

  const paperContainer = document.getElementById("pleadingPaper");
  if (!paperContainer) {
    console.error("Element #pleadingPaper not found.");
    return;
  }

  paperContainer.setAttribute("contenteditable", "true");
  paperContainer.style.outline = "none";
  injectPleadingToolbar(paperContainer);

  // Tailor questions based on role
  const interrogatories = [
    `Identify each person who assisted in answering these interrogatories, including their full name, address, telephone number, and relationship to ${isDefense ? 'Plaintiff' : 'Defendant'}.`,
    `Identify all persons known to ${isDefense ? 'Plaintiff' : 'Defendant'} who have personal knowledge of any facts, circumstances, or events alleged in the pleadings, specifying the substance of their knowledge.`,
    `Set forth in detail ${isDefense ? "Plaintiff's factual and legal basis for each cause of action or claim for damages asserted in the Complaint" : "Defendant's factual and legal basis for each defense or affirmative defense raised in Defendant's Answer"}.`,
    `Identify all written communications, electronic records, text messages, emails, or notes between Plaintiff and Defendant regarding the subject matter of this action.`
  ];

  // Dynamically generate claim-specific interrogatories
  if (caseData.claims && Array.isArray(caseData.claims) && caseData.claims.length > 0) {
    caseData.claims.forEach(c => {
      const claimTitle = typeof c === 'object' ? (c.title || c.claim) : c;
      if (claimTitle) {
        interrogatories.push(
          isDefense 
            ? `State all facts, evidence, calculations, and witness testimony upon which Plaintiff relies to support the claim for: ${claimTitle}.`
            : `State all facts, evidence, and witness testimony upon which Defendant relies to refute or contest Plaintiff's claim for: ${claimTitle}.`
        );
      }
    });
  } else {
    interrogatories.push(
      isDefense
        ? `State all facts, itemizations, calculations, and witness testimony upon which Plaintiff relies to calculate all alleged monetary damages.`
        : `State all facts, evidence, and witness testimony upon which Defendant relies to contest or deny liability for Plaintiff's alleged property loss and damages.`
    );
  }

  interrogatories.push(
    isDefense
      ? `Identify every document, receipt, estimate, or financial record that Plaintiff intends to introduce to substantiate the alleged monetary loss.`
      : `Itemize and detail all damages, offsets, or calculations Defendant contends should apply to reduce or bar Plaintiff's recovery in this matter.`
  );

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      
      <!-- Court Header -->
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        ${court.includes("COURT") ? court : court + " COURT"} OF ${cleanCounty} COUNTY<br>
        STATE OF GEORGIA
      </div>

      <!-- Caption -->
      <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
        <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
          <strong>${plaintiff.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
          v.<br><br>
          <strong>${defendant.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
        </div>
        <div style="width: 45%; padding-left: 15px;">
          <strong>CIVIL ACTION FILE NO.:</strong><br>
          ${caseNo}<br><br>
          <strong>INTERROGATORIES</strong>
        </div>
      </div>

      <!-- Document Title -->
      <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
        ${docTitle}
      </div>

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW, ${propoundingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, Pro Se, pursuant to O.C.G.A. § 9-11-33, and propounds the following First Set of Interrogatories to ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} <strong>${respondingParty.toUpperCase()}</strong>, to be answered separately, fully, and under oath within thirty (30) days of service hereof.
      </p>

      <!-- INTERROGATORIES SECTION -->
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        INTERROGATORIES
      </div>
  `;

  interrogatories.forEach((qText, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>INTERROGATORY NO. ${idx + 1}:</strong> ${qText}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        <strong>RESPONSE:</strong><br><br><br>
      </div>
    `;
  });

  // Signature & Certificate of Service
  html += `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se<br>
        [Street Address]<br>
        [City, State, Zip Code]<br>
        Telephone: [Phone Number]<br>
        Email: [Email Address]
      </div>
      <div style="clear: both;"></div>

      <!-- CERTIFICATE OF SERVICE -->
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 18pt;">
          CERTIFICATE OF SERVICE
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          I hereby certify that I have this day served a true and correct copy of the foregoing <strong>${docTitle}</strong> upon ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} by depositing a copy in the United States Mail in a properly addressed envelope with adequate postage affixed thereto, or via electronic service as agreed, addressed to:
        </p>

        <div style="margin-left: 72pt; margin-top: 18pt; margin-bottom: 24pt; line-height: 1.4;">
          <strong>${respondingParty.toUpperCase()}</strong><br>
          [${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} or Counsel's Address]<br>
          [City, State, Zip Code]
        </div>

        <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
          This _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se
        </div>
        <div style="clear: both;"></div>
      </div>
    </div>
  `;

  paperContainer.innerHTML = html;
}

/**
 * Generates First Request for Production of Documents (Adapts for PLAINTIFF or DEFENDANT)
 */
async function generateRequestForDocuments() {
  const modalContainer = document.getElementById("pleadingModal");
  if (modalContainer) modalContainer.style.display = "block";

  const rawCourt = caseData.caseInfo?.courtType || "SUPERIOR COURT";
  const caseNo = caseData.caseInfo?.caseNumber || "CASE NO. ____________";
  const plaintiff = caseData.caseInfo?.plaintiff || "JOHN BUCK";
  const defendant = caseData.caseInfo?.defendant || "JANE DOE";

  // Determine Party Role
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const propoundingParty = isDefense ? defendant : plaintiff;
  const respondingParty = isDefense ? plaintiff : defendant;
  const propoundingRole = isDefense ? "DEFENDANT" : "PLAINTIFF";
  const respondingRole = isDefense ? "PLAINTIFF" : "DEFENDANT";

  const docTitle = `${propoundingRole}'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS TO ${respondingRole}`;

  const rawCounty = caseData.caseInfo?.county || "UNION";
  let cleanCounty = rawCounty.toUpperCase().trim();
  if (cleanCounty.endsWith("COUNTY")) {
    cleanCounty = cleanCounty.substring(0, cleanCounty.lastIndexOf("COUNTY")).trim();
  }

  let court = rawCourt.toUpperCase().trim();

  const paperContainer = document.getElementById("pleadingPaper");
  if (!paperContainer) {
    console.error("Element #pleadingPaper not found.");
    return;
  }

  paperContainer.setAttribute("contenteditable", "true");
  paperContainer.style.outline = "none";
  injectPleadingToolbar(paperContainer);

  const documentRequests = [
    `All documents, correspondence, text messages, emails, or written notes between Plaintiff and Defendant relating to the allegations in the Complaint or Answer.`,
    `All photographs, video recordings, audio recordings, or visual media in ${respondingRole === 'DEFENDANT' ? "Defendant's" : "Plaintiff's"} possession depicting or capturing the property, scene, or events in dispute.`
  ];

  if (caseData.exhibits && Array.isArray(caseData.exhibits) && caseData.exhibits.length > 0) {
    documentRequests.push(`All underlying contracts, receipts, records, or original files corresponding to the Exhibits tagged or identified in the case file.`);
  }

  documentRequests.push(`All written statements, affidavits, or recorded reports from any witness or third party concerning the incidents giving rise to this lawsuit.`);
  
  if (isDefense) {
    documentRequests.push(`All invoices, repair estimates, purchase receipts, or valuation documents supporting Plaintiff's calculated claim for damages.`);
    documentRequests.push(`All records showing Plaintiff's ownership, title, or leasehold interest in the property alleged to be damaged or converted.`);
  } else {
    documentRequests.push(`All insurance policies, liability agreements, or indemnification contracts that may satisfy or cover all or part of any judgment entered in this action.`);
    documentRequests.push(`All internal logs, work orders, enforcement notices, or official citations issued or maintained regarding the property or subject matter of this civil dispute.`);
  }

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      
      <!-- Court Header -->
      <div style="text-align: center; font-weight: bold; text-transform: uppercase;">
        ${court.includes("COURT") ? court : court + " COURT"} OF ${cleanCounty} COUNTY<br>
        STATE OF GEORGIA
      </div>

      <!-- Caption -->
      <div style="display: flex; justify-content: space-between; margin-top: 24pt; margin-bottom: 24pt; border-bottom: 1px solid #000; padding-bottom: 12pt;">
        <div style="width: 50%; border-right: 1px solid #000; padding-right: 10px;">
          <strong>${plaintiff.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Plaintiff,<br><br>
          v.<br><br>
          <strong>${defendant.toUpperCase()}</strong>,<br>
          &nbsp;&nbsp;&nbsp;&nbsp;Defendant.
        </div>
        <div style="width: 45%; padding-left: 15px;">
          <strong>CIVIL ACTION FILE NO.:</strong><br>
          ${caseNo}<br><br>
          <strong>REQUEST FOR PRODUCTION OF DOCUMENTS</strong>
        </div>
      </div>

      <!-- Document Title -->
      <div style="text-align: center; margin: 18pt 0; font-weight: bold; text-transform: uppercase; text-decoration: underline;">
        ${docTitle}
      </div>

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW, ${propoundingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'}, Pro Se, pursuant to O.C.G.A. § 9-11-34, and requests that ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} <strong>${respondingParty.toUpperCase()}</strong> produce and permit inspection and copying of the documents and items set forth below within thirty (30) days of service hereof.
      </p>

      <!-- REQUESTS FOR PRODUCTION SECTION -->
      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        REQUESTS FOR PRODUCTION
      </div>
  `;

  documentRequests.forEach((reqText, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${reqText}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        <strong>RESPONSE:</strong><br><br><br>
      </div>
    `;
  });

  // Signature & Certificate of Service
  html += `
      <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
        Dated: ${new Date().toLocaleDateString()}<br><br>
        Respectfully submitted,<br><br><br>
        ____________________________________<br>
        <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se<br>
        [Street Address]<br>
        [City, State, Zip Code]<br>
        Telephone: [Phone Number]<br>
        Email: [Email Address]
      </div>
      <div style="clear: both;"></div>

      <!-- CERTIFICATE OF SERVICE -->
      <div style="page-break-before: always; margin-top: 36pt;">
        <div style="text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 18pt;">
          CERTIFICATE OF SERVICE
        </div>

        <p style="text-indent: 36pt; margin-bottom: 12pt;">
          I hereby certify that I have this day served a true and correct copy of the foregoing <strong>${docTitle}</strong> upon ${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} by depositing a copy in the United States Mail in a properly addressed envelope with adequate postage affixed thereto, or via electronic service as agreed, addressed to:
        </p>

        <div style="margin-left: 72pt; margin-top: 18pt; margin-bottom: 24pt; line-height: 1.4;">
          <strong>${respondingParty.toUpperCase()}</strong><br>
          [${respondingRole === 'DEFENDANT' ? 'Defendant' : 'Plaintiff'} or Counsel's Address]<br>
          [City, State, Zip Code]
        </div>

        <div style="margin-top: 36pt; float: right; width: 320px; text-align: left; line-height: 1.4;">
          This _____ day of __________________, 20____.<br><br><br>
          ____________________________________<br>
          <strong>${propoundingParty}</strong>, ${isDefense ? 'Defendant' : 'Plaintiff'} Pro Se
        </div>
        <div style="clear: both;"></div>
      </div>
    </div>
  `;

  paperContainer.innerHTML = html;
}