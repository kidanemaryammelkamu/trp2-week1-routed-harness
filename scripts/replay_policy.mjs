// Replay the CURRENT policy.json over the recorded held-out Best decisions (requirement 8: "a policy change can be
// checked against past runs"). For each decision we rebuild what decide() saw from the trace (reason, engine input,
// engine advice, tier before the call, once-only flags, the stay/switch estimate and the reference cost so far) and
// ask the current decide() again. Prints every decision whose chosen model would change.
// Usage: node scripts/replay_policy.mjs   -> also writes results/policy_replay.json
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { decide, referenceCostUsd } from "../pi-agent/extensions/copperline-router/core.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const policy = JSON.parse(readFileSync(join(REPO, "pi-agent/extensions/copperline-router/policy.json"), "utf8"));
const prices = policy.reference_prices_per_million_usd;
const tierOfModel = (m) => (m === `${policy.models.strong.provider}/${policy.models.strong.id}` ? "strong" : m === `${policy.models.cheap.provider}/${policy.models.cheap.id}` ? "cheap" : null);

const dir = join(REPO, "traces/Best");
const out = { policyVersion: policy.version, files: [], decisions: 0, changed: [] };
for (const f of readdirSync(dir).filter((x) => x.endsWith(".jsonl"))) {
	const lines = readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
	let cost = 0, stepDownDone = false, stepUpDone = false, calls = 0;
	for (const l of lines) {
		if (l.type === "usage") { const t = tierOfModel(l.model); if (t && l.usage) cost += referenceCostUsd(l.usage, prices[t]); continue; }
		if (l.type !== "decision" || l.reason === "direct" || !l.engineOutput) continue;
		const state = { tier: l.from, calls, switches: 0, stepDownDone, stepUpDone, lastCallAt: 0 };
		const econ = { breakEvenCalls: l.stayVsSwitch?.breakEvenCalls ?? null, costSoFarUsd: cost, cacheWarm: l.stayVsSwitch?.cacheWarm };
		const now = decide(l.reason, l.engineOutput, l.engineInput, state, policy, false, undefined, econ);
		out.decisions++;
		if (now.tier !== l.chosen) out.changed.push({ file: f, call: l.call, recorded: `${l.chosen} (${l.rule})`, replayed: `${now.tier} (${now.rule})`, breakEvenCalls: econ.breakEvenCalls, costSoFarUsd: Math.round(cost * 1e6) / 1e6 });
		// keep the recorded path so later decisions see the same history as in the real run
		if (l.from !== l.chosen && l.chosen === "cheap" && l.rule === "step_down") stepDownDone = true;
		if (l.from !== l.chosen && l.chosen === "strong") stepUpDone = true;
		calls++;
	}
	out.files.push({ file: f, finalCostUsd: Math.round(cost * 1e6) / 1e6 });
}
mkdirSync(join(REPO, "results"), { recursive: true });
writeFileSync(join(REPO, "results/policy_replay.json"), JSON.stringify(out, null, 2));
console.log(`policy ${out.policyVersion}: replayed ${out.decisions} Best decisions from ${out.files.length} traces; changed: ${out.changed.length}`);
for (const c of out.changed) console.log(`  ${c.file} call ${c.call}: recorded ${c.recorded} -> now ${c.replayed}`);
console.log(`max reference cost of a Best task: $${Math.max(...out.files.map((x) => x.finalCostUsd)).toFixed(4)} (ceiling $${policy.limits.cost_ceiling_usd_per_task})`);
