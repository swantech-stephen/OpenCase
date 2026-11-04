// Function Module: showTagDropdown
window.showTagDropdown = function showTagDropdown(input, query) {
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
