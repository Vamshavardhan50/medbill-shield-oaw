import { OracleDataset } from "./oracle-data.js";
import { NlmClinicalClient } from "./nlm-client.js";
import { ReceiptSealer } from "../lib/oaw-guard-kit/index.mjs";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Format integer cents into USD display string (e.g., 18420 -> "$184.20").
 *
 * @param {number} cents
 * @returns {string}
 */
export function formatUsd(cents) {
  const safe = Number.isFinite(cents) ? cents : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(Math.round(safe));
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars.toLocaleString("en-US")}.${rem}`;
}

/**
 * Format a YYYY-MM-DD date string with both ISO and human weekday form.
 *
 * @param {Date} dateObj
 * @returns {{ iso: string, readable: string }}
 */
export function formatDatePair(dateObj) {
  const iso = dateObj.toISOString().slice(0, 10);
  const readable = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateObj);
  return { iso, readable };
}

/**
 * Deterministic CMS Medicare Fee Schedule, NCCI PTP, and No Surprises Act verification engine.
 * Can run both as the page's singleton (`OracleApp.page`) and as a fresh stateless store inside
 * the cross-origin `bridge/bridge-actions.js` iframe.
 */
export class OracleEngine {
  constructor() {
    this.version = 1;
    this.lastLookup = null;
    this.lastNcciCheck = null;
    this.lastNsaEvaluation = null;
    this.attestations = [];
    this._keyPair = null;
    this._lastChainHash = ReceiptSealer.GENESIS_HASH;
    this._clockFn = () => new Date();
  }

  /**
   * Deterministic test hook for pinning current date in automated tests.
   *
   * @param {() => Date} fn
   */
  setClock(fn) {
    this._clockFn = fn;
  }

  today() {
    return formatDatePair(this._clockFn());
  }

  static supportedCodes() {
    return Object.keys(OracleDataset.CPT_BENCHMARKS);
  }

  static supportedLocalities() {
    return Object.keys(OracleDataset.LOCALITIES);
  }

  /**
   * Read public page facts from HTML when running in a live page, or fall back to canonical constants.
   *
   * @returns {{ disclaimer: string, publishedAtNote: string }}
   */
  readPageFacts() {
    if (typeof document !== "undefined") {
      const disclaimerEl = document.querySelector("#oracle-disclaimer");
      const scopeEl = document.querySelector("#oracle-scope-note");
      if (disclaimerEl || scopeEl) {
        return {
          disclaimer: disclaimerEl?.textContent?.trim() || OracleDataset.SOURCE_NOTE,
          scopeNote:
            scopeEl?.textContent?.trim() ||
            "Public read-only CPT benchmarks, NCCI unbundling pairs, and 45 CFR § 149 rules. Accepts zero PII.",
        };
      }
    }
    return {
      disclaimer: OracleDataset.SOURCE_NOTE,
      scopeNote: "Public read-only CPT benchmarks, NCCI unbundling pairs, and 45 CFR § 149 rules. Accepts zero PII.",
    };
  }

  /**
   * Return the complete public oracle catalog and current workbench snapshot.
   *
   * @returns {object}
   */
  getCatalog() {
    const today = this.today();
    const facts = this.readPageFacts();
    return {
      ok: true,
      version: this.version,
      todayIso: today.iso,
      todayReadable: today.readable,
      sourceNote: facts.disclaimer,
      scopeNote: facts.scopeNote,
      supportedCodes: Object.values(OracleDataset.CPT_BENCHMARKS).map((entry) => ({
        code: entry.code,
        category: entry.category,
        description: entry.description,
        medicareNonFacility: formatUsd(entry.medicareNonFacilityCents),
        medicareNonFacilityCents: entry.medicareNonFacilityCents,
        hospitalFacility: formatUsd(entry.hospitalApcFacilityCents),
        hospitalFacilityCents: entry.hospitalApcFacilityCents,
        mueLimit: entry.mueLimit,
      })),
      localities: Object.values(OracleDataset.LOCALITIES),
      ncciRuleCount: OracleDataset.NCCI_PAIRS.length,
      nsaRuleIds: Object.keys(OracleDataset.NSA_RULES),
      lastLookup: this.lastLookup,
      lastNcciCheck: this.lastNcciCheck,
      lastNsaEvaluation: this.lastNsaEvaluation,
      attestationCount: this.attestations.length,
      latestAttestation: this.attestations.at(-1) || null,
    };
  }

  /**
   * Look up deterministic CMS MPFS/OPPS benchmark rate for one CPT/HCPCS code.
   *
   * @param {{ code: string, locality?: string, setting?: string, billedCents?: number, units?: number }} args
   * @returns {object}
   */
  lookupCptBenchmark(args = {}) {
    const code = String(args.code || "").trim().toUpperCase();
    const entry = OracleDataset.CPT_BENCHMARKS[code];
    if (!entry) {
      return {
        ok: false,
        field: "code",
        reason: `CPT/HCPCS code "${code || "(blank)"}" is not in the CMS reference schedule. Pick one of ${OracleEngine.supportedCodes().length} supported codes.`,
      };
    }

    const localityKey = String(args.locality || "national").trim();
    const locality = OracleDataset.LOCALITIES[localityKey];
    if (!locality) {
      return {
        ok: false,
        field: "locality",
        reason: `Locality "${localityKey}" is invalid. Supported localities: ${OracleEngine.supportedLocalities().join(", ")}.`,
      };
    }

    const setting = String(args.setting || "outpatient_clinic").trim().toLowerCase();
    if (!["outpatient_clinic", "hospital_facility", "office"].includes(setting)) {
      return {
        ok: false,
        field: "setting",
        reason: `Setting "${setting}" must be outpatient_clinic, hospital_facility, or office.`,
      };
    }

    const units = args.units === undefined ? 1 : Number(args.units);
    if (!Number.isInteger(units) || units < 1 || units > 100) {
      return {
        ok: false,
        field: "units",
        reason: "Units must be a whole integer between 1 and 100.",
      };
    }

    let baseRateCents = entry.medicareNonFacilityCents;
    if (setting === "hospital_facility") {
      baseRateCents = entry.hospitalApcFacilityCents;
    }

    const unitMedicareCents = Math.round(baseRateCents * locality.gpci);
    const totalMedicareCents = unitMedicareCents * units;
    const mueExceeded = units > entry.mueLimit;

    const result = {
      ok: true,
      code: entry.code,
      category: entry.category,
      description: entry.description,
      locality: locality.id,
      localityLabel: locality.label,
      gpciMultiplier: locality.gpci,
      setting,
      units,
      unitMedicareCents,
      unitMedicareFormatted: formatUsd(unitMedicareCents),
      totalMedicareCents,
      totalMedicareFormatted: formatUsd(totalMedicareCents),
      mueLimit: entry.mueLimit,
      mueExceeded,
      preventiveAcaZeroCost: entry.preventiveAcaZeroCost,
      citation: entry.citation,
    };

    if (args.billedCents !== undefined && args.billedCents !== null) {
      const billedCents = Number(args.billedCents);
      if (!Number.isInteger(billedCents) || billedCents < 0 || billedCents > 50000000) {
        return {
          ok: false,
          field: "billedCents",
          reason: "billedCents must be a non-negative integer in cents (e.g., 285000 for $2,850.00).",
        };
      }
      const markupMultiple =
        totalMedicareCents > 0 ? Number((billedCents / totalMedicareCents).toFixed(2)) : null;
      const varianceCents = billedCents - totalMedicareCents;
      result.billedCents = billedCents;
      result.billedFormatted = formatUsd(billedCents);
      result.markupMultiple = markupMultiple;
      result.varianceCents = varianceCents;
      result.varianceFormatted = formatUsd(varianceCents);
      result.excessiveMarkupFlag = markupMultiple !== null && markupMultiple >= 3.0;
    }

    this.lastLookup = result;
    return result;
  }

  /**
   * Check a list of CPT/HCPCS codes billed on the same encounter for CMS NCCI PTP unbundling conflicts.
   *
   * @param {{ codes: string[] }} args
   * @returns {object}
   */
  checkNcciUnbundling(args = {}) {
    if (!Array.isArray(args.codes) || args.codes.length === 0) {
      return {
        ok: false,
        field: "codes",
        reason: "Provide at least one CPT/HCPCS code array to check NCCI unbundling.",
      };
    }

    const normalized = args.codes.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean);
    if (normalized.length === 0) {
      return {
        ok: false,
        field: "codes",
        reason: "CPT code list contains no valid non-empty codes.",
      };
    }

    const codeSet = new Set(normalized);
    const conflicts = [];
    let estimatedBundledOverchargeCents = 0;

    for (const pair of OracleDataset.NCCI_PAIRS) {
      if (codeSet.has(pair.column1) && codeSet.has(pair.column2)) {
        const col2Entry = OracleDataset.CPT_BENCHMARKS[pair.column2];
        const refCents = col2Entry ? col2Entry.medicareNonFacilityCents : 0;
        estimatedBundledOverchargeCents += refCents;
        conflicts.push({
          column1Code: pair.column1,
          column2Code: pair.column2,
          modifierAllowed: pair.modifierAllowed,
          estimatedMedicareImpactCents: refCents,
          estimatedMedicareImpactFormatted: formatUsd(refCents),
          reason: pair.reason,
          citation: pair.citation,
        });
      }
    }

    // Also flag exact duplicate code appearances in the same encounter list
    const counts = new Map();
    for (const c of normalized) {
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    const duplicates = [];
    for (const [code, count] of counts.entries()) {
      const entry = OracleDataset.CPT_BENCHMARKS[code];
      if (count > 1) {
        duplicates.push({
          code,
          count,
          mueLimit: entry ? entry.mueLimit : null,
          exceedsMue: entry ? count > entry.mueLimit : false,
        });
      }
    }

    const evaluation = {
      ok: true,
      checkedCodes: normalized,
      conflictCount: conflicts.length,
      conflicts,
      duplicateCount: duplicates.length,
      duplicates,
      estimatedBundledOverchargeCents,
      estimatedBundledOverchargeFormatted: formatUsd(estimatedBundledOverchargeCents),
      hasViolations: conflicts.length > 0 || duplicates.some((d) => d.exceedsMue),
    };
    this.lastNcciCheck = evaluation;
    return evaluation;
  }

  /**
   * Deterministically evaluate U.S. No Surprises Act (45 CFR § 149) and GFE $400 dispute eligibility.
   *
   * @param {object} args
   * @returns {object}
   */
  evaluateNsaProtection(args = {}) {
    const encounterType = String(args.encounterType || "").trim().toLowerCase();
    if (!["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"].includes(encounterType)) {
      return {
        ok: false,
        field: "encounterType",
        reason: "encounterType must be emergency, scheduled_facility, air_ambulance, or outpatient_office.",
      };
    }

    const inNetworkFacility = Boolean(args.inNetworkFacility);
    const providerInNetwork = Boolean(args.providerInNetwork);
    const ancillaryService = Boolean(args.ancillaryService);
    const uninsuredOrSelfPay = Boolean(args.uninsuredOrSelfPay);
    const signedConsentWaiver = Boolean(args.signedConsentWaiver);

    let gfeCents = null;
    if (args.gfeCents !== undefined && args.gfeCents !== null) {
      gfeCents = Number(args.gfeCents);
      if (!Number.isInteger(gfeCents) || gfeCents < 0) {
        return { ok: false, field: "gfeCents", reason: "gfeCents must be a non-negative integer in cents." };
      }
    }

    let billedCents = null;
    if (args.billedCents !== undefined && args.billedCents !== null) {
      billedCents = Number(args.billedCents);
      if (!Number.isInteger(billedCents) || billedCents < 0) {
        return { ok: false, field: "billedCents", reason: "billedCents must be a non-negative integer in cents." };
      }
    }

    let deadlineInfo = null;
    if (args.billDateIso !== undefined && args.billDateIso !== null && String(args.billDateIso).trim() !== "") {
      const iso = String(args.billDateIso).trim();
      if (!ISO_DATE_RE.test(iso)) {
        return { ok: false, field: "billDateIso", reason: "billDateIso must use YYYY-MM-DD format." };
      }
      const parsed = new Date(`${iso}T12:00:00Z`);
      if (Number.isNaN(parsed.getTime())) {
        return { ok: false, field: "billDateIso", reason: "billDateIso is not a valid calendar date." };
      }
      const deadlineDate = new Date(parsed.getTime() + 120 * 86400 * 1000);
      const formattedDeadline = formatDatePair(deadlineDate);
      const daysRemaining = Math.ceil((deadlineDate.getTime() - this._clockFn().getTime()) / 86400000);
      deadlineInfo = {
        billDateIso: iso,
        ppdrDeadlineIso: formattedDeadline.iso,
        ppdrDeadlineReadable: formattedDeadline.readable,
        daysRemaining,
        windowOpen: daysRemaining >= 0,
      };
    }

    const triggers = [];
    if (encounterType === "emergency" && !providerInNetwork && !uninsuredOrSelfPay) {
      triggers.push({
        ruleId: "emergency",
        ...OracleDataset.NSA_RULES.emergency,
        waiverValid: false,
        note: "Emergency care cannot be waived out of No Surprises Act protections.",
      });
    }

    if (
      encounterType === "scheduled_facility" &&
      inNetworkFacility &&
      !providerInNetwork &&
      !uninsuredOrSelfPay
    ) {
      if (ancillaryService || !signedConsentWaiver) {
        triggers.push({
          ruleId: "ancillary_at_in_network_facility",
          ...OracleDataset.NSA_RULES.ancillary_at_in_network_facility,
          waiverValid: false,
          note: ancillaryService
            ? "Ancillary specialists (radiology, anesthesia, pathology, etc.) are barred from requesting notice-and-consent waivers under 45 CFR § 149.420(b)."
            : "Without a timely, compliant written notice-and-consent waiver signed >= 72h prior, balance billing is prohibited.",
        });
      }
    }

    if (encounterType === "air_ambulance" && !providerInNetwork && !uninsuredOrSelfPay) {
      triggers.push({
        ruleId: "air_ambulance",
        ...OracleDataset.NSA_RULES.air_ambulance,
        waiverValid: false,
      });
    }

    let gfeVarianceCents = null;
    if (uninsuredOrSelfPay && gfeCents !== null && billedCents !== null) {
      gfeVarianceCents = billedCents - gfeCents;
      if (gfeVarianceCents >= OracleDataset.NSA_RULES.gfe_overrun_400.thresholdCents) {
        triggers.push({
          ruleId: "gfe_overrun_400",
          ...OracleDataset.NSA_RULES.gfe_overrun_400,
          gfeFormatted: formatUsd(gfeCents),
          billedFormatted: formatUsd(billedCents),
          varianceCents: gfeVarianceCents,
          varianceFormatted: formatUsd(gfeVarianceCents),
        });
      }
    }

    const evaluation = {
      ok: true,
      protectedByNoSurprisesAct: triggers.length > 0,
      triggerCount: triggers.length,
      triggers,
      gfeVarianceCents,
      gfeVarianceFormatted: gfeVarianceCents !== null ? formatUsd(gfeVarianceCents) : null,
      deadline: deadlineInfo,
      recommendedAction:
        triggers.length > 0
          ? "Request formal QPA/PPDR billing adjustment citing the applicable 45 CFR § 149 section; withhold balance-billed amounts while in dispute."
          : "No automatic 45 CFR § 149 trigger matched these encounter parameters; review CPT benchmarks and NCCI bundling rules.",
    };
    this.lastNsaEvaluation = evaluation;
    return evaluation;
  }

  /**
   * Read-only validation check for sealing a benchmark attestation receipt (`irreversible`).
   * Used both by `sealBenchmarkAttestation` and `AssistantMount.reviewDetails` in `site.js`.
   *
   * @param {object} args
   * @returns {object}
   */
  checkAttestationParams(args = {}) {
    const code = String(args.code || "").trim().toUpperCase();
    const entry = OracleDataset.CPT_BENCHMARKS[code];
    if (!entry) {
      return {
        ok: false,
        field: "code",
        reason: `CPT/HCPCS code "${code || "(blank)"}" is not supported for benchmark attestation.`,
      };
    }

    const localityKey = String(args.locality || "national").trim();
    const locality = OracleDataset.LOCALITIES[localityKey];
    if (!locality) {
      return {
        ok: false,
        field: "locality",
        reason: `Locality "${localityKey}" is not recognized.`,
      };
    }

    const purpose = String(args.purpose || "").trim();
    if (purpose.length < 4 || purpose.length > 160) {
      return {
        ok: false,
        field: "purpose",
        reason: "Attestation purpose must be between 4 and 160 characters.",
      };
    }

    if (args.expectedVersion !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Oracle state changed (expected version ${args.expectedVersion}, current version ${this.version}). Read the catalog again before sealing.`,
      };
    }

    const setting = String(args.setting || "outpatient_clinic").trim().toLowerCase();
    if (!["outpatient_clinic", "hospital_facility", "office"].includes(setting)) {
      return { ok: false, field: "setting", reason: `Invalid setting "${setting}".` };
    }

    const baseRate = setting === "hospital_facility" ? entry.hospitalApcFacilityCents : entry.medicareNonFacilityCents;
    const allowedCents = Math.round(baseRate * locality.gpci);

    return {
      ok: true,
      code: entry.code,
      description: entry.description,
      locality: locality.id,
      localityLabel: locality.label,
      setting,
      allowedCents,
      allowedFormatted: formatUsd(allowedCents),
      citation: entry.citation,
      purpose,
    };
  }

  /**
   * Seal an ECDSA P-256 + SHA-256 signed CMS benchmark attestation (`irreversible`).
   *
   * @param {object} args
   * @returns {Promise<object>}
   */
  async sealBenchmarkAttestation(args = {}) {
    const check = this.checkAttestationParams(args);
    if (!check.ok) {
      return check;
    }

    if (!this._keyPair) {
      this._keyPair = await ReceiptSealer.generateKeyPair();
    }

    const attestationId = `CMS-ATT-${String(this.attestations.length + 1).padStart(4, "0")}`;
    const payload = {
      attestationId,
      code: check.code,
      description: check.description,
      locality: check.locality,
      setting: check.setting,
      medicareAllowedCents: check.allowedCents,
      medicareAllowedFormatted: check.allowedFormatted,
      citation: check.citation,
      purpose: check.purpose,
    };

    const receipt = await ReceiptSealer.seal(payload, {
      keyPair: this._keyPair,
      previousChainHash: this._lastChainHash,
      issuedAt: this._clockFn().toISOString(),
      issuer: "cms-rate-oracle",
    });

    this._lastChainHash = receipt.chainHash;
    this.attestations.push(receipt);
    this.version += 1;

    return {
      ok: true,
      attestationId,
      version: this.version,
      chainHash: receipt.chainHash,
      payloadHash: receipt.payloadHash,
      medicareAllowedFormatted: check.allowedFormatted,
      citation: check.citation,
      receipt,
    };
  }

  /**
   * Look up a hospital NPI or federal HCPCS Level II code via NIH/NLM Clinical Tables CORS API.
   * Accepts zero patient PII and falls back cleanly when offline.
   *
   * @param {{ registryType?: string, query: string, maxList?: number, offlineOnly?: boolean }} args
   * @returns {Promise<object>}
   */
  async lookupFederalRegistry(args = {}) {
    const registryType = String(args.registryType || "npi_org").trim().toLowerCase();
    const query = String(args.query || "").trim();
    const maxList = args.maxList === undefined ? 5 : Number(args.maxList);

    if (registryType === "npi_org" || registryType === "npi") {
      return await NlmClinicalClient.lookupNpiOrganization(query, {
        maxList,
        offlineOnly: Boolean(args.offlineOnly),
      });
    }
    if (registryType === "hcpcs" || registryType === "hcpcs_level2") {
      return await NlmClinicalClient.lookupHcpcsLevel2(query, {
        maxList,
        offlineOnly: Boolean(args.offlineOnly),
      });
    }
    return {
      ok: false,
      field: "registryType",
      reason: `registryType "${registryType}" must be "npi_org" or "hcpcs".`,
    };
  }

  static PPDR_CATEGORIES = [
    "emergency_balance_bill",
    "ancillary_oon_waiver_invalid",
    "gfe_self_pay_overrun_400",
    "air_ambulance_balance_bill",
  ];

  /**
   * Validate non-PII arguments for opening the cross-origin NSA/PPDR registration window.
   *
   * @param {object} args
   * @returns {string} Empty string if valid, otherwise human-readable refusal reason.
   */
  problemForPpdrFiling(args = {}) {
    const category = String(args.disputeCategory || "").trim();
    if (!OracleEngine.PPDR_CATEGORIES.includes(category)) {
      return `Unsupported disputeCategory "${category || "(blank)"}". Pick one of: ${OracleEngine.PPDR_CATEGORIES.join(", ")}.`;
    }
    const code = String(args.code || "").trim().toUpperCase();
    if (!OracleDataset.CPT_BENCHMARKS[code]) {
      return `CPT/HCPCS code "${code || "(blank)"}" is not in the CMS benchmark catalog.`;
    }
    const locality = String(args.locality || "national").trim();
    if (!OracleDataset.LOCALITIES[locality]) {
      return `Locality "${locality}" is invalid.`;
    }
    const billedCents = Number(args.billedCents);
    const fairCents = Number(args.fairBenchmarkCents);
    if (!Number.isInteger(billedCents) || billedCents <= 0 || billedCents > 50000000) {
      return "billedCents must be a positive integer in cents.";
    }
    if (!Number.isInteger(fairCents) || fairCents < 0 || fairCents > billedCents) {
      return "fairBenchmarkCents must be an integer between 0 and billedCents.";
    }
    if (billedCents - fairCents < 100) {
      return "Disputed variance must be at least $1.00 (100 cents) to initiate a filing.";
    }
    const billDate = String(args.billDateIso || "").trim();
    if (!ISO_DATE_RE.test(billDate)) {
      return "billDateIso must use YYYY-MM-DD format.";
    }
    return "";
  }

  /**
   * Build zero-PII summary lines shown inside Origin B's isolated WriteWindow before confirmation.
   *
   * @param {object} args
   * @returns {string[]}
   */
  ppdrSummaryLines(args = {}) {
    const code = String(args.code || "").trim().toUpperCase();
    const locality = OracleDataset.LOCALITIES[args.locality || "national"]?.label || args.locality;
    const varianceCents = Number(args.billedCents) - Number(args.fairBenchmarkCents);
    return [
      `Dispute Pathway: ${args.disputeCategory}`,
      `Reference Code & Locality: CPT/HCPCS ${code} (${locality})`,
      `Billed vs. CMS/QPA Target: ${formatUsd(args.billedCents)} billed vs. ${formatUsd(args.fairBenchmarkCents)} target (disputed variance: ${formatUsd(varianceCents)})`,
      `Bill Receipt Date: ${args.billDateIso}`,
      "Privacy Boundary: Your name, email, and insurer/claim number stay solely inside this CMS Rate Oracle window and are NEVER sent back to the calling assistant.",
    ];
  }

  /**
   * Validate visitor-supplied confidential details inside Origin B's WriteWindow.
   *
   * @param {{ fullName?: string, contactEmail?: string, claimReference?: string }} details
   * @returns {Record<string, string>}
   */
  ppdrDetailErrors(details = {}) {
    const errors = {};
    const name = String(details.fullName || "").trim();
    const email = String(details.contactEmail || "").trim();
    const claimRef = String(details.claimReference || "").trim();
    if (name.length < 2 || name.length > 80) {
      errors.fullName = "Enter your full name (2-80 characters).";
    }
    if (!EMAIL_RE.test(email) || email.length > 120) {
      errors.contactEmail = "Enter a valid email address for filing confirmation.";
    }
    if (claimRef.length < 4 || claimRef.length > 60) {
      errors.claimReference = "Enter your internal claim or statement reference ID (4-60 chars).";
    }
    return errors;
  }

  /**
   * Complete the isolated PPDR filing and return a strictly non-PII reference + cryptographic proof.
   *
   * @param {object} args
   * @param {object} _visitorDetails
   * @returns {Promise<object>}
   */
  async submitPpdrFiling(args, _visitorDetails) {
    if (!this._keyPair) {
      this._keyPair = await ReceiptSealer.generateKeyPair();
    }
    const code = String(args.code || "").trim().toUpperCase();
    const varianceCents = Number(args.billedCents) - Number(args.fairBenchmarkCents);
    const filingNumber = `NSA-PPDR-2026-${String(this.attestations.length + 1041).padStart(5, "0")}`;
    const summary = `${args.disputeCategory} filing drafted for CPT ${code} (${args.locality}, variance ${formatUsd(varianceCents)}, bill ${args.billDateIso})`;
    const receipt = await ReceiptSealer.seal(
      {
        filingNumber,
        disputeCategory: args.disputeCategory,
        code,
        locality: args.locality,
        billedCents: args.billedCents,
        fairBenchmarkCents: args.fairBenchmarkCents,
        varianceCents,
        billDateIso: args.billDateIso,
        summary,
      },
      {
        keyPair: this._keyPair,
        previousChainHash: this._lastChainHash,
        issuedAt: this._clockFn().toISOString(),
        issuer: "cms-rate-oracle-ppdr-window",
      }
    );
    this._lastChainHash = receipt.chainHash;
    this.attestations.push(receipt);
    this.version += 1;
    return {
      reference: filingNumber,
      summary,
      chainHash: receipt.chainHash,
      payloadHash: receipt.payloadHash,
    };
  }
}

