/**
 * Turnkey CORS Publisher-Funded LLM Proxy for Open Agentic Websites (Cloudflare Worker).
 *
 * Designed for MedBill Shield & CMS Rate Oracle (SpecProfile 0.3 §4 `publisher_funded`):
 * - Lets first-time hackathon judges and patients chat immediately without pasting an API key.
 * - Keeps the publisher's upstream API key in a Cloudflare encrypted secret (`OTARI_API_KEY`).
 * - Enforces origin allowlisting, model allowlisting, `max_tokens` ceiling, and per-IP rate limiting.
 * - On quota exhaustion (HTTP 429) or missing publisher key (HTTP 503), instructs the browser runtime
 *   cleanly to fall back to client-side BYOK (Otari, OpenRouter, OpenAI, Anthropic, Gemini, Ollama).
 */

const DEFAULT_UPSTREAM_BASE = "https://api.otari.ai/api/v1";
const DEFAULT_ALLOWED_MODELS = [
  "alibaba/qwen3.8-flash",
  "qwen3.8-flash",
  "gpt-4o-mini",
];

// Per-isolate sliding window fallback store when KV is not attached.
const ipWindowBuckets = new Map();

function corsHeaders(origin, allowedOrigins) {
  const allowOrigin =
    allowedOrigins.includes("*")
      ? origin || "*"
      : allowedOrigins.includes(origin)
        ? origin
        : allowedOrigins[0] || "";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function checkRateLimit(ip, limitPerMinute) {
  const now = Date.now();
  const windowStart = now - 60_000;
  const existing = (ipWindowBuckets.get(ip) || []).filter((ts) => ts > windowStart);
  if (existing.length >= limitPerMinute) {
    ipWindowBuckets.set(ip, existing);
    return { allowed: false, remaining: 0 };
  }
  existing.push(now);
  ipWindowBuckets.set(ip, existing);
  return { allowed: true, remaining: Math.max(0, limitPerMinute - existing.length) };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = String(
      env.ALLOWED_ORIGINS || "http://127.0.0.1:8080,http://localhost:8081"
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const cors = corsHeaders(origin, allowedOrigins);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (origin && !allowedOrigins.includes("*") && !allowedOrigins.includes(origin)) {
      return jsonResponse(
        { error: { message: `Origin "${origin}" is not authorized for this publisher proxy.` } },
        403,
        cors
      );
    }

    const allowedModels = String(env.ALLOWED_MODELS || DEFAULT_ALLOWED_MODELS.join(","))
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (request.method === "GET" && (url.pathname === "/v1/models" || url.pathname === "/models")) {
      return jsonResponse(
        {
          object: "list",
          data: allowedModels.map((id) => ({ id, object: "model", owned_by: "publisher-proxy" })),
        },
        200,
        cors
      );
    }

    if (
      request.method !== "POST" ||
      (url.pathname !== "/v1/chat/completions" && url.pathname !== "/chat/completions")
    ) {
      return jsonResponse({ error: { message: "Not found. Use POST /v1/chat/completions." } }, 404, cors);
    }

    if (!env.OTARI_API_KEY) {
      return jsonResponse(
        {
          error: {
            code: "publisher_key_unconfigured",
            message:
              "Publisher-funded key is not configured on this Worker. Paste your own BYOK key in AI model settings below.",
          },
        },
        503,
        cors
      );
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const rpmLimit = Math.max(1, Number(env.IP_RPM_LIMIT || 20));
    const rate = checkRateLimit(clientIp, rpmLimit);
    if (!rate.allowed) {
      return jsonResponse(
        {
          error: {
            code: "publisher_rate_limited",
            message:
              "Free demo quota reached for this minute. Enter your own BYOK API key (Otari/OpenRouter/OpenAI/Anthropic/Gemini/Ollama) in AI model settings.",
          },
        },
        429,
        cors
      );
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: { message: "Request body must be valid JSON." } }, 400, cors);
    }

    const requestedModel = String(payload.model || allowedModels[0]).trim();
    if (!allowedModels.includes(requestedModel)) {
      return jsonResponse(
        {
          error: {
            message: `Model "${requestedModel}" is not allowed on the publisher proxy. Allowed: ${allowedModels.join(", ")}.`,
          },
        },
        403,
        cors
      );
    }

    const maxTokensCap = Math.min(Math.max(Number(env.MAX_TOKENS_CAP || 1400), 128), 4096);
    const forwardedBody = {
      ...payload,
      model: requestedModel,
      max_tokens: Math.min(Number(payload.max_tokens || maxTokensCap), maxTokensCap),
      stream: Boolean(payload.stream),
    };

    const upstreamBase = String(env.UPSTREAM_ROUTER_URL || DEFAULT_UPSTREAM_BASE).replace(/\/$/, "");
    const upstreamRes = await fetch(`${upstreamBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.OTARI_API_KEY}`,
      },
      body: JSON.stringify(forwardedBody),
    });

    const outHeaders = new Headers(cors);
    outHeaders.set(
      "Content-Type",
      upstreamRes.headers.get("Content-Type") || "application/json; charset=utf-8"
    );
    outHeaders.set("X-RateLimit-Remaining", String(rate.remaining));

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: outHeaders,
    });
  },
};
