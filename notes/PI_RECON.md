# Pi reconnaissance — what Pi really does (Phase 2)

Pinned version: **`@earendil-works/pi-coding-agent@1.8.0`** (npm `latest` on 2026-12-08; package last modified 2026-12-03).
- npm integrity: `sha512-0ZsEDc+/Gl/ag6TNpPGecIWfC0DGsaVJonAT/8erGfBbSBwd8y/MQHZ+27uKT6SdWRsNjORQgcOz+dBILLep5g==`
- Git tag `v1.8.0` = commit `867444aa64f64a5dd69efe74a620530fa5fd37ea` (github.com/earendil-works/pi)
- License MIT. Node required: **`>=22.19.0`** (`package.json` → `engines`). Old line for Node 20: tag `legacy-node20` = 0.74.2.
- Depends on sibling packages at 1.8.0: `pi-ai`, `pi-agent-core`, `pi-codemode`, `pi-mcp`, `pi-schema`, `pi-tui`.
- How read: `npm pack @earendil-works/pi-coding-agent@1.8.0`, unpacked to `D:\pi-recon\npm\package` (outside the repo). Nothing was run. Paths below are relative to that `package/` folder.

Container base image (downloaded 2026-12-09): `node:22-bookworm-slim`, digest `sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb`, Node **v22.23.5** (meets `>=22.19.0`).

Legend: **[doc]** = stated in Pi's own docs · **[not verified]** = not yet confirmed by code or by a test.

---

## 1. Extension API — the hooks a router can use

Source: `docs/extensions.md` (3394 lines).

### 1.1 The order of events (`docs/extensions.md` L311–407)
- A prompt starts a **run**; a run repeats **turns**. **Each turn sends one model request** and then runs the tool calls (L338–350). → One turn = one LLM call. **[doc]**
- Turn events: `turn_start` → model request → tools → `turn_end` (L340–350).
- Hooks on **every model request**, in order (L352–359):
  1. `context` — can modify conversation messages
  2. `context_with_system` — can modify the full transcript (incl. system message)
  3. `before_provider_headers` — can change HTTP headers
  4. `before_provider_request` — can inspect or **replace the payload**
  5. `after_provider_response` — HTTP status + headers (incl. errors and retries)
  6. `provider_stream_event`, then `message_start` / `message_update` / `message_end`
- `agent_end` is **not** "finished"; use `agent_settled` for the final idle signal (L336). **[doc]**
- Automatic/`/compact` compaction fires `session_before_compact` (can cancel or customize), then `session_compact` or `session_compact_failed` (L399). **[doc]**
- Model change via `/model`, `Ctrl+P` or code fires `thinking_level_select` (if level changes), then `model_select` (L402). **[doc]**
- "Threshold compaction runs before a naturally required next turn" (L371). **[doc]**

### 1.2 Hooks that matter for routing
| Hook / method | What it does | Where |
|---|---|---|
| `pi.setModel(model)` | Sets the model **for the current session**; recorded in session history; returns `false` if no API key for that provider. Does not change the default for new sessions. | L1957–1969 **[doc]** |
| `pi.setThinkingLevel(level)` / `pi.getThinkingLevel()` | Levels: `off, minimal, low, medium, high, xhigh, max`; clamped to what the model supports (non-reasoning models → `off`). | L1971–1980 **[doc]** |
| `model_select` event | Fires on `/model`, model cycling, or `pi.setModel()`. Gives `model`, `previousModel`, `source` (`"set"` or `"cycle"`). **Not** fired when a session is restored. | L933–952 **[doc]** |
| `thinking_level_select` event | Notification only. | L954–967 **[doc]** |
| `before_provider_request` | Runs after the provider payload is built, right before sending. Returning a value **replaces the payload**. Docs: "mainly useful for debugging provider serialization and cache behavior". | L864–881 **[doc]** |
| `after_provider_response` | Status + headers per HTTP response, incl. 429 and retries (example checks `status === 429`). Not fired for errors inside an already-started SSE stream, or for WebSocket transports. | L883–897 **[doc]** |
| `context` | Messages without system messages; changing them makes Pi re-insert its prompt + tools. An **unchanged** list keeps mid-conversation system messages in place "so models that accept them retain their cached prefix". | L815–827 **[doc]** |
| `ctx.getContextUsage()` | Current context usage for the active model (last assistant usage, plus an estimate for newer messages). → our **prefix size** input. | L1277–1286 **[doc]** |
| `ctx.compact()` | Triggers compaction from an extension. | L1288–1302 **[doc]** |
| `pi.appendUsage(record)` | Records usage that the session's own messages do not carry, e.g. **a sub-agent in its own session**; counted in footer cost and `/session` stats. | L1701–1716 **[doc]** |
| `cache_warming_decision` event | ⭐ Pi itself has an **idle prompt-cache refresh** and estimates `warmCost`, `missCost`, `continuationProbability`, and chooses `"warm"` or `"stop"`. Extensions can override. | L912–929, L406 **[doc]** |

