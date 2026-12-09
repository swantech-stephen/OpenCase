// Function Module: exportEvidenceZip
// More → "Produce evidence (zip)": pick the evidence to produce (all of it, a tag, or by hand) and download a zip
// with each exhibit's original files, named by Bates range, and/or a Bates-stamped PDF of its pages, plus an index
// (production-export.js names the files, builds the PDFs and the index; originals come from the server).
window.exportEvidenceZip = async function exportEvidenceZip() {
  const all = ProductionExport.plan(caseData);
  if (!all.length) {
    notify("There is no evidence to produce yet. Upload documents as evidence first.", "info");
    return;
  }
  if (typeof fflate === "undefined") {
    notify("The zip library didn't load. Check your connection and reload the page.", "error");
    return;
  }

  const without = all.filter(e => !e.originals.length).length;
  const missing = without ? `${without} of ${all.length}` : "";
  const tags = CaseDocs.tagSummary(caseData).filter(t => !t.standard && all.some(e => CaseDocs.hasTag(e.ex, t.name)));
  const form = document.createElement("div");
  form.className = "production-form";
  form.innerHTML = `
    <label class="field-label" for="productionTag">Produce</label>
    <select id="productionTag" class="field-input">
      <option value="">All evidence (${all.length})</option>
      ${tags.map(t => `<option value="${esc(t.name)}">Evidence tagged “${esc(t.label)}” (${all.filter(e => CaseDocs.hasTag(e.ex, t.name)).length})</option>`).join("")}
    </select>
    <fieldset class="production-list" aria-label="Exhibits to produce">
      ${all.map((e, i) => `
        <label class="production-row">
          <input type="checkbox" data-index="${i}" checked>
          <span class="production-label">${esc(e.label)}</span>
          <span class="production-file">${esc(ProductionExport.sourceOf(e.ex))}</span>
          ${e.originals.length ? "" : `<span class="production-no-original" title="No stored original: produced as a PDF of its pages">PDF only</span>`}
          <span class="production-bates">${esc(e.batesStart)}${e.batesEnd && e.batesEnd !== e.batesStart ? ` – ${esc(e.batesEnd)}` : ""}</span>
        </label>`).join("")}
    </fieldset>
    <fieldset class="production-format">
      <legend class="field-label">Files</legend>
      <label class="production-row"><input type="radio" name="productionFormat" value="originals" checked> Original files, named by Bates range</label>
      <label class="production-row"><input type="radio" name="productionFormat" value="pdf"> Bates-stamped PDFs of the pages</label>
      <label class="production-row"><input type="radio" name="productionFormat" value="both"> Both</label>
    </fieldset>
    <small class="field-hint">Originals are the files as uploaded, unchanged. An exhibit without a stored original (marked "PDF only": uploaded before originals were kept${missing ? `, ${missing} here` : ""}) gets a Bates-stamped PDF of its pages instead. Bates numbers follow the case's settings (Bates button in the document list). An index of the production is included.</small>
  `;
  const boxes = [...form.querySelectorAll("input[data-index]")];
  form.querySelector("#productionTag").addEventListener("change", ev => {
    const tag = ev.target.value;
    boxes.forEach(box => { box.checked = !tag || CaseDocs.hasTag(all[box.dataset.index].ex, tag); });
  });

  const choice = await openDialog({
    title: "Produce evidence",
    content: form,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Download zip", value: "export", variant: "primary" }]
  });
  if (choice !== "export") return;
  const chosen = boxes.filter(b => b.checked).map(b => all[b.dataset.index]);
  if (!chosen.length) { notify("No exhibits were selected.", "info"); return; }
  const format = form.querySelector('input[name="productionFormat"]:checked').value;

  notify(`Gathering ${chosen.length} exhibit${chosen.length === 1 ? "" : "s"}…`, "info");
  const files = {};
  let textPages = 0;
  let pageCount = 0;
  const fellBack = [];
  for (const entry of chosen) {
    entry.produced = [];
    if (format !== "pdf" && entry.originals.length) {
      let ok = true;
      for (let i = 0; i < entry.originals.length; i++) {
        const original = entry.originals[i];
        const bytes = await productionOriginal(original);
        if (!bytes) { ok = false; break; }
        const name = ProductionExport.originalNameFor(entry, original, i);
        files[name] = [bytes, { level: /\.(pdf|jpe?g|png|gif|heic|webp|zip|docx|xlsx|pptx|mp[34]|m4a|mov|wav)$/i.test(name) ? 0 : 6 }];
        entry.produced.push({ file: name, as: "original" });
      }
      if (ok && format === "originals") continue;
      if (!ok) {
        entry.produced.forEach(p => delete files[p.file]);
        entry.produced = [];
        fellBack.push(entry.label);
      }
    } else if (format !== "pdf") {
      fellBack.push(entry.label);
    }
    const pages = [];
    for (let p = 0; p < entry.pages.length; p++) {
      const page = entry.pages[p] || {};
      const image = await productionImage(page.imageBase64);
      const text = page.rawText || page.textExtract || page.extractedText || (p === 0 ? entry.ex.rawText : "") || "";
      if (!image) textPages++;
      pageCount++;
      pages.push({ ...(image || { text }), stamp: entry.pageBates[p] });
    }
    // Next to an original PDF of the same name, the stamped copy says what it is
    const pdfName = entry.produced.length ? entry.fileName.replace(/\.pdf$/i, " (Bates-stamped).pdf") : entry.fileName;
    files[pdfName] = [ProductionExport.buildPdf(pages), { level: 0 }];
    entry.produced.push({ file: pdfName, as: "PDF" });
  }
  const info = caseData.caseInfo || {};
  files["Production index.csv"] = fflate.strToU8(ProductionExport.indexCsv(chosen));

  const zip = fflate.zipSync(files, { level: 6 });
  const caseNumber = String(info.caseNumber || "").replace(/[^\w.-]+/g, "_");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = `production-${caseNumber ? `${caseNumber}-` : ""}${new Date().toISOString().slice(0, 10)}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  const first = chosen[0].batesStart;
  const last = chosen[chosen.length - 1].batesEnd;
  const notes = [];
  if (fellBack.length) notes.push(`No stored original for ${fellBack.join(", ")}, so ${fellBack.length === 1 ? "it was" : "they were"} produced as Bates-stamped PDF${fellBack.length === 1 ? "" : "s"} of the pages.`);
  if (textPages && pageCount) notes.push(`${textPages} PDF page${textPages === 1 ? " has" : "s have"} no image and ${textPages === 1 ? "was" : "were"} set as text.`);
  notify(`Downloaded ${chosen.length} exhibit${chosen.length === 1 ? "" : "s"}${first ? `, ${first} to ${last}` : ""}. ${notes.join(" ")}`.trim(), fellBack.length ? "error" : "info");
  logAI("Evidence Produced", `${chosen.map(e => `${e.label} (${e.produced.map(p => p.as).join(" + ")})`).join(", ")}`);
};

// The bytes of a stored original, or null when the server doesn't have it (or this is the demo)
window.productionOriginal = async function productionOriginal(original) {
  if (IS_DEMO || !original || !original.id) return null;
  try {
    const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(original.id)}`, { credentials: "same-origin" });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
};

// A page image as { jpeg, width, height, components } for the PDF, or null when the page has none. A JPEG the PDF
// can show as it is is used as it is; anything else (PNG, CMYK, a photo turned by its EXIF data) is redrawn as JPEG.
window.productionImage = async function productionImage(dataUrl) {
  const match = /^data:image\/([a-z+.-]+);base64,(.*)$/is.exec(String(dataUrl || ""));
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
    const size = /jpe?g/i.test(match[1]) ? ProductionExport.jpegSize(bytes) : null;
    const hasExif = size && bytes.length > 12 && String.fromCharCode(...bytes.subarray(6, 10)) === "Exif";
    if (size && (size.components === 3 || size.components === 1) && !hasExif) return { jpeg: bytes, ...size };

    const bitmap = await createImageBitmap(new Blob([bytes], { type: `image/${match[1]}` }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    const out = new Uint8Array(await jpeg.arrayBuffer());
    return { jpeg: out, ...ProductionExport.jpegSize(out) };
  } catch {
    return null;
  }
};
