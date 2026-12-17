# `oaw-guard-kit`

Reusable, zero-dependency ES module toolkit for **Open Agentic Web (MVP Profile 0.3)** sites — built as part of the MedBill Shield submission and released under the MIT License.

## Modules

1. **`PiiEgressGuard` (`pii-egress-guard.mjs`)**
   - `PiiEgressGuard.redact(rawText, { knownNames, existingVault })` strips SSNs, MRNs, DOBs, insurance/member IDs, phone numbers, emails, street addresses, names, and API keys into `slyData`, returning safe tagged `sanitizedText`.
   - `PiiEgressGuard.assertZeroEgress(outboundPayload, slyVault)` fails closed if any vaulted secret or raw PII pattern would leave the browser.
2. **`OutputInjectionGuard` (`output-injection-guard.mjs`)**
   - `OutputInjectionGuard.scanUntrustedText(rawText)` detects and strips Unicode BiDi Trojan Source overrides, invisible Unicode Tag characters (`U+E0000–U+E007F`), and indirect prompt-injection lines.
   - `OutputInjectionGuard.guardOutput(outputText, { slyVault, allowedLinkHosts })` enforces zero `sly_data` leakage and allowlisted link hosts on agent responses.
3. **`ReceiptSealer` (`receipt-sealer.mjs`)**
   - Uses browser/Node native Web Crypto (`crypto.subtle`) to compute deterministic canonical JSON SHA-256 digests, build hash-chained records (`previousChainHash` -> `chainHash`), sign with ECDSA P-256, and detect 1-byte tampering via `ReceiptSealer.verify(receipt)`.
3. **`DualActionBridge` (`dual-action-bridge.mjs`)**
   - `bridge.registerAll(oawActions, definitions)` registers every site action with OAW `SiteActions` AND mirrors compatible tool contracts into Chrome's `navigator.modelContext` (WebMCP) when available.
   - `DualActionBridge.buildA2ACard(meta)` emits standard `/.well-known/agent-card.json` discovery metadata.
4. **`AdaptiveSurface` (`adaptive-surface.mjs`)**
   - Spec §7 non-chatbot page-adaptation controller (`apply`, `undo`, `recommendFromAudit`) that elevates urgent action workflows and switches reading tiers deterministically with 1-click Undo.

## Usage Example

```js
import { PiiEgressGuard, ReceiptSealer, DualActionBridge } from "./oaw-guard-kit/index.mjs";

const redacted = PiiEgressGuard.redact("Patient Name: Elena Vance | CPT 99285 $4,850.00");
const safe = PiiEgressGuard.assertZeroEgress(redacted.sanitizedText, redacted.slyData);

const receipt = await ReceiptSealer.seal({ totalCents: 485000 });
const check = await ReceiptSealer.verify(receipt); // { ok: true, validHash: true, validSignature: true }
```

## Tests

```powershell
node --test "packages/oaw-guard-kit/tests/*.test.mjs"
```
