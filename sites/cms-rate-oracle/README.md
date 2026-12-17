# CMS Rate Oracle (Origin B)

Public, zero-PII Open Agentic Website publishing deterministic 2026 CMS Medicare MPFS/OPPS GPCI benchmarks, NCCI PTP unbundling pairs, live NIH/NLM NPI & HCPCS Level II federal registry lookups, 45 CFR § 149 No Surprises Act / Good Faith Estimate ($400 PPDR) statutory checks, and an isolated cross-origin PPDR filing confirmation window.

## Serve Locally

From the workspace root (requires Node 22+ and `cognizant-ai-labs/agentic-web`):

```powershell
node <AGENTIC_WEB_DIR>/skills/agentify-website/scripts/serve_site.mjs sites/cms-rate-oracle --port 8081 --open-as localhost
```

## Public Files & Architecture

- `index.html`, `styles.css`, `js/oracle-data.js`, `js/oracle-engine.js`, `js/nlm-client.js`, `js/app.js` — Zero-key CPT/GPCI, NCCI, 45 CFR § 149 NSA, live `clinicaltables.nlm.nih.gov` CORS federal registry lookup (with offline fallback), and ECDSA P-256 attestation workbench.
- `cms_rate_oracle.hocon` -> `cms_rate_oracle.network.json` — 2-agent Neuro SAN network (`oracle_concierge` + `coding_statute_specialist`).
- `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `.well-known/agent-card.json`, `.well-known/agent-phonebook.json` — Public discovery & phonebook metadata (`Access-Control-Allow-Origin: *` via `_headers` and `vercel.json`).
- `site-actions.js` — Registers local OAW + WebMCP actions: `get_oracle_catalog`, `lookup_cpt_benchmark`, `check_ncci_unbundling`, `evaluate_nsa_protection`, `lookup_federal_registry`, and `seal_benchmark_attestation` (`irreversible`).
- `bridge/action-bridge.html`, `bridge/agent-manifest.json`, `bridge/bridge-actions.js`, `bridge/write-window.js` — Cross-origin bridge sharing 5 public read-only lookups with `callerOrigins: ["*"]`, plus `register_nsa_ppdr_filing` (`effect: "irreversible"`, `confirmsInWindow: true`, `callerOrigins` restricted strictly to `MedBill Shield` — never `"*"`).
- `runtime/` — Official patched `nsdeploy` browser runtime (copied verbatim from upstream commit `295c757`).

## Privacy & Key Handling

- Visitor chat messages and the page data read by tools are sent directly from your browser to the LLM provider selected in **⚙ AI model settings**. No patient PHI is accepted on read tools.
- When a caller on `MedBill Shield` opens `register_nsa_ppdr_filing`, confidential contact fields (name, email, claim ID) stay strictly inside Origin B's isolated confirmation window; only a non-PII `NSA-PPDR-2026-*` reference and ECDSA chain hash return to the caller chat.
- For local testing with your own key, select **Delete setup** under **Advanced settings (optional)** when finished and close the tab.
- **Network URL (for peer callers):** `<site-base>/cms_rate_oracle`.
