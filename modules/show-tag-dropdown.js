// Function Module: showTagDropdown
window.showTagDropdown = function showTagDropdown(input, query) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (!dropdown || !caseData) return;

  let options = [];

  // 1. Add Exhibits + Individual Exhibit Pages
  (caseData.exhibits || []).forEach(ex => {
    options.push({ tag: `${ex.id}`, label: `${ex.id}`, info: `${(ex.pages || []).length} pages` });

    (ex.pages || []).forEach((pg, pIdx) => {
      const pageLabel = pg.pageLabel || `${ex.id}, Pg ${pIdx + 1}`;
      options.push({ tag: `${pageLabel}`, label: pageLabel, info: pg.sourceFile || '' });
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

  // Filter options based on typed query after '#'
  const filtered = options.filter(opt => opt.tag.toLowerCase().includes(query.toLowerCase()));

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
};