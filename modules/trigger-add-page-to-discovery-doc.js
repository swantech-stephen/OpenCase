// Function Module: triggerAddPageToDiscoveryDoc
// The "Page" button on a discovery document: the files picked next are added to that document as pages
window.triggerAddPageToDiscoveryDoc = function triggerAddPageToDiscoveryDoc(docIndex) {
  if (!caseData.discoveryFiles?.[docIndex]) return;
  targetAppendDiscoveryIndex = docIndex;
  document.getElementById('discoveryInput').click();
}
