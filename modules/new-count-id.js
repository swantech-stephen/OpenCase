// Function Module: newCountId
window.newCountId = function newCountId() {
  return `cnt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
