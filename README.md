# MedBill Shield + CMS Rate Oracle

**Privacy-first, multi-origin Open Agentic Web (MVP Profile 0.3) medical bill, NCCI unbundling, and 45 CFR § 149 No Surprises Act auditor — built for the Cognizant Open Agentic Web Challenge.**

Patients hit with confusing or inflated medical bills cannot safely paste Explanations of Benefits (EOBs), Member IDs, MRNs, or diagnoses into centralized AI chatbots, and naive small-model wrappers fail under Unicode steganography, indirect prompt injections, and dollar-boundary math errors. **MedBill Shield** solves all of these structurally using Open Agentic Web MVP Profile 0.3:

1. **Origin A — [MedBill Shield](sites/medbill-shield/):** Audits itemized bills & EOBs deterministically in the browser (`0` AI key required), strips BiDi/Unicode-Tag steganography & indirect prompt injections (`OutputInjectionGuard`), quarantines sensitive PHI inside browser-local `sly_data` (`PiiEgressGuard`), verifies real U.S. hospital NPIs via live NIH/NLM CORS APIs (`NlmClinicalClient`), renders SVG cost-waterfall charts, adapts layout density (`AdaptiveSurface` with 1-click Undo), runs a **3-agent Neuro SAN network** with CRUSE & BYOK (or optional Cloudflare Worker publisher proxy), ships a **20-Trap Adversarial Security Lab** + **Keyless 5-Stage Protocol Replay**, and seals tamper-evident **ECDSA P-256 + SHA-256** dispute dossiers behind `irreversible` confirmation dialogs.
2. **Origin B — [CMS Rate Oracle](sites/cms-rate-oracle/):** An independent, public statutory & pricing peer exposing 2026 CMS Medicare MPFS/OPPS GPCI benchmarks, NCCI PTP unbundling pairs, live **NIH/NLM NPI Organizations & HCPCS Level II** CORS lookups (`lookup_federal_registry`), and 45 CFR § 149 No Surprises Act / Good Faith Estimate ($400 PPDR) rules through a **2-agent Neuro SAN network**, A2A Agent Card, `.well-known/agent-phonebook.json`, public read-only Action Bridge (`callerOrigins: ["*"]`), and an isolated cross-origin **`WriteWindow` (`bridge/write-window.js`)** where visitors enter confidential PPDR filing contact details directly on Origin B while returning only a non-PII filing reference + ECDSA chain hash to Origin A.
3. **Reusable Community Library — [`oaw-guard-kit`](packages/oaw-guard-kit/):** Zero-dependency ESM toolkit for Open Agentic Web builders:
   - `PiiEgressGuard` (client-side PHI/PII/secret redaction + `assertZeroEgress`)
   - `OutputInjectionGuard` (Trojan-Source BiDi/Tag stego stripping, indirect prompt-injection neutralization, URL allowlist & `sly_data` output firewall)
   - `ReceiptSealer` (Web Crypto SHA-256 + ECDSA P-256 hash chains + 1-byte tamper verification)
   - `DualActionBridge` (registers OAW `SiteActions` + Chrome WebMCP `navigator.modelContext` + A2A Agent Cards)
   - `AdaptiveSurface` (Spec §7 adaptive page controller with Undo stack)
4. **Optional Publisher-Funded CORS Proxy — [`workers/otari-proxy/`](workers/otari-proxy/):** Turnkey Cloudflare Worker (`Spec §4 publisher_funded`) with IP rate limiting, model allowlisting, `max_tokens` ceiling, zero committed secrets, and clean `429` BYOK fallback.

---

## Repository Layout

