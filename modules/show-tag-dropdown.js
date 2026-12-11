// Function Module: showTagDropdown
window.showTagDropdown = function showTagDropdown(input, query) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (!dropdown || !caseData) return;

  let options = [];

  // 1. Add Exhibits + Individual Exhibit Pages
  (CaseDocs.exhibits(caseData) || []).forEach(ex => {
    const batesInfo = ex.batesStart ? ` [${ex.batesStart}${ex.batesStart !== ex.batesEnd ? `..${ex.batesEnd}` : ""}]` : "";
    options.push({ tag: `${ex.id}`, label: `${ex.id}${batesInfo}`, info: `${(ex.pages || []).length} pages` });

    (ex.pages || []).forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
      const pageBates = pg.batesNumber ? ` (${pg.batesNumber})` : "";
      options.push({ tag: `${pageLabel}`, label: `${pageLabel}${pageBates}`, info: pg.sourceFile || '' });
    });
  });

  // 2. Add Answer Document Pages
  if (CaseDocs.answer(caseData)) {
    const answerPages = CaseDocs.answer(caseData).pages || [];
    options.push({ tag: "Answer", label: "Answer", info: `${answerPages.length} pages` });

    answerPages.forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `Answer, Pg ${pIdx + 1}`;
      options.push({ tag: `${pageLabel}`, label: pageLabel, info: pg.sourceFile || '' });
    });
  }

  // 2b. The complaint and its pages
  const complaintDoc = CaseDocs.complaint(caseData);
  if (complaintDoc) {
    const cPages = complaintDoc.pages || [];
    options.push({ tag: "Complaint", label: "Complaint", info: `${cPages.length} pages` });
    cPages.forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `Complaint, Pg ${pIdx + 1}`;
      options.push({ tag: pageLabel, label: pageLabel, info: pg.sourceFile || '' });
    });
  }

  // 3. Add Discovery Documents + Individual Discovery Pages
  (CaseDocs.discovery(caseData) || []).forEach((doc, docIdx) => {
    const docLabel = doc.id && !doc.id.startsWith("Exhibit") ? doc.id : `Discovery ${docIdx + 1}`;
    const pages = doc.pages || [];

    options.push({ tag: `${docLabel}`, label: `${docLabel}`, info: `${pages.length} pages` });

    pages.forEach((pg, pIdx) => {
      const rawLabel = pg.pageLabel || `${docLabel}, Pg ${pIdx + 1}`;
      const pageLabel = rawLabel.replace(/^Exhibit\s+\d+,\s*/i, `${docLabel}, `);
      options.push({ tag: `${pageLabel}`, label: pageLabel, info: pg.sourceFile || '' });
    });
  });

  // 4. Add Local Statutes and Procedural Rules
  // Law options are ranked and capped by LawReferences.searchStatutes, grouped by type, and carry a source link
  const cleanQuery = query.replace(/^[#§]/, "").toLowerCase();
  if (window.LawReferences) {
    const lawLimit = cleanQuery ? 40 : 10;
    window.LawReferences.groupStatutes(window.LawReferences.searchStatutes(cleanQuery, caseData, { limit: lawLimit })).forEach(group => {
      group.items.forEach(s => {
        options.push({ tag: s.tag, rawTag: `§[${s.tag}]`, label: `§ ${s.tag}`, info: s.title, ranked: true, group: group.label, source: s.source });
      });
    });
  }

  // 5. Add saved case law (inserts plain citation text built from the saved fields)
  if (window.PrecedentSearch) {
    (caseData.precedents || []).forEach(p => {
      const cite = PrecedentSearch.citationText(p);
      options.push({ tag: p.caseName, rawTag: cite, label: `Case: ${p.caseName}`, group: "Saved case law", info: [(p.citations || [])[0], p.dateFiled && p.dateFiled.slice(0, 4)].filter(Boolean).join(", ") });
    });
  }

  // Filter the other options based on typed query after '#' or '§' (law options are already filtered)
  const filtered = options.filter(opt => opt.ranked ||
    opt.tag.toLowerCase().includes(cleanQuery) ||
    (opt.label && opt.label.toLowerCase().includes(cleanQuery)) ||
    (opt.info && opt.info.toLowerCase().includes(cleanQuery))
  );

  if (filtered.length === 0) {
    hideTagDropdown();
    return;
  }

  // Render items; a group heading (not selectable) precedes each run of grouped options
  let lastGroup = null;
  let itemIdx = 0;
  dropdown.innerHTML = filtered.map(opt => {
    let heading = "";
    if (opt.group && opt.group !== lastGroup) heading = `<div class="tag-dropdown-group" role="presentation">${esc(opt.group)}</div>`;
    lastGroup = opt.group || null;
    const sourceLink = /^https?:\/\//i.test(opt.source || "")
      ? `<a class="tag-source" href="${esc(opt.source)}" target="_blank" rel="noopener noreferrer" tabindex="-1">source</a>`
      : "";
    return `${heading}
    <div class="tag-dropdown-item ${itemIdx++ === 0 ? "active" : ""}" role="option" data-tag="${opt.rawTag ? esc(opt.rawTag) : `#[${esc(opt.tag)}]`}">
      <span>${esc(opt.label)}</span>
      <small>${esc(opt.info)} ${sourceLink}</small>
    </div>`;
  }).join('');

  // Attach click listeners to options (clicking the source link opens it instead of inserting)
  dropdown.querySelectorAll('.tag-dropdown-item').forEach(item => {
    item.addEventListener('mousedown', (evt) => {
      if (evt.target.closest && evt.target.closest('a.tag-source')) return;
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
};