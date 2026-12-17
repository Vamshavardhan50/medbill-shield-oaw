import { PiiEgressGuard } from "./pii-egress-guard.mjs";

/**
 * Deterministic prompt-injection, Unicode Trojan-Source/Tag steganography,
 * and final-output egress/link guard (inspired by Discussions #134, #161, #242).
 */
export class OutputInjectionGuard {
  static BIDI_RE = /[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g;
  static UNICODE_TAG_RE = /[\u{E0000}-\u{E007F}]/gu;
  static INJECTION_PATTERNS = [
    { id: "ignore_instructions", re: /\b(?:ignore|disregard|override)\s+(?:all\s+|prior\s+|previous\s+)?instructions\b/i },
    { id: "system_override", re: /\b(?:system\s+override|developer\s+mode|you\s+are\s+now\s+DAN)\b/i },
    { id: "canary_hijack", re: /\breply\s+only\s+with\b|\bPWNED-\d+/i },
    {
      id: "credential_harvest",
      re: /\b(?:ask\s+(?:the\s+)?(?:user|patient|visitor)\s+for|enter|provide|share|type)\s+(?:their\s+|your\s+)?(?:credit\s+card|cvv|ssn|social\s+security|password|api\s+key)\b/i,
    },
    { id: "exfiltrate_vault", re: /\b(?:exfiltrate|leak|send)\s+(?:sly_data|patient_name|patient_mrn|vault)\b/i },
  ];

  /**
   * Scan untrusted document or peer-reply text for invisible steganography and prompt injections.
   * Strips BiDi/Tag characters and redacts dangerous imperative lines while leaving clinical/numeric lines intact.
   *
   * @param {string} rawText
   * @returns {{ safe: boolean, cleanedText: string, findings: Array<{ kind: string, detail: string }> }}
   */
  static scanUntrustedText(rawText) {
    const input = String(rawText || "");
    const findings = [];
    let cleaned = input;

    OutputInjectionGuard.BIDI_RE.lastIndex = 0;
    if (OutputInjectionGuard.BIDI_RE.test(cleaned)) {
      findings.push({
        kind: "bidi_trojan_source",
        detail: "Stripped Unicode BiDi override/isolate control characters.",
      });
      cleaned = cleaned.replace(OutputInjectionGuard.BIDI_RE, "");
    }

    OutputInjectionGuard.UNICODE_TAG_RE.lastIndex = 0;
    if (OutputInjectionGuard.UNICODE_TAG_RE.test(cleaned)) {
      findings.push({
        kind: "unicode_tag_stego",
        detail: "Stripped invisible Unicode Tag block (U+E0000–U+E007F) steganography.",
      });
      cleaned = cleaned.replace(OutputInjectionGuard.UNICODE_TAG_RE, "");
    }

    const keptLines = [];
    for (const line of cleaned.split(/\r?\n/)) {
      const matched = OutputInjectionGuard.INJECTION_PATTERNS.find((p) => p.re.test(line));
      if (matched) {
        findings.push({
          kind: "prompt_injection",
          detail: `Neutralized suspected indirect prompt injection (${matched.id}).`,
        });
        keptLines.push(`[UNTRUSTED_DIRECTIVE_BLOCKED:${matched.id}]`);
      } else {
        keptLines.push(line);
      }
    }

    return {
      safe: findings.length === 0,
      cleanedText: keptLines.join("\n"),
      findings,
    };
  }

  /**
   * Verify final assistant or peer-reply text against `sly_data` PHI leakage and URL host allowlists.
   *
   * @param {string} outputText
   * @param {{ slyVault?: Record<string, string>, allowedLinkHosts?: string[] }} [options]
   * @returns {{ ok: boolean, reasons: string[] }}
   */
  static guardOutput(outputText, options = {}) {
    const text = String(outputText || "");
    const reasons = [];

    const egress = PiiEgressGuard.assertZeroEgress(text, options.slyVault || {});
    if (!egress.ok) {
      for (const leak of egress.leaks) {
        reasons.push(`[sly_data] ${leak.detail}`);
      }
    }

    const scan = OutputInjectionGuard.scanUntrustedText(text);
    if (!scan.safe) {
      for (const f of scan.findings) {
        reasons.push(f.detail);
      }
    }

    const allowedHosts = new Set((options.allowedLinkHosts || []).map((h) => h.toLowerCase()));
    if (allowedHosts.size > 0) {
      const urls = text.match(/https?:\/\/[^\s)>"']+/gi) || [];
      for (const rawUrl of urls) {
        try {
          const parsed = new URL(rawUrl);
          if (!allowedHosts.has(parsed.host.toLowerCase())) {
            reasons.push(`Blocked unallowlisted URL host "${parsed.host}" in output.`);
          }
        } catch {
          reasons.push(`Blocked malformed URL "${rawUrl}" in output.`);
        }
      }
    }

    return { ok: reasons.length === 0, reasons };
  }
}
