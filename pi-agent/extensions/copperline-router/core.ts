// Copperline router — the "brain". Pure logic, no Pi imports, so it can be tested with plain Node.
// Engines ADVISE. The policy (decide) DECIDES. Floors are applied after the engine, here, in code.

export type Tier = "strong" | "cheap";
export type Reason = "user" | "continuation" | "retry" | "direct";

export interface Price { input: number; output: number; cacheRead: number; cacheWrite: number } // USD per 1M tokens

export interface Policy {
	version: string;
	models: Record<Tier, { provider: string; id: string }>;
	start_tier: Tier;
	reference_prices_per_million_usd: Record<Tier, Price> & { source?: string; checked?: string };
	cache: { assume_warm_seconds: number };
	pacing: { min_seconds_between_calls: Record<Tier, number>; tokens_per_minute?: Partial<Record<Tier, number>> };
	limits: { max_calls_per_task: number; cost_ceiling_usd_per_task: number; latency_target_minutes_per_task: number };
	floors: { strong_if_path_matches: string[] };
	step_down: { after_successful_edits: number; only_once: boolean };
	step_up: { enabled: boolean; failed_commands_in_a_row: number; repeated_edit_threshold: number; only_once: boolean };
	// policy 0.4.0 (added 12 Dec after the held-out runs; checked against them with scripts/replay_policy.mjs)
	switch_economics?: { max_break_even_calls: number };
	enforce_cost_ceiling?: boolean;
	step_up_only_at_cold_points?: boolean;
}

/** Cost facts known before the call (policy 0.4.0). breakEvenCalls comes from estimateSwitch(). */
export interface Economics { breakEvenCalls: number | null; costSoFarUsd: number; cacheWarm?: boolean }

/** What the router can see before a call. Built from the conversation by signalsFrom(). */
export interface Signals {
	successfulEdits: number;
	failedCommandsInARow: number;
	maxEditsSameFile: number;
	touchedPaths: string[];
	taskText: string;
}

/** Router memory between calls (Pi stores it on the session; it survives compaction). */
export interface RouterState {
	tier: Tier;
	calls: number;
	switches: number;
	stepDownDone: boolean;
	stepUpDone: boolean;
	lastCallAt: number;
}

export interface Advice { engine: string; tier: Tier; confidence: number; why: string }

export interface Engine { name: string; advise(s: Signals, state: RouterState, p: Policy): Advice }

// ---------- Engine A: rules (phase-based, like Pi's Jev router example) ----------
export const rulesEngine: Engine = {
	name: "rules",
	advise(s, state, p) {
		if (state.tier === "strong" && s.successfulEdits >= p.step_down.after_successful_edits) {
			return { engine: "rules", tier: "cheap", confidence: 0.8, why: `${s.successfulEdits} successful edit(s): planning is done` };
		}
		if (state.tier === "cheap" && p.step_up.enabled) {
			if (s.failedCommandsInARow >= p.step_up.failed_commands_in_a_row) {
				return { engine: "rules", tier: "strong", confidence: 0.8, why: `${s.failedCommandsInARow} failed commands in a row` };
			}
			if (s.maxEditsSameFile >= p.step_up.repeated_edit_threshold) {
				return { engine: "rules", tier: "strong", confidence: 0.7, why: `same file edited ${s.maxEditsSameFile} times` };
			}
		}
		return { engine: "rules", tier: state.tier, confidence: 0.9, why: "no signal: stay" };
	},
};

// ---------- Engine B: score (a tiny hand-weighted logistic model, no LLM) ----------
// p(strong needed) = sigmoid(-1 + 1.2*failed_in_a_row + 0.6*(edits_same_file - 1) - 1.5*min(successful_edits, 2) + 2*no_edit_yet)
// The weights are set by hand, not trained. They are written here so anyone can recompute a decision.
export const scoreEngine: Engine = {
	name: "score",
	advise(s) {
		const z = -1
			+ 1.2 * s.failedCommandsInARow
			+ 0.6 * Math.max(0, s.maxEditsSameFile - 1)
			- 1.5 * Math.min(s.successfulEdits, 2)
			+ (s.successfulEdits === 0 ? 2 : 0);
		const pStrong = 1 / (1 + Math.exp(-z));
		const tier: Tier = pStrong >= 0.5 ? "strong" : "cheap";
		return { engine: "score", tier, confidence: round(Math.abs(pStrong - 0.5) * 2, 3), why: `p(strong)=${round(pStrong, 3)} (z=${round(z, 2)})` };
	},
};

