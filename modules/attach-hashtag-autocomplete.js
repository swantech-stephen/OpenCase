// Function Module: attachHashtagAutocomplete
window.attachHashtagAutocomplete = function attachHashtagAutocomplete(inputEl) {
  inputEl.addEventListener('input', handleTimelineInput);
  inputEl.addEventListener('keydown', handleTimelineKeydown);
  inputEl.addEventListener('blur', () => {
    // Delay hiding so clicks on the dropdown register
    setTimeout(() => hideTagDropdown(), 200);
  });
}
