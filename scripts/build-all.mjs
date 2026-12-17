/**
 * Syncs packages/oaw-guard-kit into both static sites' lib/oaw-guard-kit/ folders
 * and runs the official build_network.mjs compiler/checker on both sites.
 *
 * Usage:
 *   node scripts/build-all.mjs [--check] [--sync-only] [--agentic-web <path>]
 */
import { access, copyFile, mkdir, readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT_DIR = path.join(ROOT, "packages/oaw-guard-kit");
const SITES = [
  {
    name: "cms-rate-oracle",
    dir: path.join(ROOT, "sites/cms-rate-oracle"),
    hocon: "cms_rate_oracle.hocon",
  },
  {
    name: "medbill-shield",
    dir: path.join(ROOT, "sites/medbill-shield"),
    hocon: "medbill_shield.hocon",
  },
];

function parseArgs(argv) {
  const opts = { check: false, syncOnly: false, agenticWeb: process.env.AGENTIC_WEB_DIR || null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") {
      opts.check = true;
    } else if (arg === "--sync-only") {
      opts.syncOnly = true;
    } else if (arg === "--agentic-web") {
      opts.agenticWeb = argv[++i];
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function resolveBuildNetworkScript(explicitPath) {
  const localAppData = process.env.USERPROFILE
    ? path.join(process.env.USERPROFILE, ".gemini/antigravity/brain/5f42184f-8b1a-4c15-bb1d-6fc1d594689f/scratch/agentic-web")
    : null;
  const candidates = [
    explicitPath,
    path.join(ROOT, "agentic-web"),
    path.resolve(ROOT, "../agentic-web"),
    localAppData,
  ].filter(Boolean);

  for (const base of candidates) {
    const script = path.join(base, "skills/agentify-website/scripts/build_network.mjs");
    if (await exists(script)) {
      return script;
    }
  }
  throw new Error(
    "Could not locate build_network.mjs. Set AGENTIC_WEB_DIR or pass --agentic-web <path to cognizant-ai-labs/agentic-web>."
  );
}

async function syncGuardKit() {
  const entries = await readdir(KIT_DIR, { withFileTypes: true });
  const modules = entries.filter((e) => e.isFile() && e.name.endsWith(".mjs")).map((e) => e.name);
  for (const site of SITES) {
    const targetDir = path.join(site.dir, "lib/oaw-guard-kit");
    await mkdir(targetDir, { recursive: true });
    for (const file of modules) {
      await copyFile(path.join(KIT_DIR, file), path.join(targetDir, file));
    }
  }
  console.log(`Synced ${modules.length} oaw-guard-kit modules into ${SITES.length} sites.`);
  await copyFile(
    path.join(ROOT, "sites/cms-rate-oracle/js/nlm-client.js"),
    path.join(ROOT, "sites/medbill-shield/js/nlm-client.js")
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  await syncGuardKit();
  if (opts.syncOnly) {
    return;
  }

  const buildScript = await resolveBuildNetworkScript(opts.agenticWeb);
  for (const site of SITES) {
    const hoconPath = path.join(site.dir, site.hocon);
    const manifestPath = path.join(site.dir, "agent-manifest.json");
    if (!(await exists(hoconPath))) {
      console.log(`Skipping ${site.name} (${site.hocon} not created yet).`);
      continue;
    }
    const args = [buildScript, hoconPath, "--manifest", manifestPath];
    if (opts.check) {
      args.push("--check");
    }
    console.log(`\n==> Building ${site.name} (${opts.check ? "check" : "write"})`);
    const res = spawnSync(process.execPath, args, { stdio: "inherit" });
    if (res.status !== 0) {
      process.exit(res.status || 1);
    }
  }
}

await main();