### 1.3 Findings that matter for our design
1. **Rewriting the request is risky for the cache.** `before_provider_request` can replace the whole payload; the brief says every byte changed near the front is a cache miss. → Our plugin **does not** use it to change requests outside sub-tasks; at most it *reads* the payload for logging. **[doc]** + brief rule.
2. Note: for providers that "continue from a previous response" (OpenAI Codex over WebSocket, Anthropic message threads) the payload may contain **only the new part** (L881). So payload size ≠ prefix size there. **[doc]**
3. **Pi already does cache warming** with its own stay/miss cost estimate (`cache_warming_decision`). Nobody asked about this; it affects whether a cache is "still warm" after an idle gap. Possible **Ownership** finding. How Pi computes `warmCost`/`missCost` is **[not verified]**.
4. **Does a model change take effect at the next LLM call?** Docs say `pi.setModel` sets the model "for the current session", but do **not** say whether a call made *during a run* (e.g. in `turn_start` or `turn_end`) applies to the very next request. → **[not verified]** — must test in the container.
5. 429 / provider errors are visible in `after_provider_response` → we can make a rule "a 429 is not a model failure, do not step up" (see Slack discussion, Netsanet's question).

---

## 2. Compaction — how Pi shortens a long conversation

Source: `docs/compaction.md` (463 lines). Real code lives in `packages/coding-agent/src/core/compaction/compaction.ts` in the Pi repo (L6) — **not read yet** (only the compiled package was downloaded).

### 2.1 When it starts
- Auto-compaction when `contextTokens > contextWindow - reserveTokens` (L29–33). **[doc]**
- Defaults: `reserveTokens = 16384`, `keepRecentTokens = 20000`; set in `~/.pi/agent/settings.json` or `<project>/.pi/settings.json`; `"enabled": false` turns auto-compaction off (L417–437). **[doc]**
- During a run, Pi checks **after tools finish, before the next assistant response**; if over the threshold it compacts in `prepareNextTurn`, before `turn_start` (L37). **[doc]**
- A provider "context overflow" error, or an early `stopReason: "length"`, can trigger **one compact-and-retry** (L39). **[doc]**
- Manual: `/compact [instructions]` (L41), or `ctx.compact()` from an extension (`extensions.md` L1288).

### 2.2 What it does (L43–81)
1. Walks back from the end, keeping about `keepRecentTokens` (20k) of recent messages.
2. **Calls an LLM** to write a structured summary of the older part (an extra, paid call).
3. Saves a `CompactionEntry` with the summary and `firstKeptEntryId`.
4. The next request is: `system` + **`summary`** + recent messages (diagram L74–80).
- Summary requests **disable prompt-cache writes** ("one-off prompts are unlikely to be reused", L23). **[doc]**
- Never cuts between a tool call and its result (L136). **[doc]**

### 2.3 Why this matters for routing
1. **Compaction = cache reset.** After compaction, the message right after the system prompt is a **new summary**, so the provider's cached prefix no longer matches → the next call is a cache miss (cold). This follows from the diagram (L74–80) + how prefix caching works (brief, "Prompt caching prices A/B"). Size of the miss on real usage: **TODO_RUN** (to observe).
2. → **Right after a compaction is a cheap moment to switch model** (brief: "Those are the cheap moments to switch").
3. ⭐ **The threshold depends on the current model's context window**, and "Model switches affect subsequent checks and compactions" (L461). → **Switching to a model with a smaller context window can trigger compaction on the next check** (e.g. a 150k-token session moved to a 128k model). That means an extra summary LLM call **and** a cold cache. **[doc-based reasoning; not verified by a run]** → a good scenario candidate (caused by our plugin's choice).
4. A compaction already running keeps the model captured when it started (L461). **[doc]**
5. Our plugin can listen to `session_compact` to mark "cache is now cold" in its switch-cost estimator (event names: `extensions.md` L399, L534). **[doc]**
6. ✅ Confirmed by `docs/virtual-models.md` L29: compaction checks the limits "of the model each request is routed to. If that model's context window is too small for the conversation, **Pi compacts before sending the request**; the route stays as the router chose it." **[doc]**

