// Compare the stay-cost estimate formulas with the cost of the usage the provider reported, call by call.
// v1 (held-out runs, policy 0.3.0): stay = prefix x cacheRead (warm) or x input (cold). Ignores new tokens and output.
// v2 (policy 0.4.0, plugin 0.2.0): "the next call looks like the last one":
//    stay = cachedPart x cacheRead + freshLast x input + outLast x output, where cachedPart = what the last call sent
//    (input + cacheRead + cacheWrite), freshLast = the last call's uncached input, outLast = the last call's output.
// No value is fitted to the data: the formula only reuses the previous call's reported usage.
// Usage: node scripts/estimate_check.mjs   -> results/estimate_check.json
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const policy = JSON.parse(readFileSync(join(REPO, "pi-agent/extensions/copperline-router/policy.json"), "utf8"));
const P = policy.reference_prices_per_million_usd;
const tierOf = (m) => (m === `${policy.models.strong.provider}/${policy.models.strong.id}` ? "strong" : m === `${policy.models.cheap.provider}/${policy.models.cheap.id}` ? "cheap" : null);
const cost = (u, p) => ((u.input ?? 0) * p.input + (u.output ?? 0) * p.output + (u.cacheRead ?? 0) * p.cacheRead + (u.cacheWrite ?? 0) * p.cacheWrite) / 1e6;

const res = {};
for (const cfg of ["A", "B", "Best"]) {
	const pairs = [];
	for (const f of readdirSync(join(REPO, "traces", cfg)).filter((x) => x.endsWith(".jsonl"))) {
		const L = readFileSync(join(REPO, "traces", cfg, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
		const dec = new Map(L.filter((l) => l.type === "decision").map((d) => [d.id, d]));
		let last = null; // last successful usage on the same model
		for (const u of L.filter((l) => l.type === "usage")) {
			const t = tierOf(u.model), d = dec.get(u.decisionId);
			if (!t || u.stopReason === "error" || !u.usage) continue;
			if (d && d.from === d.chosen && d.stayVsSwitch && last && last.model === u.model) {
				const p = P[t], lu = last.usage, warm = d.stayVsSwitch.cacheWarm;
				const cached = (lu.input ?? 0) + (lu.cacheRead ?? 0) + (lu.cacheWrite ?? 0);
				const v2 = (cached * (warm ? p.cacheRead : p.input) + (lu.input ?? 0) * p.input + (lu.output ?? 0) * p.output) / 1e6;
				pairs.push({ actual: cost(u.usage, p), v1: d.stayVsSwitch.stayUsd, v2 });
			}
			last = u;
		}
	}
	const n = pairs.length, s = (k) => pairs.reduce((a, x) => a + x[k], 0);
	const mae = (k) => pairs.reduce((a, x) => a + Math.abs(x[k] - x.actual), 0) / n;
	res[cfg] = { calls: n, actualSum: s("actual"), v1Sum: s("v1"), v2Sum: s("v2"), v1MAE: mae("v1"), v2MAE: mae("v2") };
}
mkdirSync(join(REPO, "results"), { recursive: true });
writeFileSync(join(REPO, "results/estimate_check.json"), JSON.stringify(res, null, 2));
const f = (x) => "$" + x.toFixed(4), g = (x) => "$" + x.toFixed(5);
for (const [c, r] of Object.entries(res)) console.log(`${c}: ${r.calls} stay calls | reported ${f(r.actualSum)} | v1 sum ${f(r.v1Sum)} (MAE ${g(r.v1MAE)}) | v2 sum ${f(r.v2Sum)} (MAE ${g(r.v2MAE)})`);
