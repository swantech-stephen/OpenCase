// Agent tool: equipment and property records (#1071). Calls the same functions as the Equipment dialog.
(function () {
  AgentTools.register({
    name: "equipment",
    description: "Equipment and property owned (tractors, trucks, tools, buildings): list the inventory, add something with make, model, serial, purchase date, price, seller, warranty end and service interval, log a service, repair or inspection, or mark it sold or gone.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "add", "log", "gone"] },
        id: { type: "string", description: "Item id from list, for log and gone" },
        name: { type: "string" }, kind: { type: "string", enum: ["machinery", "vehicle", "tool", "building", "other"] },
        make: { type: "string" }, model: { type: "string" }, serial: { type: "string" },
        bought: { type: "string", description: "YYYY-MM-DD" }, price: { type: "string", description: "Dollars" }, from: { type: "string", description: "Who sold it" },
        warrantyEnds: { type: "string", description: "YYYY-MM-DD" }, serviceEvery: { type: "number", description: "Months between services, 0 for none" },
        date: { type: "string", description: "YYYY-MM-DD, for log and gone" }, what: { type: "string", enum: ["service", "repair", "inspection", "note"] },
        text: { type: "string", description: "What was done, for log" }, cost: { type: "string", description: "Dollars, for log" }, hours: { type: "string", description: "Hours or miles, for log" },
        notes: { type: "string" }
      },
      required: ["action"]
    },
    edits: true,
    guide: "equipment keeps the inventory of things owned with their service log; warranty ends and service due show in deadlines.",
    run: async (args, ctx) => {
      const action = args.action || "list";
      if (action === "list") return { result: { inventory: Equipment.summary(caseData) }, step: { text: `Read ${Equipment.list(caseData).length} equipment records` } };
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      if (action === "add") {
        const res = addEquipment(args);
        return res.error ? ctx.fail(res.error) : { result: { id: res.item.id }, step: { text: `Added ${res.item.name}` } };
      }
      if (action === "log") {
        const res = logEquipment(args.id, args);
        return res.error ? ctx.fail(res.error === "Not found." ? "No equipment with that id. Use list." : res.error) : { result: { id: res.entry.id }, step: { text: `Logged ${res.entry.what} on ${res.entry.date}` } };
      }
      if (action === "gone") {
        const res = markEquipmentGone(args.id, args.date);
        return res.error ? ctx.fail("No equipment with that id. Use list.") : { result: { id: res.item.id, gone: res.item.gone }, step: { text: `Marked ${res.item.name} sold or gone` } };
      }
      return ctx.fail("Unknown action.");
    }
  });
})();