---

## 3. Token usage and the cache — where Pi reports it

Source: `docs/message-types.md`, `docs/session-format.md`, `docs/models.md`.

- **Every assistant message carries `usage`** (`message-types.md` L67–90). **[doc]**
  ```
  usage: { input, output, cacheRead, cacheWrite, cacheWrite1h?, reasoning?, totalTokens,
           cost: { input, output, cacheRead, cacheWrite, total } }
  ```
  - `reasoning` (thinking tokens) is **already included in `output`** — do not add it twice (L90).
  - `cacheWrite1h` = the part of `cacheWrite` written with one-hour retention (L90).
  - → This is where our plugin reads **actual** cached vs uncached tokens after each call (requirement 3): `input` = uncached input, `cacheRead` = cached input, `cacheWrite` = newly cached. Whether every provider (Gemini, Groq, OpenRouter) fills these fields correctly: **[not verified]** → check in the observation.
- `/session` shows token usage and cost; the footer shows accumulated usage and cost (`usage.md` L9, L62). **[doc]**
- Session file records `model_change`, `thinking_level_change` and `usage` entries; example of a `cache_warm` usage entry with `cacheRead: 50000` (`session-format.md` L99–118). **[doc]**
- **Cache lifetime per model** is declared in the model catalog as `promptCache: { short: <seconds>, long: <seconds> }`; "A model without a lifetime for the active tier is not eligible for cache warming" (`models.md` L104–112). → Our estimator can read the cache lifetime from the same place. **[doc]**

---

## 4. Thinking blocks after a model switch

- Thinking blocks are stored as `{ type: "thinking", thinking, thinkingSignature?, redacted? }`; signatures are provider-specific and opaque (`message-types.md` L39–50). **[doc]**
- **Since Pi 1.3.0 (2026-10-15):** "Changed model switching to **drop thinking blocks from earlier assistant messages produced by a different model**, instead of sending them as plain text" (`CHANGELOG.md` L581, under `## [1.3.0]` at L563; also L570 "Clean model switching"). **[doc]** → matches the brief: a switch loses the old model's reasoning.
- Anthropic-style providers use `thinking.block_binding: drop_block` (`CHANGELOG.md` L379). **[doc]**
- Exact code that drops the blocks (in `pi-ai`, not downloaded): **[not verified]**.

---

## 5. ⭐ Virtual models — Pi's built-in way to route per request

Source: `docs/virtual-models.md` (114 lines). **Not mentioned in the brief** → Ownership finding candidate.

