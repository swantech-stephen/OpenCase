// Function Module: handleTimelineInput
window.handleTimelineInput = function handleTimelineInput(e) {
  const input = e.target;
  const cursor = input.selectionStart;
  const textBeforeCursor = input.value.substring(0, cursor);
  
  // Look for '#' symbol right before or surrounding current cursor position
  const lastHashIdx = textBeforeCursor.lastIndexOf('#');

  if (lastHashIdx !== -1) {
    const query = textBeforeCursor.substring(lastHashIdx + 1);
    // Ensure no space between # and current query (unless intentionally typing)
    if (!query.includes(' ') || query.length < 15) {
      currentInputTarget = input;
      hashtagStartIndex = lastHashIdx;
      showTagDropdown(input, query.toLowerCase());
      return;
    }
  }
  
  hideTagDropdown();
}
