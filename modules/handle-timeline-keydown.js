// Function Module: handleTimelineKeydown
window.handleTimelineKeydown = function handleTimelineKeydown(e) {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (dropdown && !dropdown.classList.contains('hidden')) {
    const items = [...dropdown.querySelectorAll('.tag-dropdown-item')];
    const current = items.findIndex(item => item.classList.contains('active'));

    if (e.key === 'Escape') {
      hideTagDropdown();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
      e.preventDefault();
      const next = (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((item, idx) => item.classList.toggle('active', idx === next));
      items[next].scrollIntoView({ block: 'nearest' });
    } else if ((e.key === 'Enter' || e.key === 'Tab') && current !== -1) {
      e.preventDefault();
      insertTag(items[current].getAttribute('data-tag'));
    }
    return;
  }

  // Enter in the new-event description adds the event
  if (e.key === 'Enter' && e.target.id === 'new-tl-event') {
    e.preventDefault();
    addTimelineItem();
  }
}
