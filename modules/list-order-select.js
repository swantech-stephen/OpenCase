// Function Module: list-order-select
// The Sort menu above the chronology and each discovery list (ListOrder picks the order). The choice is kept
// in this browser for each list.

/** The order chosen for a list ("timeline", "interrogatories", "documentRequests"). */
window.listOrderOf = function listOrderOf(listKey) {
  return ListOrder.valid(listKey, listOrders[listKey]);
};

window.listOrderSelect = function listOrderSelect(listKey) {
  const current = listOrderOf(listKey);
  return `
    <label class="list-order">
      <span class="muted">Sort</span>
      <select class="field-input list-order-select" aria-label="Sort order" onchange="setListOrder('${listKey}', this.value)">
        ${ListOrder.modesFor(listKey).map(([value, text]) => `<option value="${value}" ${value === current ? "selected" : ""}>${esc(text)}</option>`).join("")}
      </select>
    </label>`;
};

window.setListOrder = function setListOrder(listKey, mode) {
  listOrders[listKey] = ListOrder.valid(listKey, mode);
  try { localStorage.setItem(LIST_ORDER_KEY, JSON.stringify(listOrders)); } catch {}
  editingState = null;
  if (listKey === "timeline") renderTimeline();
  else renderDiscoverySet(listKey);
};
