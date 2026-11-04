// Function Module: insertTag
window.insertTag = function insertTag(tagText) {
  if (!currentInputTarget || hashtagStartIndex === -1) return;

  const val = currentInputTarget.value;
  const cursor = currentInputTarget.selectionStart;

  // Replace text from '#' up to cursor with full tag format e.g. #[Exhibit 1, Pg 2]
  const before = val.substring(0, hashtagStartIndex);
  const after = val.substring(cursor);

  currentInputTarget.value = `${before}${tagText} ${after}`;
  currentInputTarget.focus();

  // Fire change event so case state updates saved values
  currentInputTarget.dispatchEvent(new Event('input'));
  hideTagDropdown();
}
