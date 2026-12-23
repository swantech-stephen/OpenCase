// Shared module: the chat widget's Agent mode (issue #80). Pure logic, no DOM: which tools the agent gets on top
// of the read-only chat tools, how a tool call names an exhibit and pages, and the limits that keep one run from
// looping. case-chat.js runs the conversation; tests load this with require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChatAgent = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MODES = ["chat", "agent"];

  // One run is one user message: the model may call tools for this many rounds before it has to answer
  // (agent: enough rounds for a full set of requests, linked and answered, in one message)
  const MAX_TURNS = { chat: 4, agent: 30 };
  // Re-analysis reads page images with the AI, so a run may do only so many, and the same exhibit only twice
  const MAX_ACTIONS_PER_RUN = 6;
  const MAX_REANALYSES_PER_EXHIBIT = 2;
  const MAX_PAGES_PER_ACTION = 4;
  // Edits (timeline events, citations, tags, links, responses) cost no AI call and the whole run can be undone in
  // one step (#94), so the cap only stops a runaway loop: a production of 30 requests or so fits (#117)
  const MAX_EDITS_PER_RUN = 100;
  // The defaults for the three per-message limits; AI settings can change each, or lift it (0 = unlimited)
  // run_subagents: how many focused tasks one call may hand out (subagents), and how many of them run at once
  // (parallel). Each subagent has its own conversation, so its whole context goes to its one task, but the same
  // case, limits on changes and Stop button.
  const MAX_SUBAGENT_TASKS = 10;
  const SUBAGENTS_AT_ONCE = 3;
  const SUBAGENT_TOOL = "run_subagents";
  // How many tools one request offers the model (agent-tool-router.js picks which); unlimited sends them all.
  // A small self-hosted model can't hold, or choose well from, the full list.
  const TOOLS_OFFERED = 16;
  const DEFAULT_LIMITS = { steps: MAX_TURNS.agent, edits: MAX_EDITS_PER_RUN, reanalyses: MAX_ACTIONS_PER_RUN, subagents: MAX_SUBAGENT_TASKS, parallel: SUBAGENTS_AT_ONCE, tools: TOOLS_OFFERED };

  /** { steps, edits, reanalyses, subagents, parallel }: each a positive whole number, or Infinity for unlimited (saved as 0). A value
   *  missing or not a number takes the default. */
  function normalizeLimits(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    Object.keys(DEFAULT_LIMITS).forEach(k => {
      const v = src[k];
      const n = v === Infinity || v === "unlimited" ? 0 : (v === "" || v == null ? NaN : Number(v));
      out[k] = Number.isFinite(n) && n >= 0 ? (n === 0 ? Infinity : Math.floor(n) || 1) : DEFAULT_LIMITS[k];
    });
    return out;
  }
  const limitText = n => (n === Infinity ? "unlimited" : String(n));
  const MAX_EVENT_LENGTH = 600;

  const ACTION_TOOLS = [
    {
      type: "function",
      function: {
        name: "record_contradictions",
        description:
          "Record contradictions for impeachment, listed under Evidence → Find contradictions: two statements about the same fact that can't both be true. " +
          "a is their statement (their answer to our interrogatory or request, their admission or denial of a fact, their answer, or deposition testimony); " +
          "b is evidence or another of their statements. Cite as the case does: 'Our Interrogatory 4', 'Our Request 2', 'Our RFA 3', 'Fact 5', 'Answer, Pg 2', 'Exhibit 3, Pg 1'. " +
          "Quote the conflicting words exactly as they appear (read_document first); findings whose quotes aren't in the cited text are refused. Not differences in wording or opinion.",
        parameters: {
          type: "object",
          properties: {
            findings: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  a: { type: "object", properties: { cite: { type: "string" }, quote: { type: "string" } }, required: ["cite", "quote"] },
                  b: { type: "object", properties: { cite: { type: "string" }, quote: { type: "string" } }, required: ["cite", "quote"] },
                  why: { type: "string", description: "One sentence on how they conflict." },
                  witness: { type: "string", description: "Who made statement a, if known." },
                  on_board: { type: "boolean", description: "Also put both on the case board, linked 'contradicts'." }
                },
                required: ["a", "b", "why"]
              }
            }
          },
          required: ["findings"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "reanalyze_exhibit",
        description:
          "Have the AI look at an exhibit again (its page images and text) and update the exhibit's description and relevance. " +
          "Use it when a description is missing, thin or wrong, or to answer a focused question about what an exhibit shows. " +
          `At most ${MAX_PAGES_PER_ACTION} pages at a time. Returns the updated description and relevance.`,
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string", description: "Exhibit ID or number, e.g. 'Exhibit 2' or '2'." },
            pages: {
              type: "array",
              items: { type: "integer" },
              description: "1-based page numbers to look at. Omit for the whole exhibit (first pages only if it is long)."
            },
            question: { type: "string", description: "What to look for, answered in the exhibit's relevance. Optional." }
          },
          required: ["exhibitId"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "add_timeline_event",
        description:
          "Add an event to the case chronology (timeline), citing the exhibit pages that show it. " +
          "Only for facts the evidence shows; check get_timeline first so you don't add an event that is already there. " +
          "The event is added as not yet answered by the other side.",
        parameters: {
          type: "object",
          properties: {
            date: { type: "string", description: "When it happened, as in the evidence, e.g. 'Mar 3, 2026'. Empty if unknown." },
            event: { type: "string", description: "What happened, in one or two plain sentences, e.g. 'Defendant paid Invoice #1042 by check.'" },
            exhibits: {
              type: "array",
              description: "The exhibits (and pages) that show it.",
              items: {
                type: "object",
                properties: {
                  exhibitId: { type: "string", description: "Exhibit ID or number, e.g. 'Exhibit 2'." },
                  page: { type: "integer", description: "1-based page number. Optional." }
                },
                required: ["exhibitId"]
              }
            }
          },
          required: ["event"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "cite_exhibit_in_event",
        description: "Add an exhibit citation to an event already in the chronology, when that exhibit supports it.",
        parameters: {
          type: "object",
          properties: {
            eventNumber: { type: "integer", description: "1-based event number, as get_timeline lists it." },
            exhibitId: { type: "string", description: "Exhibit ID or number, e.g. 'Exhibit 2'." },
            page: { type: "integer", description: "1-based page number. Optional." }
          },
          required: ["eventNumber", "exhibitId"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "tag_document",
        description:
          "Put a custom tag on an exhibit so the user can filter by it, e.g. 'damages', 'key', 'needs original'. " +
          "Use short lowercase tags and reuse ones the case already has. The categories evidence, answer and discovery can't be used.",
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string", description: "Exhibit ID or number, e.g. 'Exhibit 2'." },
            tag: { type: "string", description: "The tag, e.g. 'damages'." }
          },
          required: ["exhibitId", "tag"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "link_exhibits_to_request",
        description:
          "Link exhibits to one of the other side's requests for production directly, so they are produced in that request's folder. " +
          "Use only when the user tells you to link (or unlink) particular exhibits; to match evidence to requests, use suggest_exhibits_for_request so the user reviews it. " +
          "Adds to the links already there unless replace is true.",
        parameters: {
          type: "object",
          properties: {
            requestNumber: { type: "integer", description: "The request's number, e.g. 3 for RFP 3 (as get_production_requests numbers them)." },
            exhibitIds: { type: "array", items: { type: "string" }, description: "Exhibits to link, e.g. ['Exhibit 1', 'Exhibit 4']." },
            removeExhibitIds: { type: "array", items: { type: "string" }, description: "Exhibits to unlink. Optional." },
            replace: { type: "boolean", description: "Replace the request's links with exhibitIds instead of adding. Default false." },
            pages: { type: "array", items: { type: "object", properties: { exhibitId: { type: "string" }, pages: { type: "array", items: { type: "integer" } } }, required: ["exhibitId", "pages"] }, description: "Optional: for an exhibit only part of which answers the request, the page numbers to produce, e.g. [{\"exhibitId\": \"Exhibit 4\", \"pages\": [2, 3, 7]}]. pages [] goes back to the whole exhibit." }
          },
          required: ["requestNumber"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "write_production_response",
        description:
          "Write the response to one of their requests for production when it has none yet (a response already written is never changed). " +
          "Omit text to state what was produced from the linked exhibits' Bates ranges. Give text for anything else, e.g. that no responsive documents exist after a diligent search; " +
          "objections and legal judgments are the user's call, so ask them first.",
        parameters: {
          type: "object",
          properties: {
            requestNumber: { type: "integer", description: "The request's number, e.g. 3 for RFP 3." },
            text: { type: "string", description: "The response. Omit to state the Bates ranges produced." }
          },
          required: ["requestNumber"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "set_bates_numbering",
        description: "Change the case's Bates numbering (prefix, first number, digits). Every exhibit is renumbered. Use only when the user asks.",
        parameters: {
          type: "object",
          properties: {
            prefix: { type: "string", description: "e.g. 'PLTF-' or 'SMITH'." },
            startNumber: { type: "integer", description: "The first number, usually 1." },
            digits: { type: "integer", description: "Zero-padding, e.g. 6 for 000001." }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "download_production",
        description:
          "Download the production as a zip for the user. With forRequests (the default when the case has their requests for production), every linked exhibit is produced once, with its Bates numbers, " +
          "and Responses by request.csv cites them for each request (folders: true also copies each into a folder per request, only if the user asks); otherwise give exhibitIds. Use it when the user asks for the files, after the links are right.",
        parameters: {
          type: "object",
          properties: {
            forRequests: { type: "boolean", description: "Produce what is linked to their requests for production. Default true when there are any." },
            includeUnlinked: { type: "boolean", description: "With forRequests: also produce the evidence not linked to any request, each once. Default false; only when the user asks to produce everything." },
            folders: { type: "boolean", description: "Also copy each document into a folder per request (documents answering several requests then appear more than once). Default false; only when the user asks." },
            exhibitIds: { type: "array", items: { type: "string" }, description: "Without forRequests: the exhibits to produce. Omit for all evidence." },
            format: { type: "string", enum: ["originals", "stamped", "pdf", "both"], description: "originals (default): the files as uploaded, named by Bates range; stamped: the same, with Bates numbers stamped onto original PDFs; pdf: Bates-stamped PDFs of the pages; both." },
            fillResponses: { type: "boolean", description: "Fill each empty response with what was produced. Default false." },
            supplemental: { type: "boolean", description: "Leave out what earlier productions already held (for requests: what was already produced for each request). Use it for a supplemental production; get_production_requests lists what was produced before." }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: "withhold_exhibit",
        description:
          "Withhold an exhibit from production as privileged, with its privilege log entry, or (withhold false) produce it again. " +
          "Withholding is the user's decision: only for exhibits the user named or agreed to. Describe the document so the other side can assess the claim " +
          "without revealing the privileged content (e.g. 'Email to counsel requesting legal advice about the lease').",
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string", description: "e.g. 'Exhibit 3'." },
            withhold: { type: "boolean", description: "false to stop withholding it. Default true." },
            basis: { type: "string", description: "The privilege asserted, e.g. 'Attorney-client privilege' or 'Work product'." },
            description: { type: "string", description: "What the document is, without its privileged content." },
            date: { type: "string", description: "The document's date." },
            docType: { type: "string", description: "e.g. 'Email', 'Letter', 'Memo'." },
            author: { type: "string", description: "Who wrote it." },
            recipients: { type: "string", description: "Who received it, with copies." }
          },
          required: ["exhibitId"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "download_privilege_log",
        description: "Download the privilege log (CSV) for every withheld exhibit. The production zip already includes it; use this when the user wants the log alone.",
        parameters: { type: "object", properties: {} }
      }
    },
    {
      type: "function",
      function: {
        name: "set_confidentiality",
        description: "Designate an exhibit confidential under a protective order, or clear it. The legend is stamped next to the Bates number on produced PDF pages, added to file names and listed in the production index.",
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string", description: "The exhibit, e.g. 'Exhibit 3'." },
            level: { type: "string", enum: ["confidential", "aeo", "none"], description: "aeo means CONFIDENTIAL - ATTORNEYS' EYES ONLY; none clears it." }
          },
          required: ["exhibitId", "level"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "add_claim_elements",
        description:
          "Add the elements that must be proven for a claim to the case board (it puts the claim on the board too). " +
          "Omit elements to add the usual ones for that kind of claim. Elements the claim already has are skipped.",
        parameters: {
          type: "object",
          properties: {
            count: { type: "string", description: "The claim, e.g. 'Count 2'." },
            elements: { type: "array", items: { type: "string" }, description: "Each element in a short sentence, e.g. 'They breached the lease'." }
          },
          required: ["count"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "link_board_items",
        description:
          "Connect items on the case board, several at once: e.g. that a fact or exhibit proves an element of a claim, or contradicts it. Items not on the board yet are put on it. " +
          "confirmed: true makes accepted links (and accepts matching suggestions); use it when the user asked you to build the board or make the connections, and only for links the evidence clearly shows. " +
          "confirmed: false makes suggestions, shown dashed until the user accepts them; use it when unsure. Only accepted links count toward an element's proof.",
        parameters: {
          type: "object",
          properties: {
            links: {
              type: "array",
              description: "from is the evidence ('Fact 4' (chronology item 4, which may be an admission or one of the requests for admission), 'Exhibit 3, Pg 2' (cite the exact pages), 'Their Interrogatory 2' or 'Our Interrogatory 2' (a sworn answer), 'Our Request 1', 'Note 1' or another element); to is what it bears on, usually an element ('Count 1 element 2').",
              items: { type: "object", properties: {
                from: { type: "string" }, to: { type: "string" },
                type: { type: "string", enum: ["proves", "supports", "contradicts", "authenticates", "witness", "related"] },
                pages: { type: "array", items: { type: "integer" }, description: "For an exhibit: the page numbers (1-based) that show it, e.g. [2, 3]. Same as writing 'Exhibit 3, Pg 2-3'. Omit only when the whole exhibit is the proof (a one-page document, a photo)." },
                note: { type: "string", description: "One sentence on why, naming what the page shows, shown to the user." }
              }, required: ["from", "to", "type"] }
            },
            confirmed: { type: "boolean" }
          },
          required: ["links", "confirmed"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "review_board_suggestions",
        description: "Accept or reject suggested links on the case board, when the user tells you to. Omit links to act on every suggestion.",
        parameters: {
          type: "object",
          properties: {
            decision: { type: "string", enum: ["accept", "reject"] },
            links: { type: "array", items: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] } }
          },
          required: ["decision"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "remove_board_link",
        description: "Delete a link between two items on the case board, e.g. one that turned out to be wrong.",
        parameters: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"] }
      }
    },
    {
      type: "function",
      function: {
        name: "add_to_board",
        description: "Put items on the case board without connecting them yet, e.g. key facts or exhibits to work with ('Fact 4', 'Exhibit 3', 'Count 2').",
        parameters: { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"] }
      }
    },
    {
      type: "function",
      function: {
        name: "add_board_note",
        description: "Add a note card to the case board: a theory, a question, something to find. Optionally connect it to an item.",
        parameters: {
          type: "object",
          properties: {
            text: { type: "string" },
            connect_to: { type: "string", description: "An item to link the note to, e.g. 'Count 1 element 3'." },
            type: { type: "string", enum: ["proves", "supports", "contradicts", "authenticates", "witness", "related"], description: "How the note relates to it (default related)." }
          },
          required: ["text"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "edit_claim_element",
        description: "Reword an element of a claim on the case board, or remove it (with its links) when it doesn't belong.",
        parameters: {
          type: "object",
          properties: {
            element: { type: "string", description: "e.g. 'Count 1 element 2'." },
            text: { type: "string", description: "The new wording." },
            remove: { type: "boolean" }
          },
          required: ["element"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "arrange_board",
        description: "Lay out the case board. best: tries the arrangements and keeps the one with the fewest crossing lines (use this unless the user asks for another). claims: each claim with its elements and their evidence beside them. flow: claims → elements → evidence left to right. mindmap: each claim in the middle of its own map. spread: connected cards together, the rest apart. timeline: facts in date order. kind: a column per kind of card.",
        parameters: { type: "object", properties: { layout: { type: "string", enum: ["best", "claims", "flow", "mindmap", "spread", "timeline", "kind"] } }, required: ["layout"] }
      }
    },
    {
      type: "function",
      function: {
        name: "add_discovery_request",
        description:
          "Add a discovery request that the Ingest button missed, read from an uploaded document, in its numbered place in the case. " +
          "When the case already has the request without a response and the document answers it, fills in the response instead. " +
          "The text must be copied word for word from the document (without its number heading), or the request is refused.",
        parameters: {
          type: "object",
          properties: {
            document: { type: "string", description: "Where the request is, e.g. 'Discovery 2' or 'Answer'." },
            kind: { type: "string", enum: ["interrogatories", "documentRequests", "admissions"], description: "admissions means requests for admission." },
            number: { type: "integer", description: "The request's number in the document, e.g. 3 for Interrogatory No. 3." },
            text: { type: "string", description: "The request's text, word for word." },
            response: { type: "string", description: "The answer or response the document gives, word for word. Omit when there is none." }
          },
          required: ["document", "kind", "text"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "propose_people",
        description:
          "Propose people and organizations the case documents name (a witness, the property manager, a contractor, opposing counsel) for the People list. " +
          "They are added as proposals the user keeps or drops (Case → People); someone already listed is skipped. Only people the documents actually name.",
        parameters: {
          type: "object",
          properties: {
            people: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  role: { type: "string", enum: ["Party", "Witness", "Counsel", "Expert", "Organization", "Other"] },
                  organization: { type: "string" },
                  contact: { type: "string", description: "Address, phone or email, if a document gives one." },
                  alsoCalled: { type: "array", items: { type: "string" }, description: "Other names the documents use for them, e.g. 'the landlord'." },
                  whatTheyKnow: { type: "string", description: "What they saw or know, and the document that shows it, e.g. 'Saw the house fall (Exhibit 2, Pg 1)'." }
                },
                required: ["name", "role"]
              }
            }
          },
          required: ["people"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "read_scanned_pages",
        description: "Read scanned pages (images with no text) with OCR, in the browser, and store the text on the pages so read_document, search and ingest can use it. For one document, or every document when omitted. Use it when read_document says a page is a scan OCR hasn't read.",
        parameters: { type: "object", properties: { document: { type: "string", description: "The document's label ('Discovery 2', 'Exhibit 3', 'Answer'), or omit for all." } } }
      }
    },
    {
      type: "function",
      function: {
        name: "mark_transcript",
        description: "Mark an exhibit as a deposition transcript, so its page:line references can be searched and cited. Only for an exhibit that is a transcript.",
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string" },
            witness: { type: "string", description: "Whose deposition it is." },
            date: { type: "string", description: "Date of the deposition, YYYY-MM-DD, if the transcript gives it." }
          },
          required: ["exhibitId", "witness"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "quote_deposition",
        description: "Add deposition testimony to the chronology as a fact: the exact lines from:to (page:line), quoted with their citation ('Smith Dep. 42:7–19') and linked to the transcript's pages. Read the lines with search_depositions first.",
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string" },
            from: { type: "string", description: "page:line, e.g. 42:7" },
            to: { type: "string", description: "page:line, e.g. 42:19" },
            date: { type: "string", description: "When what the testimony describes happened, if it says; else the deposition date is used." }
          },
          required: ["exhibitId", "from"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "draft_deposition_outline",
        description: "Draft an outline for deposing a person (from get_people). The outline already holds the chronology facts that mention them (denied ones first), the exhibits to mark, their discovery answers and earlier testimony; add further topics with pointed questions, e.g. inconsistencies between their answers and the documents, each with its source.",
        parameters: {
          type: "object",
          properties: {
            person: { type: "string" },
            topics: {
              type: "array",
              items: { type: "object", properties: { topic: { type: "string" }, questions: { type: "array", items: { type: "string" } }, source: { type: "string", description: "e.g. 'Exhibit 4, Pg 1' or 'Hedgehog Dep. 42:1–4'" } }, required: ["topic"] }
            }
          },
          required: ["person"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "propose_damages",
        description:
          "Propose lines for the damages table from amounts the exhibits show (an invoice total, a medical bill, lost pay). " +
          "They are added as proposals the user keeps or drops in the Damages dialog; they don't count until kept. " +
          "Read the exhibit first; give the page that shows each amount, and never invent an amount.",
        parameters: {
          type: "object",
          properties: {
            lines: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  category: { type: "string", enum: ["Repair and replacement", "Medical expenses", "Lost wages", "Rent and housing", "Out-of-pocket", "Other"] },
                  item: { type: "string", description: "What the amount is for, e.g. 'Roof repair, Acme invoice 77'." },
                  amount: { type: "string", description: "The amount as the exhibit shows it, e.g. '$1,245.10'." },
                  date: { type: "string", description: "The date of the charge or loss, YYYY-MM-DD, if the exhibit shows one." },
                  exhibit: { type: "string", description: "The exhibit page that shows it, e.g. 'Exhibit 3, Pg 1'." }
                },
                required: ["item", "amount", "exhibit"]
              }
            }
          },
          required: ["lines"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "ingest_discovery_document",
        description:
          "Run the Ingest button on a discovery document: read it for its interrogatories, requests for production and " +
          "requests for admission (and the responses it gives), then show the user the same review the button does. " +
          "Only what the user keeps is added; responses it finds fill in requests already in the case. Returns how many were added and filled in.",
        parameters: {
          type: "object",
          properties: {
            document: { type: "string", description: "The discovery document, e.g. 'Discovery 2' (read_document lists them)." }
          },
          required: ["document"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "suggest_responses",
        description:
          "Suggest responses to discovery requests of one kind, for the user to review in the same dialog as the Suggest responses button; " +
          "only what the user keeps is written, and only to requests that have no response yet. " +
          "side 'ours' is our requests, answered by the other side: quote their response word for word from their answers (read_document), and say where in source. " +
          "side 'theirs' is their requests to us: draft our response from the case (counts, timeline, exhibits) and say what it rests on in source. Never invent facts.",
        parameters: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["interrogatories", "documentRequests", "admissions"], description: "admissions means requests for admission." },
            side: { type: "string", enum: ["ours", "theirs"], description: "Whose requests: ours (they responded) or theirs (we respond)." },
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  number: { type: "integer", description: "The request's number, as get_discovery_item and the case list number them." },
                  status: { type: "string", description: "Admissions: Admitted, Denied, Objection or Pending. Interrogatories: Answered or Objection. Requests for production: Produced or Objection." },
                  response: { type: "string", description: "The response text. May be empty for a plain Admitted or Denied." },
                  source: { type: "string", description: "Where it came from, e.g. 'Discovery 2, page 4' or 'Exhibit 3 and the timeline'." }
                },
                required: ["number", "status"]
              }
            }
          },
          required: ["kind", "side", "suggestions"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "suggest_exhibits_for_request",
        description:
          "Suggest the exhibits that answer one of the other side's requests for production, each with a one-sentence reason. " +
          "Suggestions don't count until the user accepts them (in Evidence → Produce evidence, or by telling you to); an exhibit already linked, or one the user rejected for this request, is skipped. " +
          "Only suggest an exhibit you have read and whose contents fit the request.",
        parameters: {
          type: "object",
          properties: {
            requestNumber: { type: "integer", description: "The request's number, e.g. 3 for RFP 3 (as get_production_requests numbers them)." },
            suggestions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  exhibitId: { type: "string", description: "e.g. 'Exhibit 4'." },
                  reason: { type: "string", description: "One sentence on why it answers the request, e.g. 'March repair invoice: a receipt for the landscaping work RFP 3 asks for'." },
                  pages: { type: "array", items: { type: "integer" }, description: "When only some pages answer the request (the relevant texts in a long thread of messages, one invoice in a bundle), those page numbers. Omit to produce the whole exhibit, which is right when it all answers the request." }
                },
                required: ["exhibitId", "reason"]
              }
            }
          },
          required: ["requestNumber", "suggestions"]
        }
      }
    },
    {
      type: "function",
      function: {
        name: "review_production_suggestions",
        description:
          "Accept or reject suggested exhibits for their requests for production. Use only when the user tells you to (e.g. 'accept your suggestions for RFP 3'). " +
          "Accepted ones become linked and are produced; rejected ones aren't suggested again for that request.",
        parameters: {
          type: "object",
          properties: {
            requestNumber: { type: "integer", description: "The request's number. Omit to apply to every request." },
            acceptAll: { type: "boolean", description: "Accept every pending suggestion (for the request, or all requests)." },
            accept: { type: "array", items: { type: "string" }, description: "Exhibits to accept, e.g. ['Exhibit 4']." },
            reject: { type: "array", items: { type: "string" }, description: "Exhibits to reject." }
          }
        }
      }
    },
    {
      type: "function",
      function: {
        name: SUBAGENT_TOOL,
        description:
          "Hand out several independent tasks to subagents, one each, so each gets its full attention: for example one per exhibit to describe, " +
          "one per request for production to match, one per discovery document to check. Each subagent starts fresh with the case and the same tools " +
          "(it can't start subagents itself), does only its task, and returns a short summary; you get the summaries back to combine. " +
          "Your instructions say how many tasks one call may have. Use it when there are several items that each need careful reading; do small or connected work yourself.",
        parameters: {
          type: "object",
          properties: {
            tasks: {
              type: "array",
              description: "One entry per subagent.",
              items: {
                type: "object",
                properties: {
                  title: { type: "string", description: "A few words naming the task, shown to the user, e.g. 'Match evidence to RFP 3'." },
                  instructions: { type: "string", description: "Everything the subagent needs, standing alone: the item (by its number or name), what to do, which tools to use, and what to report back. It sees the case but not this conversation." },
                  tools: { type: "array", items: { type: "string" }, description: "Optional: the only action tools this subagent may use (it can always read the case). A short list keeps a subagent on its task; leave it out to give it every tool." }
                },
                required: ["title", "instructions"]
              }
            }
          },
          required: ["tasks"]
        }
      }
    }
  ];
  const ACTION_NAMES = ACTION_TOOLS.map(t => t.function.name);

  const normalizeMode = mode => (MODES.includes(mode) ? mode : "chat");
  const isActionTool = name => ACTION_NAMES.includes(name);

  // The tools offered to the model: always the read-only ones, plus actions in Agent mode
  /**
   * The tools for a run: the read-only ones, plus the actions in Agent mode. `extraActions` are action tools other
   * modules registered (agent-tool-registry.js). A subagent gets them all except run_subagents, so it can't hand
   * work on; `only` (a subagent task's tools) narrows the actions to those names.
   */
  function toolsFor(mode, readOnlyTools, { subagent = false, extraActions = [], only = null, exact = false } = {}) {
    const base = Array.isArray(readOnlyTools) ? readOnlyTools : [];
    if (normalizeMode(mode) !== "agent") return base;
    let actions = [...ACTION_TOOLS, ...(Array.isArray(extraActions) ? extraActions : [])];
    if (subagent) actions = actions.filter(t => t.function.name !== SUBAGENT_TOOL);
    // exact (a plan's step, #575): the actions named and no others, none when it names none
    if (Array.isArray(only) && (only.length || exact)) {
      const keep = new Set(only);
      actions = actions.filter(t => keep.has(t.function.name));
    }
    return [...base, ...actions];
  }

  /** The tasks of a run_subagents call, cleaned: [{ title, instructions }], or { error }. */
  function subagentTasks(args, limits) {
    const max = normalizeLimits(limits).subagents;
    const raw = Array.isArray(args && args.tasks) ? args.tasks : [];
    const tasks = raw
      .filter(t => t && typeof t === "object" && String(t.instructions || "").trim())
      .map((t, i) => {
        const task = { title: String(t.title || "").trim().slice(0, 80) || `Task ${i + 1}`, instructions: String(t.instructions).trim() };
        const tools = Array.isArray(t.tools) ? [...new Set(t.tools.map(x => String(x || "").trim()).filter(Boolean))].slice(0, 40) : [];
        if (tools.length) task.tools = tools;
        if (t.exact === true) task.exact = true;
        return task;
      });
    if (!tasks.length) return { error: "Give tasks: [{ title, instructions }], each with instructions." };
    if (tasks.length > max) return { error: `At most ${max} tasks per call (set in AI settings). Split them into several calls.` };
    return { tasks };
  }

  /** What a subagent is told on top of the agent's instructions. */
  function subagentAddendum(task, index, total) {
    return [
      "",
      `You are subagent ${index + 1} of ${total}, started by the SuperSuit agent to do one task with your full attention: "${task.title}".`,
      "Do only this task, carefully and completely, reading whatever it needs. Don't do other work you notice; mention it in your summary instead.",
      ...(task.tools && task.tools.length ? [`You were given these action tools for it: ${task.tools.join(", ")}. You can read anything in the case.`] : []),
      "Anything you found that belongs in the case (a response, a request, an event) must be recorded with the tool for it before you finish, for example propose_responses for responses you found; your summary alone adds nothing for the user.",
      "If something only the user can know isn't in the case (whose number or handwriting it is, when something happened), don't guess: ask with ask_user and go on with the rest.",
      "When you finish, reply with a short summary for the agent that started you: what you found, what you changed (with numbers and exhibits), and anything left or uncertain. No preamble."
    ].join("\n");
  }

  function parseArgs(raw) {
    if (raw && typeof raw === "object") return raw;
    try {
      const parsed = JSON.parse(raw || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  // "Exhibit 2", "2", "exhibit 2", "Ex. 2" or the exhibit's own id; -1 when nothing matches
  function findExhibitIndex(exhibits, ref) {
    const list = Array.isArray(exhibits) ? exhibits : [];
    const needle = String(ref ?? "").toLowerCase().trim();
    if (!needle) return -1;
    const byId = list.findIndex(ex => String(ex?.id || "").toLowerCase().trim() === needle);
    if (byId !== -1) return byId;
    const number = needle.match(/^(?:exhibit|ex\.?)?\s*#?\s*(\d+)$/);
    if (!number) return -1;
    const index = parseInt(number[1], 10) - 1;
    return index >= 0 && index < list.length ? index : -1;
  }

  // Valid, unique, in order, and capped; [] when the exhibit has no pages to pick from
  function pickPages(requested, pageCount) {
    const count = Math.max(0, parseInt(pageCount, 10) || 0);
    if (!count) return [];
    const raw = Array.isArray(requested) ? requested : requested == null || requested === "" ? [] : [requested];
    const wanted = [...new Set(raw.map(p => parseInt(p, 10)).filter(n => n >= 1 && n <= count))].sort((a, b) => a - b);
    const pages = wanted.length ? wanted : Array.from({ length: count }, (_, i) => i + 1);
    return pages.slice(0, MAX_PAGES_PER_ACTION);
  }

  function createRun(mode, limits) {
    const run = { mode: normalizeMode(mode), stopped: false, actions: 0, edits: 0, perExhibit: {}, limits: normalizeLimits(limits) };
    // How many rounds of tool calls the model gets before it has to answer
    run.maxTurns = run.mode === "agent" ? run.limits.steps : MAX_TURNS[run.mode];
    return run;
  }

  // Why an edit (no AI call) may not run now, or null; counted only once it is allowed
  function claimEdit(run) {
    if (run.stopped) return "The user stopped the agent.";
    if (run.mode !== "agent") return "Actions are only available in Agent mode. Ask the user to switch the chat to Agent.";
    const maxEdits = (run.limits || DEFAULT_LIMITS).edits;
    if (run.edits >= maxEdits) {
      run.budgetHit = true;
      return `This run already made ${maxEdits} changes, the most allowed in one message. Stop making changes: summarize what you did, list what is left to do, and tell the user to say "continue" to carry on.`;
    }
    run.edits += 1;
    return null;
  }

  // Why a re-analysis may not run now, or null; counted only once it is allowed
  function claimAction(run, exhibitKey) {
    if (run.stopped) return "The user stopped the agent.";
    if (run.mode !== "agent") return "Actions are only available in Agent mode. Ask the user to switch the chat to Agent.";
    const maxActions = (run.limits || DEFAULT_LIMITS).reanalyses;
    if (run.actions >= maxActions) {
      return `This run already took ${maxActions} actions, the most allowed. Summarize what you found instead.`;
    }
    const done = run.perExhibit[exhibitKey] || 0;
    if (done >= MAX_REANALYSES_PER_EXHIBIT) {
      return `${exhibitKey} was already re-analyzed ${done} times in this run. Use what you have.`;
    }
    run.actions += 1;
    run.perExhibit[exhibitKey] = done + 1;
    return null;
  }

  function pageList(pages) {
    if (!pages.length) return "";
    if (pages.length === 1) return `page ${pages[0]}`;
    const contiguous = pages.every((p, i) => i === 0 || p === pages[i - 1] + 1);
    return contiguous ? `pages ${pages[0]}–${pages[pages.length - 1]}` : `pages ${pages.join(", ")}`;
  }

  // The line shown in the chat thread for one step the agent took
  function stepText(exhibitId, pages, question, outcome) {
    const where = pageList(pages);
    const what = `${exhibitId}${where ? ` (${where})` : ""}`;
    const focus = question ? ` — “${String(question).trim()}”` : "";
    if (outcome === "failed") return `Couldn't re-analyze ${what}.`;
    return `Re-analyzed ${what}${focus}`;
  }

  // --- Chronology edits ----------------------------------------------------------------------------

  /** The citation written into an event: #[Exhibit 2, Pg 1], or #[Exhibit 2] for the whole exhibit. */
  function citationTag(exhibitId, page) {
    const n = parseInt(page, 10);
    return `#[${String(exhibitId).trim()}${n >= 1 ? `, Pg ${n}` : ""}]`;
  }

  // Citations that point at the same place, however they were spelled, count as the same
  const citationKey = tag => String(tag).toLowerCase().replace(/^#\[|\]$/g, "").replace(/\b(?:pg|page|p)\.?\s*(?=\d)/g, "pg ").replace(/[\s,]+/g, " ").trim();

  /** The event text with the citations added after it, skipping any it already has. */
  function withCitations(text, tags) {
    let out = String(text || "").trim();
    const have = new Set((out.match(/#\[[^\]]+\]/g) || []).map(citationKey));
    for (const tag of tags) {
      const key = citationKey(tag);
      if (have.has(key)) continue;
      have.add(key);
      out = `${out} ${tag}`.trim();
    }
    return out;
  }

  const comparable = text => String(text || "").replace(/#\[[^\]]*\]|§\[[^\]]*\]/g, " ").toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

  /** The index of an event already in the timeline that says the same thing on the same date, or -1. */
  function findSimilarEvent(timeline, date, text) {
    const want = comparable(text);
    const day = comparable(date);
    if (!want) return -1;
    return (Array.isArray(timeline) ? timeline : []).findIndex(item => {
      const have = comparable(item && typeof item === "object" ? item.event : item);
      if (!have) return false;
      const itemDay = comparable(item && typeof item === "object" ? item.date : "");
      if (day && itemDay && day !== itemDay) return false;
      return have === want || (want.length >= 20 && have.includes(want)) || (have.length >= 20 && want.includes(have));
    });
  }

  /** An event's text cleaned for the timeline: one line, capped in length. */
  function cleanEventText(text) {
    const flat = String(text || "").replace(/\s+/g, " ").trim();
    return flat.length > MAX_EVENT_LENGTH ? `${flat.slice(0, MAX_EVENT_LENGTH - 1)}…` : flat;
  }

  // How a reply reads (the user asked for far less talk): the work is in the tools and the buttons, not the prose
  const REPLY_STYLE = [
    "Keep replies short: one or two short paragraphs, plain sentences. Lead with the answer or what you did.",
    "No preamble, no recap of the question, no closing offer, no headings, and no numbered or bulleted list unless the user asks for a list or the answer is itself a list (such as the documents found).",
    "Do the work with tools instead of describing what could be done. When there are next steps the user might take, offer them with suggest_next (buttons under your reply) instead of writing them out.",
    "Go longer only when the user asks for detail, a draft or an explanation."
  ];
  const MAX_SUGGESTIONS = 4;
  /** Next-step buttons as the chat keeps them: [{label, prompt}], at most four, no blanks or repeats. */
  function cleanSuggestions(list) {
    const seen = new Set();
    const one = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    return (Array.isArray(list) ? list : []).map(o => {
      if (typeof o === "string") return { label: one(o), prompt: one(o) };
      const prompt = one(o && (o.prompt || o.message || o.label));
      return { label: one(o && (o.label || o.title || prompt)), prompt };
    }).filter(o => {
      if (!o.label || !o.prompt || seen.has(o.label.toLowerCase())) return false;
      seen.add(o.label.toLowerCase());
      return true;
    }).slice(0, MAX_SUGGESTIONS).map(o => ({ label: o.label.length > 48 ? `${o.label.slice(0, 47)}…` : o.label, prompt: o.prompt.slice(0, 600) }));
  }

  const addendumLines = [
    "",
    "AGENT MODE:",
    "You can act on the case as well as answer questions. Work toward what the user asked, step by step:",
    "1. Read before you act: check exhibits with get_exhibit or search_case first.",
    "2. Start a broad request such as \"analyze the case\" with get_action_items, to see what the case still needs.",
    "3. Use reanalyze_exhibit when an exhibit's description is missing, thin or wrong, or to answer a focused question about what an exhibit shows. Give a question whenever you have one.",
    "3a. Never invent a case, statute or rule citation. Cite only authority the user gave or the case already holds, and run check_citations on anything you write that cites authority; fix or remove every citation it reports as not found or mismatch before calling the work done.",
    "4. Build the chronology from the evidence: add_timeline_event for a dated fact an exhibit shows that the timeline lacks, cite_exhibit_in_event when an exhibit supports an event already there. Never invent facts or dates.",
    "5. Use tag_document to group exhibits the user will want to find together (for example 'damages' or 'key').",
    "5a. To find discovery requests the app missed, run check_discovery_document on each discovery document (read_document lists them). For every number it reports missing or in a gap, read those pages with read_document, then add_discovery_request with the exact wording. Don't add anything the document doesn't say.",
    "5e. To fill in responses: when a discovery document hasn't been ingested (or the user asks), ingest_discovery_document runs the Ingest button on it. To find a response to particular requests, of any kind, read the documents that answer them (read_document, search_case), then suggest_responses with side 'ours' for the other side's responses to our requests (quoted word for word) or side 'theirs' for our responses to their requests (drafted from the case). Group suggestions of one kind and side into one call; the user reviews them.",
    "5g. For people: get_people, then read the documents for who they name (witnesses, counsel, others) and propose_people with their role and what they know; the user keeps them. Use get_people's personsWithKnowledge when answering an interrogatory asking who has knowledge.",
    "5i. Scanned pages: when read_document says a page is a scan OCR hasn't read, call read_scanned_pages for that document, then read it again. Text marked as low-confidence OCR may have wrong words: quote it with care.",
    "5h. For depositions: search_depositions finds and reads transcript lines; cite testimony as 'Smith Dep. 42:7–19' and use quote_deposition to put it in the chronology word for word. For an outline, search_depositions with person, then draft_deposition_outline with further topics and questions (inconsistencies first). An exhibit that is a transcript but isn't marked can be marked with mark_transcript.",
    "5f. For damages: get_damages, then read the exhibits that show amounts (invoices, bills, pay records) and propose_damages with the page for each; the user keeps the ones that are damages. Use get_damages's totals when answering an interrogatory about damages.",
    "5a2. To find contradictions for impeachment: read their discovery answers (get_discovery_item), denials, answer and any deposition transcripts, compare them with each other and with the exhibits and chronology, and record_contradictions with the conflicting words quoted exactly. Only real conflicts about the same fact; set on_board for the strongest.",
    "5b. To answer their requests for production: get_production_requests, then for each request find the exhibits that answer it (get_exhibit, search_case) and suggest_exhibits_for_request with a one-sentence reason each. Read a long exhibit page by page (get_exhibit with a page): when only some pages answer the request, such as the relevant messages in a long text thread, give those pages, and say which in the reason; otherwise leave pages out so the whole exhibit is produced. Pages are produced as a Bates-stamped PDF of just those pages. Suggest only exhibits whose contents fit the request; the user accepts or rejects them in Evidence → Produce evidence. The reasons show with each suggestion, so don't repeat them in your reply: keep it to what was suggested and what has nothing. Accept or reject suggestions (review_production_suggestions), or link directly (link_exhibits_to_request), only when the user says so. Only linked exhibits are produced: write_production_response and download_production work from them, so when suggestions are still pending, tell the user to review them first. Tell the user which requests have no documents. Change the Bates numbering with set_bates_numbering only when the user asks.",
    "5c. Withholding a document as privileged is the user's call: use withhold_exhibit only for exhibits the user named or agreed to (point out ones that look privileged, such as communications with their lawyer, and ask). Read the exhibit and fill its log entry (date, type, author, recipients, a description that doesn't reveal the privileged content). download_privilege_log gives the log alone. Designate exhibits confidential under a protective order with set_confidentiality only when the user asks or confirms.",
    "5d. To build the case board: get_case_board, then add_claim_elements for claims without elements (reword or drop ones that don't fit with edit_claim_element). For each element, find what proves it and what cuts against it (search_case, get_exhibit, the facts' responses: an Admitted fact is an admission; the interrogatories' sworn answers) and link_board_items in batches, with a one-sentence note on each link. Cite exhibits by page: read the exhibit (get_exhibit or read_document) to find the pages that show the point and link 'Exhibit 3, Pg 2' (or give pages), not the whole exhibit, unless it is one page or the whole thing is the proof. Link interrogatory answers that admit or deny an element too ('Their Interrogatory 4'). Link contradicting evidence with 'contradicts'. Connect exhibits to the facts they support too, and add_board_note for open questions. When the user asked you to build the board or make the connections, link with confirmed: true where the evidence clearly shows it and confirmed: false (a suggestion) where it is a judgment call; otherwise only suggest. Accept or reject suggestions (review_board_suggestions) only when the user says so. Put key items on the board without links with add_to_board, and delete a wrong link with remove_board_link. Finish with arrange_board (best, for the fewest crossing lines), then tell the user which elements are admitted, supported, disputed or still without proof, and what would close each gap (a request for admission, a subpoena, a deposition question).",
    "If you run out of steps or changes, say what is left and that the user can say \"continue\". When the user says continue, pick up from your last summary without redoing finished work.",
    "LIMITS",
    "SUBAGENTS",
    "7. When a decision is the user's (which claim to bring, what a fact means), ask them in your reply instead of guessing; they answer in the chat.",
    "8. Finish in a sentence or two: what you did, with numbers. Put what the user could do next in suggest_next, not in the text."
  ];

  /** The agent's instructions, with the limits the user set in AI settings. */
  // keep(lines) -> lines: drops the lines about tools this request doesn't offer (ToolRouter.guideFor)
  function systemAddendum(limits, extraLines = [], keep = null) {
    const l = normalizeLimits(limits);
    const reanalyze = l.reanalyses === Infinity ? "re-analyze as often as you need" : `re-analyze at most ${l.reanalyses} times`;
    const edits = l.edits === Infinity ? "make as many other changes as the task needs" : `make at most ${l.edits} other changes`;
    const line = `6. Per message you may ${reanalyze} (one exhibit at most ${MAX_REANALYSES_PER_EXHIBIT} times) and ${edits}.`;
    const most = l.subagents === Infinity ? "any number per call" : `at most ${l.subagents} per call; split more into several calls`;
    const sub = `6a. When several independent items each need careful reading (ten exhibits to describe, every request for production to match, each discovery document to check), use ${SUBAGENT_TOOL} with one task per item (${most}), each written so it stands alone, and give each the action tools it needs (tools) so it stays on its task. Then combine their summaries for the user. Do small or connected work yourself.`;
    const more = typeof keep === "function" && Array.isArray(extraLines) ? keep(extraLines) : extraLines;
    const extra = Array.isArray(more) && more.length ? ["More tools:", ...more] : [];
    const lines = addendumLines.flatMap(x => (x === "LIMITS" ? [...extra, line] : x === "SUBAGENTS" ? [sub] : [x]));
    return (typeof keep === "function" ? keep(lines) : lines).join("\n");
  }
  const SYSTEM_ADDENDUM = systemAddendum(DEFAULT_LIMITS);

  return {
    MODES,
    MAX_TURNS,
    MAX_ACTIONS_PER_RUN,
    MAX_REANALYSES_PER_EXHIBIT,
    MAX_PAGES_PER_ACTION,
    MAX_EDITS_PER_RUN,
    DEFAULT_LIMITS,
    MAX_SUBAGENT_TASKS,
    SUBAGENTS_AT_ONCE,
    SUBAGENT_TOOL,
    subagentTasks,
    subagentAddendum,
    normalizeLimits,
    limitText,
    systemAddendum,
    MAX_EVENT_LENGTH,
    ACTION_TOOLS,
    SYSTEM_ADDENDUM,
    REPLY_STYLE,
    cleanSuggestions,
    normalizeMode,
    isActionTool,
    toolsFor,
    parseArgs,
    findExhibitIndex,
    pickPages,
    createRun,
    claimAction,
    claimEdit,
    stepText,
    citationTag,
    withCitations,
    findSimilarEvent,
    cleanEventText
  };
});
