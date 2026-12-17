/**
 * Web Crypto SHA-256 + ECDSA P-256 hash-chained receipt sealer with 1-byte tamper verification.
 * Works identically in browsers and Node.js (>=22) with zero external dependencies.
 */
export class ReceiptSealer {
  static GENESIS_HASH = "0".repeat(64);
  static ALGORITHM = { name: "ECDSA", namedCurve: "P-256" };
  static SIGN_PARAMS = { name: "ECDSA", hash: "SHA-256" };

  static subtle() {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      throw new Error("Web Crypto subtle API is unavailable in this environment.");
    }
    return subtle;
  }

  /**
   * Deterministically serialize JSON with recursively sorted object keys so hashes are canonical.
   *
   * @param {unknown} value
   * @returns {string}
   */
  static canonicalJson(value) {
    if (value === null || typeof value !== "object") {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return `[${value.map((item) => ReceiptSealer.canonicalJson(item)).join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    const pairs = keys
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${ReceiptSealer.canonicalJson(value[k])}`);
    return `{${pairs.join(",")}}`;
  }

  /**
   * Compute lowercase hex SHA-256 digest of a UTF-8 string.
   *
   * @param {string} text
   * @returns {Promise<string>}
   */
  static async sha256Hex(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = await ReceiptSealer.subtle().digest("SHA-256", bytes);
    return ReceiptSealer.bytesToHex(new Uint8Array(digest));
  }

  static bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  static bytesToBase64Url(bytes) {
    let bin = "";
    for (const b of bytes) {
      bin += String.fromCharCode(b);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  static base64UrlToBytes(b64u) {
    const padded = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  /**
   * Generate a fresh ECDSA P-256 keypair for signing browser-sealed receipts.
   *
   * @returns {Promise<CryptoKeyPair>}
   */
  static async generateKeyPair() {
    return ReceiptSealer.subtle().generateKey(ReceiptSealer.ALGORITHM, true, ["sign", "verify"]);
  }

  /**
   * Seal a payload into a tamper-evident, hash-chained, ECDSA P-256 signed receipt.
   *
   * @param {object} payload - Deterministic structured receipt payload.
   * @param {{ keyPair?: CryptoKeyPair, previousChainHash?: string, issuedAt?: string, issuer?: string }} [options]
   * @returns {Promise<object>}
   */
  static async seal(payload, options = {}) {
    const keyPair = options.keyPair || (await ReceiptSealer.generateKeyPair());
    const previousChainHash = options.previousChainHash || ReceiptSealer.GENESIS_HASH;
    const issuedAt = options.issuedAt || new Date().toISOString();
    const issuer = options.issuer || "oaw-guard-kit";

    const payloadHash = await ReceiptSealer.sha256Hex(ReceiptSealer.canonicalJson(payload));
    const chainInput = `${previousChainHash}:${payloadHash}:${issuedAt}:${issuer}`;
    const chainHash = await ReceiptSealer.sha256Hex(chainInput);

    const sigBytes = await ReceiptSealer.subtle().sign(
      ReceiptSealer.SIGN_PARAMS,
      keyPair.privateKey,
      new TextEncoder().encode(chainHash)
    );
    const publicKeyJwk = await ReceiptSealer.subtle().exportKey("jwk", keyPair.publicKey);

    return {
      version: "oaw-receipt/v1",
      issuer,
      issuedAt,
      previousChainHash,
      payloadHash,
      chainHash,
      signature: ReceiptSealer.bytesToBase64Url(new Uint8Array(sigBytes)),
      publicKeyJwk,
      payload,
    };
  }

  /**
   * Verify hash integrity, chain linkage, and ECDSA P-256 signature of a sealed receipt.
   * Fails closed on any single-byte modification.
   *
   * @param {object} receipt
   * @param {{ expectedPreviousChainHash?: string }} [options]
   * @returns {Promise<{ ok: boolean, validHash: boolean, validChain: boolean, validSignature: boolean, reason?: string }>}
   */
  static async verify(receipt, options = {}) {
    if (!receipt || typeof receipt !== "object" || !receipt.payload || !receipt.publicKeyJwk) {
      return {
        ok: false,
        validHash: false,
        validChain: false,
        validSignature: false,
        reason: "Malformed receipt structure.",
      };
    }

    const expectedPayloadHash = await ReceiptSealer.sha256Hex(ReceiptSealer.canonicalJson(receipt.payload));
    const validHash = expectedPayloadHash === receipt.payloadHash;
    const expectedChainHash = await ReceiptSealer.sha256Hex(
      `${receipt.previousChainHash}:${expectedPayloadHash}:${receipt.issuedAt}:${receipt.issuer}`
    );
    const validChainLink =
      !options.expectedPreviousChainHash || receipt.previousChainHash === options.expectedPreviousChainHash;
    const validChain = expectedChainHash === receipt.chainHash && validChainLink;

    let validSignature = false;
    try {
      const publicKey = await ReceiptSealer.subtle().importKey(
        "jwk",
        receipt.publicKeyJwk,
        ReceiptSealer.ALGORITHM,
        true,
        ["verify"]
      );
      validSignature = await ReceiptSealer.subtle().verify(
        ReceiptSealer.SIGN_PARAMS,
        publicKey,
        ReceiptSealer.base64UrlToBytes(receipt.signature),
        new TextEncoder().encode(receipt.chainHash)
      );
    } catch {
      validSignature = false;
    }

    const ok = validHash && validChain && validSignature;
    let reason;
    if (!validHash) {
      reason = "Payload SHA-256 digest mismatch (tampering detected).";
    } else if (!validChain) {
      reason = "Hash-chain linkage mismatch.";
    } else if (!validSignature) {
      reason = "ECDSA P-256 signature verification failed.";
    }

    return { ok, validHash, validChain, validSignature, reason };
  }
}
