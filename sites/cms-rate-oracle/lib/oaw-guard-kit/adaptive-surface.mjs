/**
 * Spec §7 Adaptive UI controller: dynamically reconfigures page layout, density,
 * and reading level from deterministic task findings while preserving instant Undo.
 */
export class AdaptiveSurface {
  /**
   * @param {{ mode?: string, readingTier?: string, highlightBanner?: string | null }} [initialState]
   */
  constructor(initialState = {}) {
    this._state = {
      mode: initialState.mode || "standard",
      readingTier: initialState.readingTier || "plain",
      highlightBanner: initialState.highlightBanner ?? null,
      lastReason: "Default layout",
    };
    this._history = [];
  }

  /**
   * Compute a deterministic UI adaptation recommendation from audit results.
   *
   * @param {{ hasNsaViolation?: boolean, estimatedSavingsCents?: number, criticalCount?: number }} auditSummary
   * @returns {{ mode: string, readingTier: string, highlightBanner: string | null }}
   */
  static recommendFromAudit(auditSummary = {}) {
    if (auditSummary.hasNsaViolation || (auditSummary.criticalCount || 0) >= 2) {
      return {
        mode: "urgent_dispute",
        readingTier: "plain",
        highlightBanner: "No Surprises Act / High-Priority Billing Violations Detected — Dispute Action Elevated",
      };
    }
    if ((auditSummary.estimatedSavingsCents || 0) > 0) {
      return {
        mode: "savings_review",
        readingTier: "plain",
        highlightBanner: "Potential Overcharges Flagged — Review Line-by-Line Benchmarks",
      };
    }
    return {
      mode: "standard",
      readingTier: "plain",
      highlightBanner: null,
    };
  }

  current() {
    return { ...this._state };
  }

  canUndo() {
    return this._history.length > 0;
  }

  historyDepth() {
    return this._history.length;
  }

  /**
   * Apply a new layout/reading configuration, recording prior state for 1-click Undo.
   *
   * @param {{ mode?: string, readingTier?: string, highlightBanner?: string | null }} patch
   * @param {string} [reason]
   * @returns {{ ok: boolean, state: object }}
   */
  apply(patch, reason = "User or agent adaptation") {
    this._history.push({ ...this._state });
    this._state = {
      mode: patch.mode ?? this._state.mode,
      readingTier: patch.readingTier ?? this._state.readingTier,
      highlightBanner:
        patch.highlightBanner !== undefined ? patch.highlightBanner : this._state.highlightBanner,
      lastReason: reason,
    };
    return { ok: true, state: this.current() };
  }

  /**
   * Revert the most recent layout adaptation.
   *
   * @returns {{ ok: boolean, reason?: string, state: object }}
   */
  undo() {
    if (this._history.length === 0) {
      return { ok: false, reason: "Nothing to undo; already at initial layout.", state: this.current() };
    }
    this._state = this._history.pop();
    return { ok: true, state: this.current() };
  }
}
