/**
 * Boots both sites locally on separate loopback hostnames (127.0.0.1:8080 and localhost:8081),
 * runs cross-origin check_partner.mjs verification in both directions, and runs the official
 * Stage 1 conformance/check_site.mjs (with headless Chrome) against both sites.
 */
import { access } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function resolveAgenticWebDir() {
  const localAppData = process.env.USERPROFILE
    ? path.join(process.env.USERPROFILE, ".gemini/antigravity/brain/5f42184f-8b1a-4c15-bb1d-6fc1d594689f/scratch/agentic-web")
    : null;
  const candidates = [
    process.env.AGENTIC_WEB_DIR,
    path.join(ROOT, "agentic-web"),
    path.resolve(ROOT, "../agentic-web"),
    localAppData,
  ].filter(Boolean);

  for (const base of candidates) {
    if (await exists(path.join(base, "conformance/check_site.mjs"))) {
      return base;
    }
  }
  throw new Error("Could not locate cognizant-ai-labs/agentic-web directory. Set AGENTIC_WEB_DIR.");
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runSync(cmdArgs, label) {
  console.log(`\n==================== ${label} ====================`);
  const res = spawnSync(process.execPath, cmdArgs, { stdio: "inherit" });
  if (res.status !== 0) {
    throw new Error(`${label} exited with code ${res.status}`);
  }
}

async function main() {
  const agenticWeb = await resolveAgenticWebDir();
  const serveScript = path.join(agenticWeb, "skills/agentify-website/scripts/serve_site.mjs");
  const partnerScript = path.join(agenticWeb, "skills/agentify-website/scripts/check_partner.mjs");
  const conformanceScript = path.join(agenticWeb, "conformance/check_site.mjs");

  const shieldSrv = spawn(
    process.execPath,
    [serveScript, path.join(ROOT, "sites/medbill-shield"), "--port", "8080", "--open-as", "127.0.0.1"],
    { stdio: "inherit" }
  );
  const oracleSrv = spawn(
    process.execPath,
    [serveScript, path.join(ROOT, "sites/cms-rate-oracle"), "--port", "8081", "--open-as", "localhost"],
    { stdio: "inherit" }
  );

  try {
    await Promise.all([
      waitForHttp("http://127.0.0.1:8080/agent-manifest.json"),
      waitForHttp("http://localhost:8081/agent-manifest.json"),
    ]);

    runSync(
      [partnerScript, "http://localhost:8081/cms_rate_oracle", "--origin", "http://127.0.0.1:8080"],
      "Partner Check: Shield -> CMS Rate Oracle"
    );
    runSync(
      [partnerScript, "http://127.0.0.1:8080/medbill_shield", "--origin", "http://localhost:8081"],
      "Partner Check: CMS Rate Oracle -> MedBill Shield"
    );

    const extraArgs = process.argv.slice(2);
    runSync(
      [conformanceScript, "http://localhost:8081/", "--local-site", "--scripted-only", ...extraArgs],
      "Stage 1 Conformance Check: CMS Rate Oracle (Origin B)"
    );
    runSync(
      [conformanceScript, "http://127.0.0.1:8080/", "--local-site", "--scripted-only", ...extraArgs],
      "Stage 1 Conformance Check: MedBill Shield (Origin A)"
    );

    console.log("\nALL CROSS-ORIGIN AND STAGE 1 CHROME CONFORMANCE CHECKS PASSED!");
  } finally {
    shieldSrv.kill();
    oracleSrv.kill();
  }
}

await main();
