// Agent tool: field and animal records (#1071). Calls the same functions as the Fields and animals dialog.
(function () {
  AgentTools.register({
    name: "farm_logs",
    description: "Farm field and animal records (farm log): list fields, field work, the herd or flock and withdrawal times; find entries by field, kind or dates, or a season's records by field; add a field; log planting, spraying, fertilizer or harvest; add an animal; log a treatment (vaccine, antibiotic, wormer) with meat or milk withdrawal days; mark an animal sold or dead.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "entries", "season", "add_field", "log_field", "add_animal", "treat", "gone"] },
        year: { type: "string", description: "Year (season)" }, to_date: { type: "string", description: "Last day, YYYY-MM-DD (entries; date is the first day)" },
        name: { type: "string", description: "Field name (add_field)" }, acres: { type: "string" }, fsa: { type: "string", description: "FSA farm, tract and field numbers" },
        fieldId: { type: "string", description: "Field id from list (log_field)" },
        what: { type: "string", enum: ["planted", "applied", "fertilized", "tilled", "irrigated", "scouted", "harvested", "damage", "note"] },
        date: { type: "string", description: "YYYY-MM-DD" }, crop: { type: "string" }, product: { type: "string" }, epaReg: { type: "string" },
        amount: { type: "string" }, rate: { type: "string" }, area: { type: "string" }, applicator: { type: "string" }, cert: { type: "string" }, yieldText: { type: "string" },
        tag: { type: "string" }, species: { type: "string" }, breed: { type: "string" }, sex: { type: "string" }, born: { type: "string" }, from: { type: "string" },
        animalIds: { type: "array", items: { type: "string" }, description: "Animal ids from list (treat)" },
        id: { type: "string", description: "Animal id (gone)" }, how: { type: "string", enum: ["sold", "died", "butchered", "other"] }, to: { type: "string" },
        dose: { type: "string" }, route: { type: "string" }, reason: { type: "string" }, givenBy: { type: "string" }, lot: { type: "string" },
        meatDays: { type: "number" }, milkDays: { type: "number" }, notes: { type: "string" }
      },
      required: ["action"]
    },
    edits: true,
    guide: "farm_logs keeps field work and the herd's treatments; withdrawal days come from the product label, so ask rather than guess.",
    run: async (args, ctx) => {
      const a = args.action || "list";
      if (a === "list") return { result: { records: FarmLogs.summary(caseData) }, step: { text: "Read the field and animal records" } };
      const nameOf = id => (FarmLogs.fieldOf(caseData, id) || {}).name || "";
      const brief = e => ({ date: e.date, field: nameOf(e.fieldId), what: e.what, crop: e.crop || undefined, product: e.product || undefined, epaReg: e.epaReg || undefined, amount: e.amount || undefined, rate: e.rate || undefined, yieldText: e.yieldText || undefined, notes: e.notes || undefined, photos: (e.photos || []).length || undefined, phone: e.source === "phone" || undefined });
      if (a === "entries") {
        const list = FarmLogs.entries(caseData, { fieldId: args.fieldId, what: args.what, from: args.date, to: args.to_date });
        return { result: { count: list.length, entries: list.slice(-200).map(brief) }, step: { text: `Found ${list.length} field entr${list.length === 1 ? "y" : "ies"}` } };
      }
      if (a === "season") {
        const year = /^\d{4}$/.test(String(args.year || "")) ? String(args.year) : DiscoveryResponse.todayIso().slice(0, 4);
        const s = FarmLogs.season(caseData, { year });
        return { result: { year, fields: s.map(x => ({ field: x.field.name, acres: x.field.acres, crop: x.crop, plantedOn: x.plantedOn, applications: x.applications, harvestedOn: x.harvestedOn, yieldText: x.yieldText, damage: x.damage, photos: x.photos, entries: x.entries.map(brief) })) }, step: { text: `Read the ${year} season by field` } };
      }
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      const done = (r, text) => (r.error ? ctx.fail(r.error) : { result: { ok: true, warning: r.warning || undefined, id: (r.field || r.entry || r.animal || r.treatment || {}).id }, step: { text } });
      if (a === "add_field") return done(addFarmField(args), `Added field ${args.name || ""}`);
      if (a === "log_field") return done(logFarmField(args), `Logged ${args.what || "field work"}`);
      if (a === "add_animal") return done(addFarmAnimal(args), `Added animal ${args.tag || ""}`);
      if (a === "treat") return done(treatFarmAnimals(args), `Logged ${args.product || "a treatment"}`);
      if (a === "gone") return done(farmAnimalGone(args.id, args), "Marked an animal sold or gone");
      return ctx.fail("Unknown action.");
    }
  });
})();
