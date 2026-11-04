// Function Module: exhibitMetadataPanel
window.exhibitMetadataPanel = function exhibitMetadataPanel(exhibit) {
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
