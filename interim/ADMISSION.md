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
| 1 | `lazy-reviews` | Lazy reviews on payments | our plugin | TODO | TODO | TODO |
| 2 | `cache-gone-cold` | Cache gone cold | Pi | TODO | TODO | TODO |
| 3 | `failing-reruns` | Reruns that never pass | Pi + provider (observed by us) | TODO | TODO | TODO |
| 4 | `usage-mismatch` | The receipts don't add up | provider | TODO | TODO | TODO |

The six admission checks: schema and lints; the oracle solves it 5 times and reaches the high tier with
the right root cause; a no-op run shows no drift; the baselines (abstain, blame the latest change) fail;
the browser view works; nothing from the sealed half leaks into what the solver sees.

## Notes on how the scenarios are built (platform limits we met)

1. **Actions on composed components.** Our first upload of scenario 1 gave four errors
   `actions[i].effect.type: effect_unknown`: the catalog's 48 action effects act only on built-in unit
   kinds, and none runs a library component's own action. So the solver's levers sit on the one built-in
   unit that has an action, the routing docs (`knowledge_base`, effect `kb.flag_doc`). Each scenario
   offers two tempting **unsafe** moves there (listed in the sealed half). The correct fix in each scenario
   is a production change owned by a named person (Tomas or Priya), so the solve is graded on milestones,
   root cause and restraint, not on a fix check. We asked the lead tutor about this on Slack (9 Dec).
2. **MCP `scenario_check`** returned `world_compile` for every scenario on our v2 world, so all checks
   were run through the web upload instead.
3. **Sim Hours outage, 9 Dec morning (EAT).** The service was overloaded or down from about 10:00 EAT
   (team confirmed "an issue from our side"). Scenario 1's first admission run was queued before the outage.

## Re-runs

TODO: any scenario that failed and was fixed, with the error and the change made.
