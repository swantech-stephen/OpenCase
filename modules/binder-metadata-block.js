// Function Module: binderMetadataBlock
window.binderMetadataBlock = function binderMetadataBlock(records) {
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