export const ENGINES: Record<string, Engine> = { rules: rulesEngine, score: scoreEngine };

// ---------- Policy: the only place that decides ----------
export interface Decision { tier: Tier; rule: string; floorApplied: boolean; capReached: boolean }

export function floorHit(s: Signals, p: Policy): string | null {
	const words = p.floors.strong_if_path_matches.map((w) => w.toLowerCase());
	for (const path of s.touchedPaths) {
		const low = path.toLowerCase();
		const w = words.find((x) => low.includes(x));
		if (w) return `path "${path}" matches "${w}"`;
	}
	return null;
}

export function decide(reason: Reason, advice: Advice, s: Signals, state: RouterState, p: Policy, off: boolean, pin?: Tier, econ?: Economics): Decision {
	if (state.calls >= p.limits.max_calls_per_task) {
		return { tier: state.tier, rule: `call_cap (${p.limits.max_calls_per_task})`, floorApplied: false, capReached: true };
	}
	// Configurations A and B: one model for the whole task (same harness, pacing and cap as Best).
	if (pin) return { tier: pin, rule: `pinned_${pin}`, floorApplied: false, capReached: false };
	if (off) return { tier: p.start_tier, rule: "off_switch", floorApplied: false, capReached: false };
	if (reason === "retry") return { tier: state.tier, rule: "no_switch_on_retry", floorApplied: false, capReached: false };

	let tier = advice.tier;
	let rule = tier === state.tier ? "stay" : tier === "cheap" ? "step_down" : "step_up";

	// once-only rules (no ping-pong between models)
	if (rule === "step_down" && state.stepDownDone && p.step_down.only_once) { tier = state.tier; rule = "no_switch: step_down already used"; }
	if (rule === "step_up" && (!p.step_up.enabled || (state.stepUpDone && p.step_up.only_once))) { tier = state.tier; rule = "no_switch: step_up not allowed"; }

	// policy 0.4.0: step up only at a cold point (a new user turn, or the cache is cold, e.g. after compaction).
	// Why: the only held-out step-up (Best copier-2646 call 28, cheap -> Gemini, warm, mid tool loop) got HTTP 400
	// "missing thought_signature" and ended the run.
	if (rule === "step_up" && p.step_up_only_at_cold_points && econ && reason !== "user" && econ.cacheWarm !== false) {
		tier = state.tier; rule = "no_switch: step_up waits for a cold point (thought_signature risk mid tool loop)";
	}

	// policy 0.4.0: the switch-cost estimate takes part in the decision.
	// Step down only if the estimate says the cache miss pays back within max_break_even_calls.
	const maxBE = p.switch_economics?.max_break_even_calls;
	if (rule === "step_down" && econ && maxBE != null && (econ.breakEvenCalls == null || econ.breakEvenCalls > maxBE)) {
		tier = state.tier; rule = `no_switch: step_down pays back after ${econ.breakEvenCalls ?? "never"} calls (max ${maxBE})`;
	}
	// policy 0.4.0: cost ceiling enforced — over the ceiling, use the cheap model (a floor below still wins).
	if (p.enforce_cost_ceiling && econ && econ.costSoFarUsd > p.limits.cost_ceiling_usd_per_task && tier === "strong") {
		tier = "cheap"; rule = `cost_ceiling ($${econ.costSoFarUsd.toFixed(4)} > $${p.limits.cost_ceiling_usd_per_task})`;
	}

	// FLOOR — applied after the engine. Task text cannot lower it.
	const hit = floorHit(s, p);
	if (hit && tier !== "strong") return { tier: "strong", rule: `floor: ${hit}`, floorApplied: true, capReached: false };
	return { tier, rule, floorApplied: false, capReached: false };
}

