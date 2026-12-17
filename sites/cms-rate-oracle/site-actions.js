import { OracleApp } from "./js/oracle-engine.js";
import { DualActionBridge } from "./lib/oaw-guard-kit/index.mjs";

/**
 * Registers CMS Rate Oracle site actions with both OAW and WebMCP (when present).
 */
export class OracleSiteActions {
  static registerActions(actions) {
    const bridge = new DualActionBridge();
    bridge.registerAll(actions, [
      OracleSiteActions.catalogAction(),
      OracleSiteActions.lookupAction(),
      OracleSiteActions.ncciAction(),
      OracleSiteActions.nsaAction(),
      OracleSiteActions.federalRegistryAction(),
      OracleSiteActions.sealAttestationAction(),
    ]);
  }

  static catalogAction() {
    return {
      name: "get_oracle_catalog",
      description:
        "Read supported 2026 CMS CPT/HCPCS codes, GPCI localities, current oracle version, and page facts. Call before answering catalog questions or sealing an attestation.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => OracleApp.page.getState(),
    };
  }

  static lookupAction() {
    return {
      name: "lookup_cpt_benchmark",
      description:
        "Look up GPCI-adjusted CMS Medicare MPFS/OPPS rate, MUE cap, and optional billed markup ratio for one CPT/HCPCS code. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: {
            type: "string",
            enum: OracleApp.page.supportedCodes(),
            description: "CPT/HCPCS code from website_get_oracle_catalog.",
          },
          locality: {
            type: "string",
            enum: OracleApp.page.supportedLocalities(),
            description: "GPCI locality key (default national).",
          },
          setting: {
            type: "string",
            enum: ["hospital_facility", "outpatient_clinic", "office"],
            description: "Billing care setting.",
          },
          units: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description: "Service units billed.",
          },
          billedCents: {
            type: "integer",
            minimum: 0,
            maximum: 50000000,
            description: "Optional billed amount in integer cents (e.g., 485000 for $4,850.00).",
          },
        },
      },
      execute: (args) => OracleApp.page.engine.lookupCptBenchmark(args),
    };
  }

  static ncciAction() {
    return {
      name: "check_ncci_unbundling",
      description:
        "Check an array of CPT/HCPCS codes from the same date of service for CMS NCCI Column-1/Column-2 unbundling conflicts and duplicate units. Changes nothing on the page.",
      effect: "read",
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
            description: "List of CPT/HCPCS codes on the same encounter.",
          },
        },
      },
      execute: (args) => OracleApp.page.engine.checkNcciUnbundling(args),
    };
  }

  static nsaAction() {
    return {
      name: "evaluate_nsa_protection",
      description:
        "Evaluate U.S. No Surprises Act (45 CFR § 149) balance-billing bans and uninsured Good Faith Estimate $400 dispute eligibility. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["encounterType"],
        properties: {
          encounterType: {
            type: "string",
            enum: ["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"],
            description: "Encounter classification.",
          },
          inNetworkFacility: { type: "boolean", description: "True if hospital/ASC is in-network." },
          providerInNetwork: { type: "boolean", description: "True if rendering clinician is in-network." },
          ancillaryService: { type: "boolean", description: "True for radiology, anesthesia, pathology, etc." },
          uninsuredOrSelfPay: { type: "boolean", description: "True if uninsured or self-pay." },
          signedConsentWaiver: { type: "boolean", description: "True if valid prior consent waiver signed." },
          gfeCents: { type: "integer", minimum: 0, description: "Good Faith Estimate in cents." },
          billedCents: { type: "integer", minimum: 0, description: "Actual billed total in cents." },
          billDateIso: { type: "string", format: "date", description: "Bill receipt date YYYY-MM-DD." },
        },
      },
      execute: (args) => OracleApp.page.engine.evaluateNsaProtection(args),
    };
  }

  static federalRegistryAction() {
    return {
      name: "lookup_federal_registry",
      description:
        "Look up live NIH/NLM NPI hospital organizations or federal HCPCS Level II codes (e.g., G0438, A0427) via direct public CORS API with offline fallback. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          registryType: {
            type: "string",
            enum: ["npi_org", "hcpcs"],
            description: "Target NIH/NLM registry: npi_org or hcpcs.",
          },
          query: {
            type: "string",
            minLength: 2,
            maxLength: 100,
            description: "Hospital name, 10-digit NPI, HCPCS code, or keyword.",
          },
          maxList: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            description: "Maximum results to return (default 5).",
          },
        },
      },
      execute: (args) => OracleApp.page.lookupFederalRegistry(args),
    };
  }

  static sealAttestationAction() {
    return {
      name: "seal_benchmark_attestation",
      description:
        "Seal a tamper-evident ECDSA P-256 + SHA-256 CMS benchmark attestation receipt. Call website_get_oracle_catalog again in the same turn first to pass current expectedVersion. Visitor must confirm.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code", "locality", "purpose", "expectedVersion"],
        properties: {
          code: {
            type: "string",
            enum: OracleApp.page.supportedCodes(),
            description: "CPT/HCPCS code to attest.",
          },
          locality: {
            type: "string",
            enum: OracleApp.page.supportedLocalities(),
            description: "GPCI locality key.",
          },
          setting: {
            type: "string",
            enum: ["hospital_facility", "outpatient_clinic", "office"],
            description: "Billing setting.",
          },
          purpose: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "Non-PII attestation purpose note.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Current oracle version read in this turn from website_get_oracle_catalog.",
          },
        },
      },
      execute: (args) => OracleApp.page.sealAttestation(args),
    };
  }
}

export const registerActions = OracleSiteActions.registerActions;
