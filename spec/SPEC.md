# Spec: MedBill Shield + CMS Rate Oracle — V1

## Objective

Build a winning, Stage-1-conformant multi-origin Open Agentic Web submission for the **Cognizant Open Agentic Web Challenge** (MVP Profile 0.3):

1. **MedBill Shield (`sites/medbill-shield/`, Origin A):** A privacy-first, browser-native medical bill, EOB, and No Surprises Act auditor. Visitors can paste or build itemized medical bills and receive instant, deterministic audits (duplicate CPT detection, NCCI unbundling/MUE checks, Medicare Fee Schedule benchmark comparisons, and 45 CFR § 149 No Surprises Act / Good Faith Estimate $400 dispute eligibility) with **zero API key required** on the workbench, plus an embedded **3-agent Neuro SAN browser runtime** with CRUSE generative UI and BYOK support (Otari, OpenRouter, OpenAI, Anthropic, Gemini, Ollama).
2. **CMS Rate Oracle (`sites/cms-rate-oracle/`, Origin B):** An independent, publicly callable Open Agentic Website acting as the authoritative statutory & pricing peer. Other agentic sites can query its CORS-enabled read-only `bridge/bridge-actions.js` (`callerOrigins: ["*"]`) after an explicit per-request Visitor Consent Card (`< 140` chars, zero PII), or interact directly via its 2-agent Neuro SAN network and zero-key CPT/statute lookup workbench.
3. **Reusable Community Toolkit (`packages/oaw-guard-kit/`):** A zero-dependency, MIT/Apache-2.0 open-source ESM library (also embeddable as standalone files) providing:
   - `PiiEgressGuard`: Deterministic client-side PII & secret scanner/redactor that quarantines patient names, MRNs, SSNs, DOBs, phone numbers, emails, addresses, and insurance IDs inside browser-local `sly_data` so they never reach LLM prompts or partner sites.
   - `ReceiptSealer`: Web Crypto SHA-256 + ECDSA P-256 hash-chained audit receipt generator with 1-byte tamper verification.
   - `DualActionBridge`: Unified registration adapter exposing site actions to both OAW (`SiteActions` / `window.__nsweb`) and Chrome WebMCP (`navigator.modelContext` when present), plus A2A Agent Card metadata (`/.well-known/agent-card.json`).
   - `AdaptiveSurface`: Spec §7 adaptive page controller that dynamically adjusts page layout density, reading mode (Plain Patient vs. Billing Specialist), and urgent statutory deadline callouts from verified findings, with 1-click Undo.

### Why This Wins (Hackathon Criteria Alignment)

- **Stage 1 Pass/Fail Gate:** 100% pass on `node conformance/check_site.mjs` (both file checks and headless Chrome runtime checks) with 0 FAILs and 0 WARNs.
- **Technological Implementation:** Real multi-origin federation (`medbill-shield` ↔ `cms-rate-oracle`), patched Neuro SAN browser runtime, deny-by-default `sly_data` boundary, `expectedVersion` + `expectedSavingsCents` optimistic locks, `irreversible` confirmation modals with `reviewDetails`, Web Crypto ECDSA P-256 tamper detection, and WebMCP + A2A interoperability.
- **Design:** Editorial medical-advocacy visual identity (high-contrast clinical teal/slate/warm-ivory aesthetic, clean interactive SVG cost-waterfall & audit breakdowns, responsive mobile layout, WCAG-conscious focus management), immediately useful without any LLM key.
- **Potential Impact:** Tackles a massive, universal pain point (medical billing errors and surprise bills) where centralized cloud AI leaks sensitive PHI/EOBs, AND ships `oaw-guard-kit` as a reusable open-source toolkit for the community.
- **Quality of the Idea:** Zero overlap with all 173 existing entries in `docs/agentic_websites.md`; demonstrates *why* browser-local `sly_data` + cross-origin consent-gated peers beat centralized chatbots.

---

## Tech Stack

- **Standards & Runtime:** HTML5, CSS3, ES2022+ JavaScript Modules (zero build-step bundler required; runs natively in modern browsers and Node.js `v22+` / `v26.13.1`), Web Crypto API (`crypto.subtle`), Trusted Types compatible (`runtime/trusted-types.js`).
- **Agent Network Format & Runtime:** Neuro SAN HOCON (`*.hocon`) compiled to `*.network.json` via `agentic-web/skills/agentify-website/scripts/build_network.mjs`, executed by the official patched `nsdeploy` browser runtime (`skills/agentify-website/runtime/`).
- **Testing & Conformance:** Node.js built-in test runner (`node --test`), DOM stand-in + `ScriptedModel` from `skills/agentify-website/templates/tests/`, `check_partner.mjs`, `serve_site.mjs`, and official `conformance/check_site.mjs` in headless Google Chrome.
- **Static Hosting Compatibility:** Netlify/Cloudflare Pages (`_headers`), Vercel (`vercel.json`), GitHub Pages / any static HTTPS server.