```text
├── package.json                    # Zero-dependency Node (>=22) test, eval & deploy scripts
├── LICENSE                         # MIT + Apache-2.0 notice for official runtime/
├── packages/
│   └── oaw-guard-kit/              # Reusable open-source OAW security, crypto, WebMCP & UI kit
├── sites/
│   ├── medbill-shield/             # Origin A: EOB/Bill Auditor, 20-Trap Lab, Keyless Replay (3-agent Neuro SAN)
│   └── cms-rate-oracle/            # Origin B: CMS/NSA Oracle, Live NIH/NLM CORS, PPDR WriteWindow (2-agent)
├── workers/
│   └── otari-proxy/                # Optional Cloudflare Worker CORS proxy for publisher-funded BYOK-free chat
├── scripts/
│   ├── configure-origins.mjs       # Rewrites partner URLs, WriteWindow CALLERS, phonebooks, CSP & router
│   ├── build-all.mjs               # Syncs oaw-guard-kit & nlm-client and runs build_network.mjs on both sites
│   ├── build-deploy.mjs            # Produces clean static dist/medbill-shield & dist/cms-rate-oracle bundles
│   ├── eval-adversarial.mjs        # CLI runner for the 20-Trap Adversarial Evaluation vs. naive baseline
│   └── verify-local.mjs            # Boots both local origins + runs check_partner + Chrome Stage 1 conformance
└── docs/
    └── DEVPOST_SUBMISSION.md       # Devpost pitch, 2-min YouTube script, launch & PR checklist
```

---

## Quickstart (Local Testing, Adversarial Eval & Stage 1 Conformance)

Requires **Node.js 22+** and **Chrome/Chromium 120+** (for `conformance/check_site.mjs`). Set `AGENTIC_WEB_DIR` to your local clone of [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web).

```powershell
# 1. Configure local dual origins (http://127.0.0.1:8080 <-> http://localhost:8081)
npm run origins:local

# 2. Sync shared modules & validate both HOCON networks, manifests, bridges, and discovery files
npm run build
npm run build:check

# 3. Run all unit, security, crypto, PII-egress, WriteWindow, NLM CORS, and ScriptedModel agent tests
npm test

# 4. Run the 20-Trap Adversarial Security Evaluation CLI scorecard
npm run eval:adversarial

# 5. Build clean static deployment bundles under dist/
npm run build:deploy

# 6. Run live dual-origin partner checks + headless Chrome Stage 1 Conformance on BOTH sites
node scripts/verify-local.mjs
```

### Trying the Sites Live with an AI Key

Serve both sites on separate loopback hostnames (never the same hostname, so localhost key cookies stay isolated):

```powershell
node $env:AGENTIC_WEB_DIR/skills/agentify-website/scripts/serve_site.mjs sites/medbill-shield --port 8080 --open-as 127.0.0.1
node $env:AGENTIC_WEB_DIR/skills/agentify-website/scripts/serve_site.mjs sites/cms-rate-oracle --port 8081 --open-as localhost
```

Open `http://127.0.0.1:8080/`, try **Test Stego + Prompt-Attack Bill**, **Verify Hospital NPI (Live NIH/NLM)**, **Run All 20 Security Traps**, and **Keyless Multi-Origin Protocol Replay** immediately without a key; then expand **⚙ AI model settings**, click **Connect with Otari** (or **Connect with OpenRouter**, or paste a low-cap key), and select **Save and start**. When done testing locally, select **Delete setup** under **Advanced settings (optional)** and close the tab.

---

## Production Static Deployment (2 Separate HTTPS Origins + Optional Publisher Worker)

1. Optionally deploy `workers/otari-proxy/` with Wrangler and set `npx wrangler secret put OTARI_API_KEY`.
2. Deploy Origin B (`dist/cms-rate-oracle/`) and Origin A (`dist/medbill-shield/`) on separate HTTPS origins (e.g., Cloudflare Pages):

```powershell
node scripts/configure-origins.mjs --shield https://<your-shield-domain> --oracle https://<your-oracle-domain>
# (Optional: append --publisher-router https://<your-worker>.workers.dev/v1 for turnkey free judge chat)
npm run build
npm run build:check
npm test
npm run build:deploy
```

Deploy `dist/cms-rate-oracle` and `dist/medbill-shield`, then run official Stage 1 conformance against your live URLs:

```powershell
node $env:AGENTIC_WEB_DIR/conformance/check_site.mjs https://<your-oracle-domain>/
node $env:AGENTIC_WEB_DIR/conformance/check_site.mjs https://<your-shield-domain>/
```

---

## Disclaimer

Synthetic sample bills and reference rate tables are provided strictly for billing transparency education and dispute preparation. MedBill Shield and CMS Rate Oracle do not provide legal, medical, or insurance brokerage advice.
