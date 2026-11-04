// Function Module: docDiscoveryResponse
window.docDiscoveryResponse = function docDiscoveryResponse(response) {
  const answer = (response || "").trim();
  return answer
    ? `<strong>RESPONSE:</strong> ${esc(answer).replace(/\n/g, "<br>")}`
    : `<strong>RESPONSE:</strong><br><br><br>`;
}
