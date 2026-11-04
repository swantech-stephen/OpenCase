// Function Module: streamToContainer
window.streamToContainer = function streamToContainer(targetElementId, textChunk) {
  const container = document.getElementById(targetElementId);
  if (!container) return;

  // Remove placeholder italic text if present on first chunk
  const placeholder = container.querySelector("em");
  if (placeholder) {
    container.innerHTML = "";
  }

  // Append incoming token directly
  container.innerText += textChunk;

  // Auto-scroll thought log or scrollable containers to stay at the bottom
  container.scrollTop = container.scrollHeight;
}
