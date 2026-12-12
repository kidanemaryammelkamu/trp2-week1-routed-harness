// Compute every RESULTS.md figure from runs/ and traces/. No number is typed by hand.
// Usage: node scripts/compute_results.mjs
// Writes results/summary.md and results/summary.json, and prints the markdown.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIGS = ["A", "B", "Best"];
const policy = JSON.parse(readFileSync(join(REPO, "pi-agent/extensions/copperline-router/policy.json"), "utf8"));

// model key "provider/id" -> tier -> reference price per 1M tokens
const PRICE = {};
for (const tier of ["strong", "cheap"]) {
  const m = policy.models[tier];
  PRICE[`${m.provider}/${m.id}`] = { tier, ...policy.reference_prices_per_million_usd[tier] };
}

const ids = [...readFileSync(join(REPO, "HELDOUT.md"), "utf8").matchAll(/^> \d+\. ([A-Za-z0-9_.-]+)/gm)].map((m) => m[1].replace(/:$/, ""));

const minutes = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 60000 : null);
function classify(msg = "") {
  if (/call cap reached/i.test(msg)) return "call_cap";
  if (/\b429\b|rate.?limit|quota|RESOURCE_EXHAUSTED|free-models-per-day/i.test(msg)) return "429_quota";
  if (/\b503\b|high demand|overloaded|unavailable/i.test(msg)) return "503_busy";
  if (/fetch failed|UND_ERR|ECONN|timeout|socket/i.test(msg)) return "network";
  return "other";
}

