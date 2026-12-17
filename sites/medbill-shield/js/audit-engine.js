import { AuditDataset } from "./audit-data.js";
import { NlmClinicalClient } from "./nlm-client.js";
import { ORIGIN_CONFIG } from "./origin-config.js";
import {
  AdaptiveSurface,
  OutputInjectionGuard,
  PiiEgressGuard,
  ReceiptSealer,
} from "../lib/oaw-guard-kit/index.mjs";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function formatUsd(cents) {
  const safe = Number.isFinite(cents) ? cents : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(Math.round(safe));
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars.toLocaleString("en-US")}.${rem}`;
}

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
 * Deterministic medical bill & EOB auditing engine.
 * Keeps all PHI inside browser-local `slyVault`, evaluates duplicate CPT lines,
 * NCCI PTP unbundling, CMS Medicare fee multiples, and 45 CFR § 149 No Surprises Act
 * protections in code, and seals ECDSA P-256 + SHA-256 dispute dossiers.
 */
export class AuditEngine {
  constructor() {
    this.version = 1;
    this._clockFn = () => new Date();
    this._keyPair = null;
    this._lastChainHash = ReceiptSealer.GENESIS_HASH;
    this.slyVault = {};
    this.surface = new AdaptiveSurface({
      mode: "standard",
      readingTier: "plain",
      highlightBanner: null,
    });
    this.sealedDossiers = [];
    this.scenarioId = "er_surprise_bill";
    this.hospitalName = AuditDataset.SCENARIOS.er_surprise_bill.hospitalName;
    this.locality = "CA-SF";
    this.setting = "hospital_facility";
    this.encounterType = "emergency";
    this.inNetworkFacility = true;
    this.providerInNetwork = false;
    this.ancillaryService = true;
    this.uninsuredOrSelfPay = false;
    this.signedConsentWaiver = false;
    this.gfeCents = null;
    this.billDateIso = "2026-12-01";
    this.sanitizedText = "";
    this.redactionCount = 0;
    this.securityWarnings = [];
    this.lastNpiLookup = null;
    this.lines = [];
    this.currentAudit = null;

    this.loadScenario({ scenarioId: "er_surprise_bill" });
  }

  setClock(fn) {
    this._clockFn = fn;
    this.recomputeAudit();
  }

  today() {
    return formatDatePair(this._clockFn());
  }

  static supportedCodes() {
    return Object.keys(AuditDataset.CPT_REFERENCE);
  }

  static supportedLocalities() {
    return Object.keys(AuditDataset.LOCALITIES);
  }

  static supportedScenarios() {
    return Object.keys(AuditDataset.SCENARIOS);
  }

  /**
   * Read public page facts (disclaimer + CMS Rate Oracle link href) from live HTML when available.
   */
  readPageFacts() {
    let oracleLink = ORIGIN_CONFIG.oraclePageUrl;
    let disclaimer = AuditDataset.DISCLAIMER;
    if (typeof document !== "undefined") {
      const linkEl = document.querySelector("#oracle-partner-link");
      if (linkEl?.getAttribute("href")) {
        oracleLink = linkEl.href || linkEl.getAttribute("href");
      }
      const discEl = document.querySelector("#shield-disclaimer");
      if (discEl?.textContent?.trim()) {
        disclaimer = discEl.textContent.trim();
      }
    }
    return {
      oraclePageUrl: oracleLink,
      oracleNetworkUrl: ORIGIN_CONFIG.oracleNetworkUrl,
      disclaimer,
    };
  }

  /**
   * Parse sanitized text lines for CPT/HCPCS codes and USD dollar amounts.
   *
   * @param {string} sanitizedText
   * @param {string} fallbackDos
   * @returns {Array<object>}
   */
  static parseLinesFromText(sanitizedText, fallbackDos = "2026-12-01") {
    const out = [];
    const rawLines = String(sanitizedText || "").split(/\r?\n/);
    for (const line of rawLines) {
      const codeMatch = line.match(/\b((?:99\d{3}|8\d{4}|7\d{4}|4\d{4}|3\d{4}|2\d{4}|1\d{4}|[AG]\d{4}))\b/i);
      const priceMatch = line.match(/\$\s*([0-9][0-9,]*(?:\.\d{1,2})?)/);
      if (!codeMatch || !priceMatch) {
        continue;
      }
      const code = codeMatch[1].toUpperCase();
      const amount = Number(priceMatch[1].replace(/,/g, ""));
      if (!Number.isFinite(amount) || amount < 0) {
        continue;
      }
      const dosMatch = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      out.push({
        code,
        billedCents: Math.round(amount * 100),
        units: 1,
        dateOfService: dosMatch ? dosMatch[1] : fallbackDos,
        note: line.replace(priceMatch[0], "").trim().slice(0, 80),
      });
    }
    return out;
  }

  /**
   * Scan untrusted input via OutputInjectionGuard (stripping BiDi/Tag stego & neutralizing prompt injections)
   * then redact PHI via PiiEgressGuard into browser-local `slyVault`.
   * Never returns raw PHI inside `sanitizedText`.
   */
  redactIntoVault(rawText, knownNames = [], resetVault = false) {
    const scan = OutputInjectionGuard.scanUntrustedText(String(rawText || ""));
    this.securityWarnings = scan.findings.map((f) => f.detail);
    const res = PiiEgressGuard.redact(scan.cleanedText, {
      knownNames,
      existingVault: resetVault ? {} : this.slyVault,
    });
    this.slyVault = res.slyData;
    this.sanitizedText = res.sanitizedText;
    this.redactionCount = res.count;
    return {
      ...res,
      securityWarnings: this.securityWarnings.slice(),
      hadStego: scan.findings.some((f) => f.kind === "bidi_trojan_source" || f.kind === "unicode_tag_stego"),
      injectionNeutralized: scan.findings.some((f) => f.kind === "prompt_injection"),
    };
  }

  /**
   * Load one of the built-in sample clinical billing scenarios.
   */
  loadScenario(args = {}) {
    const id = String(args.scenarioId || "").trim();
    const scenario = AuditDataset.SCENARIOS[id];
    if (!scenario) {
      return {
        ok: false,
        field: "scenarioId",
        reason: `Unknown scenario "${id}". Choose one of: ${AuditEngine.supportedScenarios().join(", ")}.`,
      };
    }

    this.slyVault = {};
    this.scenarioId = scenario.id;
    this.hospitalName = scenario.hospitalName;
    this.locality = scenario.locality;
    this.setting = scenario.setting;
    this.encounterType = scenario.encounterType;
    this.inNetworkFacility = scenario.inNetworkFacility;
    this.providerInNetwork = scenario.providerInNetwork;
    this.ancillaryService = scenario.ancillaryService;
    this.uninsuredOrSelfPay = scenario.uninsuredOrSelfPay;
    this.signedConsentWaiver = scenario.signedConsentWaiver;
    this.gfeCents = scenario.gfeCents;
    this.billDateIso = scenario.billDateIso;
    this.lines = scenario.lines.map((l) => ({ ...l }));

    this.redactIntoVault(scenario.rawText);
    this.recomputeAudit();
    this.adaptSurfaceFromAudit("Loaded scenario");
    this.version += 1;

    return { ok: true, version: this.version, audit: this.currentAudit };
  }

  /**
   * Ingest custom bill text and/or structured line items, quarantine PHI in `slyVault`, and run deterministic audit.
   */
  auditBillLines(args = {}) {
    const locality = args.locality ? String(args.locality).trim() : this.locality;
    if (!AuditDataset.LOCALITIES[locality]) {
      return { ok: false, field: "locality", reason: `Invalid locality "${locality}".` };
    }

    const setting = args.setting ? String(args.setting).trim().toLowerCase() : this.setting;
    if (!["hospital_facility", "outpatient_clinic", "office"].includes(setting)) {
      return { ok: false, field: "setting", reason: `Invalid setting "${setting}".` };
    }

    const encounterType = args.encounterType ? String(args.encounterType).trim().toLowerCase() : this.encounterType;
    if (!["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"].includes(encounterType)) {
      return { ok: false, field: "encounterType", reason: `Invalid encounterType "${encounterType}".` };
    }

    if (args.billDateIso && !ISO_DATE_RE.test(String(args.billDateIso).trim())) {
      return { ok: false, field: "billDateIso", reason: "billDateIso must be YYYY-MM-DD." };
    }

    let nextSanitized = this.sanitizedText;
    if (typeof args.rawText === "string" && args.rawText.trim() !== "") {
      const red = this.redactIntoVault(args.rawText, args.knownNames || [], true);
      nextSanitized = red.sanitizedText;
    } else {
      this.securityWarnings = [];
    }

    let nextLines = [];
    if (Array.isArray(args.lines) && args.lines.length > 0) {
      for (const item of args.lines) {
        const code = String(item.code || "").trim().toUpperCase();
        const billedCents = Number(item.billedCents);
        const units = item.units === undefined ? 1 : Number(item.units);
        if (!code || !Number.isInteger(billedCents) || billedCents < 0) {
          return { ok: false, field: "lines", reason: `Invalid line item for code "${code}".` };
        }
        if (!Number.isInteger(units) || units < 1 || units > 100) {
          return { ok: false, field: "lines", reason: `Units for ${code} must be 1..100.` };
        }
        const noteScan = OutputInjectionGuard.scanUntrustedText(
          String(item.note || AuditDataset.CPT_REFERENCE[code]?.name || code)
        );
        for (const f of noteScan.findings) {
          if (!this.securityWarnings.includes(f.detail)) {
            this.securityWarnings.push(f.detail);
          }
        }
        nextLines.push({
          code,
          billedCents,
          units,
          dateOfService: item.dateOfService || args.billDateIso || this.billDateIso,
          note: PiiEgressGuard.redact(noteScan.cleanedText).sanitizedText,
        });
      }
    } else if (typeof args.rawText === "string" && args.rawText.trim() !== "") {
      nextLines = AuditEngine.parseLinesFromText(nextSanitized, args.billDateIso || this.billDateIso);
    }

    if (nextLines.length === 0) {
      return {
        ok: false,
        field: "lines",
        reason: "No valid CPT/HCPCS line items with dollar amounts were found. Include lines like 'CPT 99285 | $4,850.00'.",
      };
    }

    this.scenarioId = "custom";
    if (args.hospitalName) {
      const hospScan = OutputInjectionGuard.scanUntrustedText(String(args.hospitalName));
      for (const f of hospScan.findings) {
        if (!this.securityWarnings.includes(f.detail)) {
          this.securityWarnings.push(f.detail);
        }
      }
      this.hospitalName = PiiEgressGuard.redact(hospScan.cleanedText).sanitizedText.slice(0, 120);
    }
    this.locality = locality;
    this.setting = setting;
    this.encounterType = encounterType;
    if (args.inNetworkFacility !== undefined) this.inNetworkFacility = Boolean(args.inNetworkFacility);
    if (args.providerInNetwork !== undefined) this.providerInNetwork = Boolean(args.providerInNetwork);
    if (args.ancillaryService !== undefined) this.ancillaryService = Boolean(args.ancillaryService);
    if (args.uninsuredOrSelfPay !== undefined) this.uninsuredOrSelfPay = Boolean(args.uninsuredOrSelfPay);
    if (args.signedConsentWaiver !== undefined) this.signedConsentWaiver = Boolean(args.signedConsentWaiver);
    if (args.gfeCents !== undefined) {
      this.gfeCents = args.gfeCents === null ? null : Number(args.gfeCents);
    }
    if (args.billDateIso) this.billDateIso = String(args.billDateIso).trim();
    this.lines = nextLines;
    this.recomputeAudit();
    this.adaptSurfaceFromAudit("Updated from audited bill lines");
    this.version += 1;

    return { ok: true, version: this.version, audit: this.currentAudit };
  }

  /**
   * Append a single CPT line item to the current bill and re-audit.
   */
  addBillLine(args = {}) {
    const code = String(args.code || "").trim().toUpperCase();
    const billedCents = Number(args.billedCents);
    const units = args.units === undefined ? 1 : Number(args.units);
    const dos = String(args.dateOfService || this.billDateIso).trim();

    if (!AuditDataset.CPT_REFERENCE[code]) {
      return { ok: false, field: "code", reason: `CPT/HCPCS code "${code || "(blank)"}" is not in the reference schedule.` };
    }
    if (!Number.isInteger(billedCents) || billedCents <= 0 || billedCents > 50000000) {
      return { ok: false, field: "billedCents", reason: "billedCents must be a positive integer in cents." };
    }
    if (!Number.isInteger(units) || units < 1 || units > 100) {
      return { ok: false, field: "units", reason: "units must be between 1 and 100." };
    }
    if (!ISO_DATE_RE.test(dos)) {
      return { ok: false, field: "dateOfService", reason: "dateOfService must be YYYY-MM-DD." };
    }

    this.lines.push({
      code,
      billedCents,
      units,
      dateOfService: dos,
      note: PiiEgressGuard.redact(String(args.note || AuditDataset.CPT_REFERENCE[code].name)).sanitizedText,
    });
    this.recomputeAudit();
    this.adaptSurfaceFromAudit(`Added CPT ${code}`);
    this.version += 1;

    return { ok: true, version: this.version, audit: this.currentAudit };
  }

  /**
   * Deterministic billing, coding, and No Surprises Act audit math (zero LLM arithmetic).
   */
  recomputeAudit() {
    const gpci = AuditDataset.LOCALITIES[this.locality]?.gpci || 1.0;
    let totalBilledCents = 0;
    let totalMedicareCents = 0;
    let duplicateSavingsCents = 0;
    let ncciSavingsCents = 0;
    let markupExcessCents = 0;

    const seenLineKeys = new Map();
    const findings = [];
    const evaluatedLines = [];

    for (let idx = 0; idx < this.lines.length; idx += 1) {
      const line = this.lines[idx];
      const ref = AuditDataset.CPT_REFERENCE[line.code] || null;
      const lineBilled = line.billedCents * line.units;
      totalBilledCents += lineBilled;

      let unitMedicareCents = 0;
      if (ref) {
        const base = this.setting === "hospital_facility" ? ref.facilityCents : ref.nonFacCents;
        unitMedicareCents = Math.round(base * gpci);
      }
      const lineMedicare = unitMedicareCents * line.units;
      totalMedicareCents += lineMedicare;

      const dupKey = `${line.code}::${line.dateOfService}`;
      const isDuplicate = seenLineKeys.has(dupKey);
      seenLineKeys.set(dupKey, (seenLineKeys.get(dupKey) || 0) + 1);

      let lineFlag = "ok";
      if (isDuplicate) {
        lineFlag = "duplicate";
        duplicateSavingsCents += lineBilled;
        findings.push({
          severity: "critical",
          kind: "duplicate_charge",
          code: line.code,
          estimatedImpactCents: lineBilled,
          estimatedImpactFormatted: formatUsd(lineBilled),
          title: `Duplicate CPT ${line.code} on ${line.dateOfService}`,
          detail: `Line #${idx + 1} repeats CPT ${line.code} on the same date of service without a distinct-encounter modifier.`,
          citation: "CMS Claims Processing Manual / Duplicate Line Rule",
        });
      } else if (ref && line.units > ref.mue) {
        lineFlag = "mue_exceeded";
        const excessUnits = line.units - ref.mue;
        const unitOver = Math.round((lineBilled / line.units) * excessUnits);
        duplicateSavingsCents += unitOver;
        findings.push({
          severity: "high",
          kind: "mue_exceeded",
          code: line.code,
          estimatedImpactCents: unitOver,
          estimatedImpactFormatted: formatUsd(unitOver),
          title: `MUE Unit Cap Exceeded on CPT ${line.code}`,
          detail: `Billed ${line.units} units; CMS Medically Unlikely Edit max is ${ref.mue} unit(s) per day.`,
          citation: "CMS NCCI MUE Limit",
        });
      }

      const markup = lineMedicare > 0 ? Number((lineBilled / lineMedicare).toFixed(2)) : null;
      if (!isDuplicate && markup !== null && markup >= 3.0) {
        if (lineFlag === "ok") {
          lineFlag = "excessive_markup";
        }
        const fairCapCents = lineMedicare * 2; // 200% Medicare fair-reference benchmark
        const excess = Math.max(0, lineBilled - fairCapCents);
        markupExcessCents += excess;
        findings.push({
          severity: "high",
          kind: "excessive_markup",
          code: line.code,
          estimatedImpactCents: excess,
          estimatedImpactFormatted: formatUsd(excess),
          title: `Excessive Chargemaster Markup on CPT ${line.code} (${markup}x CMS)`,
          detail: `Billed ${formatUsd(lineBilled)} vs. CMS GPCI benchmark ${formatUsd(lineMedicare)}. Variance above 200% Medicare benchmark: ${formatUsd(excess)}.`,
          citation: "CMS CY 2026 MPFS / OPPS Benchmark",
        });
      }

      evaluatedLines.push({
        lineNumber: idx + 1,
        code: line.code,
        description: ref?.name || line.note || line.code,
        dateOfService: line.dateOfService,
        units: line.units,
        billedCents: lineBilled,
        billedFormatted: formatUsd(lineBilled),
        medicareCents: lineMedicare,
        medicareFormatted: formatUsd(lineMedicare),
        markupMultiple: markup,
        flag: lineFlag,
      });
    }

    // Check NCCI PTP unbundling pairs per date of service
    const byDos = new Map();
    for (const line of evaluatedLines) {
      if (!byDos.has(line.dateOfService)) {
        byDos.set(line.dateOfService, new Map());
      }
      byDos.get(line.dateOfService).set(line.code, line);
    }

    for (const [dos, codeMap] of byDos.entries()) {
      for (const rule of AuditDataset.NCCI_RULES) {
        if (codeMap.has(rule.col1) && codeMap.has(rule.col2)) {
          const bundledLine = codeMap.get(rule.col2);
          if (bundledLine.flag !== "duplicate") {
            ncciSavingsCents += bundledLine.billedCents;
            bundledLine.flag = "ncci_unbundled";
            findings.push({
              severity: "critical",
              kind: "ncci_unbundling",
              code: rule.col2,
              estimatedImpactCents: bundledLine.billedCents,
              estimatedImpactFormatted: formatUsd(bundledLine.billedCents),
              title: `NCCI Unbundling: ${rule.col2} billed alongside ${rule.col1} (${dos})`,
              detail: rule.reason,
              citation: "CMS NCCI PTP Edits",
            });
          }
        }
      }
    }

    // Evaluate No Surprises Act (45 CFR § 149)
    const nsaTriggers = [];
    if (this.encounterType === "emergency" && !this.providerInNetwork && !this.uninsuredOrSelfPay) {
      nsaTriggers.push({
        cfr: "45 CFR § 149.110",
        title: "Emergency Care Balance-Billing Ban",
        detail: "Out-of-network emergency physician/facility charges cannot be balance-billed; cost-sharing is capped at in-network QPA rates.",
      });
    }
    if (
      this.encounterType === "scheduled_facility" &&
      this.inNetworkFacility &&
      !this.providerInNetwork &&
      !this.uninsuredOrSelfPay &&
      (this.ancillaryService || !this.signedConsentWaiver)
    ) {
      nsaTriggers.push({
        cfr: "45 CFR § 149.120 & § 149.420",
        title: "OON Ancillary / Non-Waived Provider at In-Network Facility",
        detail: "Out-of-network ancillary care at an in-network hospital cannot be balance-billed or waived.",
      });
    }
    if (this.encounterType === "air_ambulance" && !this.providerInNetwork && !this.uninsuredOrSelfPay) {
      nsaTriggers.push({
        cfr: "45 CFR § 149.130",
        title: "Out-of-Network Air Ambulance Balance-Billing Ban",
        detail: "Commercial insurers & air ambulances are restricted to in-network cost sharing.",
      });
    }
    if (this.uninsuredOrSelfPay && this.gfeCents !== null && totalBilledCents - this.gfeCents >= 40000) {
      const variance = totalBilledCents - this.gfeCents;
      nsaTriggers.push({
        cfr: "45 CFR § 149.610 & § 149.620",
        title: `Good Faith Estimate Exceeded by ${formatUsd(variance)} (>= $400 Trigger)`,
        detail: `Actual bill (${formatUsd(totalBilledCents)}) exceeds written GFE (${formatUsd(this.gfeCents)}) by >= $400, qualifying for federal PPDR dispute.`,
      });
    }

    for (const nsa of nsaTriggers) {
      findings.push({
        severity: "critical",
        kind: "no_surprises_act",
        code: "NSA",
        estimatedImpactCents: 0,
        estimatedImpactFormatted: "Statutory Cap",
        title: `${nsa.cfr} — ${nsa.title}`,
        detail: nsa.detail,
        citation: nsa.cfr,
      });
    }

    // Combined estimated dispute reduction capped at total billed
    const rawSavingsCents = duplicateSavingsCents + ncciSavingsCents + markupExcessCents;
    const estimatedOverchargeCents = Math.min(totalBilledCents, rawSavingsCents);

    let ppdrDeadline = null;
    if (ISO_DATE_RE.test(this.billDateIso)) {
      const billDt = new Date(`${this.billDateIso}T12:00:00Z`);
      const dlDt = new Date(billDt.getTime() + 120 * 86400 * 1000);
      const formatted = formatDatePair(dlDt);
      const daysLeft = Math.ceil((dlDt.getTime() - this._clockFn().getTime()) / 86400000);
      ppdrDeadline = {
        iso: formatted.iso,
        readable: formatted.readable,
        daysRemaining: daysLeft,
      };
    }

    this.currentAudit = {
      scenarioId: this.scenarioId,
      hospitalName: this.hospitalName,
      locality: this.locality,
      setting: this.setting,
      encounterType: this.encounterType,
      billDateIso: this.billDateIso,
      ppdrDeadline,
      lineCount: evaluatedLines.length,
      lines: evaluatedLines,
      totalBilledCents,
      totalBilledFormatted: formatUsd(totalBilledCents),
      totalMedicareCents,
      totalMedicareFormatted: formatUsd(totalMedicareCents),
      duplicateSavingsCents,
      duplicateSavingsFormatted: formatUsd(duplicateSavingsCents),
      ncciSavingsCents,
      ncciSavingsFormatted: formatUsd(ncciSavingsCents),
      markupExcessCents,
      markupExcessFormatted: formatUsd(markupExcessCents),
      estimatedOverchargeCents,
      estimatedOverchargeFormatted: formatUsd(estimatedOverchargeCents),
      fairTargetCents: Math.max(0, totalBilledCents - estimatedOverchargeCents),
      fairTargetFormatted: formatUsd(Math.max(0, totalBilledCents - estimatedOverchargeCents)),
      nsaProtected: nsaTriggers.length > 0,
      nsaTriggers,
      findingsCount: findings.length,
      criticalCount: findings.filter((f) => f.severity === "critical").length,
      findings,
    };
  }

  adaptSurfaceFromAudit(reason) {
    const rec = AdaptiveSurface.recommendFromAudit({
      hasNsaViolation: this.currentAudit.nsaProtected,
      estimatedSavingsCents: this.currentAudit.estimatedOverchargeCents,
      criticalCount: this.currentAudit.criticalCount,
    });
    this.surface.apply(rec, reason);
  }

  setSurfaceMode(args = {}) {
    if (args.action === "undo") {
      const undone = this.surface.undo();
      if (!undone.ok) {
        return undone;
      }
      return { ok: true, surface: undone.state, canUndo: this.surface.canUndo() };
    }
    const mode = args.mode;
    const readingTier = args.readingTier;
    if (mode && !["standard", "savings_review", "urgent_dispute", "specialist_coding"].includes(mode)) {
      return { ok: false, field: "mode", reason: `Unsupported mode "${mode}".` };
    }
    if (readingTier && !["plain", "technical"].includes(readingTier)) {
      return { ok: false, field: "readingTier", reason: `Unsupported readingTier "${readingTier}".` };
    }
    const applied = this.surface.apply(
      { mode, readingTier },
      `Mode updated to ${mode || this.surface.current().mode}`
    );
    return { ok: true, surface: applied.state, canUndo: this.surface.canUndo() };
  }

  /**
   * Look up the active hospital name in the NIH/NLM NPI Organization Registry (zero PII).
   *
   * @param {string} [hospitalQuery]
   * @param {{ offlineOnly?: boolean }} [options]
   * @returns {Promise<object>}
   */
  async verifyHospitalNpi(hospitalQuery = this.hospitalName, options = {}) {
    const cleanName = String(hospitalQuery || this.hospitalName || "").replace(/\(Sample\)/gi, "").trim();
    const res = await NlmClinicalClient.lookupNpiOrganization(cleanName, {
      maxList: 3,
      offlineOnly: Boolean(options.offlineOnly),
    });
    if (res.ok) {
      this.lastNpiLookup = res;
    }
    return res;
  }

  /**
   * Return strictly sanitized, zero-PHI state safe for LLM tool calls and cross-origin reads.
   */
  getPublicState() {
    const today = this.today();
    const facts = this.readPageFacts();
    const publicPayload = JSON.stringify({
      hospitalName: this.hospitalName,
      sanitizedText: this.sanitizedText,
      audit: this.currentAudit,
    });
    const egressCheck = PiiEgressGuard.assertZeroEgress(publicPayload, this.slyVault);
    const allowedHosts = [];
    for (const candidate of [ORIGIN_CONFIG.oraclePageUrl, ORIGIN_CONFIG.shieldBase]) {
      try {
        allowedHosts.push(new URL(candidate).host);
      } catch {
        // Ignore malformed fallback URL.
      }
    }
    const outputGuard = OutputInjectionGuard.guardOutput(publicPayload, {
      slyVault: this.slyVault,
      allowedLinkHosts: allowedHosts,
    });

    return {
      ok: true,
      version: this.version,
      todayIso: today.iso,
      todayReadable: today.readable,
      oraclePageUrl: facts.oraclePageUrl,
      oracleNetworkUrl: facts.oracleNetworkUrl,
      disclaimer: facts.disclaimer,
      privacyStatus: {
        slyVaultFieldCount: Object.keys(this.slyVault).length,
        slyVaultFieldNames: Object.keys(this.slyVault),
        redactionCount: this.redactionCount,
        egressClean: egressCheck.ok,
        securityWarnings: this.securityWarnings.slice(),
        injectionScanClean: this.securityWarnings.length === 0,
        outputGuardClean: outputGuard.ok,
        outputGuardReasons: outputGuard.reasons,
      },
      lastNpiLookup: this.lastNpiLookup,
      sanitizedBillText: this.sanitizedText,
      audit: this.currentAudit,
      adaptiveSurface: this.surface.current(),
      canUndoSurface: this.surface.canUndo(),
      sealedDossierCount: this.sealedDossiers.length,
      latestDossierSummary: this.sealedDossiers.length
        ? {
            dossierId: this.sealedDossiers.at(-1).payload.dossierId,
            chainHash: this.sealedDossiers.at(-1).chainHash,
            estimatedSavingsFormatted: this.sealedDossiers.at(-1).payload.estimatedSavingsFormatted,
          }
        : null,
    };
  }

  /**
   * Read-only pre-check for `seal_dispute_dossier` (`irreversible`).
   * Used both by `sealDisputeDossier` and `AssistantMount.reviewDetails`.
   */
  checkDisputeDossierParams(args = {}) {
    const disputeType = String(args.disputeType || "").trim();
    if (!["nsa_balance_billing", "gfe_ppdr_400", "itemized_overcharge_audit"].includes(disputeType)) {
      return {
        ok: false,
        field: "disputeType",
        reason: "disputeType must be nsa_balance_billing, gfe_ppdr_400, or itemized_overcharge_audit.",
      };
    }

    const hospitalName = String(args.hospitalName || "").trim();
    if (hospitalName.length < 3 || hospitalName.length > 120) {
      return {
        ok: false,
        field: "hospitalName",
        reason: "hospitalName must be between 3 and 120 characters.",
      };
    }

    if (!this.currentAudit || this.currentAudit.lines.length === 0) {
      return {
        ok: false,
        field: "lines",
        reason: "No bill line items are loaded to dispute.",
      };
    }

    if (args.expectedVersion !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Bill state changed (expected version ${args.expectedVersion}, current version ${this.version}). Read the bill state again before sealing.`,
      };
    }

    if (args.expectedSavingsCents !== this.currentAudit.estimatedOverchargeCents) {
      return {
        ok: false,
        field: "expectedSavingsCents",
        reason: `Estimated dispute savings changed (expected ${formatUsd(args.expectedSavingsCents)}, current ${this.currentAudit.estimatedOverchargeFormatted}). Re-read bill state before sealing.`,
      };
    }

    if (disputeType === "gfe_ppdr_400" && !this.uninsuredOrSelfPay) {
      return {
        ok: false,
        field: "disputeType",
        reason: "gfe_ppdr_400 requires uninsured/self-pay encounter status with a Good Faith Estimate overrun >= $400.",
      };
    }

    return {
      ok: true,
      disputeType,
      hospitalName: PiiEgressGuard.redact(hospitalName).sanitizedText,
      totalBilledCents: this.currentAudit.totalBilledCents,
      totalBilledFormatted: this.currentAudit.totalBilledFormatted,
      estimatedSavingsCents: this.currentAudit.estimatedOverchargeCents,
      estimatedSavingsFormatted: this.currentAudit.estimatedOverchargeFormatted,
      findingsCount: this.currentAudit.findingsCount,
      nsaCitations: this.currentAudit.nsaTriggers.map((t) => t.cfr),
    };
  }

  /**
   * Generate dispute letter text (strictly anonymized with placeholders for LLM/receipt safety)
   * and seal an ECDSA P-256 + SHA-256 dispute packet (`irreversible`).
   */
  async sealDisputeDossier(args = {}) {
    const check = this.checkDisputeDossierParams(args);
    if (!check.ok) {
      return check;
    }

    if (!this._keyPair) {
      this._keyPair = await ReceiptSealer.generateKeyPair();
    }

    const dossierId = `MBS-${String(this.sealedDossiers.length + 1).padStart(4, "0")}`;
    const letterSummary = [
      `FORMAL ITEMIZED BILL & STATUTORY DISPUTE NOTICE (${dossierId})`,
      `Provider / Facility: ${check.hospitalName}`,
      `Patient Account Ref: [PATIENT_NAME] | [MRN] | [INSURANCE_ID] (retained in browser-local sly_data vault)`,
      `Dispute Basis: ${check.disputeType}`,
      `Total Billed: ${check.totalBilledFormatted} | CMS Benchmark: ${this.currentAudit.totalMedicareFormatted} | Requested Reduction: ${check.estimatedSavingsFormatted}`,
      `Findings (${this.currentAudit.findingsCount}):`,
      ...this.currentAudit.findings.map((f, i) => `  ${i + 1}. ${f.title} — ${f.citation}`),
    ].join("\n");

    const payload = {
      dossierId,
      disputeType: check.disputeType,
      hospitalName: check.hospitalName,
      locality: this.locality,
      billDateIso: this.billDateIso,
      totalBilledCents: check.totalBilledCents,
      totalMedicareCents: this.currentAudit.totalMedicareCents,
      estimatedSavingsCents: check.estimatedSavingsCents,
      estimatedSavingsFormatted: check.estimatedSavingsFormatted,
      findingsCount: check.findingsCount,
      nsaCitations: check.nsaCitations,
      sanitizedLetter: letterSummary,
    };

    const receipt = await ReceiptSealer.seal(payload, {
      keyPair: this._keyPair,
      previousChainHash: this._lastChainHash,
      issuedAt: this._clockFn().toISOString(),
      issuer: "medbill-shield",
    });

    this._lastChainHash = receipt.chainHash;
    this.sealedDossiers.push(receipt);
    this.version += 1;

    return {
      ok: true,
      dossierId,
      version: this.version,
      chainHash: receipt.chainHash,
      payloadHash: receipt.payloadHash,
      estimatedSavingsFormatted: check.estimatedSavingsFormatted,
      sanitizedLetter: letterSummary,
      receipt,
      sly_data: {
        dispute_seal_id: dossierId,
      },
    };
  }
}

/**
 * Page singleton shared by manual UI handlers, `site-actions.js`, and `site.js`.
 */
export class ShieldApp {
  static page = new ShieldApp();

  constructor() {
    this.engine = new AuditEngine();
    this.onStateChange = null;
  }

  setClock(fn) {
    this.engine.setClock(fn);
  }

  supportedCodes() {
    return AuditEngine.supportedCodes();
  }

  supportedLocalities() {
    return AuditEngine.supportedLocalities();
  }

  supportedScenarios() {
    return AuditEngine.supportedScenarios();
  }

  getState() {
    return this.engine.getPublicState();
  }

  getLocalVaultPreview() {
    return { ...this.engine.slyVault };
  }

  loadScenario(args) {
    const res = this.engine.loadScenario(args);
    if (res.ok) {
      this.onStateChange?.("audit", this.getState());
    }
    return res;
  }

  auditBillLines(args) {
    const res = this.engine.auditBillLines(args);
    if (res.ok) {
      this.onStateChange?.("audit", this.getState());
    }
    return res;
  }

  addBillLine(args) {
    const res = this.engine.addBillLine(args);
    if (res.ok) {
      this.onStateChange?.("audit", this.getState());
    }
    return res;
  }

  redactPatientPii(args) {
    const known = args?.patientName ? [args.patientName] : [];
    const res = this.engine.redactIntoVault(args?.rawText || "", known);
    this.engine.version += 1;
    this.onStateChange?.("privacy", this.getState());
    return {
      ok: true,
      version: this.engine.version,
      redactionCount: res.count,
      sanitizedText: res.sanitizedText,
      sly_data: {
        patient_name: res.slyData.patient_name || null,
        patient_mrn: res.slyData.patient_mrn || null,
        patient_dob: res.slyData.patient_dob || null,
        insurance_id: res.slyData.insurance_id || null,
      },
    };
  }

  setSurfaceMode(args) {
    const res = this.engine.setSurfaceMode(args);
    if (res.ok) {
      this.onStateChange?.("surface", this.getState());
    }
    return res;
  }

  checkDisputeDossier(args) {
    return this.engine.checkDisputeDossierParams(args);
  }

  async sealDisputeDossier(args) {
    const res = await this.engine.sealDisputeDossier(args);
    if (res.ok) {
      this.onStateChange?.("dossier", res);
    }
    return res;
  }

  async verifyHospitalNpi(query, options) {
    const res = await this.engine.verifyHospitalNpi(query, options);
    if (res.ok) {
      this.onStateChange?.("npi", this.getState());
    }
    return res;
  }
}
