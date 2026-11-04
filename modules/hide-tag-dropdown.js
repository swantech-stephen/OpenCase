// Function Module: hideTagDropdown
window.hideTagDropdown = function hideTagDropdown() {
  const dropdown = document.getElementById('exhibitTagDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}
