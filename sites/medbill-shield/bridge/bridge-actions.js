import { AuditEngine } from "../js/audit-engine.js";
import { AuditDataset } from "../js/audit-data.js";
import { trustedHtml } from "../runtime/trusted-types.js";

/**
 * Shares strictly read-only, non-PII medical billing audit capabilities with other
 * Open Agentic Websites through the cross-origin bridge. Never reads visitor tab PHI.
 */
class ShieldBridgeActions {
  static EVERY_SITE = ["*"];
  static PAGE = new URL("../index.html", import.meta.url).href;

  static registerActions(actions) {
    actions.register({
      name: "get_bill_state",
      description:
        "Read MedBill Shield supported sample scenario names, CPT schedule size, and public disclaimer. Shares zero visitor PHI.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ShieldBridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        let disclaimer = AuditDataset.DISCLAIMER;
        if (typeof DOMParser !== "undefined") {
          try {
            const page = await ShieldBridgeActions.readPage(ShieldBridgeActions.PAGE);
            const disc = page.querySelector("#shield-disclaimer")?.textContent?.trim();
            if (disc) disclaimer = disc;
          } catch {
            // Keep canonical disclaimer if offline.
          }
        }
        return {
          ok: true,
          supportedScenarios: AuditEngine.supportedScenarios(),
          supportedCodeCount: AuditEngine.supportedCodes().length,
          disclaimer,
        };
      },
    });

    actions.register({
      name: "audit_anonymized_cpt_lines",
      description:
        "Run a deterministic, zero-PII audit on anonymized CPT/HCPCS line items against CMS benchmarks and NCCI unbundling rules.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ShieldBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lines"],
        properties: {
          locality: { type: "string", enum: AuditEngine.supportedLocalities() },
          setting: { type: "string", enum: ["hospital_facility", "outpatient_clinic", "office"] },
          lines: {
            type: "array",
            minItems: 1,
            maxItems: 25,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["code", "billedCents"],
              properties: {
                code: { type: "string", minLength: 3, maxLength: 10 },
                billedCents: { type: "integer", minimum: 0 },
                units: { type: "integer", minimum: 1, maximum: 100 },
              },
            },
          },
        },
      },
      execute: (args) => {
        const engine = new AuditEngine();
        const res = engine.auditBillLines({
          locality: args.locality || "national",
          setting: args.setting || "hospital_facility",
          encounterType: "outpatient_office",
          lines: args.lines,
        });
        return res.ok ? res.audit : res;
      },
    });
  }

  static async readPage(url) {
    if (typeof DOMParser === "undefined") {
      throw new Error("Reading the site's page needs a browser.");
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The site's page answered ${response.status}.`);
    }
    const page = new DOMParser().parseFromString(trustedHtml(await response.text()), "text/html");
    const base = page.createElement("base");
    base.href = url;
    page.head.prepend(base);
    return page;
  }
}

export const registerActions = ShieldBridgeActions.registerActions;
