// Function Module: migrateExhibitsToGroupedFormat
window.migrateExhibitsToGroupedFormat = function migrateExhibitsToGroupedFormat() {
  if (!caseData || !Array.isArray(caseData.exhibits)) return;

  let migrated = false;

  caseData.exhibits.forEach((ex, idx) => {
    // Check if exhibit is in the old flat format (has imageBase64 or rawText directly on the object)
    if (!ex.pages || !Array.isArray(ex.pages)) {
      migrated = true;

      // Wrap legacy single-file properties into Page 1
      ex.pages = [
        {
          pageLabel: `${ex.id || `Exhibit ${idx + 1}`}, Pg 1`,
          sourceFile: ex.sourceFile || `Document ${idx + 1}`,
          imageBase64: ex.imageBase64 || null,
          rawText: ex.rawText || ex.textExtract || ""
        }
      ];

      // Clean up legacy top-level page properties while keeping exhibit-level metadata
      delete ex.imageBase64;
      delete ex.rawText;
      delete ex.sourceFile;
    }
  });

  if (migrated) {
    reindexExhibits();
     
    logAI("Data Migration", "Converted existing exhibits to grouped structure with Page 1.");
  }
}
