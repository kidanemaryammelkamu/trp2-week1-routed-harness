# ADMISSION — Sim Hours admission results

World: **Copperline routed Pi sessions**, saved as `software/kidanemaryammelkamu1-copperline-routing`
version 1.0.0 (8 components: 5 library components + 3 built-in units). World file: `interim/world/world.json`.
Project checklist at save time: world compiles, target domain (software), observability, enough
components (8 of 6).

Scenarios were loaded with the web route (**Import & check → Upload package (zip)**), one zip per
scenario holding `scenario.yaml`, `sealed.yaml` and `rubric.yaml`, then saved as drafts and checked.
Public halves are committed in `interim/scenarios/<id>/scenario.yaml`. Sealed halves (answer keys) are
**not** committed, because this repository is public and the baseline agent plays these scenarios.

## Results

| # | Scenario id | Title | Cause class | Compile check | Admission (6 checks) | Date / time (EAT) |
|---|---|---|---|---|---|---|
| 1 | `lazy-reviews` | Lazy reviews on payments | our plugin | passed | **admitted** | 9 Dec |
| 2 | `cache-gone-cold` v1.0.0 | Cache gone cold | Pi (shared prompt template) | passed | **failed**: `clean_world_shows_symptom` | 9 Dec, ~16:00 |
| 2 | `cache-gone-cold` v1.1.0 | Cache gone cold? | provider (premium account default) | passed (16:16) | **admitted** (~17:15) | 9 Dec |
| 3 | `failing-reruns` | Reruns that never pass | Pi (shared runners), triggered by a plugin switch; rests on our observed 400 | passed (13:56) | **failed**: engine error `ComponentLimitError` | 9 Dec, ~16:00 |
| 4 | `usage-mismatch` | The receipts don't add up | provider (economy) | passed | **admitted** | 9 Dec |

The six admission checks: schema and lints; the oracle solves it 5 times and reaches the high tier with
the right root cause; a no-op run shows no drift; the baselines (abstain, blame the latest change) fail;
the browser view works; nothing from the sealed half leaks into what the solver sees.

**Final project checklist (9 Dec, 17:18 EAT): all green — 3 of 3 admitted** (`lazy-reviews`,
`usage-mismatch`, `cache-gone-cold` v1.1.0), 3 sealed halves complete. Cause classes of the admitted
three: our plugin (1), a provider (2). `failing-reruns` (Pi side, our observed 400) did not pass.

## Notes on how the scenarios are built (platform limits we met)

1. **Fix actions on library components.** Our first tries used effect types that do not exist
   (`effect_unknown`). The working form is the `component.act` effect, which runs a library component's
   own action (for example `set_plugin_field` on the router, `pin_api_version` on a provider,
   `pause_processes` on the runners). Each root cause has a `component_state` fix check that reads the
   component after the fix (`derive.floor`, `derive.version`, `state.paused`). Each scenario also offers
   two tempting **unsafe** moves (listed in the sealed half), mostly on the routing docs
   (`knowledge_base`, effect `kb.flag_doc`).
2. **Checking routes.** Admission runs were started from the web page (**Import & check → Upload
   package (zip) → Check → Save drafts → Check** per scenario). The MCP `scenario_check` tool was used
   only to get a detailed compile error when the web page refused a zip.
3. **Sim Hours outage, 9 Dec morning (EAT).** The service was overloaded or down from about 10:00 to
   11:20 EAT (team confirmed "an issue from our side").

## Re-runs

| Scenario | Error | Change made |
|---|---|---|
| 1 `lazy-reviews` | `no_symptom_checks` | added a fix check on the router |
| 1 `lazy-reviews` | `sealed_string_in_tool_result` | removed the fault parameter whose value (the new key name) leaked into what the solver sees |
| 1 `lazy-reviews` | `recorded_check_without_stack`, `root_cause_on_component_unchecked` (with a `probe_value` check) | switched to a `component_state` check plus a `component.act` fix action |
| 4 `usage-mismatch` | `card_normal_missing` (persona card) | filled Priya's card (`knows`, `normal`, `relationships`) |
| 3 `failing-reruns` | zip refused at compile; the MCP check showed "YAML 1.1 boolean (yes/no/on/off) is not allowed" | quoted the word `"off"` in a persona's topic list; also quoted `"429"` and made card times `HH:MM` |

| 2 `cache-gone-cold` v1.0.0 | `clean_world_shows_symptom`: "without its faults the world is already broken (fix check 1 fails with no fault planted)" | The fix check was "runners paused = true", which is false in a healthy world. The runner component has no action that undoes the prompt change, so there was no honest repair to check. **Rewritten as v1.1.0** with a different root cause (premium provider API default) whose repair (`pin_api_version`) can be checked. The timestamp idea became a decoy. |
| 3 `failing-reruns` | "The answer key solves it: the check stopped with an engine error (ComponentLimitError)" | We reproduced it with `world_simulate`: once the runners copy each 429 at once, the router goes over the simulator's per-minute work budget (`cost_per_tick: 10009 cost units in one tick`) at about minute 21 — with 3 copies and also with 1 copy. Its fix check (runners paused) has the same problem as scenario 2 v1.0.0. **Not fixed**: no safe way to model a retry storm in this world. Kept in the repo as our observed-behaviour story. |

## What these failures taught us

- In this simulator a fix check must be **true in a healthy world, false under the fault, and true again
  after the oracle's action**. "Pause the runners" is a containment step, not a repair, so it cannot be
  the fix check.
- Only two faults in our world have a repair action (`set_plugin_field` on the router,
  `pin_api_version` on a provider); every admitted scenario uses one of them.
- A load-multiplying fault (retry storm) can exceed the simulator's work budget per tick.
