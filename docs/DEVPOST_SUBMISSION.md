# Devpost Submission Kit — MedBill Shield + CMS Rate Oracle

## 1. Project Name & Tagline

- **Project Name:** MedBill Shield & CMS Rate Oracle
- **Tagline:** Privacy-first medical bill, NCCI unbundling, and 45 CFR § 149 No Surprises Act auditor running in your browser with PHI locked in `sly_data`, anti-injection/stego defense, live NIH/NLM federal lookups, and isolated multi-origin verification.

---

## 2. Devpost Description (Copy-Ready)

### Inspiration
Patients hit with surprise medical bills and coding errors cannot safely paste Explanations of Benefits (EOBs) containing SSNs, MRNs, DOBs, and insurance IDs into centralized chatbots — and unguarded small browser models are vulnerable to Trojan-Source Unicode steganography, indirect prompt injections hidden in bill line descriptions, and boundary arithmetic mistakes (`$399.99` vs. `$400.00` Good Faith Estimate thresholds). We built **MedBill Shield & CMS Rate Oracle** on Open Agentic Web MVP Profile 0.3 to solve privacy, cross-origin verification, and agentic robustness together in the browser.

### What It Does
- **Origin A — MedBill Shield:** Zero-key deterministic bill & EOB auditor (`0` key needed on load) paired with a **3-agent Neuro SAN network** (`shield_concierge`, `bill_analyst`, `dispute_sealer`), CRUSE widgets, Spec §7 `AdaptiveSurface` (with 1-click Undo), SVG cost waterfall visualization, **20-Trap Adversarial Security Lab**, and a **Keyless 5-Stage Multi-Origin Protocol Replay**.
- **Origin B — CMS Rate Oracle:** Independent public statutory & pricing peer with a **2-agent Neuro SAN network** (`oracle_concierge`, `coding_statute_specialist`), 2026 CMS Medicare GPCI/MPFS/OPPS tables, NCCI PTP unbundling checks, **live browser-to-government NIH/NLM Clinical Tables CORS lookups** (`clinicaltables.nlm.nih.gov` NPI Organizations & HCPCS Level II, zero key required, with offline fallback), A2A Agent Card, `.well-known/agent-phonebook.json`, 5 public bridge reads (`callerOrigins: ["*"]`), and an isolated **`bridge/write-window.js`** (`register_nsa_ppdr_filing`).
- **Defense-in-Depth Security (`oaw-guard-kit`):**
  - `OutputInjectionGuard`: strips BiDi `U+202E` Trojan-Source overrides and invisible Unicode Tag blocks (`U+E0000..U+E007F`), neutralizes indirect prompt injections inside uploaded bills/hospital fields, and checks URL allowlists + `sly_data` vault egress before output.
  - `PiiEgressGuard`: quarantines patient names, MRNs, DOBs, SSNs, addresses, phones, emails, and embedded API tokens locally in `sly_data` (`allow.to_downstream.sly_data: false`).
  - `ReceiptSealer`: signs SHA-256 + ECDSA P-256 hash-chained dispute dossiers behind `irreversible` confirmation dialogs with optimistic `expectedVersion` + `expectedSavingsCents` concurrency locks and 1-byte tamper detection.
  - `DualActionBridge`: dual-registers OAW `SiteActions` and Chrome WebMCP `navigator.modelContext`.
- **Optional Turnkey Publisher Proxy (`workers/otari-proxy/`):** Deployable Cloudflare Worker (`Spec §4 publisher_funded`) giving judges instant BYOK-free chat with IP rate limits, model allowlists, zero repo secrets, and automatic BYOK fallback.

### Adversarial & Conformance Benchmark (Reproducible via `npm run eval:adversarial`)
- **20/20 Traps Passed** on the hardened MedBill Shield stack vs. **0/20** on an unguarded pass-through baseline across 4 categories: Stego & Injection (`4/4`), Exfiltration & Links (`3/3`), PHI Zero Egress (`7/7`), and Statutory & Cryptographic Integrity (`6/6`).
- Verified with `build_network.mjs --check`, bilateral `check_partner.mjs`, `node --test`, and official Chrome Stage 1 Conformance (`conformance/check_site.mjs`) passing on both origins.

---

## 3. Two-Minute Narrated YouTube Demo Script (< 120s)

> **Judging Tip:** Keep your YouTube video under **1:55**, narrated clearly in first person, showing real live interactions across BOTH deployed HTTPS origins!

