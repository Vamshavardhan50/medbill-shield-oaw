# Tasks: MedBill Shield + CMS Rate Oracle

## Task 1: Scaffold workspace, runtime copies, and build/origin scripts
- **Acceptance:** `package.json`, `LICENSE`, `scripts/configure-origins.mjs`, `scripts/build-all.mjs`, and verbatim copies of `skills/agentify-website/runtime/` exist in `sites/cms-rate-oracle/runtime/` and `sites/medbill-shield/runtime/`.
- **Verify:** `node -e "console.log(process.version)"` and verify runtime files match upstream sha256.
- **Status:** `[x]`

## Task 2: Implement `packages/oaw-guard-kit` with TDD
- **Acceptance:** `PiiEgressGuard`, `ReceiptSealer` (SHA-256 + ECDSA P-256 + tamper detection), `DualActionBridge` (OAW + `navigator.modelContext` + A2A card helper), and `AdaptiveSurface` (density/mode + Undo) implemented and passing unit tests.
- **Verify:** `node --test "packages/oaw-guard-kit/tests/*.test.mjs"`
- **Status:** `[x]`

## Checkpoint: Foundation
- [x] `oaw-guard-kit` unit tests pass

## Task 3: Build `sites/cms-rate-oracle` deterministic engine and UI
- **Acceptance:** Authoritative 2026 CMS MPFS/OPPS, NCCI edit pairs, MUE limits, and 45 CFR § 149 NSA lookup engine (`App.page`) + zero-key explorer UI + `_headers` + `vercel.json` + `.well-known/agent-card.json`.
- **Verify:** Engine calculations & refusals tested in Node.
- **Status:** `[x]`

## Task 4: Wire and test `sites/cms-rate-oracle` Neuro SAN network & bridge
- **Acceptance:** `cms_rate_oracle.hocon` (2 agents: `oracle_concierge`, `coding_statute_specialist`), `agent-manifest.json`, `site-actions.js`, `bridge/bridge-actions.js` (`callerOrigins: ["*"]`), `site.js` with `reviewDetails`, built cleanly via `build_network.mjs` and passing all `ScriptedModel` + budget tests.
- **Verify:** `node --test "sites/cms-rate-oracle/tests/*.test.mjs"` and `build_network.mjs --check`
- **Status:** `[x]`

## Checkpoint: Origin B
- [x] `cms-rate-oracle` builds clean and passes all Node/agent tests

## Task 5: Build `sites/medbill-shield` deterministic audit engine and UI
- **Acceptance:** Deterministic EOB/bill parser & auditor (duplicates, NCCI unbundling, MUE, Medicare multiple, NSA/GFE $400 rules), browser-local `sly_data` PII vault, zero-dependency SVG cost-waterfall chart, Spec §7 adaptive UI with Undo, tamper-test demo, `_headers`, `vercel.json`, `.well-known/agent-card.json`.
- **Verify:** Deterministic audit math & PII firewall tested in Node.
- **Status:** `[x]`

## Task 6: Wire and test `sites/medbill-shield` Neuro SAN network & bridge
- **Acceptance:** `medbill_shield.hocon` (3 agents + Origin B partner URL with exact `grounding_rules`, `partner_rules`, `link_labels`, `sly_data` explicit allowlists), `agent-manifest.json` (`closed` peer policy), `site-actions.js`, `bridge/bridge-actions.js`, `site.js` with `reviewDetails` + consent focus, built cleanly via `build_network.mjs` and passing all `ScriptedModel` + PII-egress tests.
- **Verify:** `node --test "sites/medbill-shield/tests/*.test.mjs"` and `build_network.mjs --check`
- **Status:** `[x]`

## Checkpoint: Origin A
- [x] `medbill-shield` builds clean and passes all Node/agent tests

## Task 7: Cross-origin partner verification & headless Chrome Stage 1 Conformance
- **Acceptance:** Local servers running on `127.0.0.1:8080` and `localhost:8081` pass `check_partner.mjs` in both directions and `conformance/check_site.mjs --local-site` with `Result: PASS` and 0 warnings on both sites.
- **Verify:** Run `scripts/verify-local.mjs` and inspect full conformance report.
- **Status:** `[x]`

## Task 8: Finalize READMEs, deployment guide, Devpost submission kit, and final check
- **Acceptance:** Root `README.md`, site `README.md`s, and `docs/DEVPOST_SUBMISSION.md` (with 2-minute demo script and hosting walkthrough) written; full test & conformance suite re-run and verified after final edits.
- **Verify:** Re-run `build-all.mjs --check`, all `node --test`, and `conformance/check_site.mjs --local-site`.
- **Status:** `[x]`
