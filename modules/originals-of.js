// Function Module: originalsOf
window.originalsOf = function originalsOf(item) {
  const found = new Map();
  (item?.pages || []).forEach(page => {
    if (page?.original?.id && !found.has(page.original.id)) found.set(page.original.id, page.original);
  });
  return [...found.values()];
}