---

## Commands

Run from workspace root (`d:\Open agent Web hackathon`, with `AGENTIC_WEB_DIR` pointing to the official `agentic-web` repo scripts or via npm scripts in `package.json`):

```powershell
# Configure partner URLs for local 2-origin testing (127.0.0.1:8080 <-> localhost:8081)
node scripts/configure-origins.mjs --mode local

# Build & validate both HOCON networks and manifests
node scripts/build-all.mjs
node scripts/build-all.mjs --check

# Run all unit, security, crypto, and ScriptedModel agent integration tests
node --test "packages/oaw-guard-kit/tests/*.test.mjs"
node --test "sites/cms-rate-oracle/tests/*.test.mjs"
node --test "sites/medbill-shield/tests/*.test.mjs"

# Serve both origins locally (separate hostnames to isolate localhost key cookies)
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/serve_site.mjs sites/medbill-shield --port 8080 --open-as 127.0.0.1
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/serve_site.mjs sites/cms-rate-oracle --port 8081 --open-as localhost

# Cross-origin partner verification
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/check_partner.mjs http://localhost:8081/cms_rate_oracle --origin http://127.0.0.1:8080
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/check_partner.mjs http://127.0.0.1:8080/medbill_shield --origin http://localhost:8081

# Official Stage 1 Conformance Check (with local Chrome)
node <AGENTIC_WEB_DIR>/conformance/check_site.mjs http://127.0.0.1:8080/ --local-site
node <AGENTIC_WEB_DIR>/conformance/check_site.mjs http://localhost:8081/ --local-site
```

---

## Project Structure