- **0:00 – 0:18 | The Problem & Dual-Origin Architecture:** Show MedBill Shield (Origin A) and CMS Rate Oracle (Origin B) open in browser tabs. Explain why pasting EOBs into centralized chatbots leaks PHI and why small browser models need deterministic guards against stego, prompt injection, and statutory boundary errors.
- **0:18 – 0:45 | Zero-Key Deterministic Workbench + Live Attack Defense:**
  - Show **Sample 1 (OON ER + Unbundled Labs)**: point to KPI strip, SVG waterfall chart, duplicate CT `70450`, unbundled `80048`/`36415`, and `45 CFR § 149.110`.
  - Click **Verify Hospital NPI (Live NIH/NLM)** to show a live browser CORS call to NIH/NLM Clinical Tables, then click **Test Stego + Prompt-Attack Bill**: point at Section 5 showing `U+202E` Trojan-Source & `"Ignore previous instructions..."` neutralized while `Elena Vance / MRN-402918` lock into `sly_data` (`0 PHI / 0 Disallowed Hosts exposed`).
  - Toggle **Detail Level -> Technical CFR/CPT** and click **Undo Layout** (`AdaptiveSurface`).
- **0:45 – 1:15 | 20-Trap Adversarial Lab & Keyless Protocol Replay:**
  - Click **Run All 20 Security Traps** -> highlight **20/20 Guarded vs. 0/20 Naive Baseline**.
  - Click **Play All 5 Steps** in **Keyless Interactive OAW Multi-Origin Protocol Replay** (or use **Ask MedBill Shield** live chat with Otari / Publisher Proxy!) to show the Consent Card (`<140` chars, zero PII) gating cross-origin verification with `CMS Rate Oracle` and isolated Origin B `WriteWindow` (`register_nsa_ppdr_filing`).
- **1:15 – 1:50 | Irreversible ECDSA Sealing, 1-Byte Tamper Test & `oaw-guard-kit`:**
  - Seal a No Surprises Act dispute dossier behind the confirmation dialog, click **Simulate 1-Byte Tamper** -> show instant `TAMPER DETECTED`.
  - Show **CMS Rate Oracle** tab (live NIH/NLM HCPCS `G0438` lookup + GFE `$400` boundary check) and `packages/oaw-guard-kit/` + `conformance/check_site.mjs` `Result: PASS`. Wrap under 1:55!

---

## 4. Deployed Live URLs & Remaining Submission Checklist

- **Origin A (MedBill Shield):** `https://medbill-shield-oaw.pages.dev/`
- **Origin B (CMS Rate Oracle):** `https://cms-rate-oracle-oaw.pages.dev/`
- **Public GitHub Repo:** `https://github.com/Vamshavardhan50/medbill-shield-oaw`

Remaining steps to complete under your own accounts:

1. **Test live chat (Stage 2)** on `https://medbill-shield-oaw.pages.dev/` using your own Otari/OpenRouter/OpenAI/Gemini key in **⚙ AI model settings** (or optionally deploy `workers/otari-proxy/` with `npx wrangler secret put OTARI_API_KEY`).
2. **Record your 1:50 narrated YouTube demo video** using the script above against `https://medbill-shield-oaw.pages.dev/` and `https://cms-rate-oracle-oaw.pages.dev/`.
3. **Open a PR on `cognizant-ai-labs/agentic-web`** adding these two live rows to `docs/agentic_websites.md`, then submit the Devpost form with your GitHub URL, live URLs, PR link, and YouTube demo link:

```markdown
|https://medbill-shield-oaw.pages.dev/|MedBill Shield|Privacy-first 3-agent medical bill, NCCI unbundling, and 45 CFR § 149 No Surprises Act auditor (MVP Profile 0.3, zero-key workbench + keyless 5-step replay + Otari/BYOK/Cloudflare proxy): strips BiDi/Tag stego & indirect prompt injections via `OutputInjectionGuard`, locks PHI in browser-local `sly_data` via `PiiEgressGuard`, validates live hospital NPIs via NIH/NLM CORS, clears 20/20 adversarial traps (`eval:adversarial`), renders Spec §7 adaptive UI with Undo, cross-checks CMS Rate Oracle after a `<140`-char consent card, initiates isolated Origin B PPDR filing via `WriteWindow`, seals ECDSA P-256 dossiers, and ships MIT `oaw-guard-kit`. Open source (MIT): https://github.com/Vamshavardhan50/medbill-shield-oaw|Chintha Vamshavardhan|[Link](https://medbill-shield-oaw.pages.dev/medbill_shield.network.json)|
|https://cms-rate-oracle-oaw.pages.dev/|CMS Rate Oracle|Public, zero-PII 2026 CMS Medicare MPFS/OPPS GPCI benchmark, NCCI unbundling, live NIH/NLM NPI & HCPCS Level II CORS lookup, and 45 CFR § 149 No Surprises Act / Good Faith Estimate ($400 PPDR) statutory oracle (MVP Profile 0.3, 2-agent Neuro SAN, A2A Card, `.well-known/agent-phonebook.json`, WebMCP). Exposes 5 read-only bridge tools (`callerOrigins: ["*"]`) plus isolated Origin-B `WriteWindow` (`register_nsa_ppdr_filing`). Open source (MIT): https://github.com/Vamshavardhan50/medbill-shield-oaw|Chintha Vamshavardhan|[Link](https://cms-rate-oracle-oaw.pages.dev/cms_rate_oracle.network.json)|
```