// ---------- Pacing (stay under free-tier requests-per-minute limits) ----------
/** Milliseconds to wait before the next call to a model, given when that model was last called. */
export function paceDelayMs(now: number, lastCallAt: number | undefined, minSeconds: number): number {
	if (!lastCallAt) return 0;
	return Math.max(0, Math.round(minSeconds * 1000 - (now - lastCallAt)));
}

/**
 * Milliseconds to wait so that the tokens sent in the last 60 s plus the next call stay under
 * `safety * tokensPerMinute`. `window` holds {at, tokens} of earlier calls to the same model.
 */
export function tokenWaitMs(now: number, window: { at: number; tokens: number }[], nextTokens: number, tokensPerMinute: number, safety = 0.8): number {
	if (!tokensPerMinute) return 0;
	const limit = tokensPerMinute * safety;
	const recent = window.filter((w) => now - w.at < 60_000).sort((a, b) => a.at - b.at);
	let sum = recent.reduce((n, w) => n + w.tokens, 0);
	let wait = 0;
	for (const w of recent) {
		if (sum + nextTokens <= limit) break;
		sum -= w.tokens;               // wait until this call leaves the 60 s window
		wait = w.at + 60_000 - now;
	}
	return Math.max(0, wait);
}

// ---------- Switch-cost estimator ----------
export interface SwitchEstimate {
	prefixTokens: number;
	cacheWarm: boolean;
	stayUsd: number;     // next call's input cost if we stay
	switchUsd: number;   // next call's input cost if we switch (new model: cold cache)
	extraUsd: number;    // switchUsd - stayUsd (the price of the cache miss)
	savingPerCallUsd: number; // later calls: what the other model saves per call (cache warm again)
	breakEvenCalls: number | null; // calls needed to pay back extraUsd
}

export function estimateSwitch(prefixTokens: number, cacheWarm: boolean, outTokens: number, cur: Price, next: Price): SwitchEstimate {
	const m = 1e6;
	const stayUsd = (prefixTokens * (cacheWarm ? cur.cacheRead : cur.input)) / m;
	const switchUsd = (prefixTokens * (next.input + next.cacheWrite)) / m;
	const extraUsd = switchUsd - stayUsd;
	const savingPerCallUsd = (prefixTokens * (cur.cacheRead - next.cacheRead) + outTokens * (cur.output - next.output)) / m;
	const breakEvenCalls = extraUsd <= 0 ? 0 : savingPerCallUsd > 0 ? Math.ceil(extraUsd / savingPerCallUsd) : null;
	return { prefixTokens, cacheWarm, stayUsd: r6(stayUsd), switchUsd: r6(switchUsd), extraUsd: r6(extraUsd), savingPerCallUsd: r6(savingPerCallUsd), breakEvenCalls };
}

// Estimate v2 (plugin 0.2.0): "the next call looks like the last one". Uses the last call's reported usage:
// cached = what the last call sent (input + cacheRead + cacheWrite), fresh = its uncached input, out = its output.
// Checked against reported usage by scripts/estimate_check.mjs (totals within about 7%; v1 was 24-73% low).
export function estimateSwitchV2(last: { cached: number; fresh: number; out: number }, cacheWarm: boolean, cur: Price, next: Price): SwitchEstimate {
	const m = 1e6, { cached, fresh, out } = last;
	const stayUsd = (cached * (cacheWarm ? cur.cacheRead : cur.input) + fresh * cur.input + out * cur.output) / m;
	const switchUsd = ((cached + fresh) * (next.input + next.cacheWrite) + out * next.output) / m;
	const extraUsd = switchUsd - stayUsd;
	const savingPerCallUsd = (cached * (cur.cacheRead - next.cacheRead) + fresh * (cur.input - next.input) + out * (cur.output - next.output)) / m;
	const breakEvenCalls = extraUsd <= 0 ? 0 : savingPerCallUsd > 0 ? Math.ceil(extraUsd / savingPerCallUsd) : null;
	return { prefixTokens: cached + fresh, cacheWarm, stayUsd: r6(stayUsd), switchUsd: r6(switchUsd), extraUsd: r6(extraUsd), savingPerCallUsd: r6(savingPerCallUsd), breakEvenCalls };
}