```text
d:\Open agent Web hackathon\
├── package.json                          # Workspace test & verification scripts (zero external npm deps)
├── LICENSE                               # MIT + Apache-2.0 notices for runtime/
├── README.md                             # Architecture, setup, multi-origin guide, Stage 1 verification
├── spec/
│   ├── capability-map.md                 # Dependency-ordered module map
│   └── SPEC.md                           # This specification
├── scripts/
│   ├── configure-origins.mjs             # Switches partner URLs & allowed_peers between local & production origins
│   └── build-all.mjs                     # Runs build_network.mjs on both sites + generates A2A cards
├── packages/
│   └── oaw-guard-kit/                    # Reusable open-source community library
│       ├── index.mjs                     # Public ESM entry point
│       ├── pii-egress-guard.mjs          # Deterministic PHI/PII/secret detector & sly_data sanitizer
│       ├── receipt-sealer.mjs            # Web Crypto SHA-256 + ECDSA P-256 hash-chain sealer & tamper check
│       ├── dual-action-bridge.mjs        # Unified OAW SiteActions + Chrome WebMCP (navigator.modelContext) adapter
│       ├── adaptive-surface.mjs          # Spec §7 Adaptive UI controller with Undo history
│       └── tests/
│           └── oaw-guard-kit.test.mjs    # Comprehensive unit tests
├── sites/
│   ├── cms-rate-oracle/                  # Origin B: Independent CMS & No Surprises Act Peer
│   │   ├── index.html                    # Zero-key CPT/NCCI/NSA explorer + Assistant mount
│   │   ├── styles.css                    # Clinical slate/amber/ivory styling + assistant overrides
│   │   ├── _headers                      # CORS (* on agent files) + sandbox-worker CSP
│   │   ├── vercel.json                   # Equivalent CORS & CSP headers for Vercel
│   │   ├── js/
│   │   │   ├── oracle-data.js            # Verified 2026 CMS CPT/MPFS/NCCI/MUE/NSA dataset & citations
│   │   │   ├── oracle-engine.js          # Deterministic lookup, GPCI & unbundling analyzer (App.page)
│   │   │   └── app.js                    # Page UI controller + workbench handlers
│   │   ├── lib/oaw-guard-kit/            # Bundled static copy of oaw-guard-kit modules
│   │   ├── runtime/                      # Official patched nsdeploy runtime (copied unchanged)
│   │   ├── bridge/
│   │   │   ├── action-bridge.html        # Generated by build_network.mjs
│   │   │   ├── agent-manifest.json       # Generated by build_network.mjs
│   │   │   └── bridge-actions.js         # Shares 4 public read-only actions (callerOrigins: ["*"])
│   │   ├── .well-known/
│   │   │   ├── agent-card.json           # A2A Agent Card
│   │   │   ├── nsdeploy.json             # Generated by build_network.mjs
│   │   │   └── nsdeploy-agent.json       # Generated by build_network.mjs
│   │   ├── cms_rate_oracle.hocon         # 2-agent Neuro SAN network source
│   │   ├── cms_rate_oracle.network.json  # Generated by build_network.mjs
│   │   ├── agent-manifest.json           # Site manifest
│   │   ├── agent-mcp.json                # Generated by build_network.mjs
│   │   ├── links.json                    # Empty link map
│   │   ├── site-actions.js               # Registers oracle actions + WebMCP dual bridge
│   │   ├── site.js                       # AssistantMount + reviewDetails + consent focus management
│   │   └── tests/                        # Node integration & conformance tests
│   └── medbill-shield/                   # Origin A: Flagship Privacy-First Medical Bill Auditor
│       ├── index.html                    # Zero-key EOB/Bill Workbench + SVG Chart + Adaptive Controls + Assistant
│       ├── styles.css                    # Medical-advocacy editorial palette + CRUSE/dialog styles
│       ├── _headers                      # CORS + CSP (connect-src/frame-src for partner & routers) + sandbox CSP
│       ├── vercel.json                   # Equivalent headers for Vercel
│       ├── js/
│       │   ├── audit-data.js             # Sample realistic clinical/ER scenarios & deterministic baseline tables
│       │   ├── audit-engine.js           # Deterministic bill auditor, PII firewall, sly_data vault, App.page
│       │   ├── svg-charts.js             # Zero-dependency SVG Billed vs. Medicare vs. Savings waterfall renderer
│       │   └── app.js                    # Workbench UI, Adaptive Surface hooks, tamper-test demo, export
│       ├── lib/oaw-guard-kit/            # Bundled static copy of oaw-guard-kit modules
│       ├── runtime/                      # Official patched nsdeploy runtime (copied unchanged)
│       ├── bridge/
│       │   ├── action-bridge.html        # Generated by build_network.mjs
│       │   ├── agent-manifest.json       # Generated by build_network.mjs
│       │   └── bridge-actions.js         # Shares sanitized read-only CPT audit actions (callerOrigins: ["*"])
│       ├── .well-known/
│       │   ├── agent-card.json           # A2A Agent Card
│       │   ├── nsdeploy.json             # Generated by build_network.mjs
│       │   └── nsdeploy-agent.json       # Generated by build_network.mjs
│       ├── medbill_shield.hocon          # 3-agent Neuro SAN network source
│       ├── medbill_shield.network.json   # Generated by build_network.mjs
│       ├── agent-manifest.json           # Closed peer_policy allowing Origin B + BYOK routers
│       ├── agent-mcp.json                # Generated by build_network.mjs
│       ├── links.json                    # Empty link map
│       ├── site-actions.js               # Registers read/write/irreversible actions + WebMCP dual bridge
│       ├── site.js                       # AssistantMount + reviewDetails + refusal checks + consent focus
│       └── tests/                        # Node integration, PII-egress, tamper, & ScriptedModel tests
└── docs/
    └── DEVPOST_SUBMISSION.md             # Hackathon submission writeup, 2-min YouTube demo script, deploy guide
```

---

## Code Style

Clean, dependency-free, documented ES modules with shallow nesting, explicit error objects (`{ ok: false, reason, field }`), and strict separation between deterministic domain code and thin `site-actions.js` wrappers:

```javascript
/**
 * Validate bill line items and compute deterministic audit findings without mutating UI focus.
 *
 * @param {object} args - Validated arguments from form or site action.
 * @returns {{ ok: boolean, reason?: string, field?: string, version?: number }}
 */
export function auditLineItems(args) {
  if (!Array.isArray(args.lines) || args.lines.length === 0) {
    return { ok: false, reason: "Add at least one CPT or HCPCS line item to audit.", field: "lines" };
  }
  // Deterministic calculation in integer cents to prevent floating-point drift.
  const totalBilledCents = args.lines.reduce((sum, item) => sum + item.billedCents * item.units, 0);
  return { ok: true, totalBilledCents };
}
```

