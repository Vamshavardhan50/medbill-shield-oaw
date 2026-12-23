import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker.js";

async function callMcp(body, path = "/mcp") {
  const req = new Request(`https://cms-rate-oracle-mcp.example${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await worker.fetch(req);
  const text = await res.text();
  return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
}

test("OPTIONS and GET /health return permissive CORS and zero-PII discovery metadata", async () => {
  const opt = await worker.fetch(new Request("https://cms-rate-oracle-mcp.example/mcp", { method: "OPTIONS" }));
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get("access-control-allow-origin"), "*");

  const health = await worker.fetch(new Request("https://cms-rate-oracle-mcp.example/health"));
  assert.equal(health.status, 200);
  const meta = await health.json();
  assert.equal(meta.ok, true);
  assert.equal(meta.zeroPii, true);
  assert.equal(meta.authRequired, false);
  assert.deepEqual(meta.tools, [
    "get_oracle_catalog",
    "lookup_cpt_benchmark",
    "check_ncci_unbundling",
    "evaluate_nsa_protection",
    "lookup_federal_registry",
  ]);
});

test("MCP initialize, notification, ping, and tools/list work per JSON-RPC 2.0", async () => {
  const init = await callMcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  });
  assert.equal(init.status, 200);
  assert.equal(init.headers.get("access-control-allow-origin"), "*");
  assert.equal(init.json.result.protocolVersion, "2025-11-25");
  assert.equal(init.json.result.serverInfo.name, "cms-rate-oracle-mcp");

  const notif = await callMcp({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notif.status, 202);
  assert.equal(notif.json, null);

  const ping = await callMcp({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(ping.json.result, {});

  const list = await callMcp({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(list.json.result.tools.length, 5);
  for (const tool of list.json.result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
  }
  const nlmTool = list.json.result.tools.find((t) => t.name === "lookup_federal_registry");
  assert.equal(nlmTool.inputSchema.properties.maxList.maximum, 10);
});

test("MCP tools/call runs canonical OracleEngine lookups, NCCI edits, NSA checks, and errors cleanly", async () => {
  const cpt = await callMcp({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: {
      name: "lookup_cpt_benchmark",
      arguments: { code: "99285", locality: "CA-SF", setting: "hospital_facility", billedCents: 485000 },
    },
  });
  assert.equal(cpt.json.result.isError, false);
  assert.equal(cpt.json.result.structuredContent.ok, true);
  assert.ok(cpt.json.result.structuredContent.totalMedicareCents > 0);

  const ncci = await callMcp({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: {
      name: "check_ncci_unbundling",
      arguments: { codes: ["99285", "80053", "80048", "36415"] },
    },
  });
  assert.equal(ncci.json.result.isError, false);
  assert.ok(ncci.json.result.structuredContent.conflicts.length >= 1);

  const nsa = await callMcp({
    jsonrpc: "2.0",
    id: 12,
    method: "tools/call",
    params: {
      name: "evaluate_nsa_protection",
      arguments: { encounterType: "emergency", inNetworkFacility: false, providerInNetwork: false },
    },
  });
  assert.equal(nsa.json.result.isError, false);
  assert.equal(nsa.json.result.structuredContent.protectedByNoSurprisesAct, true);

  const unknownTool = await callMcp({
    jsonrpc: "2.0",
    id: 13,
    method: "tools/call",
    params: { name: "nonexistent_tool", arguments: {} },
  });
  assert.equal(unknownTool.json.error.code, -32602);

  const badMethod = await callMcp({ jsonrpc: "2.0", id: 14, method: "resources/list" });
  assert.equal(badMethod.json.error.code, -32601);

  const badJson = await callMcp("{not-json");
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.error.code, -32700);
});

test("Bundled single-file dist/cms-oracle-mcp/worker.js works identically if built", async () => {
  const { existsSync } = await import("node:fs");
  const bundleUrl = new URL("../../../dist/cms-oracle-mcp/worker.js", import.meta.url);
  if (!existsSync(bundleUrl)) {
    return;
  }
  const bundled = (await import(bundleUrl.href)).default;
  const res = await bundled.fetch(
    new Request("https://cms-rate-oracle-mcp.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "lookup_cpt_benchmark", arguments: { code: "99285", locality: "CA-SF", setting: "hospital_facility" } },
      }),
    })
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.result.structuredContent.ok, true);
  assert.ok(body.result.structuredContent.totalMedicareCents > 0);
});
