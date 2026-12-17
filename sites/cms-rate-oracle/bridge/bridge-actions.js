import { OracleEngine } from "../js/oracle-engine.js";
import { WriteWindow } from "./write-window.js";
import { trustedHtml } from "../runtime/trusted-types.js";

/**
 * Shares public, zero-PII CMS Medicare benchmark, NCCI edit, and 45 CFR § 149 reads
 * with any Open Agentic Website through the cross-origin action bridge.
 */
class OracleBridgeActions {
  static EVERY_SITE = ["*"];
  static PAGE = new URL("../index.html", import.meta.url).href;

  static registerActions(actions) {
    actions.register({
      name: "get_oracle_catalog",
      description:
        "Read supported 2026 CMS CPT/HCPCS codes, GPCI localities, NCCI rule count, and public source disclaimer. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: OracleBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const engine = new OracleEngine();
        const catalog = engine.getCatalog();
        if (typeof DOMParser !== "undefined") {
          try {
            const page = await OracleBridgeActions.readPage(OracleBridgeActions.PAGE);
            const disclaimer = page.querySelector("#oracle-disclaimer")?.textContent?.trim();
            if (disclaimer) {
              catalog.sourceNote = disclaimer;
            }
          } catch {
            // Keep canonical disclaimer if iframe fetch fails offline.
          }
        }
        return catalog;
      },
    });

    actions.register({
      name: "lookup_cpt_benchmark",
      description:
        "Look up GPCI-adjusted CMS Medicare MPFS/OPPS rate, MUE cap, and optional markup ratio for one CPT/HCPCS code. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: OracleBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: {
            type: "string",
            enum: OracleEngine.supportedCodes(),
            description: "CPT/HCPCS code.",
          },
          locality: {
            type: "string",
            enum: OracleEngine.supportedLocalities(),
            description: "GPCI locality key.",
          },
          setting: {
            type: "string",
            enum: ["hospital_facility", "outpatient_clinic", "office"],
            description: "Care setting.",
          },
          units: { type: "integer", minimum: 1, maximum: 100 },
          billedCents: { type: "integer", minimum: 0, maximum: 50000000 },
        },
      },
      execute: (args) => new OracleEngine().lookupCptBenchmark(args),
    });

    actions.register({
      name: "check_ncci_unbundling",
      description:
        "Check an array of CPT/HCPCS codes billed on one encounter for CMS NCCI Column-1/Column-2 bundling conflicts. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: OracleBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["codes"],
        properties: {
          codes: {
            type: "array",
            minItems: 1,
            maxItems: 40,
            items: { type: "string", minLength: 3, maxLength: 10 },
          },
        },
      },
      execute: (args) => new OracleEngine().checkNcciUnbundling(args),
    });

    actions.register({
      name: "evaluate_nsa_protection",
      description:
        "Evaluate U.S. No Surprises Act (45 CFR § 149) protections and uninsured Good Faith Estimate $400 PPDR eligibility. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: OracleBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["encounterType"],
        properties: {
          encounterType: {
            type: "string",
            enum: ["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"],
          },
          inNetworkFacility: { type: "boolean" },
          providerInNetwork: { type: "boolean" },
          ancillaryService: { type: "boolean" },
          uninsuredOrSelfPay: { type: "boolean" },
          signedConsentWaiver: { type: "boolean" },
          gfeCents: { type: "integer", minimum: 0 },
          billedCents: { type: "integer", minimum: 0 },
          billDateIso: { type: "string", format: "date" },
        },
      },
      execute: (args) => new OracleEngine().evaluateNsaProtection(args),
    });

    actions.register({
      name: "lookup_federal_registry",
      description:
        "Query live NIH/NLM NPI hospital organizations or HCPCS Level II codes (e.g., G0438) with deterministic offline fallback. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: OracleBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          registryType: { type: "string", enum: ["npi_org", "hcpcs"] },
          query: { type: "string", minLength: 2, maxLength: 100 },
          maxList: { type: "integer", minimum: 1, maxLength: 10 },
        },
      },
      execute: (args) => new OracleEngine().lookupFederalRegistry(args),
    });

    // Isolated cross-origin PPDR filing confirmation window restricted solely to MedBill Shield (never "*").
    actions.register(WriteWindow.definition());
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

export const registerActions = OracleBridgeActions.registerActions;
