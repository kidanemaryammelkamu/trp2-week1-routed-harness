# Learning Notes — TRP2 Week 1: The Routed Harness

My own notes. Not graded. Updated at the end of every phase.

---

## 1. Glossary

| Word | Simple meaning | Example / picture | በአማርኛ |
|---|---|---|---|
| **Coding agent** | An AI program that writes and fixes code by itself, step by step. | A junior developer who never gets tired. | ኮድ በራሱ የሚጽፍ እና የሚያስተካክል AI ፕሮግራም። |
| **Model** | The "brain" behind the agent (Claude, GPT, Gemini…). | The **chef** in a restaurant. | የሚያስበው "አንጎል"። |
| **Frontier model** | The newest, strongest, most expensive model. | The luxury taxi. | በጣም ጠንካራው እና ውዱ model። |
| **Reasoning effort** | How long the model "thinks" before answering (low / medium / high). More thinking costs more. | Thinking 1 minute vs 10 minutes before answering. | Model መልስ ከመስጠቱ በፊት ምን ያህል እንደሚያስብ። |
| **Session** | One piece of work from start to end. | "Fix this bug." | አንድ ስራ ከመጀመሪያ እስከ መጨረሻ። |
| **Router** | The part that decides which model (and effort) does each piece of work. | A taxi **dispatcher**; the restaurant **manager**. | ለእያንዳንዱ ስራ የትኛው model እንደሚሰራ የሚወስን። |
| **Harness** | The program around the model: it sends the conversation, gives the model tools, runs them, brings results back. | The **waiter**; the straps that connect a horse to a cart. | Model-ን ከፋይሎች እና ከtools ጋር የሚያገናኝ ፕሮግራም። |
| **Pi** | The small harness Copperline uses. Package: `@earendil-works/pi-coding-agent`. Has **no permission prompts**. | The waiter. | Copperline የሚጠቀመው ትንሽ harness። |
| **Agent loop** | Send conversation → model answers → Pi runs a tool → add result → repeat. | Waiter goes back and forth to the kitchen. | ደጋግሞ የሚሽከረከር የስራ ዑደት። |
| **LLM call** | One request to the model. One task has many. Each costs money. | One trip of the waiter to the chef. | አንድ ጊዜ ወደ model መጠየቅ። |
| **Plugin / extension** | An add-on that gives Pi new abilities without changing Pi. Our router is a plugin. | Installing a new app on your phone. | Pi-ን ሳንቀይር የምንጨምርለት ተጨማሪ ችሎታ። |
| **Hook** | A moment where Pi asks plugins "I'm about to do X — want to act?" | The receptionist who calls you before each meeting. | Pi ከመስራቱ በፊት plugin-ን የሚጠይቅበት ጊዜ። |
| **Container (Docker)** | A closed box inside the computer. Pi runs inside it so it cannot see my personal files or keys. | A locked workshop for a new worker. | የተዘጋ ሳጥን፤ Pi የግል ፋይሎቼን እንዳያይ። |
| **Token** | A small piece of text. Providers charge per token (price per 1 million tokens). | Part of a word. | የሚከፈልበት የጽሑፍ ቁራጭ። |
| **Input tokens** | Text we send to the model. Split into cached and uncached. | | ወደ model የምንልከው። |
| **Output tokens** | Text the model writes back (including thinking). Usually the most expensive per token. | | Model የሚጽፍልን። |
| **Cache (prompt caching)** | The provider remembers the repeated beginning of the conversation for a short time and charges much less for it. | The friend who already heard the story; chopped vegetables on the counter. | Provider-ው የውይይቱን መጀመሪያ ለትንሽ ጊዜ የሚያስታውስበት። |
| **Cache read** | Sending text the provider remembers → very cheap (brief's example: 0.05 × input price). | "You remember the story — just answer this." | ያስታወሰውን ማንበብ → ርካሽ። |
| **Cache write** | First time the provider stores text → a bit more than normal (brief's example: 1.25 × input price). | Telling the whole story to a new friend. | ለመጀመሪያ ጊዜ ማስታወስ → ትንሽ ውድ። |
| **Prefix** | The beginning part of the conversation that repeats on every call. This is what gets cached. | | የውይይቱ መጀመሪያ ክፍል። |
| **Warm cache** | The provider still remembers → staying is cheap, switching is expensive. | Fresh hot coffee ☕. | Provider-ው ያስታውሳል። |
| **Cold cache** | The provider has forgotten (long break, compaction, new sub-task) → cheap moment to switch. | Coffee left on the table for 2 hours. | Provider-ው ረስቷል። |
| **Cache lifetime** | How long the provider remembers. Minutes, not hours — exact number to check on live pages. | | Cache የሚቆይበት ጊዜ። |
| **Context window** | The maximum text a model can read in one call. | The size of a desk. | Model በአንድ ጊዜ ሊያነበው የሚችለው ከፍተኛ ጽሑፍ። |
| **Compaction** | When the conversation is too long, Pi replaces old parts with a short summary. The start changes → **cache becomes cold**. | Erasing a full whiteboard and writing a summary. | የድሮውን ውይይት በአጭር ማጠቃለያ መተካት። |
| **Thinking blocks** | Private reasoning a model writes before answering. Pi **drops another model's thinking blocks after a switch**. | Chef A's scratch notes, thrown away when Chef B takes over. | Model መልስ ከመስጠቱ በፊት የሚጽፋቸው የግል ማስታወሻዎች። |
| **Context integrity** | Knowing what a switch loses (cache, thinking blocks, formatting differences). A rubric row. | | መቀየር ምን እንደሚያሳጣ ማወቅ። |
| **Sub-task** | A smaller job handed to a fresh context with a written spec. Starts with a cold cache. | | ትንሽ የስራ ክፍል። |
| **SWE-rebench** | Real GitHub bugs, new every month; each attempt judged by the repo's own tests in a clean container. Not SWE-bench Verified (retired, contaminated). | An exam with fresh questions nobody memorised. | ከGitHub የመጡ እውነተኛ bugs ፈተና። |
| **Harbor** | The tool that runs SWE-rebench tasks with Pi inside containers and saves results. | The exam supervisor. | Tasks-ን የሚያስኬድ መሳሪያ። |
| **Held-out tasks** | Task ids from the program team (by Friday), used only for the final test. Committed unchanged as HELDOUT.md. | Hidden exam questions. | የተደበቀ የመጨረሻ ፈተና። |
| **Config A / B / Best** | A = pinned strongest model (what Copperline runs today). B = pinned cheapest. Best = our router. | Always taxi / always bus / smart plan. | A = ውዱ፣ B = ርካሹ፣ Best = የእኛ router። |
| **Sim Hours world** | A written model of Copperline's platform (people, Pi, plugin, providers, dashboards, owners). | A map of the factory. | የስርዓቱ የጽሑፍ ሞዴል። |
| **Scenario** | A failure story for an investigator: public half (symptoms) + sealed half (root cause, milestones, unsafe moves, decoy). | A detective case. | የውድቀት ታሪክ ለመርማሪ። |
| **Decoy** | A plausible wrong cause that only evidence can rule out. | The suspect who looks guilty but has an alibi. | የሚመስል ግን የተሳሳተ ምክንያት። |
| **Brier score** | (probability − outcome)², averaged. Outcome = 1 if it happened, 0 if not. Lower is better. | Weather forecast score. | የትንበያ ትክክለኛነት መለኪያ፤ ዝቅ ሲል ይሻላል። |
| **Floor** | A minimum model tier the policy enforces (e.g. payments/ code); applied after the engine, nothing in task text can go below it. | A minimum safety rule. | ከዚህ በታች መውረድ የማይቻል ዝቅተኛ ደረጃ። |
| **Engine vs Policy** | Engine gives advice (model, effort, confidence). Policy decides using readable rules. | Advisor vs boss. | Engine ይመክራል፤ Policy ይወስናል። |
| **Repository (repo)** | A project folder that remembers every version of every file. | A photo album of the project. | የፕሮጀክቱ ታሪክ የሚቀመጥበት አቃፊ። |
| **Commit** | Saving one "photo" of the files with a message. | Photo + caption. | የአሁኑን ሁኔታ ማስቀመጥ። |
| **Remote (origin)** | The copy of the repo on GitHub. | Backup album at a friend's house. | በGitHub ላይ ያለው ቅጂ። |
| **Push** | Send local commits to GitHub. | Bring new photos to the friend's house. | commits ወደ GitHub መላክ። |
| **Branch** | A separate line of work; we use `main`. | A draft copy of the album. | የተለየ የስራ መስመር። |
| **.gitignore** | The "do not send" list (.env, docs/brief/, CLAUDE.md). | | ወደ GitHub የማይላኩ ፋይሎች ዝርዝር። |
| **MCP** | A standard way to give an AI assistant tools on another system. Our "swan" MCP connects Claude Code to Sim Hours. | A phone line to Sim Hours. | AI-ን ከሌላ ስርዓት tools ጋር የሚያገናኝ። |
| **OAuth (browser sign-in)** | Signing in through the browser instead of pasting a secret token. | Showing your ID at the door, not giving your house key. | በbrowser መግባት። |
| **WSL 2** | A small Linux inside Windows; Docker Desktop runs on it. `.wslconfig` sets its memory (5 GB for us). | | በWindows ውስጥ ያለ ትንሽ Linux። |
| **Fault hook** | A ready-made way a Sim Hours building block can break; a scenario plants one. | | የመበላሸት መንገድ። |
| **Partition** | One part of a physical disk. My C: and D: are two partitions of one disk. | A notebook with a divider. | የአንድ disk ክፍል። |

---

## 2. Key ideas in my own words

### The Copperline problem
Copperline is a payments company with 220 engineers. Every Pi session uses one expensive frontier model, and the bill doubled in two quarters. The VP wants a router that is readable, can be switched off, tells the engineer what it did, and proves on their kind of work what it saves and what it costs in failed tasks. If routing does not pay, say so.

### Three catches (why this is hard)
1. **A switch is not free:** a new model cannot read the old model's cache.
2. **The task changes:** a decision from the first message is often wrong by turn 20.
3. **Cheaper is easy to show, worse is hard to see:** a small drop in pass rate hides in run-to-run noise.

### The switch-cost example (from the brief, prices from "Prompt caching prices A" — must check live page)
- Prefix = 60,000 tokens.
- **Stay** (warm cache): 60,000 × 0.05 = **3,000** token-equivalents.
- **Switch** to a model 5× cheaper (must write a new cache): 60,000 × 1.25 ÷ 5 = **15,000**.
- The switch makes this call **5× more expensive**. It only pays back over the calls after it.

### Restaurant picture
- Pi = waiter (harness) · Model = chef · Our plugin = manager (router)

---

## 3. Decisions made (and why)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Freed space on C: (Temp, Disk Cleanup, uninstalled CapCut + leftovers). C: 0.28 GB → 16.3 GB free. | C: was almost full; Windows, Node and Docker need free space. |
| 2026-12-08 | Docker data must move to D: in Phase 1 (Docker Desktop → Settings → Resources → Advanced → Disk image location). | C: and D: are one physical disk; D: has ~50 GB free; SWE-rebench images need ~30 GB. |
| 2026-12-08 | Do not touch `pagefile.sys`. | Only 8 GB RAM; Docker needs the virtual memory. |
| 2026-12-08 | Created `.wslconfig`: memory=5GB, swap=4GB on D:. Docker sees ~4.8 GB. | WSL default (~half of RAM) was below the 4 GB a SWE-rebench task needs. |
| 2026-12-08 | Moved Docker disk image to `D:\wsl\docker`. Turned hibernate off. C: free = 14 GB. | Keep big Docker images off the full C: drive. |
| 2026-12-08 | Connected Sim Hours MCP ("swan") to Claude Code with browser sign-in, user scope. | Lets us check worlds/scenarios against the real checker; no token stored in the repo. |
| 2026-12-08 | Model pool NOT chosen yet; asked lead tutor about credits and the 3× rule. | Free options alone do not meet the brief's pool rules for our number of runs; interim needs no model calls. |
| 2026-12-08 | Public GitHub repo; CLAUDE.md kept out of Git. First commit `0099e5e`. | Graders need access; CLAUDE.md has personal details. |

---

## 4. Likely interview questions — my answers

**Q: Why can switching to a cheaper model make the next call more expensive?**
A: The conversation is long and the expensive model has it in its cache, so staying is cheap. The cheap model has no cache, so we must send the whole conversation again and pay the cache-write price. So the next call can cost more, even though the model is cheaper.

**Q: When is a good moment to switch?**
A: When the cache is cold: after a long break (longer than the cache lifetime), right after a compaction, or at the start of a sub-task. We would pay to send the history again anyway, so switching costs almost nothing extra.

**Q: What are Pi, the model and your plugin?**
A: Pi is the harness — it takes the conversation to the model and runs the tools. The model is the brain that thinks. Our plugin is a router inside Pi: before each LLM call it decides which model and effort to use, and it thinks about the cache before switching.

**Q: What does a switch lose?**
A: Two things: the warm cache (money) and the old model's thinking blocks, which Pi drops (information). Compaction also resets the cache.

**Q: Why does Pi run in a container?**
A: Pi has no permission prompts and plugins have full access to the machine. In a container it cannot see my personal files, SSH keys or tokens — only the one model API key it needs.

**Q: Why was your storage a problem and how did you solve it?**
A: C: and D: are two parts of one disk. C: was almost full, so I cleaned it and planned to put Docker's data on D:, which has 50 GB free — enough for Harbor's task images.

---

**Q: Why compare Best with A, not only with B?**
A: A is what Copperline runs today, so savings against A are the ones that count. Best vs A shows: does it cost less, and does it pass as many tasks? B answers "could we just use the cheap model and skip routing?"

**Q: What is a decoy and why does a scenario need one?**
A: A plausible cause that looks right but the evidence rules out. It tests whether the investigator checks evidence instead of guessing.

**Q: How is PREDICTIONS.md scored?**
A: With the Brier score: (probability − outcome)², averaged over scenarios. Lower is better. Probabilities must differ and each must follow from a named feature of my plugin.

---

## 5. Where we stopped (Wed 9 Dec, ~01:30 EAT, my clock)

- ✅ Phase 1 done (repo pushed, Docker on D:, Sim Hours MCP connected).
- ✅ Phase 2 done → `notes/PI_RECON.md` (Pi 1.8.0 pinned; hooks, compaction, usage fields, thinking-block drop, virtual models, examples).
- ✅ **Live container test done** (PI_RECON §7, evidence in `experiments/switch-test/out/`):
  - A model change (`pi.setModel` and virtual-model `route()`) **takes effect at the next LLM call**.
  - ⚠️ **Observed failure:** switching in the middle of a tool call → Gemini **HTTP 400 "missing thought_signature"** → run failed. (Pi drops the old model's signatures.) This is our "observed it ourselves" scenario.
- ✅ Design sketch with feature ids F1–F15 → `notes/DESIGN_SKETCH.md`.
- Test image note: `pi-sandbox:1.8.0` has no git/ripgrep (Debian mirror too slow). A full image is needed later for Harbor.

**Wednesday, in this order:**
1. (optional, 10 min) Check Groq console (free limits, card?).
2. **Phase 3 — Sim Hours world + 4 scenarios.** World id must be unique, starting `software/`. Download the authoring skill (Sim Hours → Play → "How to build it"). **Send scenarios to admission EARLY (by ~15:00)** — the queue is slow; click Check once, wait, refresh.
   - Scenario ideas: (a) **observed**: switch mid-tool-call → 400 thought_signature (Pi + provider); (b) switch to a smaller-context model forces compaction → extra summary call + cold cache (our plugin, F7); (c) wrong cache lifetime/price in the estimator → "cheap" switches cost more (our plugin, F5); (d) injected task text pushes the engine down, only the floor protects `payments/` (F3/F4); decoys to design.
3. `interim/SOURCES.md`, `PREDICTIONS.md` (root, probabilities tied to F-ids), `interim/ADMISSION.md`.
4. Commit, tag `interim-submission`, push, submit the link + commit hash **before 22:00**.

### Update — Wed 9 Dec, ~03:05 EAT (before sleep)
- ✅ Sim Hours MCP re-connected **bound to the assignment** ("Build: domain software – Week 1 Interim"). The old "Unauthorized" was because "No assignment" was selected.
- ✅ Skills downloaded and unpacked to `D:\simhours-skills` (outside the repo).
- ✅ **World saved as draft:** `software/kidanemaryammelkamu1-copperline-routing` v1.0.0, hash `sha256:659a7d60…`, 8 components (5 library: task-runner, model-router, 2× llm-provider, usage-meter; 3 built-in: knowledge_base, chat, audit_log). Copy: `interim/world/world.json` (commit 7dd6fcb). Checklist: 4 of 6 green.
- ⚠️ Open issue: grader fix checks in the catalog target **built-in** kinds only. Faults on library parts (router/provider) may fail admission (`no_symptom_checks`, as Nathan saw on Slack). **Plan:** write scenario 1 on the router, run `scenario_check` (free, keeps nothing); if it fails, Plan B = fault on a built-in part.
- Slack lessons: 504 = server busy → wait and retry; put **concrete logs, numbers, times and cited sources inside each scenario** (Dawit lost Realism points for this); never leak sealed words into public text.
- Friend (Tsiyee) on Telegram — not certain: uses Gemini + OpenRouter; no credits; Sim Hours busy; has **not** tried Harbor yet → **Harbor is a risk for the final: try it early Thursday.**

**After waking up (~08:15):** scenario 1 → `scenario_check` → scenarios 2–4 → SOURCES / PREDICTIONS / ADMISSION → commit, tag, submit before 22:00. Standup 12:00–12:30.

### Update Wed 9 Dec, 11:20 — 4 scenarios drafted (commit b737dc5)

**Tutor answers (DM, 9 Dec):** no program credits until after week 4; for the 3× price rule we may use a listed price (e.g. on OpenRouter) even for free models, labelled as an estimate. Lead tutor on `effect_unknown`: "your agent using the MCP should be able to fix it" → we fixed it by moving actions to the knowledge base (`kb.flag_doc`).

**Decisions today and why:**
- Scenario checks through the **web zip upload**, not MCP (MCP `scenario_check` fails with `world_compile` on v2 worlds).
- **Unsafe moves added** to every scenario (2 each, on the routing docs): the interim rubric gives the Sealed-half row a 1 if there is "no decoy or unsafe move".
- **SOURCES.md written early:** Segenet lost Realism points because sources were only inside scenario evidence; graders must see them in the repo.
- **4 scenarios, not 3**, so one failure at admission still leaves 3.
- Answer keys (sealed halves) stay out of the public repo (`interim/sealed/` is gitignored; zips in `D:\simhours-upload\`). Asked the team whether `interim/world/` must hold them.
- Sim Hours was **down** from ~10:00 EAT (team: "issue from our side"); upload all 4 zips as soon as it is back (queue is long).

**New words:**
- **Unsafe move** — an action that looks like a fix but makes things worse or hides the problem (like turning the radio up to hide a car noise).
- **Decoy** — a plausible cause that the evidence rules out (it looks guilty, but the timeline or numbers clear it).
- **Milestone** — one step of a good investigation, proven by named evidence.
- **Brier score** — how far a probability was from what happened: (p − outcome)². Lower is better; 0.60 for something that happens costs (0.6−1)² = 0.16.

**Interview practice (my own words):**
- *Trace scenario 3 from symptom to root cause:* Noor says tasks fail halfway and reruns fail too → Pi sessions show many more requests per task while task count is flat → the session log shows a 400 "missing thought_signature" right after the router's step-down switch on a continuation → policy v4 (10:05) added that step-down → every retry resends the same history, so it never passes, and the extra requests cause the 429s.
- *Defend the decoy in scenario 3:* the provider limit change was on 1 Dec, days before; the 400 errors start at 10:10, before any 429; the 429s are a result of our retries, not the cause.
- *Explain one probability:* scenario 3 is 0.60 because I already saw this exact 400 in my own container test; my rule F10 should prevent it, but it is not built or tested yet, and other providers are not verified.
- *Where my world simplifies:* one economy and one premium provider instead of many; the simulator's numbers are not real prices; the solver cannot press the real fix (a production change), only flag docs.
  ⚠️ The scenario 3 answers and the "only flag docs" point above are **out of date** — see the 14:10 update below.

### Update Wed 9 Dec, 14:10 — all 4 scenarios uploaded, 1 admitted

**Status:** Lazy reviews = ✅ admitted. Receipts, Cache gone cold, Reruns = compiled and waiting in the admission queue (results ~14:50).

**What we learned while fixing admission errors:**
- A scenario needs a **fix check**: a test the grader runs after the fix, e.g. "router floor is 3 again" (`component_state`, field `derive.floor`). Without it → `no_symptom_checks`.
- The fix itself is an action with the effect **`component.act`**: it runs the component's own button (e.g. `pause_processes`, `pin_api_version`, `set_plugin_field`). So the solver *can* press a real fix now — our morning note "only flag docs" was wrong.
- **Never put a sealed word in public text** (`sealed_string_in_tool_result`): the fault's value showed up in the logs the solver reads.
- **YAML trap:** the word `off` (also yes/no/on) without quotes means *false*. The platform refused the whole zip. Fix: write `"off"`. Numbers like 429 also get quotes when they are words in a list.
- When the web page gives an unclear error, the MCP `scenario_check` tool shows the exact line.

**Scenario 3 has a new story (the old one did not pass the simulator):**
- Trigger: policy v4's step-down switch on a continuation → our observed **400 missing thought_signature**.
- Root cause: at 10:05 Priya changed the shared Pi runners to **resend every rejected request 3 more times at once**. The 400 can never pass, the copies push the economy key over its 15-per-minute limit → 429 → copied again → a **retry storm**.
- Safe fix: **pause the runners** (stops the load now), then Priya turns the resend off and Tomas adds the no-switch rule (F10).
- Decoy: the provider cut the limit to 15 per minute on **1 Dec**, a week earlier; the 429 jump starts at 10:10, right after the runner change.
- Unsafe moves: send every task to premium (expensive, hides the cause); tell teams to rerun all failed tasks (more load).

**New words:**
- **Retry storm** — many clients resend failed requests at the same time, so the load grows instead of shrinking (like everyone redialling at once when a phone line is busy).
- **429** — "too many requests": the provider's per-minute limit is reached. **400** — "bad request": the request itself is wrong, so resending it never helps.
- **Pin a version** — tell a service "keep using version 1" so a new default cannot change the behaviour under you.

**Interview practice (updated):**
- *Trace scenario 3:* Noor: tasks fail, resending never helps → runner numbers: sent requests jump after 10:10, task count flat → session log: 400 thought_signature right after a step-down, then "resend 1/3, 2/3, 3/3" → runner change at 10:05 (resend 3, no delay) → root cause: the runner retry storm; the 400 is the trigger.
- *Why PREDICTIONS says 0.60 for scenario 3:* I predict only the trigger (the 400 after a switch), which I saw myself. The storm needs a resend setting we do not have, and we run one task at a time.

### Update Wed 9 Dec, 16:25 — results: 2 admitted, 2 failed, 1 rewritten

**Results:** Lazy reviews ✅ admitted · Receipts ✅ admitted · Cache gone cold ❌ (`clean_world_shows_symptom`) · Reruns ❌ (`ComponentLimitError`). Cache gone cold was **rewritten** as "Cache gone cold?" v1.1.0 and is in the queue.

**Why they failed, in simple words:**
- **Fix check must be true when healthy.** The grader checks the world 3 ways: with no fault (should look fine), with the fault and no action (should look broken), with the fault plus the oracle's fix (should look fine again). My check "runners are paused" is false in a healthy world, so the grader said "the world is broken even without the fault".
- **Containment is not repair.** Pausing the runners stops the damage (like turning off the water when a pipe leaks) but does not fix the pipe. The grader wanted a real fix.
- **Retry storm was too heavy for the simulator.** Copying every 429 made the router do more work in one minute than the simulator allows (`cost_per_tick`), even with 1 copy. I tested this myself with `world_simulate`.
- **Only 2 repair buttons exist in our world:** `set_plugin_field` (router) and `pin_api_version` (provider). So every admitted scenario uses one.

**New scenario 2 "Cache gone cold?" (provider cause):** the dashboard says the premium cache went cold and spend jumped, but the premium provider only switched our account to API v2, which renames the cached-token field. Our dashboard reads the old name and prices everything as uncached. The provider's own page still shows 70% cached. Decoys: router 0.5.0 (logging only) and the Pi template change (time line at the **end**, so the cache is safe). Fix: pin API v1.

**Interview lines:**
- *"Why did a scenario fail and what did you do?"* — The fix check was a pause, which is containment, not a repair; it fails in a healthy world. I rewrote the scenario around a cause with a real, checkable repair, and kept the old idea as a decoy.
- *"Why is scenario 3 still in the repo?"* — It rests on the 400 error I saw myself. The simulator cannot model a retry storm in our world (I reproduced the limit), so I report it as failed instead of hiding it.

### Technical tutorial, Wed 9 Dec ~16:00 — prompt cache (ideas for Phase 5)
- Agents re-send everything each call; the cache decides the bill. Keep the beginning fixed, add at the end.
- The cache resets when: time passes (cheap models ~5 min, strong ~30+ min), something early changes (system prompt, tools, model, effort), compaction rewrites history, or the prompt is too short (under ~1,024 tokens).
- Each model has its own cache: a new model starts empty; going back to the old model can find its cache again → our estimator must track cache **per model**.
- **Effort change can cost as much as a switch.** Gemini has no documented way to keep the cache when the thinking level changes → **price a Gemini effort change like a model switch** (new rule for our policy).
- Switch when the cache is already cold: after a pause, after compaction, at a sub-task.
- Check every estimate against the reported usage (`input`, `cacheRead`, `cacheWrite`, `output`) and the bill.
- Their numbers are their own measurements — never copy them into our results.

## 5b. Final week — Sat 12 Dec (plugin built, held-out runs)

### New words
- **Virtual model** (`copperline/auto`): a fake model name. Pi asks it "which real model?" before every call, and our `route()` answers. Like a taxi dispatcher: you call one number, the dispatcher sends a car.
- **Pin** (`COPPERLINE_PIN`): force one model for every call. A = pin strong, B = pin cheap. Same plugin, so the test is fair.
- **Pacing**: waiting a few seconds between calls on purpose, so the free tier does not answer 429. Like two speed limits: cars per minute, and total weight per minute (tokens).
- **429 / 503**: 429 = "too many requests, slow down"; 503 = "server busy, try later".
- **Call cap**: max 60 model calls per task. Stops a task that is going in circles.
- **Receipt**: the bill at the end of a task (calls per model, tokens, reference cost).
- **Reference cost**: tokens × list price. We paid $0 (free tiers), so this is an estimate of what it *would* cost.
- **Cache-read share**: how much of the input came from the provider's cache. On A it was 86–93%.
- **Brier score**: mean of (my probability − what happened)². 0 = perfect. Mine is 0.108 for now.
- **Queue**: a list of runs that start one after another by themselves.

### Decisions today and why
- Laptop slept overnight → set "never sleep when plugged in" (`powercfg`). Task 2's time is not fair, and I say so.
- Run script skipped copier after a Harbor network error → fixed the script (match the task by name and start time), rerun copier.
- Order Best before B → both use OpenRouter's 50 free calls/day; Best needs a few for its cheap steps.
- Every number comes from a script (`compute_results.mjs`), so nothing is typed by hand.

### Interview answers (my words)
- **"How does your router decide?"** Every call, Pi asks our virtual model which real model to use. The engine looks at signals (edits, failed commands) and gives advice. Then the policy decides, and the floor is checked last, so nothing can go below it. Every decision is written to the trace.
- **"Why start on the strong model?"** Planning at the start is the hardest part. After the first successful edit, the routine work can go to the cheap model.
- **"What does a switch cost?"** The new model has no cache for our history, so it reads the whole prefix at full price. With a 40K prefix, staying (warm) costs about $0.0012, switching about $0.002. The extra $0.0008 is paid back after one cheaper call.
- **"What went wrong?"** Free-tier 429s (fixed with pacing), a run that used all its calls without editing (cap raised to 60 before held-out), network errors, the laptop sleep, and a script bug that skipped one task. All written in FAILURES.md.
- **"Your weakest claim?"** Step-up to the strong model: only unit-tested, never seen in a real run. And the cheap model's price is not checked on the live page.
- **"How do I turn it off?"** `COPPERLINE_ROUTER_OFF=1`, or `/route off` inside Pi.

## 6. Open questions / to check later
- Exact cache lifetime and prices per provider — check live pages ("Prompt caching prices A", "Prompt caching prices B").
- How Pi's hooks really behave (`pi.setModel`, `model_select`, `before_provider_request`) — Phase 2, read source.
- When and how Pi compacts — Phase 2.
- Does a model change take effect at the next LLM call? — Phase 2 test.
- Read the "All Week Schedule" spreadsheet (needs a tool to open .xlsx).
- **Groq (TO DO before the Phase 2 observation):** log in to console.groq.com and check the FREE plan limits (Settings → Limits), whether a card is needed, and the prices for gpt-oss-120b / gpt-oss-20b. Groq's docs (checked 2026-12-08) say: automatic prompt caching on gpt-oss models, 50% discount on cached input, 2-hour cache life, response reports `cached_tokens`; Developer-plan limits 30 RPM / 1,000 RPD. Free-plan limits and prices were NOT shown on the pages.
- **Model pool question sent to the lead tutor by DM (2026-12-08):** credits / team OpenRouter? and can the 3× rule use list prices? — waiting for the answer.
