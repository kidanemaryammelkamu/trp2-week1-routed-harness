/**
 * switch-probe.ts — test extension (my own code, written for Phase 2 of TRP2 Week 1).
 *
 * Question: does a model change made DURING an agent run take effect at the NEXT LLM call?
 *
 * Two modes (env PROBE_MODE):
 *   - "setmodel": start on model A (--model A). After the first turn that ran tools,
 *                 call pi.setModel(B) inside `turn_end`. Then see which model answers the next call.
 *   - "virtual":  register virtual model probe/auto. route() sends the first request after the
 *                 user message to A, and every later request to B. Run with --model probe/auto.
 *
 * Env: PROBE_A and PROBE_B as "provider/modelId", PROBE_OUT (default /out).
 * Every event is appended as one JSON line to $PROBE_OUT/trace-<mode>.jsonl.
 * Nothing here changes the request payload (it only reads it).
 */
import { appendFileSync, mkdirSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const MODE = process.env.PROBE_MODE ?? "setmodel";
const OUT = process.env.PROBE_OUT ?? "/out";
const [A_PROVIDER, A_ID] = (process.env.PROBE_A ?? "").split(/\/(.*)/s);
const [B_PROVIDER, B_ID] = (process.env.PROBE_B ?? "").split(/\/(.*)/s);

mkdirSync(OUT, { recursive: true });
const FILE = `${OUT}/trace-${MODE}.jsonl`;
let seq = 0;
function log(kind: string, data: Record<string, unknown>) {
	appendFileSync(FILE, `${JSON.stringify({ seq: seq++, t: new Date().toISOString(), mode: MODE, kind, ...data })}\n`);
}

export default function (pi: ExtensionAPI) {
	log("probe_loaded", { A: process.env.PROBE_A, B: process.env.PROBE_B });

	pi.on("turn_start", async (event, ctx) => {
		log("turn_start", { turnIndex: event.turnIndex, ctxModel: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null });
	});

	pi.on("before_provider_request", (event, ctx) => {
		const payload = event.payload as Record<string, unknown> | undefined;
		log("before_provider_request", {
			ctxModel: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null,
			payloadModel: typeof payload?.model === "string" ? payload.model : null,
			payloadBytes: payload ? JSON.stringify(payload).length : 0,
		});
		return undefined; // never change the payload
	});

	pi.on("after_provider_response", (event) => {
		log("after_provider_response", { status: event.status });
	});

	pi.on("message_end", async (event) => {
		const m = event.message as any;
		if (m.role !== "assistant") return;
		log("assistant_message", {
			provider: m.provider,
			model: m.model,
			responseModel: m.responseModel ?? null,
			stopReason: m.stopReason ?? null,
			usage: m.usage,
		});
	});

	pi.on("model_select", async (event) => {
		log("model_select", {
			from: event.previousModel ? `${event.previousModel.provider}/${event.previousModel.id}` : null,
			to: `${event.model.provider}/${event.model.id}`,
			source: event.source,
		});
	});

	if (MODE === "setmodel") {
		let switched = false;
		pi.on("turn_end", async (event, ctx) => {
			if (switched || event.toolResults.length === 0) return;
			switched = true;
			const target = ctx.modelRegistry.find(B_PROVIDER, B_ID);
			const ok = target ? await pi.setModel(target) : false;
			log("setModel_called", { inTurnEnd: event.turnIndex, target: `${B_PROVIDER}/${B_ID}`, found: !!target, ok });
		});
	}

	if (MODE === "virtual") {
		pi.registerVirtualModel({
			provider: "probe",
			id: "auto",
			name: "Probe Auto",
			thinkingLevels: ["off"],
			route(request, ctx) {
				const useA = request.reason === "user";
				const provider = useA ? A_PROVIDER : B_PROVIDER;
				const id = useA ? A_ID : B_ID;
				const model = ctx.modelRegistry.find(provider, id);
				log("route", { reason: request.reason, chose: `${provider}/${id}`, found: !!model });
				if (!model) throw new Error(`model not found: ${provider}/${id}`);
				return { model, thinkingLevel: "off" };
			},
		});
	}
}