/**
 * Page wrapper exposing the singleton `OracleApp.page` shared by manual buttons and `site-actions.js`.
 */
export class OracleApp {
  static page = new OracleApp();

  constructor() {
    this.engine = new OracleEngine();
    this.onStateChange = null;
  }

  setClock(fn) {
    this.engine.setClock(fn);
  }

  supportedCodes() {
    return OracleEngine.supportedCodes();
  }

  supportedLocalities() {
    return OracleEngine.supportedLocalities();
  }

  getState() {
    return this.engine.getCatalog();
  }

  lookupBenchmark(args) {
    const res = this.engine.lookupCptBenchmark(args);
    if (res.ok) {
      this.onStateChange?.("lookup", res);
    }
    return res;
  }

  checkNcci(args) {
    const res = this.engine.checkNcciUnbundling(args);
    if (res.ok) {
      this.onStateChange?.("ncci", res);
    }
    return res;
  }

  evaluateNsa(args) {
    const res = this.engine.evaluateNsaProtection(args);
    if (res.ok) {
      this.onStateChange?.("nsa", res);
    }
    return res;
  }

  async lookupFederalRegistry(args) {
    const res = await this.engine.lookupFederalRegistry(args);
    if (res.ok) {
      this.onStateChange?.("nlm", res);
    }
    return res;
  }

  checkAttestation(args) {
    return this.engine.checkAttestationParams(args);
  }

  async sealAttestation(args) {
    const res = await this.engine.sealBenchmarkAttestation(args);
    if (res.ok) {
      this.onStateChange?.("attestation", res);
    }
    return res;
  }
}
