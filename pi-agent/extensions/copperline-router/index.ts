// Copperline router — Pi extension. Registers the virtual model `copperline/auto`.
// Structure follows Pi's example examples/extensions/jev-router.ts (virtual model + router state);
// the engines, policy, floors, switch-cost estimator, traces, /route and receipt are our own.
//
// Use:   pi --model copperline/auto            (routing on)
//        COPPERLINE_ROUTER_OFF=1 pi ...         (routing off: always the start model)
//        COPPERLINE_ENGINE=score pi ...         (swap engine: rules | score)

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	ENGINES, decide, estimateSwitch, estimateSwitchV2, lastUsageFrom, paceDelayMs, prefixTokensFrom, receiptExtras, referenceCostUsd, signalsFrom, tokenWaitMs,
	type Policy, type RouterState, type Tier,
} from "./core.ts";

const PLUGIN = "copperline-router";
const PLUGIN_VERSION = "0.2.0"; // 0.1.0 ran the held-out tasks (policy 0.3.0); 0.1.1 receipt fields; 0.2.0 policy 0.4.0 rules (estimate gates step-down, cost ceiling enforced)
const HERE = dirname(fileURLToPath(import.meta.url));

const policy: Policy = JSON.parse(readFileSync(process.env.COPPERLINE_POLICY ?? join(HERE, "policy.json"), "utf8"));
const engine = ENGINES[process.env.COPPERLINE_ENGINE ?? "rules"] ?? ENGINES.rules;
const PIN = (["strong", "cheap"] as Tier[]).find((t) => t === process.env.COPPERLINE_PIN); // A = strong, B = cheap
const IN_HARBOR = existsSync("/logs/agent");
const TRACE_DIR = process.env.COPPERLINE_TRACE_DIR ?? (IN_HARBOR ? "/logs/agent/router" : join(process.cwd(), ".copperline-traces"));
const TRACE_FILE = join(TRACE_DIR, "trace.jsonl");

let offAtRuntime = false;            // set by "/route off"
let cacheResetByCompaction = false;  // compaction = cache reset
let lastDecisionId = 0;
let lastDecision: any = null;
const totals: Record<string, { calls: number; input: number; output: number; cacheRead: number; cacheWrite: number }> = {};
const switchLog: string[] = [];
const lastCallAtByTier: Partial<Record<Tier, number>> = {};
const tokenWindow: Record<Tier, { at: number; tokens: number }[]> = { strong: [], cheap: [] };

/**
 * Wait before calling a model, to stay under its requests-per-minute AND tokens-per-minute limits.
 * `nextTokens` is our estimate of what this call will send (the conversation so far). Returns ms waited.
 */
async function pace(tier: Tier, nextTokens: number, signal?: AbortSignal): Promise<number> {
	const now = Date.now();
	const byRequests = paceDelayMs(now, lastCallAtByTier[tier], policy.pacing?.min_seconds_between_calls?.[tier] ?? 0);
	const byTokens = tokenWaitMs(now, tokenWindow[tier], nextTokens, policy.pacing?.tokens_per_minute?.[tier] ?? 0);
	const ms = Math.max(byRequests, byTokens);
	if (ms > 0) await new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
	});
	lastCallAtByTier[tier] = Date.now();
	tokenWindow[tier] = tokenWindow[tier].filter((w) => Date.now() - w.at < 60_000);
	tokenWindow[tier].push({ at: Date.now(), tokens: nextTokens });
	return ms;
}

function trace(record: Record<string, unknown>) {
	try {
		mkdirSync(TRACE_DIR, { recursive: true });
		appendFileSync(TRACE_FILE, JSON.stringify({ time: new Date().toISOString(), ...record }) + "\n");
	} catch { /* tracing must never break the agent */ }
}

function routingOff() { return offAtRuntime || process.env.COPPERLINE_ROUTER_OFF === "1"; }
function tierOf(provider: string, id: string): Tier | null {
	for (const t of ["strong", "cheap"] as Tier[]) if (policy.models[t].provider === provider && policy.models[t].id === id) return t;
	return null;
}

