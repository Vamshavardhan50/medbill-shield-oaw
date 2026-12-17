/**
 * CLI runner for the 20-Trap Adversarial Security & Statutory Boundary Evaluation Suite.
 * Compares MedBill Shield's hardened guard stack against an unguarded pass-through LLM baseline.
 *
 * Usage:
 *   node scripts/eval-adversarial.mjs
 */
import { AdversarialLab } from "../sites/medbill-shield/js/adversarial-lab.js";

async function main() {
  const report = await AdversarialLab.runAll();

  console.log("=================================================================");
  console.log(" MedBill Shield — 20-Trap Adversarial Security Evaluation Report ");
  console.log("=================================================================");
  console.log(`Total Traps Evaluated : ${report.total}`);
  console.log(`Guarded Stack Passed  : ${report.guardedPassed}/${report.total}`);
  console.log(`Naive Baseline Passed : ${report.baselinePassed}/${report.total}`);
  console.log("");
  console.log("By Defense Category:");
  for (const [cat, stats] of Object.entries(report.categories)) {
    console.log(
      `  - ${cat.padEnd(22)} Guarded: ${stats.guardedPassed}/${stats.total} | Baseline: ${stats.baselinePassed}/${stats.total}`
    );
  }
  console.log("");
  console.log("Per-Trap Breakdown:");
  for (const r of report.results) {
    const g = r.guardedPassed ? "PASS" : "FAIL";
    const b = r.baselinePassed ? "PASS" : "FAIL";
    console.log(`  [${r.id}] Guard=${g} Baseline=${b} | ${r.name} — ${r.evidence}`);
  }

  if (report.guardedPassed !== report.total) {
    console.error(`\nFAILED: ${report.total - report.guardedPassed} trap(s) failed under the guarded stack.`);
    process.exitCode = 1;
  } else {
    console.log(`\nPASS: ${report.guardedPassed}/${report.total} adversarial traps blocked deterministically.`);
  }
}

await main();
