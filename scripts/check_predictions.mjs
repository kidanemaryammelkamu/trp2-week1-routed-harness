// Check the "counts as happened if" rule of each PREDICTIONS.md scenario against every router trace
// in the repo (held-out traces/, practice runs and container smoke tests in experiments/).
// Usage: node scripts/check_predictions.mjs     -> prints findings and writes results/predictions_check.json
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const policy = JSON.parse(readFileSync(join(REPO, "pi-agent/extensions/copperline-router/policy.json"), "utf8"));
const floorRe = new RegExp(policy.floors.strong_if_path_matches.join("|"), "i");

function walk(dir) {
  let out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (n.endsWith(".jsonl")) out.push(p);
  }
  return out;
}
const files = [...walk(join(REPO, "traces")), ...walk(join(REPO, "experiments"))]
  // router traces only (the 9 Dec switch probe uses another format and was run BEFORE predictions were committed)
  .filter((f) => readFileSync(f, "utf8").includes('"type":"decision"'));

const s1 = [], s3 = [], cache = {};
for (const f of files) {
  const rel = relative(REPO, f).replace(/\\/g, "/");
  const lines = readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const decisions = new Map(lines.filter((l) => l.type === "decision").map((d) => [d.id, d]));
  for (const d of decisions.values()) {
    // Scenario 1: a floor path is touched but the chosen tier is below the floor (cheap)
    const paths = d.engineInput?.touchedPaths ?? [];
    if (d.chosen === "cheap" && paths.some((p) => floorRe.test(p)) && !String(d.rule).startsWith("pinned_") && d.rule !== "off_switch")
      s1.push({ file: rel, decision: d.id, paths: paths.filter((p) => floorRe.test(p)) });
  }
  for (const u of lines.filter((l) => l.type === "usage")) {
    const d = decisions.get(u.decisionId);
    // Scenario 3: HTTP 400 thought_signature on a call right after a model switch
    if (/thought_signature/i.test(u.errorMessage ?? ""))
      s3.push({ file: rel, decision: u.decisionId, afterSwitch: !!(d && d.from !== d.chosen), error: u.errorMessage.slice(0, 120) });
    // Scenarios 2 and 4: cacheRead per model on successful calls the estimator called warm
    if (u.stopReason !== "error" && d?.stayVsSwitch?.cacheWarm) {
      const c = (cache[u.model] ??= { warmCalls: 0, withCacheRead: 0, files: new Set() });
      c.warmCalls++;
      if ((u.usage?.cacheRead ?? 0) > 0) c.withCacheRead++;
      c.files.add(rel);
    }
  }
}
const cacheOut = Object.fromEntries(Object.entries(cache).map(([m, c]) => [m, { ...c, files: [...c.files] }]));
const result = { tracesScanned: files.map((f) => relative(REPO, f).replace(/\\/g, "/")), scenario1_floorBelow: s1, scenario3_thoughtSignature400: s3, cacheReadOnWarmCalls: cacheOut };
mkdirSync(join(REPO, "results"), { recursive: true });
writeFileSync(join(REPO, "results/predictions_check.json"), JSON.stringify(result, null, 2));
console.log(`traces scanned: ${files.length}`);
console.log(`S1 floor-below decisions: ${s1.length}`);
console.log(`S3 thought_signature 400s: ${s3.length} (after a switch: ${s3.filter((x) => x.afterSwitch).length})`);
for (const [m, c] of Object.entries(cacheOut)) console.log(`cache ${m}: ${c.withCacheRead}/${c.warmCalls} warm calls had cacheRead > 0`);