function receipt() {
	const perModel = Object.entries(totals).map(([model, u]) => {
		const t = tierOf(model.split("/")[0], model.split("/").slice(1).join("/"));
		return { model, ...u, referenceCostUsd: t ? referenceCostUsd(u, policy.reference_prices_per_million_usd[t]) : null };
	});
	const totalRef = perModel.reduce((n, m) => n + (m.referenceCostUsd ?? 0), 0);
	return {
		type: "receipt", plugin: PLUGIN, policyVersion: policy.version, engine: engine.name, routing: routingOff() ? "off" : "on",
		calls: perModel.reduce((n, m) => n + m.calls, 0), perModel,
		referenceCostUsd: Math.round(totalRef * 1e6) / 1e6, actualSpendUsd: 0,
		...receiptExtras(Object.values(totals), policy.reference_prices_per_million_usd.strong),
		overCostCeiling: totalRef > policy.limits.cost_ceiling_usd_per_task,
		switches: switchLog,
		note: "reference cost = tokens x list prices in policy.json; actual spend is $0 (free tiers)",
	};
}

export default function (pi: ExtensionAPI) {
	trace({ type: "plugin_loaded", plugin: PLUGIN, version: PLUGIN_VERSION, policy: policy.version, engine: engine.name, inHarbor: IN_HARBOR, routing: routingOff() ? "off" : "on", config: PIN === "strong" ? "A" : PIN === "cheap" ? "B" : "Best" });

	pi.registerVirtualModel<RouterState>({
		provider: "copperline",
		id: "auto",
		name: "Copperline Auto",
		thinkingLevels: ["low", "medium", "high"],
		contextWindow: 1_000_000,
		maxTokens: 65_536,
		async route(request, ctx) {
			const find = (t: Tier) => {
				const m = ctx.modelRegistry.find(policy.models[t].provider, policy.models[t].id);
				if (!m) throw new Error(`${PLUGIN}: model ${policy.models[t].provider}/${policy.models[t].id} not in catalog`);
				return m;
			};
			const now = Date.now();

			// Requests outside the agent loop (e.g. compaction summary): cheap model, no state.
			if (request.reason === "direct") {
				const tier: Tier = PIN ?? "cheap";
				const pacedMs = await pace(tier, prefixTokensFrom(request.messages), request.signal);
				trace({ type: "decision", id: ++lastDecisionId, reason: "direct", chosen: tier, rule: PIN ? `pinned_${PIN}` : "direct_request_cheap", pacedMs });
				return { model: find(tier), thinkingLevel: request.thinkingLevel };
			}

			const state: RouterState = request.state ?? { tier: PIN ?? policy.start_tier, calls: 0, switches: 0, stepDownDone: false, stepUpDone: false, lastCallAt: 0 };
			const signals = signalsFrom(request.messages);
			const advice = engine.advise(signals, state, policy);

			// Price stay vs switch BEFORE deciding (policy 0.4.0: the estimate takes part in the decision).
			const cacheWarm = !cacheResetByCompaction && state.lastCallAt > 0 && now - state.lastCallAt < policy.cache.assume_warm_seconds * 1000;
			const prefix = prefixTokensFrom(request.messages);
			const other: Tier = state.tier === "strong" ? "cheap" : "strong";
			const prices = policy.reference_prices_per_million_usd;
			const lastU = lastUsageFrom(request.messages); // estimate v2 when a previous call exists; v1 on the first call
			const estimate = lastU ? estimateSwitchV2(lastU, cacheWarm, prices[state.tier], prices[other]) : estimateSwitch(prefix, cacheWarm, 1000, prices[state.tier], prices[other]);
			const costSoFarUsd = Object.entries(totals).reduce((n, [model, u]) => {
				const t = tierOf(model.split("/")[0], model.split("/").slice(1).join("/"));
				return n + (t ? referenceCostUsd(u, prices[t]) : 0);
			}, 0);

			let d = decide(request.reason, advice, signals, state, policy, routingOff(), PIN, { breakEvenCalls: estimate.breakEvenCalls, costSoFarUsd, cacheWarm });

			// Step-up guard: if the strong model rejected a request right after we stepped up, go back to cheap.
			// Only runs when Pi retries the call; Pi did not retry an HTTP 400 in the held-out runs.
			const err = (request.failed?.message as any)?.errorMessage ?? "";
			if (request.reason === "retry" && state.tier === "strong" && state.stepUpDone && /thought_signature|400/i.test(err)) {
				d = { ...d, tier: "cheap", rule: "step_up_guard_fallback" };
			}

			const id = ++lastDecisionId;
			lastDecision = {
				type: "decision", id, call: state.calls + 1, reason: request.reason,
				engineInput: signals, engineOutput: advice, rule: d.rule, floorApplied: d.floorApplied,
				from: state.tier, chosen: d.tier, model: `${policy.models[d.tier].provider}/${policy.models[d.tier].id}`,
				stayVsSwitch: { ...estimate, costSoFarUsd: Math.round(costSoFarUsd * 1e6) / 1e6, estimateVersion: lastU ? "v2" : "v1", note: "estimate before the call, used by the decision (policy 0.4.0); v2 = next call looks like the last one, v1 = prefix only with 1000 output tokens" },
			};
			trace(lastDecision);
			cacheResetByCompaction = false;

			if (d.capReached) {
				trace({ type: "call_cap_reached", calls: state.calls, cap: policy.limits.max_calls_per_task });
				throw new Error(`${PLUGIN}: call cap reached (${policy.limits.max_calls_per_task} calls). Stopping this task.`);
			}

			const pacedMs = await pace(d.tier, prefix, request.signal);
			if (pacedMs > 0) trace({ type: "paced", decisionId: id, waitedMs: pacedMs, tier: d.tier });

			const switched = d.tier !== state.tier;
			if (switched) switchLog.push(`call ${state.calls + 1}: ${state.tier} -> ${d.tier} (${d.rule})`);
			const next: RouterState = {
				tier: d.tier,
				calls: state.calls + 1,
				switches: state.switches + (switched ? 1 : 0),
				stepDownDone: state.stepDownDone || (switched && d.tier === "cheap" && d.rule === "step_down"),
				stepUpDone: state.stepUpDone || (switched && d.tier === "strong"),
				lastCallAt: now,
			};
			return { model: find(d.tier), thinkingLevel: request.thinkingLevel, state: next };
		},
	});

	// Actual usage AFTER the call, linked to the decision that chose the model.
	pi.on("message_end", (event: any) => {
		const m = event.message;
		if (m?.role !== "assistant" || !m.usage) return;
		const key = `${m.provider}/${m.model}`;
		const t = (totals[key] ??= { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
		t.calls++; t.input += m.usage.input ?? 0; t.output += m.usage.output ?? 0;
		t.cacheRead += m.usage.cacheRead ?? 0; t.cacheWrite += m.usage.cacheWrite ?? 0;
		trace({ type: "usage", decisionId: lastDecisionId, model: key, stopReason: m.stopReason, usage: m.usage, errorMessage: m.errorMessage });
	});

	pi.on("session_compact", (event: any) => {
		cacheResetByCompaction = true;
		trace({ type: "compaction", reason: event.reason, note: "treated as a cache reset" });
	});

	pi.on("agent_end", () => {
		const r = receipt();
		trace(r);
		try { writeFileSync(join(TRACE_DIR, "receipt.json"), JSON.stringify(r, null, 2)); } catch { /* ignore */ }
	});

	pi.registerCommand("route", {
		description: "Show what the Copperline router did. '/route off' or '/route on' switches routing.",
		handler: async (args, ctx) => {
			const a = args.trim();
			if (a === "off" || a === "on") {
				offAtRuntime = a === "off";
				trace({ type: "routing_toggled", routing: a });
			}
			const r = receipt();
			const lines = [
				`Copperline router ${PLUGIN_VERSION} | policy ${policy.version} | engine ${engine.name} | routing ${r.routing}`,
				`calls ${r.calls} | reference cost $${r.referenceCostUsd} (actual $0) | switches: ${switchLog.join("; ") || "none"}`,
				lastDecision ? `last decision #${lastDecision.id}: ${lastDecision.from} -> ${lastDecision.chosen} (${lastDecision.rule}); switch would cost +$${lastDecision.stayVsSwitch.extraUsd}` : "no decision yet",
				`trace: ${TRACE_FILE}`,
			];
			ctx.ui.notify(lines.join("\n"), "info");
		},
	});
}
