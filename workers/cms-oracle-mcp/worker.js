import { OracleEngine } from "../../sites/cms-rate-oracle/js/oracle-engine.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

const SUPPORTED_PROTOCOLS = new Set(["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"]);
const DEFAULT_PROTOCOL = "2025-11-25";

const SERVER_INFO = {
  name: "cms-rate-oracle-mcp",
  title: "CMS Rate Oracle Remote MCP Server",
  version: "1.0.0",
};

function buildTools() {
  const codes = OracleEngine.supportedCodes();
  const localities = OracleEngine.supportedLocalities();
  return [
    {
      name: "get_oracle_catalog",
      description:
        "Return the supported CY 2026 CMS CPT/HCPCS benchmark codes, GPCI localities, NCCI rule count, and public disclaimer. Zero-PII read-only.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "lookup_cpt_benchmark",
      description:
        "Look up the GPCI-adjusted CMS Medicare MPFS/OPPS benchmark rate, MUE unit cap, and optional billed markup ratio for one CPT/HCPCS code. Zero-PII read-only.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: { type: "string", enum: codes, description: "CPT/HCPCS code." },
          locality: { type: "string", enum: localities, description: "GPCI locality key (default national)." },
          setting: { type: "string", enum: ["hospital_facility", "outpatient_clinic", "office"] },
          units: { type: "integer", minimum: 1, maximum: 100 },
          billedCents: { type: "integer", minimum: 0, maximum: 50000000 },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "check_ncci_unbundling",
      description:
        "Check an array of CPT/HCPCS codes from the same date of service for CMS NCCI Column-1/Column-2 unbundling edits and duplicate units. Zero-PII read-only.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["codes"],
        properties: {
          codes: {
            type: "array",
            minItems: 1,
            maxItems: 40,
            items: { type: "string", minLength: 3, maxLength: 10 },
          },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "evaluate_nsa_protection",
      description:
        "Evaluate U.S. No Surprises Act (45 CFR Part 149) balance-billing bans and uninsured Good Faith Estimate $400 PPDR eligibility. Zero-PII read-only.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["encounterType"],
        properties: {
          encounterType: {
            type: "string",
            enum: ["emergency", "scheduled_facility", "air_ambulance", "outpatient_office"],
          },
          inNetworkFacility: { type: "boolean" },
          providerInNetwork: { type: "boolean" },
          ancillaryService: { type: "boolean" },
          uninsuredOrSelfPay: { type: "boolean" },
          signedConsentWaiver: { type: "boolean" },
          gfeCents: { type: "integer", minimum: 0 },
          billedCents: { type: "integer", minimum: 0 },
          billDateIso: { type: "string", format: "date" },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "lookup_federal_registry",
      description:
        "Query live NIH/NLM Clinical Tables CORS APIs for hospital NPI organizations or HCPCS Level II codes (e.g., G0438) with deterministic offline fallback. Zero-PII read-only.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          registryType: { type: "string", enum: ["npi_org", "hcpcs"] },
          query: { type: "string", minLength: 2, maxLength: 100 },
          maxList: { type: "integer", minimum: 1, maximum: 10 },
        },
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
  ];
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id, code, message, data) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

async function runTool(name, args = {}) {
  const engine = new OracleEngine();
  switch (name) {
    case "get_oracle_catalog":
      return engine.getCatalog();
    case "lookup_cpt_benchmark":
      return engine.lookupCptBenchmark(args);
    case "check_ncci_unbundling":
      return engine.checkNcciUnbundling(args);
    case "evaluate_nsa_protection":
      return engine.evaluateNsaProtection(args);
    case "lookup_federal_registry":
      return await engine.lookupFederalRegistry(args);
    default:
      return null;
  }
}

async function handleRpcMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return { status: 400, payload: rpcError(msg?.id, -32600, "Invalid JSON-RPC 2.0 Request") };
  }

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null && method.startsWith("notifications/");

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return { status: 202, payload: null };
  }
  if (method === "ping") {
    return { status: 200, payload: rpcResult(id, {}) };
  }
  if (method === "initialize") {
    const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
    const protocolVersion = SUPPORTED_PROTOCOLS.has(requested) ? requested : DEFAULT_PROTOCOL;
    return {
      status: 200,
      payload: rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          "Read-only, zero-PII CY 2026 CMS Medicare MPFS/OPPS, NCCI PTP unbundling, NIH/NLM federal registry, and 45 CFR Part 149 No Surprises Act MCP server. Do not send patient names, SSNs, MRNs, emails, or API keys.",
      }),
    };
  }
  if (method === "tools/list") {
    return { status: 200, payload: rpcResult(id, { tools: buildTools() }) };
  }
  if (method === "tools/call") {
    const toolName = params?.name;
    const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    if (typeof toolName !== "string" || !toolName) {
      return { status: 200, payload: rpcError(id, -32602, "Missing tool name") };
    }
    const result = await runTool(toolName, toolArgs);
    if (result === null) {
      return { status: 200, payload: rpcError(id, -32602, `Unknown tool: ${toolName}`) };
    }
    return {
      status: 200,
      payload: rpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: result,
        isError: result.ok === false,
      }),
    };
  }

  if (isNotification) {
    return { status: 202, payload: null };
  }
  return { status: 200, payload: rpcError(id, -32601, `Method not found: ${method}`) };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health" || url.pathname === "/mcp")) {
      const tools = buildTools().map((t) => t.name);
      return jsonResponse({
        ok: true,
        ...SERVER_INFO,
        transport: "streamable-http",
        protocolVersion: DEFAULT_PROTOCOL,
        mcpEndpoint: `${url.origin}/mcp`,
        cors: "*",
        authRequired: false,
        zeroPii: true,
        tools,
        siteUrl: "https://cms-rate-oracle-oaw.pages.dev/",
      });
    }

    if (request.method === "POST" && (url.pathname === "/mcp" || url.pathname === "/")) {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(rpcError(null, -32700, "Parse error: invalid JSON body"), 400);
      }

      if (Array.isArray(body)) {
        if (body.length === 0) {
          return jsonResponse(rpcError(null, -32600, "Invalid empty batch request"), 400);
        }
        const responses = [];
        for (const msg of body) {
          const out = await handleRpcMessage(msg);
          if (out.payload !== null) {
            responses.push(out.payload);
          }
        }
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(responses, 200, { "MCP-Protocol-Version": DEFAULT_PROTOCOL });
      }

      const out = await handleRpcMessage(body);
      if (out.payload === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(out.payload, out.status, { "MCP-Protocol-Version": DEFAULT_PROTOCOL });
    }

    return jsonResponse({ ok: false, error: "Not found. Use POST /mcp for MCP JSON-RPC 2.0 or GET /health." }, 404);
  },
};
