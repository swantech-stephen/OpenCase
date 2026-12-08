// Function Module: timelineLocationHtml
// The Location line under a chronology event (issue #83): the place the story export uses for it.
window.timelineLocationHtml = function timelineLocationHtml(location) {
  const place = StoryExport.parseLocation(location);
  if (place) return `<div class="timeline-location">Location: ${place.lat}, ${place.lon}</div>`;
  return `<div class="timeline-location is-unrecognized" title="Use coordinates (33.7490, -84.3880) or a Google Maps link">Location not recognized: ${esc(location)}</div>`;
};
