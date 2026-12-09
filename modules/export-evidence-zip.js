// Function Module: exportEvidenceZip
// More → "Produce evidence (zip)": pick the evidence to produce (all of it, a tag, or by hand) and download a zip
// with one Bates-stamped PDF per exhibit and an index (production-export.js builds the PDFs and the index).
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
          <span class="production-bates">${esc(e.batesStart)}${e.batesEnd && e.batesEnd !== e.batesStart ? ` – ${esc(e.batesEnd)}` : ""}</span>
        </label>`).join("")}
    </fieldset>
    <label class="production-row production-stamp"><input type="checkbox" id="productionStamp" checked> Stamp each page with its Bates number</label>
    <small class="field-hint">Each exhibit becomes a PDF rebuilt from its page images and text, named by its Bates range, with an index of the production. Bates numbers follow the case's settings (Bates button in the document list).</small>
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
  const stamp = form.querySelector("#productionStamp").checked;

  notify(`Building ${chosen.length} PDF${chosen.length === 1 ? "" : "s"}…`, "info");
  const files = {};
  let imagePages = 0;
  let textPages = 0;
  for (const entry of chosen) {
    const pages = [];
    for (let p = 0; p < entry.pages.length; p++) {
      const page = entry.pages[p] || {};
      const image = await productionImage(page.imageBase64);
      const text = page.rawText || page.textExtract || page.extractedText || (p === 0 ? entry.ex.rawText : "") || "";
      if (image) imagePages++; else textPages++;
      pages.push({ ...(image || { text }), stamp: stamp ? entry.pageBates[p] : "" });
    }
    files[entry.fileName] = [ProductionExport.buildPdf(pages), { level: 0 }];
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
  notify(`Downloaded ${chosen.length} exhibit${chosen.length === 1 ? "" : "s"}${stamp && first ? `, ${first} to ${last}` : ""}.${textPages ? ` ${textPages} page${textPages === 1 ? " has" : "s have"} no image and ${textPages === 1 ? "was" : "were"} set as text.` : ""}`, "info");
  logAI("Evidence Produced", `${chosen.map(e => e.label).join(", ")} (${imagePages + textPages} pages)`);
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
