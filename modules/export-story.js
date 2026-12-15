// Function Module: exportGodsEyeStory
// Downloads the chronology as a God's Eye View scene file (issue #83); StoryExport builds it.
window.exportGodsEyeStory = function exportGodsEyeStory() {
  let story;
  try {
    story = StoryExport.buildStory(caseData);
  } catch (err) {
    notify(err.message, "error");
    return;
  }
  const blob = new Blob([JSON.stringify(story.document, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `opencase-story-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const { events, manual, photo, borrowed } = story.summary;
  const parts = [`${manual} from their Location`, `${photo} from photo GPS`];
  if (borrowed) parts.push(`${borrowed} without a place, shown at a neighbouring event's place`);
  notify(`Exported ${events} event${events === 1 ? "" : "s"} as a God's Eye View story (${parts.join(", ")}). Import it in God's Eye View's Scenes panel.`, "info");
};