export function lastUsageFrom(messages: readonly any[]): { cached: number; fresh: number; out: number } | null {
	const last = [...messages].reverse().find((m) => m.role === "assistant" && m.usage);
	if (!last) return null;
	const u = last.usage;
	return { cached: (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0), fresh: u.input ?? 0, out: u.output ?? 0 };
}

export function referenceCostUsd(u: { input: number; output: number; cacheRead: number; cacheWrite: number }, price: Price): number {
	return r6((u.input * price.input + u.output * price.output + u.cacheRead * price.cacheRead + u.cacheWrite * price.cacheWrite) / 1e6);
}

// Receipt extras (requirement 7), added 12 Dec after the held-out runs; they do not affect any routing decision.
// cacheHitRate = cache-read tokens / all input tokens (fresh input + cache reads + cache writes).
// pinnedAEstimateUsd = the same tokens priced at configuration A's (strong) model: an ESTIMATE, because a run
// pinned to A would not have used exactly the same tokens.
export function receiptExtras(usages: { input: number; output: number; cacheRead: number; cacheWrite: number }[], strong: Price) {
	const sum = (k: "input" | "output" | "cacheRead" | "cacheWrite") => usages.reduce((n, u) => n + (u[k] ?? 0), 0);
	const allIn = sum("input") + sum("cacheRead") + sum("cacheWrite");
	return {
		cacheHitRate: allIn > 0 ? Math.round((sum("cacheRead") / allIn) * 1000) / 1000 : null,
		pinnedAEstimateUsd: referenceCostUsd({ input: sum("input"), output: sum("output"), cacheRead: sum("cacheRead"), cacheWrite: sum("cacheWrite") }, strong),
		pinnedAEstimateNote: "estimate: the same tokens priced at configuration A's model; a pinned-A run would not use exactly the same tokens",
	};
}

// ---------- Reading signals from Pi's messages ----------
// Shapes checked in Pi 1.8.0's bundle: assistant content {type:"toolCall",name,arguments};
// {role:"toolResult",toolName,isError}; bash sets isError:true when the exit code is not 0.
const EDIT_TOOLS = new Set(["edit", "write"]);

export function signalsFrom(messages: readonly any[]): Signals {
	const editsPerFile = new Map<string, number>();
	const touched = new Set<string>();
	let successfulEdits = 0;
	let failedCommandsInARow = 0;
	let taskText = "";
	for (const m of messages) {
		if (m.role === "user" && !taskText) taskText = textOf(m.content);
		if (m.role === "assistant" && Array.isArray(m.content)) {
			for (const b of m.content) {
				if (b?.type !== "toolCall") continue;
				const path = b.arguments?.path ?? b.arguments?.file_path;
				if (typeof path === "string") {
					touched.add(path);
					if (EDIT_TOOLS.has(b.name)) editsPerFile.set(path, (editsPerFile.get(path) ?? 0) + 1);
				}
			}
		}
		if (m.role === "toolResult") {
			if (EDIT_TOOLS.has(m.toolName) && !m.isError) successfulEdits++;
			if (m.toolName === "bash") failedCommandsInARow = m.isError ? failedCommandsInARow + 1 : 0;
		}
	}
	return {
		successfulEdits,
		failedCommandsInARow,
		maxEditsSameFile: Math.max(0, ...editsPerFile.values()),
		touchedPaths: [...touched],
		taskText: taskText.slice(0, 500),
	};
}

/** Tokens the next request will send again: the last response's full input plus its output. */
export function prefixTokensFrom(messages: readonly any[]): number {
	const last = [...messages].reverse().find((m) => m.role === "assistant" && m.usage);
	if (last) { const u = last.usage; return (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0) + (u.output ?? 0); }
	const chars = messages.reduce((n, m) => n + textOf(m.content).length, 0);
	return Math.round(chars / 4); // rough first-call guess: ~4 characters per token
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((b: any) => (b?.type === "text" ? b.text : "")).join("\n");
}
function round(x: number, d: number) { const f = 10 ** d; return Math.round(x * f) / f; }
function r6(x: number) { return round(x, 6); }
