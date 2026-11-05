// Function Module: refreshActionItemsAfterRender
// The lists redraw themselves after an edit without going through renderAll (saving a timeline item, a count or
// a discovery response only calls that list's render function), so the Actions required section would keep
// showing an item that was just answered. Each list's render function is wrapped to redraw this section too.
window.refreshActionItemsAfterRender = function refreshActionItemsAfterRender() {
  ["renderTimeline", "renderCounts", "renderDiscoverySet"].forEach(name => {
    const original = window[name];
    if (typeof original !== "function" || original.refreshesActionItems) return;
    const wrapped = function (...args) {
      const result = original.apply(this, args);
      renderActionItems();
      return result;
    };
    wrapped.refreshesActionItems = true;
    window[name] = wrapped;
  });
}

refreshActionItemsAfterRender();
