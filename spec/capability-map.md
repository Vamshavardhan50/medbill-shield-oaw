# Capability Map: MedBill Shield & Open Agentic Web Ecosystem

| Module ID | Responsibility | Depends On |
|---|---|---|
| `oaw-guard-kit` | Reusable zero-dependency ESM toolkit: deterministic PII/secret redaction & `sly_data` guard (`PiiEgressGuard`), Web Crypto SHA-256 + ECDSA P-256 hash-chained receipt sealing (`ReceiptSealer`), Dual OAW + WebMCP (`navigator.modelContext`) + A2A card bridge (`DualActionBridge`), and Spec §7 Adaptive UI controller (`AdaptiveSurface`). | — |
| `cms-rate-oracle` | Origin B: Independent public Open Agentic Website publishing deterministic 2026 CMS Medicare fee benchmarks, NCCI unbundling/MUE edits, and No Surprises Act (45 CFR § 149) / Hospital Price Transparency rules via a 2-agent Neuro SAN network, read-only CORS action bridge (`callerOrigins: ["*"]`), A2A card, and zero-key benchmark explorer. | `oaw-guard-kit` |
| `medbill-shield` | Origin A: Flagship privacy-first Open Agentic Website for auditing medical bills & EOBs locally in the browser (`sly_data` PII vault, duplicate/NCCI/Medicare-multiple/NSA engine, adaptive UI, 3-agent Neuro SAN network, CRUSE generative visualizations, consent-gated cross-origin calls to `cms-rate-oracle`, and `irreversible` ECDSA-sealed dispute packet generation). | `oaw-guard-kit`, `cms-rate-oracle` |
| `verify-and-deploy` | Cross-origin origin-rewriting script, static hosting configs (`_headers`, `vercel.json`), automated test suite (`node --test`), `build_network.mjs --check`, `check_partner.mjs`, headless Chrome `conformance/check_site.mjs` Stage 1 validation, and Devpost submission kit. | `cms-rate-oracle`, `medbill-shield` |

Build order: `oaw-guard-kit` → `cms-rate-oracle` → `medbill-shield` → `verify-and-deploy`