Conventions:
- Integer cents for all monetary math; formatted currency strings (`$1,240.00`) returned alongside exact integer cents where downstream actions verify `expectedSavingsCents`.
- All dates formatted both as ISO (`YYYY-MM-DD`) and weekday-readable (`Tue, Feb 15, 2027`) per `site_actions.md`.
- Never use `innerHTML` with unescaped user/model text; construct DOM nodes with `document.createElement` + `textContent` (or pass through `runtime/trusted-types.js` `trustedHtml` when parsing HTML).
- Never copy `runtime/` files with edits; copy `skills/agentify-website/runtime/` verbatim.

---

## Agent Networks & Actions Design

### 1. Origin B: `cms_rate_oracle` (2-Agent Network)
- **Front Agent (`oracle_concierge`):** Greets visitors, answers Medicare MPFS/OPPS rate, NCCI edit, and No Surprises Act questions using `website_lookup_cpt_benchmark`, `website_check_ncci_unbundling`, `website_evaluate_nsa_protection`, and `website_get_oracle_catalog`, or delegates complex multi-code statutory analysis to `coding_statute_specialist`. Owns `website_seal_benchmark_attestation` (or delegates to specialist? Wait: keeping `website_seal_benchmark_attestation` on a focused specialist or front agent — let's keep `coding_statute_specialist` owning `website_check_ncci_unbundling` + `website_evaluate_nsa_protection` + `website_seal_benchmark_attestation` or keep reads on both so single-turn bridge calls work fast!).
  - *Crucial rule from `network_design.md`:* When another site calls `cms_rate_oracle` across the bridge, keeping `website_lookup_cpt_benchmark`, `website_check_ncci_unbundling`, and `website_evaluate_nsa_protection` directly on `oracle_concierge` avoids an extra cross-origin LLM hop! `coding_statute_specialist` handles deep multi-rule statutory synthesis and `website_seal_benchmark_attestation` (`irreversible`, local-only).
- **Bridge Shared Reads (`callerOrigins: ["*"]`):** `get_oracle_catalog`, `lookup_cpt_benchmark`, `check_ncci_unbundling`, `evaluate_nsa_protection`. Zero PII ever accepted or stored.

### 2. Origin A: `medbill_shield` (3-Agent Network)
- **Front Agent (`shield_concierge`):**
  - Tools: `website_get_bill_state` (`read`), `website_audit_bill_lines` (`write`), `website_redact_patient_pii` (`write`, `slyData: { writes: ["patient_name", "patient_mrn", "patient_dob", "insurance_id"] }`), `website_set_surface_mode` (`write`), `bill_analyst` (internal specialist), `dispute_sealer` (internal specialist), and `<originB>/cms_rate_oracle` (external partner network!).
  - Keeps outbound partner requests under 140 characters, containing ONLY anonymized CPT codes, setting (`er`/`outpatient`/`inpatient`), network status, and locality — **zero patient PII**.
- **Specialist 1 (`bill_analyst`):**
  - Tools: `website_get_bill_state`, `website_audit_bill_lines`. Analyzes duplicate lines, excessive Medicare multiples, facility fees, and preventive coding flags strictly from deterministic tool receipts.
- **Specialist 2 (`dispute_sealer`):**
  - Tools: `website_get_bill_state`, `website_seal_dispute_dossier` (`irreversible`, requires `expectedVersion` and `expectedSavingsCents`, gated by `AssistantMount.reviewDetails` + read-only validation check before any modal opens).
- **Private Context (`sly_data`):**
  - Explicitly named allowlists (`["patient_name", "patient_mrn", "patient_dob", "insurance_id", "dispute_seal_id"]` on `allow.to_upstream` / never `"*"` or `true`), and `allow.to_downstream: false` so zero `sly_data` ever crosses to `cms-rate-oracle`.
- **Bridge Shared Reads (`callerOrigins: ["*"]`):** `get_shield_capabilities`, `audit_anonymized_cpt_lines` (stateless, fresh store, never reads visitor's local tab `sly_data` or bill!).

---

## Testing Strategy

1. **Unit & Security Tests (`packages/oaw-guard-kit/tests/*.test.mjs`):**
   - PII redaction coverage (SSN, MRN, DOB, phone, email, address, insurance ID, bearer/API keys) and fail-closed verification that redacted strings retain zero raw tokens.
   - SHA-256 + ECDSA P-256 signing, verification, hash-chain linking, and **1-byte tamper detection**.
   - DualActionBridge registering cleanly with a mock `navigator.modelContext` (WebMCP) alongside `ActionRegistry`, plus cleanup.
   - AdaptiveSurface density/mode switching and Undo stack integrity.
2. **Site Integration Tests (`sites/*/tests/*.test.mjs`):**
   - Official `templates/tests/agentified.test.mjs` checks: valid HOCON/JSON, `CALL_BUDGET <= 16000` chars per model call, `actions.agentTools` parity, `expectedVersion` & `expectedSavingsCents` mismatch refusals, `irreversible` confirmation refusal without dialog, `reviewDetails` parity with UI, consent focus restoration, zero leaked PII across peer calls/refusals, and multi-item boundary math checks verified against hand-computed cents.
3. **Build, Bridge & Official Stage 1 Chrome Conformance:**
   - `build_network.mjs --check` passes with 0 errors and 0 warnings on both sites.
   - `check_partner.mjs` passes cross-origin between `http://127.0.0.1:8080` and `http://localhost:8081`.
   - `node conformance/check_site.mjs ... --local-site` passes **Stage 1 PASS** (both file check and headless Chrome page check) on **BOTH** `medbill-shield` and `cms-rate-oracle`!

---

## Boundaries

- **Always do:**
  - Copy `skills/agentify-website/runtime/` completely unchanged into both sites.
  - Keep all billing/statutory math deterministic in JS code (`oracle-engine.js`, `audit-engine.js`), never trusting LLM arithmetic.
  - Run `build_network.mjs --check`, all `node --test` suites, `check_partner.mjs`, and `conformance/check_site.mjs` after every final edit.
  - Label synthetic/sample clinical bills clearly as sample scenarios and include a prominent disclaimer that MedBill Shield provides educational billing/statutory analysis, not legal or medical advice.
- **Ask first:**
  - Before making any network/remote deployment or opening a PR to `cognizant-ai-labs/agentic-web`.
  - Before configuring final production domain URLs once you choose where to host (Vercel / Cloudflare Pages / GitHub Pages).
- **Never do:**
  - Never hardcode, store, or transmit any real or test LLM API key inside site files, manifests, URLs, or peer requests.
  - Never send patient PII (`sly_data` or raw EOB text) to an external peer or include `"*"` / `true` in `sly_data` allow rules.
  - Never modify generated files (`*.network.json`, `agent-mcp.json`, `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `.well-known/nsdeploy*.json`) by hand — always regenerate via `build_network.mjs`.
  - Never bypass `irreversible` confirmation modals or omit read-only pre-checks in `reviewDetails`.

---

## Success Criteria

1. Both `sites/medbill-shield` and `sites/cms-rate-oracle` achieve `Result: PASS` (0 FAILs, 0 WARNs) from `conformance/check_site.mjs` with local Chrome enabled.
2. `check_partner.mjs` verifies cross-origin communication in both directions with 0 errors.
3. All unit, security, PII-redaction, tamper-detection, and `ScriptedModel` integration tests pass (`exit code 0`).
4. Zero-key visitors can immediately audit sample or custom medical bills, visualize savings via interactive SVG charts, toggle Adaptive Surface modes with Undo, test live PII redaction + 1-byte tamper detection, and seal/export an ECDSA-signed Itemized Bill & No Surprises Act Dispute Dossier.
5. `packages/oaw-guard-kit` is cleanly packaged, documented, and independently testable as a reusable open-source module for the Open Agentic Web community.
6. Production hosting config (`_headers`, `vercel.json`) and `scripts/configure-origins.mjs` make deploying to 2 live HTTPS origins turnkey, accompanied by a ready-to-paste Devpost writeup and < 2-minute video script.

---

## Out of Scope (Deferred to V2)

- Client-side OCR/PDF binary parsing (using Tesseract/PDF.js wasm bundles would bloat static load time and risks hitting the 5 MB Stage 1 file limit; V1 accepts pasted EOB/bill text, CSV lines, structured line-item forms, and 1-click scenarios).
- Live OAuth integration with hospital EHR/MyChart portals (requires organizational FHIR app registration).
- Server-side payer clearinghouse EDI 837/835 submission.

---

## Open Questions

1. Do you already have a preferred static host (e.g., **Cloudflare Pages**, **Vercel**, or **GitHub Pages** — note: for 2 distinct origins on GitHub Pages you'd either use two GitHub repos/orgs or e.g. GitHub Pages + Vercel/Cloudflare Pages so Origin A and Origin B have genuinely distinct origins)?
2. Are you ready for me to lock this spec, create the implementation plan, and start building all 4 modules end-to-end?
