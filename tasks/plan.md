# Implementation Plan: MedBill Shield + CMS Rate Oracle

Source spec: [spec/SPEC.md](../spec/SPEC.md) | Capability map: [spec/capability-map.md](../spec/capability-map.md)

## Overview

We are building a two-origin Open Agentic Web (MVP Profile 0.3) solution plus a reusable open-source community library (`oaw-guard-kit`):
1. `packages/oaw-guard-kit`: Deterministic PII/PHI redaction & `sly_data` guard, Web Crypto SHA-256 + ECDSA P-256 hash-chained receipt sealing + 1-byte tamper detection, unified OAW + WebMCP (`navigator.modelContext`) + A2A card bridge, and Spec §7 Adaptive UI controller with Undo.
2. `sites/cms-rate-oracle` (Origin B): Authoritative 2026 CMS Medicare fee schedule, NCCI unbundling/MUE edit, and 45 CFR § 149 No Surprises Act deterministic oracle with a 2-agent Neuro SAN network and `callerOrigins: ["*"]` read-only action bridge.
3. `sites/medbill-shield` (Origin A): Privacy-first medical bill & EOB auditor keeping all patient identifiers locked in browser-local `sly_data`, running deterministic billing/coding/NSA math, visualizing savings via zero-dependency SVG charts, calling `cms-rate-oracle` across origins behind explicit <140-char Visitor Consent Cards, and sealing ECDSA P-256 dispute dossiers behind `irreversible` confirmation dialogs.

## Architecture Decisions

- **Zero external npm dependencies**: Everything runs natively in modern browsers and Node.js `v22+` (`v26.13.1` verified locally) via standard ES modules and Web Crypto.
- **Exact copy of official patched runtime**: `skills/agentify-website/runtime/` from `cognizant-ai-labs/agentic-web` is copied verbatim into both `sites/cms-rate-oracle/runtime/` and `sites/medbill-shield/runtime/` so Stage 1 conformance checks and cross-origin bridge calls work seamlessly.
- **Origin-switching build helper (`scripts/configure-origins.mjs`)**: Allows clean switching between local loopback dual-origin testing (`http://127.0.0.1:8080` ↔ `http://localhost:8081`) and production HTTPS deployment URLs without hand-editing generated `.network.json` files.
- **Integer-cent deterministic arithmetic**: All monetary amounts use integer cents (`billedCents`, `medicareAllowedCents`, `overchargeCents`) with `expectedVersion` and `expectedSavingsCents` concurrency guards.

## Task List

### Phase 1: Foundation & Community Toolkit
- [ ] Task 1: Scaffold workspace, hosting configs, runtime copies, and origin/build scripts
- [ ] Task 2: Implement `packages/oaw-guard-kit` with TDD unit tests (`node --test`)

### Checkpoint: Foundation
- [ ] `oaw-guard-kit` tests pass (PII redaction, ECDSA P-256 1-byte tamper check, WebMCP dual bridge, AdaptiveSurface Undo)

### Phase 2: Origin B (`cms-rate-oracle`)
- [ ] Task 3: Build deterministic CMS Medicare / NCCI / NSA oracle engine, UI, and SVG/data explorer
- [ ] Task 4: Author `cms_rate_oracle.hocon`, `agent-manifest.json`, `site-actions.js`, `bridge/bridge-actions.js`, `site.js`, compile & pass `ScriptedModel` tests

### Checkpoint: Origin B
- [ ] `build_network.mjs --check` passes with 0 errors/warnings; `sites/cms-rate-oracle/tests/*.test.mjs` pass

### Phase 3: Origin A (`medbill-shield`)
- [ ] Task 5: Build deterministic EOB/bill auditor engine, SVG waterfall charts, Spec §7 adaptive UI, and tamper-test lab
- [ ] Task 6: Author `medbill_shield.hocon` (3-agent + Origin B partner), `agent-manifest.json`, `site-actions.js`, `bridge/bridge-actions.js`, `site.js`, compile & pass `ScriptedModel` + PII-egress tests

### Checkpoint: Origin A
- [ ] `build_network.mjs --check` passes with 0 errors/warnings; `sites/medbill-shield/tests/*.test.mjs` pass

### Phase 4: Cross-Origin & Stage 1 Verification & Polish
- [ ] Task 7: Run `check_partner.mjs` cross-origin checks and official `conformance/check_site.mjs --local-site` in headless Chrome on both sites; fix any findings
- [ ] Task 8: Finalize READMEs, `docs/DEVPOST_SUBMISSION.md`, 2-minute narrated demo script, and re-run complete verification suite

### Checkpoint: Complete
- [ ] Both sites pass Stage 1 `conformance/check_site.mjs` with `Result: PASS` and 0 warnings
- [ ] All `node --test` suites pass after final edits

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Prompt + tool definitions exceed `CALL_BUDGET` (16,000 chars) | High (fails `agentified.test.mjs` & wastes user tokens) | Keep agent instructions concise, place rules in tool descriptions, assert exact char length in tests |
| Action naming triggers Stage 1 `page.asks` warning | Medium | Never start `write` action names with `submit`/`place`/`book`/`send`/`delete`; mark irreversible actions explicitly with `reviewDetails` |
| Same loopback hostname leaks BYOK key cookie across sites | High | Serve Origin A on `127.0.0.1:8080` and Origin B on `localhost:8081` during local tests |
| Chrome conformance script fails to find chat controls or blocks scripts | High | Use standard `#agent-app` reference layout + `data-ns-slot` containers + CSP/Trusted-Types-safe DOM APIs |
