/**
 * Deterministic client-side PHI, PII, and API-key scanner & redactor for Open Agentic Websites.
 * Keeps sensitive identifiers locked inside browser-local `sly_data` and prevents them from
 * reaching LLM prompts, tool arguments, or cross-origin peer calls.
 */
export class PiiEgressGuard {
  static LABELED_RULES = [
    {
      key: "patient_name",
      tag: "[PATIENT_NAME]",
      regex: /\b(?:Patient(?:\s+Name)?|Subscriber|Beneficiary)\s*:\s*([A-Z][a-zA-Z'’-]+(?:\s+[A-Z][a-zA-Z'’-]+){0,3})(?=\s*(?:\||$|\n|,|DOB|SSN|MRN|Member))/gim,
    },
    {
      key: "patient_dob",
      tag: "[DOB]",
      regex: /\b(?:DOB|Date\s+of\s+Birth|Birthdate)\s*:\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/gi,
    },
    {
      key: "patient_mrn",
      tag: "[MRN]",
      regex: /\b(?:MRN|Medical\s+Record(?:\s+Number)?)\s*[:#]?\s*([A-Z0-9-]{4,20})\b/gi,
    },
    {
      key: "insurance_id",
      tag: "[INSURANCE_ID]",
      regex: /\b(?:Member\s+ID|Policy(?:\s+Number|\s+ID)?|Subscriber\s+ID|Group\s+ID)\s*[:#]?\s*([A-Z0-9-]{4,24})\b/gi,
    },
  ];

  static GENERIC_RULES = [
    {
      type: "ssn",
      tag: "[SSN_REDACTED]",
      regex: /\b\d{3}-\d{2}-\d{4}\b/g,
      slyKey: "patient_ssn_present",
      mapValue: () => "present-redacted",
    },
    {
      type: "api_key",
      tag: "[CREDENTIAL_REDACTED]",
      regex: /\b(?:otk_[A-Za-z0-9_]{8,}|sk-(?:or-|proj-|ant-)?[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{16,}|hf_[A-Za-z0-9]{12,}|gsk_[A-Za-z0-9]{12,})\b/g,
      slyKey: null,
    },
    {
      type: "bearer_token",
      tag: "[CREDENTIAL_REDACTED]",
      regex: /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi,
      slyKey: null,
    },
    {
      type: "email",
      tag: "[EMAIL_REDACTED]",
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      slyKey: "patient_email",
    },
    {
      type: "phone",
      tag: "[PHONE_REDACTED]",
      regex: /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
      slyKey: "patient_phone",
    },
    {
      type: "address",
      tag: "[ADDRESS_REDACTED]",
      regex: /\b\d{1,6}\s+[A-Za-z0-9.\s]{2,35}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Terrace|Way)\b(?:[,\s]+[A-Za-z\s]{2,25}(?:,\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?)?)?/gi,
      slyKey: "patient_address",
    },
    {
      type: "mrn_token",
      tag: "[MRN]",
      regex: /\bMRN[-_]?[A-Z0-9]{4,16}\b/gi,
      slyKey: "patient_mrn",
    },
  ];

  static escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /**
   * Redact sensitive PHI/PII/secrets from text and capture matched values for browser-local `sly_data`.
   *
   * @param {string} inputText - Raw text such as a pasted EOB or chat note.
   * @param {{ knownNames?: string[], existingVault?: Record<string, string> }} [options]
   * @returns {{ sanitizedText: string, redactions: Array<{ type: string, tag: string }>, slyData: Record<string, string>, count: number }}
   */
  static redact(inputText, options = {}) {
    if (typeof inputText !== "string" || inputText.length === 0) {
      return { sanitizedText: "", redactions: [], slyData: {}, count: 0 };
    }
    let text = inputText;
    const slyData = { ...(options.existingVault || {}) };
    const redactions = [];

    // 1. Replace explicitly known names first (longest first to avoid partial matches).
    const knownNames = (options.knownNames || [])
      .map((name) => String(name || "").trim())
      .filter((name) => name.length >= 2)
      .sort((a, b) => b.length - a.length);

    for (const name of knownNames) {
      const re = new RegExp(`\\b${PiiEgressGuard.escapeRegExp(name)}\\b`, "gi");
      if (re.test(text)) {
        text = text.replace(re, "[PATIENT_NAME]");
        slyData.patient_name = slyData.patient_name || name;
        redactions.push({ type: "known_name", tag: "[PATIENT_NAME]" });
      }
    }

    // 2. Replace labeled PHI fields while retaining the field label for structural clarity.
    for (const rule of PiiEgressGuard.LABELED_RULES) {
      text = text.replace(rule.regex, (fullMatch, capturedValue) => {
        const cleanVal = String(capturedValue || "").trim();
        if (!cleanVal) {
          return fullMatch;
        }
        slyData[rule.key] = cleanVal;
        redactions.push({ type: rule.key, tag: rule.tag });
        return fullMatch.replace(capturedValue, rule.tag);
      });
    }

    // 3. Replace unlabeled PII, addresses, and credentials.
    for (const rule of PiiEgressGuard.GENERIC_RULES) {
      text = text.replace(rule.regex, (match) => {
        if (rule.slyKey) {
          slyData[rule.slyKey] = rule.mapValue ? rule.mapValue(match) : match.trim();
        }
        redactions.push({ type: rule.type, tag: rule.tag });
        return rule.tag;
      });
    }

    return {
      sanitizedText: text,
      redactions,
      slyData,
      count: redactions.length,
    };
  }

  /**
   * Fail-closed outbound egress check: ensures no raw PII or `sly_data` secrets appear in text
   * about to leave the browser to an LLM or cross-origin partner site.
   *
   * @param {string} outboundText - Outbound request, prompt, or serialized JSON payload.
   * @param {Record<string, string>} [slyVault] - Local `sly_data` vault entries that must stay local.
   * @returns {{ ok: boolean, leaks: Array<{ kind: string, detail: string }> }}
   */
  static assertZeroEgress(outboundText, slyVault = {}) {
    const text = String(outboundText || "");
    const leaks = [];

    for (const [field, value] of Object.entries(slyVault || {})) {
      if (typeof value !== "string" || value.trim().length < 3 || field === "patient_ssn_present") {
        continue;
      }
      if (text.toLowerCase().includes(value.trim().toLowerCase())) {
        leaks.push({ kind: "sly_data_vault", detail: `Vault field "${field}" appeared in outbound payload.` });
      }
    }

    for (const rule of PiiEgressGuard.GENERIC_RULES) {
      const copy = new RegExp(rule.regex.source, rule.regex.flags);
      if (copy.test(text)) {
        leaks.push({ kind: rule.type, detail: `Detected raw ${rule.type} pattern in outbound payload.` });
      }
    }

    return { ok: leaks.length === 0, leaks };
  }
}