- "A virtual model is a selectable model that **picks a physical model for each request**. Use one to route by task, cost, or conversation state." (L3) **[doc]**
- Registered from an extension: `pi.registerVirtualModel({ provider, id, name, thinkingLevels, route(request, ctx) })` (L31–61). **[doc]**
- **`route(request, ctx)` runs before every request** made with the virtual model and returns `{ model, thinkingLevel }` (L65). **[doc]** → This answers the brief's question in the clean way: a routing decision **does** apply to the next LLM call when made through `route()`. Still to **test** in a real run (requirement 9 asks *how we tested it*).
- `request.reason`: `user` (first request after a user message), `continuation` (after tool results), `retry` (after a failed request, incl. after compaction for overflow), `direct` (outside the loop, **e.g. a compaction summary**) (L77–82). **[doc]**
- `request.previous` = model of the last successful response; `request.failed` = the failed attempt, with `stopReason` and `errorMessage` (L71–72). → good inputs for step-up signals and for "429 is not a model failure". **[doc]**
- "Returning `previous` for `continuation` and `failed` for `retry` keeps prompt caches and thinking signatures valid. **Switching models between turns is allowed but loses the prompt cache.**" (L84) **[doc]**
- Router state: `route()` can return `state`; Pi stores it on the session branch, it **survives compaction** (L88–108). → where we keep "current tier", counters, etc. **[doc]**
- The transcript records both the selection (virtual) and the dispatched (physical) model; `/session` lists cost **per physical model** (L18–27). → useful for the receipt. **[doc]**
- Routers can call a classifier through `ctx.modelRegistry.classify()` (adds latency) (L112). **[doc]**
- Pi's own example `examples/extensions/jev-router.ts`: plans on a strong model chosen by Jev, lets it make the first edit, then switches **once** to a cheaper model, "accepting a single prompt-cache miss" (L114). **[doc]**

---

## 6. Pi's own examples we can start from

