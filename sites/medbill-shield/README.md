# MedBill Shield (Origin A)

Privacy-first Open Agentic Website for auditing medical bills & EOBs in the browser while stripping prompt-injection/stego payloads and quarantining sensitive PHI inside browser-local `sly_data`.

## Serve Locally

Serve both sites on separate loopback hostnames from the workspace root so localhost API key cookies stay isolated:

```powershell
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/serve_site.mjs sites/medbill-shield --port 8080 --open-as 127.0.0.1
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/serve_site.mjs sites/cms-rate-oracle --port 8081 --open-as localhost
```

## Files & Architecture

- `index.html`, `styles.css`, `js/audit-data.js`, `js/audit-engine.js`, `js/nlm-client.js`, `js/adversarial-lab.js`, `js/svg-charts.js`, `js/app.js`, `js/origin-config.js` — Zero-key EOB auditor, `OutputInjectionGuard` stego & injection scanner, live NIH/NLM NPI verification, 20-Trap Adversarial Security Lab, Keyless 5-Stage Protocol Replay, SVG cost waterfall chart, `sly_data` inspector, Spec §7 Adaptive Surface with Undo, and ECDSA P-256 tamper detection.
- `lib/oaw-guard-kit/` — Synced copy of `packages/oaw-guard-kit/`.
- `medbill_shield.hocon` -> `medbill_shield.network.json` — 3-agent Neuro SAN network (`shield_concierge`, `bill_analyst`, `dispute_sealer`).
- `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `.well-known/agent-card.json`, `.well-known/agent-phonebook.json` — Public discovery & phonebook metadata (`Access-Control-Allow-Origin: *` via `_headers` and `vercel.json`).
- `site-actions.js` — Registers OAW + WebMCP actions (`get_bill_state`, `audit_anonymized_cpt_lines`, `load_sample_bill`, `audit_bill_lines`, `add_bill_line`, `redact_patient_pii`, `set_surface_mode`, and irreversible `seal_dispute_dossier`).
- `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `bridge/bridge-actions.js` — Cross-origin bridge sharing stateless read-only `get_bill_state` and `audit_anonymized_cpt_lines` (`callerOrigins: ["*"]`, zero visitor PHI).
- `runtime/` — Official patched `nsdeploy` browser runtime (copied verbatim from upstream commit `295c757`).

## Privacy & Key Handling

- Raw patient names, DOBs, MRNs, SSNs, addresses, phone numbers, emails, API tokens, and insurance IDs stay in browser-local `sly_data` (`PiiEgressGuard` + `OutputInjectionGuard`).
- Only redacted summaries and anonymized CPT/locality codes reach the visitor-selected LLM provider in **⚙ AI model settings** (or the optional publisher-funded Cloudflare proxy when configured). After testing locally, click **Delete setup** under **Advanced settings (optional)** and close the tab.
- **Network URL:** `<site-base>/medbill_shield`. Other agent sites receive only the 2 stateless read-only tools in `bridge/bridge-actions.js`.

## Linked Site: CMS Rate Oracle

- **Partner Network URL:** Configured in `medbill_shield.hocon` (`http://localhost:8081/cms_rate_oracle` locally; switched via `scripts/configure-origins.mjs` before HTTPS hosting).
- **Visitor Consent Card:** Before any request leaves to `CMS Rate Oracle`, the runtime displays a consent card naming the host and the first 140 characters of the request. Selecting **Always allow** skips the consent card for that host until reload.
- **Request Privacy & Isolated `WriteWindow`:** `MedBill Shield` blocks `sly_data` from flowing downstream (`allow.to_downstream.sly_data: false`). When initiating a federal No Surprises Act PPDR filing (`register_nsa_ppdr_filing`), CMS Rate Oracle opens its own isolated `bridge/write-window.js` form on Origin B (`callerOrigins: ["http://127.0.0.1:8080"]` or configured HTTPS origin), where the visitor types their name, email, and claim ID solely on Origin B; only a non-PII `NSA-PPDR-2026-*` reference returns to `MedBill Shield`.
- **Browser Execution:** `CMS Rate Oracle` runs inside the visitor's browser using the visitor's selected LLM key and step budget, with access only to the actions its `bridge/bridge-actions.js` exposes to this origin.
