// Function Module: exportPrintableBinder
window.exportPrintableBinder = function exportPrintableBinder() {
  if (!caseHasContent()) {
    notify("Add case details, evidence or a chronology before exporting a binder.", "error");
    return;
  }

  flushActiveDraft();
  if (window.BatesNumbering) {
    window.BatesNumbering.updateCaseBates(caseData);
  }
  const info = caseData.caseInfo || {};
  const reliefText = Array.isArray(caseData.relief) ? caseData.relief.join("\n") : (caseData.relief || "");

  // 1. The binder opens with our pleading (the complaint, or our answer when we're the defendant).
  // Until one has been created, it opens with the caption instead.
  const jurisdiction = Jurisdictions.forInfo(info);
  const headingLines = Jurisdictions.headerLines(jurisdiction, {
    courtType: info.courtType,
    county: (info.county || "").replace(/\s+county$/i, "") || `[${jurisdiction.locationLabel}]`,
    district: info.courtDistrict
  });
  const courtHeadingHtml = `<h2 style="margin: 0; font-size: 14pt; text-transform: uppercase;">${esc(headingLines[0])}</h2>`
    + headingLines.slice(1).map((line, i, rest) => `<p style="margin: 2px 0 ${i === rest.length - 1 ? 16 : 2}px; font-weight: bold; font-size: 11pt;">${esc(line)}</p>`).join("");
  const pleadingDraft = latestPleadingDraft();
  const captionHeaderHtml = pleadingDraft ? `
    <div class="binder-section page-break binder-pleading">
      ${sanitizeHTML(pleadingDraft.html)}
    </div>
  ` : `
    <div class="header" style="text-align: center; margin-bottom: 24px;">
      ${courtHeadingHtml}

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

  CaseDocs.exhibits(caseData).forEach((ex, exIdx) => {
    const pageCount = (ex.pages || []).length;
    const trial = TrialExhibits.labelOf(caseData, ex); // "P-3" once picked for trial (#129)
    const batesDisplay = ex.batesStart ? `${esc(ex.batesStart)}${ex.batesStart !== ex.batesEnd ? ` – ${esc(ex.batesEnd)}` : ""}` : "—";
    tocRows += `
      <tr>
        <td><strong>${esc(ex.id)}</strong>${trial ? `<br><span style="font-size: 9pt;">Trial ${esc(trial)}</span>` : ""}</td>
        <td>${esc(ex.userDescription || 'No description provided.')}</td>
        <td style="text-align: center;">${pageCount} Page${pageCount !== 1 ? 's' : ''}</td>
        <td style="text-align: right; font-family: monospace; font-size: 9.5pt;">${batesDisplay}</td>
      </tr>
    `;

    const metadataByPage = binderMetadataByPage(ex);
    exhibitsHtml += `
      <div class="binder-section page-break">
        <div class="exhibit-header">
          <h2>${esc(ex.id)}${trial ? ` <span class="badge">Trial Exhibit ${esc(trial)}</span>` : ""}</h2>
          <span class="badge">${pageCount} Page${pageCount !== 1 ? 's' : ''}</span>
        </div>
        <div class="pages-list">
          ${(ex.pages || []).map((page, pIdx) => {
            const pageLabel = page.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
            const imgId = `img_${exIdx}_${pIdx}`;
            const pageText = page.textExtract || page.rawText || "";
            const annotated = binderPageAnnotations(page);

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
                    ? `<div class="img-wrapper">${annotated.wrap(`<img id="${imgId}" class="printable-img" src="${esc(page.imageBase64)}" alt="${esc(pageLabel)}" />`)}</div>${annotated.notes}`
                    : (pageText ? `<div class="text-page">${esc(pageText)}</div>` : '')}
                  ${page.media && page.imageBase64 && pageText.trim()
                    ? `<div class="page-title" style="margin-top: 8px;">Transcript / notes</div><div class="text-page">${esc(pageText)}</div>`
                    : ''}
                </div>
                <div class="flip-page-number">${trial ? `<strong>${esc(trial)}</strong> &nbsp;•&nbsp; ` : ""}${esc(ex.id)} • Page ${pIdx + 1}${page.batesNumber ? ` &nbsp;•&nbsp; <strong>${esc(page.batesNumber)}</strong>` : ""}</div>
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

        ${binderAnnotationCss()}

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
        <button onclick="setAllInvert(false)">Reset images</button>${binderAnnotationControls(caseData)}
      </div>

      ${captionHeaderHtml}

      <div class="binder-section page-break">
        <h3>Exhibit Index</h3>
        <table>
          <thead>
            <tr>
              <th style="width: 18%;">Exhibit #</th>
              <th>Description</th>
              <th style="width: 12%; text-align: center;">Pages</th>
              <th style="width: 20%; text-align: right;">Bates Range</th>
            </tr>
          </thead>
          <tbody>
            ${tocRows || '<tr><td colspan="4">No exhibits.</td></tr>'}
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

      ${Damages.kept(caseData).length ? `<div class="binder-section page-break"><h3>Damages schedule</h3>${Damages.scheduleHtml(caseData)}</div>` : ""}

      ${["jury-instructions", "verdict-form"].map(type => (caseData.drafts || []).find(d => d.type === type)).filter(Boolean)
        .map(d => `<div class="binder-section page-break"><h3>${esc(d.title)}</h3>${d.html}</div>`).join("")}

      ${timelineHtml}

      ${exhibitsHtml}

      <script>
        document.querySelectorAll('.invert-checkbox').forEach(chk => {
          chk.addEventListener('change', () => {
            document.getElementById(chk.dataset.img)?.classList.toggle('inverted', chk.checked);
          });
        });

        ${binderAnnotationScript()}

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
