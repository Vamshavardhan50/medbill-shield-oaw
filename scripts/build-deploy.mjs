/**
 * Produces clean static deployment bundles under `dist/medbill-shield` and `dist/cms-rate-oracle`
 * ready for Cloudflare Pages, Netlify, GitHub Pages, or any static host (modeled on the official
 * `agentic-web` deployment packager).
 *
 * Excludes source `.hocon` definitions, Node unit-test harnesses, and READMEs from the public bundle.
 *
 * Usage:
 *   node scripts/build-deploy.mjs
 */
import { cp, mkdir, readFile, rm, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_ROOT = path.join(ROOT, "dist");

const SITES = [
  {
    name: "medbill-shield",
    src: path.join(ROOT, "sites/medbill-shield"),
    out: path.join(DIST_ROOT, "medbill-shield"),
    networkFile: "medbill_shield.network.json",
  },
  {
    name: "cms-rate-oracle",
    src: path.join(ROOT, "sites/cms-rate-oracle"),
    out: path.join(DIST_ROOT, "cms-rate-oracle"),
    networkFile: "cms_rate_oracle.network.json",
  },
];

const EXCLUDE_TOP = new Set(["tests", "README.md"]);

async function countFiles(dir) {
  const { readdir } = await import("node:fs/promises");
  let count = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      count += await countFiles(path.join(dir, entry.name));
    } else {
      count += 1;
    }
  }
  return count;
}

async function main() {
  // Always ensure shared kits + generated network files are fresh before packaging dist/.
  const buildRun = spawnSync(process.execPath, [path.join(ROOT, "scripts/build-all.mjs"), "--check"], {
    stdio: "inherit",
  });
  if (buildRun.status !== 0) {
    throw new Error("build-all.mjs --check failed; run `npm run build` first.");
  }

  await rm(DIST_ROOT, { recursive: true, force: true });
  await mkdir(DIST_ROOT, { recursive: true });

  for (const site of SITES) {
    await cp(site.src, site.out, {
      recursive: true,
      filter: (srcPath) => {
        const rel = path.relative(site.src, srcPath);
        if (!rel) return true;
        const firstSeg = rel.split(path.sep)[0];
        if (EXCLUDE_TOP.has(firstSeg)) return false;
        if (rel.endsWith(".hocon")) return false;
        return true;
      },
    });

    const manifest = JSON.parse(await readFile(path.join(site.out, "agent-manifest.json"), "utf8"));
    const networkJson = JSON.parse(await readFile(path.join(site.out, site.networkFile), "utf8"));
    const fileCount = await countFiles(site.out);
    const bridgeStats = await stat(path.join(site.out, "bridge/action-bridge.html"));

    console.log(
      `Packaged dist/${site.name}: ${fileCount} static files, network "${networkJson ? manifest.networks[0].name : ""}", bridge ${bridgeStats.size} bytes`
    );
    if (manifest.allowed_peers?.some((p) => p.includes("127.0.0.1") || p.includes("localhost"))) {
      console.log(
        `  Note: dist/${site.name} currently points to local loopback origins. Run configure-origins.mjs --shield <https> --oracle <https> before uploading to production.`
      );
    }
  }
}

await main();
