// Function Module: handleTimelineInput
window.handleTimelineInput = function handleTimelineInput(e) {
  const input = e.target;
  const cursor = input.selectionStart;
  const textBeforeCursor = input.value.substring(0, cursor);
  
  // Look for '#' or '§' symbol right before current cursor position
  const lastHashIdx = textBeforeCursor.lastIndexOf('#');
  const lastSectionIdx = textBeforeCursor.lastIndexOf('§');
  const triggerIdx = Math.max(lastHashIdx, lastSectionIdx);

  if (triggerIdx !== -1) {
    const query = textBeforeCursor.substring(triggerIdx + 1);
    // Ensure no excessive space between symbol and current query
    if (!query.includes('\n') && query.length < 25) {
      currentInputTarget = input;
      hashtagStartIndex = triggerIdx;
      showTagDropdown(input, query.toLowerCase());
      return;
    }
  }
  
  hideTagDropdown();
}