function task(cfg, id) {
  const dir = join(REPO, "runs", cfg, id);
  const tracePath = join(REPO, "traces", cfg, `${id}.trace.jsonl`);
  if (!existsSync(join(dir, "result.json"))) return { id, status: "TODO_RUN" };
  const r = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
  const reward = r.verifier_result?.rewards?.reward ?? null;
  const out = {
    id, status: "done", reward,
    exception: r.exception_info ? String(r.exception_info.exception_type ?? "yes") : null,
    totalMin: minutes(r.started_at, r.finished_at),
    agentMin: minutes(r.agent_execution?.started_at, r.agent_execution?.finished_at),
    setupMin: minutes(r.environment_setup?.started_at, r.agent_setup?.finished_at),
    trials: existsSync(join(dir, "trials.txt")) ? readFileSync(join(dir, "trials.txt"), "utf8").trim().split("\n").length : 1,
  };
  // No router trace = Pi never started (setup/network failure): not a model result.
  if (!existsSync(tracePath)) return { id, status: "setup_failed", trials: out.trials, exception: out.exception };
  const lines = readFileSync(tracePath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const decisions = lines.filter((l) => l.type === "decision" && l.reason !== "direct");
  const usage = lines.filter((l) => l.type === "usage");
  const perModel = {};
  const errors = {};
  let refCost = 0;
  for (const u of usage) {
    if (u.stopReason === "error" || u.errorMessage) {
      const c = classify(u.errorMessage);
      errors[c] = (errors[c] ?? 0) + 1;
    }
    const p = PRICE[u.model];
    if (!p) continue; // e.g. "copperline/auto" error line with zero tokens
    const pm = (perModel[p.tier] ??= { model: u.model, calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, refCostUsd: 0 });
    const t = u.usage ?? {};
    pm.calls++;
    for (const k of ["input", "output", "cacheRead", "cacheWrite"]) pm[k] += t[k] ?? 0;
    const c = ((t.input ?? 0) * p.input + (t.output ?? 0) * p.output + (t.cacheRead ?? 0) * p.cacheRead + (t.cacheWrite ?? 0) * p.cacheWrite) / 1e6;
    pm.refCostUsd += c;
    refCost += c;
  }
  // Estimate vs reported usage: the router's pre-call estimate for the option it took (stay or switch)
  // against the reference cost of the usage the provider reported for that call.
  const estPairs = [];
  for (const u of usage) {
    const d = decisions.find((x) => x.id === u.decisionId);
    const p = PRICE[u.model];
    if (!d?.stayVsSwitch || !p || u.stopReason === "error") continue;
    const t = u.usage ?? {};
    const actual = ((t.input ?? 0) * p.input + (t.output ?? 0) * p.output + (t.cacheRead ?? 0) * p.cacheRead + (t.cacheWrite ?? 0) * p.cacheWrite) / 1e6;
    const est = d.from !== d.chosen ? d.stayVsSwitch.switchUsd : d.stayVsSwitch.stayUsd;
    estPairs.push({ est, actual, switched: d.from !== d.chosen, call: d.call });
  }
  // Latency per LLM call: from the call start (the "paced" line if the router waited, else the decision line)
  // to the provider's usage line. Error calls included (they are real waits for the engineer).
  const latS = [];
  for (const u of usage) {
    const d = decisions.find((x) => x.id === u.decisionId);
    if (!d) continue;
    const p = lines.find((l) => l.type === "paced" && l.decisionId === d.id);
    latS.push((Date.parse(u.time) - Date.parse((p ?? d).time)) / 1000);
  }
  // Cost split (reference prices) and the estimate of the same tokens all billed at the strong (A) model's prices.
  const split = { cachedIn: 0, uncachedIn: 0, out: 0 };
  let pinnedA = 0;
  const S = policy.reference_prices_per_million_usd.strong;
  for (const u of usage) {
    const p = PRICE[u.model];
    if (!p) continue;
    const t = u.usage ?? {};
    split.cachedIn += ((t.cacheRead ?? 0) * p.cacheRead + (t.cacheWrite ?? 0) * p.cacheWrite) / 1e6;
    split.uncachedIn += ((t.input ?? 0) * p.input) / 1e6;
    split.out += ((t.output ?? 0) * p.output) / 1e6;
    pinnedA += ((t.input ?? 0) * S.input + (t.output ?? 0) * S.output + (t.cacheRead ?? 0) * S.cacheRead + (t.cacheWrite ?? 0) * S.cacheWrite) / 1e6;
  }
  const rules = {};
  for (const d of decisions) rules[d.rule] = (rules[d.rule] ?? 0) + 1;
  const switches = decisions.filter((d) => d.from && d.chosen && d.from !== d.chosen).map((d) => ({ call: d.call, from: d.from, to: d.chosen, rule: d.rule }));
  const pacedSec = lines.filter((l) => l.type === "paced").reduce((s, l) => s + l.waitedMs, 0) / 1000;
  const fresh = Object.values(perModel).reduce((s, m) => s + m.input, 0);
  const cached = Object.values(perModel).reduce((s, m) => s + m.cacheRead, 0);
  return {
    ...out, trace: true,
    pluginLoaded: lines.some((l) => l.type === "plugin_loaded"),
    calls: decisions.length,
    callCap: lines.some((l) => l.type === "call_cap_reached"),
    quotaLimited: (errors["429_quota"] ?? 0) > 0,
    compactions: lines.filter((l) => l.type === "compaction").length,
    pacedSec,
    cacheReadShare: fresh + cached > 0 ? cached / (fresh + cached) : null,
    refCostUsd: refCost,
    perModel, errors, rules, switches, estPairs, latS, split, pinnedAUsd: pinnedA,
  };
}

const fmt = (x, d = 1) => (x == null ? "–" : x.toFixed(d));
const usd = (x) => (x == null ? "–" : `$${x.toFixed(4)}`);
const all = {};
let md = `# Held-out results (computed by scripts/compute_results.mjs)\n\n`;
md += `Cost = reference cost: tokens x list prices in policy.json (${policy.reference_prices_per_million_usd.source}). Actual spend: $0 (free tiers).\n\n`;

for (const cfg of CONFIGS) {
  const rows = ids.map((id) => task(cfg, id));
  all[cfg] = rows;
  md += `## Config ${cfg}\n\n| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const t of rows) {
    if (t.status === "setup_failed") { md += `| ${t.id} | not run: setup failed (${t.trials} attempts, no model call) |||||||||||\n`; continue; }
    if (t.status !== "done") { md += `| ${t.id} | TODO_RUN |||||||||||\n`; continue; }
    const flags = [t.callCap && "call cap", t.quotaLimited && "quota-limited", t.exception && `exception: ${t.exception}`, t.trials > 1 && `${t.trials} attempts (others failed in setup; the one where Pi ran is used)`, t.trace === false && "no trace"].filter(Boolean).join("; ");
    const errs = Object.entries(t.errors ?? {}).map(([k, v]) => `${k}:${v}`).join(" ");
    md += `| ${t.id} | ${t.reward ?? "–"} | ${t.calls ?? "–"} | ${t.perModel?.strong?.calls ?? 0} / ${t.perModel?.cheap?.calls ?? 0} | ${t.switches?.length ?? "–"} | ${usd(t.refCostUsd)} | ${fmt(t.agentMin)} | ${fmt(t.totalMin)} | ${fmt(t.pacedSec, 0)} | ${t.cacheReadShare == null ? "–" : (100 * t.cacheReadShare).toFixed(0) + "%"} | ${errs || "–"} | ${flags || "–"} |\n`;
  }
  const done = rows.filter((t) => t.status === "done");
  const sum = (f) => done.reduce((s, t) => s + (f(t) ?? 0), 0);
  const solved = sum((t) => t.reward);
  const cost = sum((t) => t.refCostUsd);
  md += `\n**${cfg} totals:** ${done.length}/${ids.length} tasks run; resolved ${solved}/${done.length}; reference cost ${usd(cost)}; cost per passed task ${solved ? usd(cost / solved) : "– (none passed)"}; agent minutes ${fmt(sum((t) => t.agentMin))}; calls ${sum((t) => t.calls)}; quota-limited tasks ${done.filter((t) => t.quotaLimited).length}.\n\n`;
  const lat = done.flatMap((t) => t.latS ?? []).sort((a, b) => a - b);
  const med = lat.length ? (lat.length % 2 ? lat[(lat.length - 1) / 2] : (lat[lat.length / 2 - 1] + lat[lat.length / 2]) / 2) : null;
  const sp = { c: sum((t) => t.split?.cachedIn), u: sum((t) => t.split?.uncachedIn), o: sum((t) => t.split?.out) };
  const hitDen = done.reduce((s, t) => s + Object.values(t.perModel ?? {}).reduce((x, m) => x + m.input + m.cacheRead, 0), 0);
  const hitNum = done.reduce((s, t) => s + Object.values(t.perModel ?? {}).reduce((x, m) => x + m.cacheRead, 0), 0);
  const wall = done.map((t) => t.totalMin).filter((x) => x != null).sort((a, b) => a - b);
  md += `**${cfg} brief figures:** passed ${solved}/${ids.length} held-out; cost split (reference prices) cached input ${usd(sp.c)}, uncached input ${usd(sp.u)}, output ${usd(sp.o)}`;
  md += solved ? `; per passed task: cached ${usd(sp.c / solved)}, uncached ${usd(sp.u / solved)}, output ${usd(sp.o / solved)}` : `; per passed task: – (none passed)`;
  md += `; cache hit rate ${hitDen ? ((100 * hitNum) / hitDen).toFixed(1) + "%" : "–"} (cache-read tokens / all input tokens); median latency per LLM call ${med == null ? "–" : med.toFixed(1) + " s"} (${lat.length} calls incl. failed ones; excludes router pacing waits); wall-clock per task ${wall.map((x) => x.toFixed(1)).join(", ") || "–"} min; switches ${sum((t) => t.switches?.length)}.`;
  if (cfg !== "A") md += ` Estimated cost if the same tokens were billed at A's model prices: ${usd(sum((t) => t.pinnedAUsd))} (an estimate: a pinned-A run would not use the same tokens).`;
  md += `\n\n`;
  const ep = done.flatMap((t) => (t.estPairs ?? []).map((e) => ({ ...e, id: t.id })));
  if (ep.length) {
    const mae = ep.reduce((s, e) => s + Math.abs(e.est - e.actual), 0) / ep.length;
    const sE = ep.reduce((s, e) => s + e.est, 0), sA = ep.reduce((s, e) => s + e.actual, 0);
    md += `**${cfg} estimate vs reported usage:** ${ep.length} calls; sum of pre-call estimates ${usd(sE)} vs reference cost of reported usage ${usd(sA)}; mean absolute error ${usd(mae)} per call (estimates assume 1,000 output tokens).\n`;
    for (const e of ep.filter((x) => x.switched)) md += `- switch at ${e.id} call ${e.call}: estimated ${usd(e.est)}, reported-usage cost ${usd(e.actual)}\n`;
    md += `\n`;
  }
}

// Comparison against A, only on tasks that BOTH configs finished (same tasks = fair comparison).
md += `## Compared with A (only tasks both configs finished)\n\n| Config | Tasks compared | Resolved (cfg vs A) | Ref. cost (cfg vs A) | Cost change | Agent min (cfg vs A) | Time change | Tasks where cfg did worse than A |\n|---|---|---|---|---|---|---|---|\n`;
for (const cfg of ["B", "Best"]) {
  const pairs = ids
    .map((id) => [all[cfg].find((t) => t.id === id), all.A.find((t) => t.id === id)])
    .filter(([c, a]) => c?.status === "done" && a?.status === "done");
  if (!pairs.length) { md += `| ${cfg} | 0 | TODO_RUN |||||| \n`; continue; }
  const s = (k, i) => pairs.reduce((x, p) => x + (p[i][k] ?? 0), 0);
  const pct = (c, a) => (a ? `${(((c - a) / a) * 100).toFixed(0)}%` : "–");
  const worse = pairs.filter(([c, a]) => (c.reward ?? 0) < (a.reward ?? 0)).map(([c]) => c.id);
  md += `| ${cfg} | ${pairs.length} | ${s("reward", 0)} vs ${s("reward", 1)} | ${usd(s("refCostUsd", 0))} vs ${usd(s("refCostUsd", 1))} | ${pct(s("refCostUsd", 0), s("refCostUsd", 1))} | ${fmt(s("agentMin", 0))} vs ${fmt(s("agentMin", 1))} | ${pct(s("agentMin", 0), s("agentMin", 1))} | ${worse.join(", ") || "none"} |\n`;
}
md += `\nNote: agent minutes include deliberate pacing waits and, for A pyinfra-1679, an overnight laptop sleep (see KNOWN_GAPS.md).\n`;

mkdirSync(join(REPO, "results"), { recursive: true });
writeFileSync(join(REPO, "results/summary.json"), JSON.stringify(all, null, 2));
writeFileSync(join(REPO, "results/summary.md"), md);
console.log(md);
