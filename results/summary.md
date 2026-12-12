# Held-out results (computed by scripts/compute_results.mjs)

Cost = reference cost: tokens x list prices in policy.json (Pi 1.8.0 built-in model list (cheap = paid twin of the :free model); to be checked on live provider pages). Actual spend: $0 (free tiers).

## Config A

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | 0 | 61 | 60 / 0 | 0 | $0.1721 | 19.8 | 36.7 | 943 | 93% | network:1 503_busy:5 call_cap:1 | call cap |
| pyinfra-dev__pyinfra-1679_interface | 0 | 46 | 46 / 0 | 0 | $0.2137 | 559.6 | 598.1 | 467 | 86% | network:2 | – |
| copier-org__copier-2646 | TODO_RUN |||||||||||
| olofk__fusesoc-776_interface | TODO_RUN |||||||||||
| sigma67__ytmusicapi-909_interface | TODO_RUN |||||||||||

**A totals:** 2/5 tasks run; resolved 0/2; reference cost $0.3858; agent minutes 579.4; calls 107; quota-limited tasks 0.

## Config B

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | TODO_RUN |||||||||||
| pyinfra-dev__pyinfra-1679_interface | TODO_RUN |||||||||||
| copier-org__copier-2646 | TODO_RUN |||||||||||
| olofk__fusesoc-776_interface | TODO_RUN |||||||||||
| sigma67__ytmusicapi-909_interface | TODO_RUN |||||||||||

**B totals:** 0/5 tasks run; resolved 0/0; reference cost $0.0000; agent minutes 0.0; calls 0; quota-limited tasks 0.

## Config Best

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | TODO_RUN |||||||||||
| pyinfra-dev__pyinfra-1679_interface | TODO_RUN |||||||||||
| copier-org__copier-2646 | TODO_RUN |||||||||||
| olofk__fusesoc-776_interface | TODO_RUN |||||||||||
| sigma67__ytmusicapi-909_interface | TODO_RUN |||||||||||

**Best totals:** 0/5 tasks run; resolved 0/0; reference cost $0.0000; agent minutes 0.0; calls 0; quota-limited tasks 0.

## Compared with A (only tasks both configs finished)

| Config | Tasks compared | Resolved (cfg vs A) | Ref. cost (cfg vs A) | Cost change | Agent min (cfg vs A) | Time change | Tasks where cfg did worse than A |
|---|---|---|---|---|---|---|---|
| B | 0 | TODO_RUN |||||| 
| Best | 0 | TODO_RUN |||||| 

Note: agent minutes include deliberate pacing waits and, for A pyinfra-1679, an overnight laptop sleep (see KNOWN_GAPS.md).
