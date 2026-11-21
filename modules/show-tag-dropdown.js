// Function Module: showTagDropdown
window.showTagDropdown = function showTagDropdown(input, query) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (!dropdown || !caseData) return;

  let options = [];

  // 1. Add Exhibits + Individual Exhibit Pages
  (caseData.exhibits || []).forEach(ex => {
    const batesInfo = ex.batesStart ? ` [${ex.batesStart}${ex.batesStart !== ex.batesEnd ? `..${ex.batesEnd}` : ""}]` : "";
    options.push({ tag: `${ex.id}`, label: `${ex.id}${batesInfo}`, info: `${(ex.pages || []).length} pages` });

    (ex.pages || []).forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
      const pageBates = pg.batesNumber ? ` (${pg.batesNumber})` : "";
      options.push({ tag: `${pageLabel}`, label: `${pageLabel}${pageBates}`, info: pg.sourceFile || '' });
    });
  });

  // 2. Add Answer Document Pages
  if (caseData.answer) {
    const answerPages = caseData.answer.pages || [];
    options.push({ tag: "Answer", label: "Answer", info: `${answerPages.length} pages` });

    answerPages.forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `Answer, Pg ${pIdx + 1}`;
      options.push({ tag: `${pageLabel}`, label: pageLabel, info: pg.sourceFile || '' });
    });
  }

  // 3. Add Discovery Documents + Individual Discovery Pages
  (caseData.discoveryFiles || []).forEach((doc, docIdx) => {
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
  if (window.LawReferences) {
    window.LawReferences.listStatutes(caseData).forEach(s => {
      options.push({ tag: s.tag, rawTag: `§[${s.tag}]`, label: `§ ${s.tag}`, info: s.title });
    });
  }

  // 5. Add saved case law (inserts plain citation text built from the saved fields)
  if (window.PrecedentSearch) {
    (caseData.precedents || []).forEach(p => {
      const cite = PrecedentSearch.citationText(p);
      options.push({ tag: p.caseName, rawTag: cite, label: `Case: ${p.caseName}`, info: [(p.citations || [])[0], p.dateFiled && p.dateFiled.slice(0, 4)].filter(Boolean).join(", ") });
    });
  }

  // Filter options based on typed query after '#' or '§'
  const cleanQuery = query.replace(/^[#§]/, "").toLowerCase();
  const filtered = options.filter(opt =>
    opt.tag.toLowerCase().includes(cleanQuery) ||
    (opt.label && opt.label.toLowerCase().includes(cleanQuery)) ||
    (opt.info && opt.info.toLowerCase().includes(cleanQuery))
  );

  if (filtered.length === 0) {
    hideTagDropdown();
    return;
  }

  // Render items
  dropdown.innerHTML = filtered.map((opt, idx) => `
    <div class="tag-dropdown-item ${idx === 0 ? "active" : ""}" role="option" data-tag="${opt.rawTag ? esc(opt.rawTag) : `#[${esc(opt.tag)}]`}">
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
};