### 6.1 `examples/extensions/jev-router.ts` (113 lines) — a router built on a virtual model
- Registers virtual model `jev/auto` with `thinkingLevels: ["low","medium","high","xhigh"]`, `contextWindow: 272_000` (L91–98).
- **Once-per-session switch:** plans on a strong model (Jev classifier picks Sol vs Terra from the **first user message**, L61–88), then after the **first successful `edit`/`write` tool result** switches to the cheap model and stays there (L106–109). Header comment: "switches models once and accepts a single prompt-cache miss" (L10–12).
- `request.reason === "direct"` (e.g. **compaction summaries**) goes to the cheap model (L100).
- Keeps the phase in router `state` (survives compaction) (L101–110).
- Gap vs the brief (matches the brief's "What already exists" table): decides from the first message, **never steps back up**, no switch-cost estimate, no run signals (failing tests etc.), no `/route`, no receipt, no traces. → our plugin fills these gaps.
- Usage line: `pi -e ./jev-router.ts --model jev/auto` (L19). **[doc/code]**

### 6.2 `examples/extensions/subagent/` — the sub-agent example the brief mentions
- "Each subagent runs in a **separate `pi` process**" with an isolated context window (`README.md` L7). **[doc]**
- The child is started as `pi --mode json -p --no-session [--model X] [--thinking L] [--tools ...]` (`index.ts` L389–396). → the child gets its own model and thinking level = **level-2 routing** (sub-task gets a written spec, a fresh context and a **cold cache**). **[code]**
- Each sub-agent result tracks `usage: { input, output, cacheRead, cacheWrite, cost, contextTokens, turns }` (`index.ts` L408). **[code]** → the parent can add it with `pi.appendUsage()` (`extensions.md` L1701).
- Security: only user-level agents (`~/.pi/agent/agents`) load by default; project-local agents need opt-in (`README.md` L55–65). **[doc]**

---

## 7. ⭐ Live test (2026-12-09, ~01:10 EAT): does a model change take effect at the next LLM call?

**Setup.** Image `pi-sandbox:1.8.0` built from `experiments/switch-test/Dockerfile.pi` (Pi 1.8.0 inside the container; `pi --version` → `1.8.0`). Only `GEMINI_API_KEY` (free tier, no billing) passed in with `--env-file .env`; mounts: the probe extension (read-only) and `experiments/switch-test/out/`. Probe extension: `experiments/switch-test/switch-probe.ts` (read-only hooks; logs every event as JSONL).
Model A = `google/gemini-3.8-flash`, model B = `google/gemini-3.5-flash-lite` (from `pi --list-models gemini`).
Task (`pi -p --no-session`): "Use the bash tool to run: echo hello. Then reply with only the word done." → needs ≥2 LLM calls.

**Evidence files:** `experiments/switch-test/out/trace-setmodel.jsonl`, `trace-virtual.jsonl`, `stdout-setmodel.txt`, `stdout-virtual.txt`.

### Result 1 — YES, the change applies at the very next LLM call (both methods)
| Method | Call 1 (turn 0) | Switch | Call 2 (turn 1) |
|---|---|---|---|
| `pi.setModel(B)` inside `turn_end` of turn 0 | payload model `gemini-3.8-flash` | `model_select` fired (`source: "set"`), `ok: true` (trace seq 4–5) | `turn_start` ctxModel = B; **payload model `gemini-3.5-flash-lite`** (seq 6–7) |
| Virtual model `probe/auto`, `route()` | `reason: "user"` → A (seq 2–3) | — | `reason: "continuation"` → **payload model `gemini-3.5-flash-lite`** (seq 6–7) |

### Result 2 — ⚠️ OBSERVED FAILURE: switching in the middle of a tool call breaks the run on Gemini
- In **both** runs, call 2 (on model B) returned **HTTP 400** (`after_provider_response` status 400, trace seq 8) and the run ended with exit code 1:
  > "Function call is missing a thought_signature in functionCall parts. This is required for tools to work correctly … function call `default_api:bash`, position 2." (`stdout-setmodel.txt`, `stdout-virtual.txt`)
- Why (our reading, consistent with the docs): call 1's tool call was produced by model A and carries A's thought signature; after the switch Pi **drops thinking/signatures from a different model** (CHANGELOG 1.3.0, L581), and Gemini **requires** a signature on a function call in the history → 400. Pi's own docs warn: "Returning `previous` for `continuation` … keeps prompt caches and **thinking signatures valid**" (`virtual-models.md` L84).
- Failed call usage: all zeros (no tokens billed); `stopReason: "error"`.
- **Design consequence (→ DESIGN_SKETCH F10):** do **not** switch on a `continuation` that answers a tool call made by another model (at least on Gemini); switch only on `reason: "user"`, after a compaction, or at a sub-task boundary. Whether other providers (Groq, OpenRouter) fail the same way: **not verified**.
- **Interim use:** this is a behaviour **we observed ourselves** (Realism row) → a scenario caused by Pi + a provider.

### Other things seen in the traces
- Call 1 latency on the free tier: **~102 s** (setmodel run, seq 2→3) and **~42 s** (virtual run). Very slow → matters for the latency target and for Harbor timing.
- Call 1 usage: `input 1289`, `cacheRead 0`, `cacheWrite 0` (first call → cold, as expected); `reasoning 44` (setmodel run) vs `0` (virtual run, thinking `off`).
- Pi fills `cost` from its **catalog list prices** even on the free tier (`totalFromProvider: false`; e.g. `total 0.001203`) → useful as the "list-price equivalent, labelled as an estimate"; what we actually paid = $0. Pi's price source for these numbers: **[not verified]**.
- Payload grew 5717 → 5988 bytes between call 1 and call 2 (tool call + result added).
- API calls used: 4 model requests (2 OK, 2 rejected with 400) + 1 model list. Free tier.

---

### Open question for the design
- Use **virtual model `route()`** (per-request, designed for routing) or **`pi.setModel()`** (session-level)? `route()` looks like the right tool for "between calls" routing. ✅ Tested (§7): **both** apply at the next LLM call. `route()` gets `request.reason`, which we need for the "do not switch on a continuation" rule.
