import { AuditEngine, ShieldApp } from "./js/audit-engine.js";
import { DualActionBridge } from "./lib/oaw-guard-kit/index.mjs";

/**
 * Registers MedBill Shield site actions with OAW and WebMCP (when supported).
 * Tool descriptions are kept concise to stay well inside the 16k prompt+tools budget.
 */
export class ShieldSiteActions {
  static registerActions(actions) {
    const bridge = new DualActionBridge();
    bridge.registerAll(actions, [
      ShieldSiteActions.readStateAction(),
      ShieldSiteActions.statelessAuditAction(),
      ShieldSiteActions.loadScenarioAction(),
      ShieldSiteActions.auditBillAction(),
      ShieldSiteActions.addLineAction(),
      ShieldSiteActions.redactPiiAction(),
      ShieldSiteActions.surfaceModeAction(),
      ShieldSiteActions.sealDossierAction(),
    ]);
  }

  static readStateAction() {
    return {
      name: "get_bill_state",
      description:
        "Read the sanitized bill audit, findings, Medicare benchmarks, NSA deadlines, version, savings cents, and CMS Rate Oracle link (zero raw PHI). Call before answering or sealing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ShieldApp.page.getState(),
    };
  }

  static statelessAuditAction() {
    return {
      name: "audit_anonymized_cpt_lines",
      description:
        "Run a read-only deterministic audit on anonymized CPT lines without changing page state.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lines"],
        properties: {
          locality: { type: "string", enum: ShieldApp.page.supportedLocalities() },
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
        const fresh = new AuditEngine();
        const res = fresh.auditBillLines({
          locality: args.locality || "national",
          setting: args.setting || "hospital_facility",
          encounterType: "outpatient_office",
          lines: args.lines,
        });
        return res.ok ? res.audit : res;
      },
    };
  }

  static loadScenarioAction() {
    return {
      name: "load_sample_bill",
      description:
        "Call only when the visitor asks to switch to a built-in synthetic sample bill scenario and quarantine its PHI locally.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: ShieldApp.page.supportedScenarios(),
            description: "Built-in sample bill scenario ID.",
          },
        },
      },
      execute: (args) => ShieldApp.page.loadScenario(args),
    };
  }

  static auditBillAction() {
    return {
      name: "audit_bill_lines",
      description:
        "Call only when the visitor asks to replace/audit bill lines or pasted text. Redacts PHI into local sly_data and updates the visible audit.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          hospitalName: { type: "string", minLength: 2, maxLength: 120 },
          locality: { type: "string", enum: ShieldApp.page.supportedLocalities() },
          setting: { type: "string", enum: ["hospital_facility", "outpatient_clinic", "office"] },
          encounterType: { type: "string", enum: ["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"] },
          inNetworkFacility: { type: "boolean" },
          providerInNetwork: { type: "boolean" },
          ancillaryService: { type: "boolean" },
          uninsuredOrSelfPay: { type: "boolean" },
          gfeCents: { type: "integer", minimum: 0 },
          billDateIso: { type: "string", format: "date" },
          rawText: { type: "string", minLength: 3, maxLength: 8000 },
        },
      },
      execute: (args) => ShieldApp.page.auditBillLines(args),
    };
  }

  static addLineAction() {
    return {
      name: "add_bill_line",
      description:
        "Call only when the visitor asks to append one CPT line item to the active bill.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code", "billedCents"],
        properties: {
          code: { type: "string", enum: ShieldApp.page.supportedCodes() },
          billedCents: { type: "integer", minimum: 1, maximum: 50000000 },
          units: { type: "integer", minimum: 1, maximum: 100 },
          dateOfService: { type: "string", format: "date" },
        },
      },
      execute: (args) => ShieldApp.page.addBillLine(args),
    };
  }

  static redactPiiAction() {
    return {
      name: "redact_patient_pii",
      description:
        "Call only when the visitor asks to redact raw bill text. Quarantines PHI into local sly_data (never returned to model).",
      effect: "write",
      slyData: {
        writes: ["patient_name", "patient_mrn", "patient_dob", "insurance_id"],
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["rawText"],
        properties: {
          rawText: { type: "string", minLength: 1, maxLength: 8000 },
          patientName: { type: "string", minLength: 2, maxLength: 80 },
        },
      },
      execute: (args) => ShieldApp.page.redactPatientPii(args),
    };
  }

  static surfaceModeAction() {
    return {
      name: "set_surface_mode",
      description:
        "Call only when the visitor asks to adapt layout mode, detail tier, or undo layout adaptation.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          action: { type: "string", enum: ["apply", "undo"] },
          mode: { type: "string", enum: ["standard", "savings_review", "urgent_dispute", "specialist_coding"] },
          readingTier: { type: "string", enum: ["plain", "technical"] },
        },
      },
      execute: (args) => ShieldApp.page.setSurfaceMode(args),
    };
  }

  static sealDossierAction() {
    return {
      name: "seal_dispute_dossier",
      description:
        "Seal an ECDSA P-256 + SHA-256 dispute packet. Call website_get_bill_state in this same turn first for expectedVersion and expectedSavingsCents. Visitor confirms.",
      effect: "irreversible",
      slyData: {
        writes: ["dispute_seal_id"],
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["disputeType", "hospitalName", "expectedVersion", "expectedSavingsCents"],
        properties: {
          disputeType: {
            type: "string",
            enum: ["nsa_balance_billing", "gfe_ppdr_400", "itemized_overcharge_audit"],
          },
          hospitalName: { type: "string", minLength: 1, maxLength: 160 },
          expectedVersion: { type: "integer", minimum: 0 },
          expectedSavingsCents: { type: "integer", minimum: 0 },
        },
      },
      execute: (args) => ShieldApp.page.sealDisputeDossier(args),
    };
  }
}

export const registerActions = ShieldSiteActions.registerActions;
