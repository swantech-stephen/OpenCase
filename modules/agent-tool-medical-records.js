// Agent tool for medical records paperwork on a subpoena (#646): the same route, tracking and drafts as the
// "Medical records paperwork (HIPAA)" panel under a subpoena in Discovery → Subpoenas.
(function () {
  AgentTools.register({
    name: "prepare_medical_records_request",
    rules: ["US", "GA"],
    description: "For a subpoena to a hospital, doctor, clinic, pharmacy or therapist for medical or health records (HIPAA): choose the route " +
      "(patient signs an authorization, notice to the patient with time to object, or a qualified protective order), record the patient, dates and " +
      "notice, see whether the subpoena can be sent yet, and draft the authorization, notice letter, written assurance, proposed order and custodian certification.",
    parameters: {
      type: "object",
      properties: {
        subpoena: { type: "string", description: "Subpoena id, e.g. SP2. Omit to list subpoenas to health providers." },
        route: { type: "string", enum: ["authorization", "notice", "qpo"] },
        patient: { type: "string" },
        dob: { type: "string", description: "YYYY-MM-DD" },
        from: { type: "string", description: "YYYY-MM-DD, first date of records wanted" },
        to: { type: "string", description: "YYYY-MM-DD, last date of records wanted" },
        noticeSentOn: { type: "string", description: "YYYY-MM-DD, the day notice went to the patient" },
        objectDays: { type: "number" },
        objection: { type: "string", description: "The patient's objection, if any" },
        qpoEnteredOn: { type: "string", description: "YYYY-MM-DD" },
        sentOn: { type: "string", description: "YYYY-MM-DD, the day it went to the provider" },
        receivedOn: { type: "string", description: "YYYY-MM-DD" },
        draft: { type: "boolean", description: "Draft the papers for the route" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a subpoena for medical or health records, use prepare_medical_records_request.",
    run: async (args, ctx) => {
      const today = DiscoveryResponse.todayIso();
      const row = s => ({ id: s.id, recipient: s.recipient, healthProvider: MedicalRecords.isHealthProvider(s.recipient), medical: s.medical || null, status: MedicalRecords.status(s, today) });
      if (!args.subpoena) {
        const list = Subpoenas.list(caseData).filter(s => s.medical || MedicalRecords.isHealthProvider(s.recipient)).map(row);
        return { result: { subpoenas: list, routes: MedicalRecords.ROUTES, note: list.length ? "" : "No subpoenas to health providers yet. Add one in Discovery → Subpoenas first." }, step: { text: `${list.length} subpoena${list.length === 1 ? "" : "s"} for health records` } };
      }
      const s = Subpoenas.find(caseData, args.subpoena);
      if (!s) return ctx.fail(`No subpoena ${args.subpoena}.`);
      const keys = ["route", "patient", "dob", "from", "to", "noticeSentOn", "objectDays", "objection", "qpoEnteredOn", "sentOn", "receivedOn"];
      const fields = {};
      keys.forEach(k => { if (args[k] != null && args[k] !== "") fields[k] = args[k]; });
      let drafted = [];
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) saveMedicalRecords(s.id, fields);
        if (args.draft) { const out = draftMedicalRecords(s.id); if (out.error) return ctx.fail(out.error); drafted = out.drafted; }
      }
      return {
        result: { ...row(s), drafted, note: "Drafts only, from the HIPAA rules as written in 45 C.F.R. § 164.508 and § 164.512(e); tell the user to check their court's rules and the provider's own form." },
        step: { text: drafted.length ? `Drafted ${drafted.join(", ")} for ${s.id}` : `${s.id}: ${MedicalRecords.status(s, today).text}` }
      };
    }
  });
})();
