# Technology Acquisition and Integration Review (TECH-ACQ-013)

Status: **research only.** No production code, dependency, save, route, world state or deployment was changed. Nothing was purchased, installed, cloned or signed up for. This document is the only file added.
Date: 2026-12-20. Baseline: branch `tech-acq-013` at `a56fa02` (package `0.39.7-5`; runtime dependencies `phaser` 4.3.0 and `maplibre-gl` 5.24.2 only).

This review **builds on** three earlier reports and does not repeat them:
- `docs/technology-audit.md` (render-audit-001): engines, the 3D-master-to-baked-2.5D pipeline, Phaser/MapLibre feature use, inkjs, Spine, DragonBones, Rive, Howler/Tone, recast, easystar, Armoria and the CC0 asset libraries.
- `docs/engines-evaluation.md` (engines-012): Mesa, OpenRA, 0 A.D., FastNoise Lite, Recast, XState, Graphology, and the in-house war-009 and economy-010 plans.
- `docs/graphics-architecture.md` (graphics-011): Phaser chosen, MapLibre retained.

Where those reports already reached a verdict, it stands unless new evidence is cited below. **No engine migration is recommended.** No measured evidence was found that would overturn the engines evaluation.

Labels: **[verified]** = checked live on 2026-12-20 (method in §8); **[estimate]** = judgement; **[unverified]** = could not be confirmed.

---

## 1. The ten highest-value opportunities

Ranked by development acceleration first, then by improvement to the player's experience. "Days saved" means engineer or artist days not spent building the equivalent ourselves [estimate].

### 1. Give Rowan the real game in a browser: Playwright MCP and Chrome DevTools MCP
- **Repos:** https://github.com/microsoft/playwright-mcp and https://github.com/ChromeDevTools/chrome-devtools-mcp
- **Licences:** Apache-2.0 and BSD-3-Clause [verified]. Both are very active: last push 2026-12-17 and 2026-12-18; 41k and 64k stars.
- **Mode:** adopt directly, as **tools** (run with `npx`). Neither becomes a game dependency.
- **Days saved:** 6–10. Without these, we would have to extend `scripts/browser-playtest.mjs` into a general agent-drivable browser, including accessibility-tree snapshots, element references, waits, console and network capture, and performance traces.
- **Effort:** 1–2 days.
- **Risk:** medium (security).
  - Today Rowan reaches Merlin through the ChatGPT connector, which needs a **remote** MCP endpoint. Exposing a browser-driving MCP over the internet is dangerous.
  - Run it only against a QA server with an isolated world (as `browser-playtest.mjs` already does), behind an authenticated tunnel, and with a dedicated test account. Never use it against the live alpha with real credentials.
- **Integration:**
  1. Keep `scripts/browser-playtest.mjs` as the deterministic regression tour.
  2. Add a `scripts/rowan-browser.md` runbook: start the isolated QA server (the same flags the playtest uses) and run `npx @playwright/mcp --port …` against it.
  3. Rowan explores through accessibility snapshots, which our DOM UI and the "Places and people here" list in `settlement-client.js` already make meaningful.
  4. Use chrome-devtools-mcp for performance traces of `iso-town.js` and `atlas-client.js`.
- **Player benefit:** an agent can find broken flows before players do.

### 2. Character masters and a shared animation library: MPFB2 and Quaternius Universal Animation Library
- **Repos:**
  - https://github.com/makehumancommunity/mpfb2 (Blender addon)
  - https://quaternius.com/packs/universalanimationlibrary.html and …/universalanimationlibrary2.html
- **Licences:**
  - MPFB2: source code GPL-3.0 (a tool, run in Blender, never shipped). Bundled assets CC0 1.0. The licence states that exported files, renders and saved models are the user's own [verified: `LICENSE.md`].
  - Quaternius UAL 1 and 2: CC0 [verified through the official pack pages, via search]. The free Standard tier of UAL2 holds about 70% of the clips; the Pro and Source tiers are paid and need approval.
- **Mode:** adopt directly in the Blender pipeline (`tools/blender/`).
- **Days saved:** 15–25 [estimate]. The audit (§7, §11) budgets 5–10 days per body master plus rig, and 10–20 days for a painted animation set. MPFB gives parametric bodies with age, sex and build morphs, plus rigs. UAL gives more than 120 humanoid clips: walk, idle, talk, work, sit, kneel and combat.
- **Effort:** 4–6 days. The work:
  - retarget UAL onto the MPFB or Rigify skeleton, using the audit's §8 bone and socket names;
  - add a bake step in `tools/blender/` (alongside `kit.py` and `hd.py`), rendered on the RunPod pod through `tools/blender/remote/submit-job.sh`;
  - output 96×128 paperdoll frames (`paperdoll.js` contract), portraits and wardrobe renders keyed `figure:*`.
- **Risk:** low for licensing. Medium for art direction, because MPFB's default look is realistic and needs Merlin's paint-over or a style pass.
- **Player benefit:** consistent, equipment-accurate people everywhere, with real ageing presets. This directly serves the "one master → many representations" plan.

### 3. Procedural building masters: building_tools (Blender addon)
- **Repo:** https://github.com/ranjian0/building_tools
- **Licence:** MIT [verified, GitHub API]. Last push 2026-09-24; 1.5k stars.
- **Mode:** adapt, as an authoring tool for Merlin.
- **What it does:** floors, walls, windows, doors, balconies, stairs and roofs generated from a footprint. That matches the 196 modular families in `coordination/merlin-requests.json` (house S/M/L, tavern, smithy, chapel, hall, mill, tower and so on).
- **Days saved:** 10–20 artist days across the kingdoms [estimate]. Each family's variants come from parameters rather than hand modelling.
- **Effort:** 3–5 days.
  - Write a parameter preset per kingdom style. `regional-architecture.js` and `regional-styles.js` already define materials and roof forms.
  - Add a headless script that builds a master from a footprint recorded in `asset-manifest.js` and then calls the existing bake (`tools/blender/kit.py` and `hd.py`).
- **Risk:** low. Medieval detail (timber framing, thatch) needs kit meshes or materials on top, from CC0 Poly Haven or ambientCG textures (already approved for prototyping in the audit).
- **Player benefit:** many more distinct, regionally styled buildings, quickly.

### 4. A commercial-safe Merlin model stack (licence audit of the ComfyUI lane)
Several popular checkpoints are **non-commercial**. Art made with them is a latent liability across every asset.

| Use | Commercial-safe choice [verified on Hugging Face model cards] | Avoid [verified] |
|---|---|---|
| Text-to-image | **Qwen-Image** (Apache-2.0), **FLUX.1-schnell** (Apache-2.0), SDXL base 1.0 (CreativeML OpenRAIL++-M: commercial OK, with use restrictions), HiDream-I1-Full (MIT) | **FLUX.1-dev, FLUX.1-Kontext-dev, FLUX.2-dev** (FLUX non-commercial licences) |
| Image editing and consistency | **Qwen-Image-Edit** (Apache-2.0) | FLUX.1-Kontext-dev (non-commercial) |
| Transparent cut-outs (Merlin requires transparency) | **BiRefNet** (MIT code and weights); LayerDiffuse (Apache-2.0 code, https://github.com/lllyasviel/LayerDiffuse; weight licence [unverified]) | **briaai RMBG-2.0** (Bria licence, non-commercial without an agreement) |
| Upscaling | Real-ESRGAN (BSD-3-Clause, https://github.com/xinntao/Real-ESRGAN; last push 2024, stable) | — |
| Conditional | SD 3.5 Large and Stable Fast 3D (Stability AI Community Licence: revenue-capped commercial use; needs Nicholas to read and accept) | — |

- **Mode:** adopt directly on the existing pod. Choose models; nothing new needs to be bought.
- **Days saved:** potentially **weeks**. Re-making a library of art produced with a non-commercial model before launch would be very costly.
- **Effort:** 1–2 days.
  - Add a `model` and `modelLicence` field to Merlin's provenance record, and refuse approval when the licence is on a deny-list. Do this in `merlin_game.py approve`, which already checks "commercial-use rights".
  - Switch default workflows to Qwen-Image or FLUX.1-schnell.
- **Risk:** **I could not see which checkpoints Merlin uses today** (the pod is not in this repository). If FLUX.1-dev or Kontext-dev outputs are already approved, they need review. The FLUX dev licence's terms on outputs should be read by Nicholas, not assumed.
- **Tooling note:** ComfyUI itself (https://github.com/Comfy-Org/ComfyUI) is GPL-3.0, and so are some nodes (ComfyUI-RMBG, ComfyUI-seamless-tiling, comfy-cli) [verified]. GPL obligations attach to *distributing the tool*, not to its outputs. Running them privately on our pod is fine; never ship their code in the game.

### 5. Live presence and reconnection with Server-Sent Events (built into the browser and Node; no dependency)
- **Reference:** the WHATWG HTML Living Standard, "Server-sent events": https://html.spec.whatwg.org/multipage/server-sent-events.html
- **Licence:** platform feature, so none applies.
- **Inventory:**
  - `mobile.html` polls with `setInterval` (`pollNotices`, `refreshFounders`), and `atlas-client.js:591` polls too.
  - No `WebSocket` or `text/event-stream` exists anywhere [verified, grep].
  - `multiplayer.js` holds only age and moderation primitives.
- **Mode:** adopt directly. One `GET /events` route in `server.js` that writes `text/event-stream`.
- **Days saved:** 3–5 compared with a WebSocket stack plus a hand-rolled reconnect protocol. `EventSource` reconnects automatically and resumes with `Last-Event-ID`.
- **Effort:** 2–3 days.
  - Push notices, world-clock ticks, `/atlas/live` deltas (already computed server-side by `atlas-sight.js`) and presence ("X is in Ashford") to each authorised session.
  - Keep polling as the fallback.
  - Apply the existing session check and rate limiter (`limiter()` in `server.js`).
- **Risk:** low to medium.
  - Proxies can buffer or close idle streams. Send a comment heartbeat about every 20 s. Railway's streaming and idle-timeout behaviour is [unverified]; test on the alpha service.
  - Connections are one per tab; cap them per account.
- **Player benefit:** instant notices and moving armies without polling, plus a visible "who is online" list.
- **Later:** add `ws` (MIT, https://github.com/websockets/ws, active) only if a bidirectional, low-latency feature appears, such as live tactical battles between two humans.

### 6. Real-world push notifications: Web Push with VAPID through `web-push`
- **Repo:** https://github.com/web-push-libs/web-push
- **Licence:** MPL-2.0 [verified, LICENSE]. This is file-level weak copyleft: using it unmodified as an npm dependency imposes nothing on our code. Last push 2026-12-14.
- **Mode:** adopt directly. This adds one runtime dependency, which needs owner sign-off under the "no new dependency without approval" practice. It costs nothing.
- **Days saved:** 3–5. RFC 8291 payload encryption and RFC 8292 VAPID signing are fiddly. A hand-written `node:crypto` version is possible (about 200 lines) if a dependency is unwanted.
- **Effort:** 2–3 days.
  - `sw.js` (today one line: install and activate only) gains `push` and `notificationclick` handlers.
  - Add a subscribe button to the settings in `player-options.js` and `mobile.html`.
  - Store subscriptions per account in the save.
  - VAPID keys go in a Railway environment variable, **never committed**.
  - Send from the same place notices are created.
- **Risk:** low.
  - iOS and iPadOS deliver Web Push only to a **Home Screen web app**, and permission must follow a user gesture [verified: WebKit blog]. We already serve `/manifest.webmanifest`; check that it has `display: standalone`.
  - Respect the age and safety rules: no free-text content in push payloads.
- **Player benefit:** "Your army has arrived", "Your heir has come of age", "Your estate is under siege" reach players who are away. This is the backbone of offline protection (§4, department 11).

### 7. Transactional email (password reset and recovery): an HTTPS API, not SMTP. **Needs Nicholas's approval**
- **Key finding [verified]:** Railway blocks outbound SMTP (ports 25, 465, 587 and 2525) on Free, Trial and Hobby plans, and support will not allowlist individual hosts. Railway recommends HTTPS-API providers instead (https://docs.railway.com/networking/outbound-networking and staff answers on station.railway.com).
  - An SMTP-based password reset, for example `nodemailer` with SMTP, **will silently fail** on Hobby.
  - This bears directly on the P0 authentication work.
- **Candidate:** Resend. Free plan: 100 emails a day and 3,000 a month, with no card needed per its pricing page [verified: resend.com/pricing and the quotas doc]. It needs an account and DNS records on our domain, which is a **sign-up, so Nicholas must approve**.
- **Alternatives:** Postmark, Mailgun and SendGrid offer HTTPS APIs [free-tier terms unverified]. Nodemailer (https://github.com/nodemailer/nodemailer, MIT-0 per LICENSE [verified]) is only useful on Railway Pro, which costs money and needs approval.
- **Mode:** adapt behind an interface.
  - Write a `mailer.js` with one `send({to, template, data})` function that calls the provider's HTTPS API with `fetch`. No dependency is needed.
  - Templates are server-authored, with no player free text.
  - In development, a console transport logs only the reset link's *existence*, never the token.
- **Days saved:** 2–4 (deliverability, DKIM and SPF handled by the provider). **Effort:** 1 day once approved.
- **Risk:** low. Rate-limit resets per account and per IP with the existing limiter.

### 8. Heraldry renderer: Armoria, adapted with a charge allow-list
- **Repo:** https://github.com/Azgaar/Armoria
- **Licence:** code MIT; simple shapes and charges CC0. **WappenWiki detailed charges are CC BY-NC, non-commercial** [verified: README]. Last push 2026-12-01.
- **Mode:** adapt behind an interface. The audit marked this "evaluate further". This review upgrades it to **adopt the code, with a CC0-only charge allow-list enforced at build time**.
- **Days saved:** 8–15. It includes a blazon model, shield shapes, divisions, ordinaries, tinctures, a renderer and a random arms generator.
- **Effort:** 3–4 days.
  - Write a server-side `heraldry.js` that turns a house's blazon into an SVG string, cached per house. Today `atlas-client.js` and `inspect-view.js` draw shields, and `appearance.js` holds tinctures.
  - Serve it as an image for MapLibre symbols and DOM panels.
  - Include a script that fails the build if a non-CC0 charge id is referenced.
- **Risk:** low, provided the allow-list is enforced. Heraldicon and DrawShield stay rejected (audit).
- **Player benefit:** every house gets real, distinct arms on banners, the atlas, letters and the Hall of Arms.

### 9. Vegetation masters and placement: ez-tree and poisson-disk-sampling
- **Repos:**
  - https://github.com/dgreenheck/ez-tree: MIT, three.js procedural tree generator with GLB export, last push 2026-07-16, 1.9k stars [verified].
  - https://github.com/kchapelier/poisson-disk-sampling: MIT, tiny, last push 2022 (stable) [verified].
- **Mode:** ez-tree is adopted as an offline tool, run in a Node or headless page next to the audit's three.js baker. Poisson sampling is adopted directly, or rewritten in about 60 lines.
- **Days saved:** 4–8. The audit plans 6 species × 3 sizes × 4 seasons of trees. ez-tree produces them from parameters (bark, leaves, seasons by leaf colour and density), then the existing bake renders them.
- **Effort:** 2 days.
  - Write a preset per species.
  - Bake to the `asset-manifest.js` `tree:*` keys.
  - Use blue-noise placement in `iso-layout.js` and `settlement-art.js`, seeded through `variation.js` `draw` so layouts stay deterministic.
- **Risk:** low. Placement changes alter settlement appearance, not gameplay geometry, because trees are decorative.

### 10. Procedural text without free text: Tracery for chronicles, rumours, letters and battle reports
- **Repo:** https://github.com/galaxykate/tracery
- **Licence:** Apache-2.0 [verified]. Last push 2024-11 (stable, small).
- **Mode:** adapt. Use a small server-side wrapper with **our own** deterministic RNG (`variation.js`) in place of `Math.random`; or reimplement the grammar expansion in about 80 lines, using the repo as the specification.
- **Days saved:** 3–5 of writing a grammar engine plus authoring tooling. Writers author JSON grammars.
- **Effort:** 1–2 days.
  - Wire it to `chronicles.js` (births, deaths, marriages and, later, war events), `correspondence.js`, `social-memory.js` tavern rumours, and `tactical/encounter.js` battle summaries.
- **Risk:** low. All text is server-authored templates over facts the viewer may see, so the free-text lock and visibility rules are untouched.
- **Relationship to Ink:** complements, not replaces, the audit's inkjs recommendation for branching dialogue (inkjs is MIT and active, pushed 2026-12-06 [verified]).

---

## 2. Prioritised acquisition matrix

Columns:
- **Mode:** A = adopt directly, I = adapt behind an interface, R = design reference only, X = reject.
- **Maint.:** the last push and stars from the GitHub API on 2026-12-20 unless stated.
- **Days saved and effort:** engineer or artist days [estimate].
- **Perf.:** the impact on client bundle, server CPU or mobile.

The rank column follows §1; the other rows are grouped by department.

| # | Department | Candidate | URL | Licence | Maint. | Commercial OK | Mode | Days saved | Effort | Perf. | Recommendation |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 15 Playtesting | Playwright MCP | github.com/microsoft/playwright-mcp | Apache-2.0 | 2026-12-17, 41k | yes | A (tool) | 6–10 | 1–2 | none in game | Now, QA server only |
| 1 | 15 Playtesting | Chrome DevTools MCP | github.com/ChromeDevTools/chrome-devtools-mcp | BSD-3 | 2026-12-18, 64k | yes | A (tool) | incl. | 0.5 | none | Now, for perf traces |
| 2 | 6 Characters | MPFB2 | github.com/makehumancommunity/mpfb2 | code GPL-3 (tool); assets CC0; output ours | 2026-12-20, 0.9k | yes (output) | A (tool) | 10–15 | 3–4 | none (baked) | Now |
| 2 | 6 Animation | Quaternius UAL 1+2 | quaternius.com/packs/universalanimationlibrary.html | CC0 (Std); Pro paid | 2026 release | yes | A | 5–10 | 1–2 | none (baked) | Now (free tier) |
| 3 | 7 Architecture | building_tools | github.com/ranjian0/building_tools | MIT | 2026-09, 1.5k | yes | I (tool) | 10–20 | 3–5 | none (baked) | Now |
| 4 | 16 Art | Qwen-Image / Qwen-Image-Edit | huggingface.co/Qwen/Qwen-Image | Apache-2.0 | 2025-08 | yes | A (pod) | weeks (risk avoided) | 1 | pod GPU only | Now, as default |
| 4 | 16 Art | FLUX.1-schnell | huggingface.co/black-forest-labs/FLUX.1-schnell | Apache-2.0 | 2026-11 | yes | A (pod) | incl. | 0.5 | pod | Now |
| 4 | 16 Art | BiRefNet | github.com/ZhengPeng7/BiRefNet | MIT | 2026-12-15, 4.6k | yes | A (pod) | 2–3 | 0.5 | pod | Now (transparency) |
| 4 | 16 Art | Real-ESRGAN | github.com/xinntao/Real-ESRGAN | BSD-3 | 2024-08, 38k | yes | A (pod) | 1 | 0.5 | pod | Now |
| 4 | 16 Art | LayerDiffuse (+ ComfyUI node) | github.com/lllyasviel/LayerDiffuse | Apache-2.0 code; weights unverified | 2024-06 / 2025-02 | likely | I | 2 | 1 | pod | After a weights-licence check |
| 4 | 16 Art | SDXL base 1.0 | huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 | OpenRAIL++-M | 2023 | yes (use restrictions) | A | — | — | pod | Keep if in use |
| 5 | 10 Multiplayer | Server-Sent Events | html.spec.whatwg.org (SSE) | platform | — | yes | A | 3–5 | 2–3 | removes polling | Now |
| 6 | 12 Notifications | web-push | github.com/web-push-libs/web-push | MPL-2.0 | 2026-12-14, 3.6k | yes (unmodified) | A | 3–5 | 2–3 | server only | Now (dependency sign-off) |
| 7 | 12 Email | Resend HTTPS API | resend.com | proprietary service; free tier | live | yes | I | 2–4 | 1 | none | **Needs approval** (sign-up, DNS) |
| 8 | 13 Heraldry | Armoria | github.com/Azgaar/Armoria | MIT code; CC0 + **CC BY-NC** charges | 2026-12-01 | yes, CC0 charges only | I | 8–15 | 3–4 | server SVG, cached | Now, with allow-list |
| 9 | 8 Vegetation | ez-tree | github.com/dgreenheck/ez-tree | MIT | 2026-07, 1.9k | yes | A (tool) | 4–6 | 1–2 | none (baked) | Now |
| 9 | 8 Vegetation | poisson-disk-sampling | github.com/kchapelier/poisson-disk-sampling | MIT | 2022 (stable) | yes | A / rewrite | 0.5–1 | 0.5 | trivial | Now |
| 10 | 5 Narrative | Tracery | github.com/galaxykate/tracery | Apache-2.0 | 2024-11, 2.2k | yes | I | 3–5 | 1–2 | trivial (server) | Now |
| 11 | 5 Narrative | inkjs (prior audit) | github.com/y-lohse/inkjs | MIT | 2026-12-06 | yes | I | 5–8 | 5–8 | 31 KB gz, server | Pilot (unchanged) |
| 12 | 16 Art (3D) | TripoSR (image → mesh) | github.com/VAST-AI-Research/TripoSR | MIT (code and weights) | 2026-06, 7.7k | yes | I (pod) | 3–6 greybox | 1–2 | pod | Greybox masters only |
| 13 | 16 Art (3D) | TRELLIS / TRELLIS.2 | github.com/microsoft/TRELLIS.2 | MIT, **but** requires nvdiffrast/nvdiffrec (NVIDIA "non-commercial" use limitation) and diffoctreerast (research-only) | 2026-07, 14k | **risky** | R / eval only | — | — | pod | Do not use for shipped assets without legal review |
| 14 | 16 Art (3D) | Hunyuan3D-2 / 2.1 | github.com/Tencent-Hunyuan/Hunyuan3D-2 | Tencent Hunyuan Community Licence; **does not apply in the EU, UK or South Korea** | 2025-10 | **risky** | X | — | — | — | Reject (territory and terms) |
| 15 | 16 Art (3D) | Stable Fast 3D | huggingface.co/stabilityai/stable-fast-3d | Stability Community Licence | 2025-04 | conditional | I | 3–5 | 1–2 | pod | Needs Nicholas to accept the terms |
| 16 | 3 NPC AI | Yuka (goal evaluators, fuzzy logic, FSM) | github.com/Mugen87/yuka | MIT | 2026-12-03, 1.5k | yes | R / I | 2–4 | 2–3 | server, small | Reference for the war-009 decision layer; adopt only `FuzzyModule` if scoring grows |
| 17 | 3 NPC AI | mistreevous (behaviour trees) | github.com/nikkorn/mistreevous | MIT | 2026-12-05, 150 | yes | R | 1–2 | 2 | small | Only if NPC flows become tangled (engines-012 stands) |
| 18 | 1 Tactical | boardgame.io (MCTS bot) | github.com/boardgameio/boardgame.io | MIT | 2026-10, 12.5k | yes | R (adapt MCTS idea) | 2–4 | 2–3 | server CPU per AI turn | Lookahead AI for `tactical/engine.js` orders |
| 19 | 2 Economy | BazaarBot (Doran & Parberry) | github.com/larsiusprime/bazaarBot | MIT | 2020 (stale) | yes | R | 2–3 | — | — | Reference for price beliefs and double auction (economy-010) |
| 20 | 4 Politics | Unciv (diplomacy and AI managers) | github.com/yairm210/Unciv | MPL-2.0 (Kotlin) | 2026-12-19, 11.8k | reading only | R | 1–3 | — | — | Read its diplomacy and AI code as design reference |
| 21 | 4 Politics | Freeciv, Wesnoth, OpenTTD, Endless Sky | github.com/freeciv/freeciv etc. | GPL-2/3 | active | **no code** | R | — | — | — | Reading only (engines-012 rule) |
| 22 | 7 Architecture | WaveFunctionCollapse | github.com/mxgmn/WaveFunctionCollapse | MIT | 2026-10, 25.6k | yes | I | 3–5 | 2–3 | server, ms | Interior furniture and field patterns in `settlement-interiors.js` |
| 22 | 7 Architecture | wavefunctioncollapse (JS port) | github.com/kchapelier/wavefunctioncollapse | MIT | 2023 (stale) | yes | I | incl. | — | small | The JS starting point |
| 23 | 7 Architecture | Watabou TownGeneratorOS | github.com/watabou/TownGeneratorOS | **GPL-3.0** | 2021 | no (code) | R | — | — | — | Reference only; our lane-first layout stays |
| 24 | 8 Terrain | Azgaar Fantasy Map Generator | github.com/Azgaar/Fantasy-Map-Generator | MIT | 2026-12-19, 6.3k | yes | R | 2–4 | — | — | Climate, biome and river algorithms for P6 spatial weather; **never** to change canonical geography |
| 25 | 8 Terrain | FastNoise Lite (prior) / simplex-noise | github.com/Auburn/FastNoiseLite ; github.com/jwagner/simplex-noise.js | MIT / MIT | 2026-10 / 2024 | yes | I | 1 | 0.5 | small | Unchanged: only if in-house noise falls short |
| 26 | 9 Pathfinding | ngraph.path | github.com/anvaka/ngraph.path | MIT | 2026-07, 3.1k | yes | R | <1 | — | — | Not needed; fix `travel-network.js` linear-scan heap instead (hours) |
| 27 | 9 Spatial | rbush / kdbush / supercluster | github.com/mourner/rbush ; github.com/mapbox/supercluster | MIT / ISC | active | yes | A (kdbush already installed via MapLibre) | 1–2 | 0.5 | faster spatial queries | Use for atlas hit-testing and tactical range queries if profiling shows a need |
| 28 | 10 Multiplayer | ws | github.com/websockets/ws | MIT | 2026-12-19, 22.9k | yes | A (later) | 2 | 2 | small | Only for bidirectional live play |
| 29 | 10 Multiplayer | Colyseus | github.com/colyseus/colyseus | MIT | 2026-12-12, 7.7k | yes | X | — | high | — | Reject: room-state framework would restructure `server.js` authority |
| 30 | 10 Multiplayer | Yjs | github.com/yjs/yjs | MIT | 2026-12-14, 23k | yes | X | — | — | — | Reject: CRDTs are for peer co-editing; our server is authoritative |
| 31 | 14 Audio | Web Audio API (prior) | developer.mozilla.org Web Audio | platform | — | yes | A | 2–3 | 2–3 | small | Unchanged: spatial ambience and stem crossfades |
| 32 | 14 Audio | ZzFX | github.com/KilledByAPixel/ZzFX | MIT | 2026-12-18, 0.8k | yes | A | 1–2 | 0.5 | ~1 KB | UI and impact SFX without audio files |
| 33 | 14 Audio | Tone.js / Howler | github.com/Tonejs/Tone.js ; github.com/goldfire/howler.js | MIT / MIT | active / 2025-11 | yes | X | — | — | 100+ KB | Unchanged reject (Web Audio suffices) |
| 34 | 5 Memory | Generative Agents memory stream | github.com/joonspk-research/generative_agents | Apache-2.0 | 2024-08, 22k | yes | R | 1–2 | — | — | Recency × importance × relevance scoring for `social-memory.js`, deterministically, without an LLM |
| 35 | 5 Narrative | Yarn Spinner | github.com/YarnSpinnerTool/YarnSpinner | MIT (C#) | 2026-12-15 | yes | X | — | — | — | No official JS runtime [verified via search]; community ports are thin or unlicensed (yarn-bound: no licence) |
| 36 | 6 Characters | LPC spritesheet generator | github.com/liberatedpixelcup/Universal-LPC-Spritesheet-Character-Generator | **GPL-3.0** code; art CC-BY-SA / GPL / OGA-BY mix | 2026-12-16 | **no** | X | — | — | — | Reject (share-alike obligations on art) |
| 37 | 15 Playtesting | Puppeteer | github.com/puppeteer/puppeteer | Apache-2.0 | 2026-12-20, 96k | yes | X | — | — | — | Redundant with our dependency-free CDP script plus Playwright MCP |
| 38 | 15 Playtesting | Stagehand / browser-use | github.com/browserbase/stagehand ; github.com/browser-use/browser-use | MIT / MIT | active | yes | X | — | — | — | Reject: needs a paid LLM API key, and Rowan is already the agent |
| 39 | 16 Art | ComfyUI-RMBG, ComfyUI-seamless-tiling, comfy-cli | github.com/1038lab/ComfyUI-RMBG etc. | GPL-3.0 | active | tool use OK | A (pod tool) | 1 | — | pod | Fine on the pod; in ComfyUI-RMBG choose BiRefNet, not RMBG-2.0 |
| 40 | 16 Art | FLUX.1-dev, FLUX.1-Kontext-dev, FLUX.2-dev | huggingface.co/black-forest-labs | **non-commercial** | 2026-11 | **no** | X | — | — | — | Reject for shipped art |
| 41 | 16 Art | briaai RMBG-2.0 | huggingface.co/briaai/RMBG-2.0 | Bria licence (non-commercial) | 2026-11 | **no** | X | — | — | — | Reject; use BiRefNet |
| 42 | 3 / 4 State | XState, Graphology (prior) | github.com/statelyai/xstate ; github.com/graphology/graphology | MIT | active | yes | X / optional | — | — | — | engines-012 verdicts stand |
| 43 | 9 Navmesh | navmesh, recast-navigation-js (prior) | github.com/mikewesthad/navmesh | MIT | 2026-12-08 | yes | X | — | — | — | Unchanged: no free-form movement yet |
| 44 | 6 Animation | behavior3js | github.com/behavior3/behavior3js | MIT | 2021 (stale) | yes | X | — | — | — | Stale; mistreevous is the maintained option |

---

## 3. Department notes: inventory and genuine gaps

The inventory comes from `ls *.js`, greps and the department docs. Module line counts are not meaningful because several files are minified one-liners.

1. **Tactical combat, formations and sieges.**
   - *Have:* `tactical/engine.js` is a pure, deterministic grid engine (facing, brace, charge, line of sight, morale, four formations, fog, flight and pursuit), with `tactical/encounter.js` on the world side. Also `formations.js`, `army.js`, `military-command.js`, `layers.js` `startSiege`/`siegeTick`, and `tactical-ui.js`.
   - *Gap:* the AI orders are rule-based. There is no lookahead, and sieges have no tactical layer.
   - *External:* no mature, permissively licensed browser tactical-battle engine exists that beats ours. Wesnoth and OpenXcom-style games are GPL, so reading only.
   - *Best acceleration:* adapt an MCTS or expectimax lookahead over `tacticalView` (boardgame.io's MCTSBot is MIT and a compact reference). Siege assaults can reuse the tactical grid with wall and gate terrain types, which is in-house work. Days saved are modest (2–4).
2. **Economy.**
   - *Have:* `economy.js` `marketPrice` (a stock-versus-target curve clamped to 2–50), `production-chain.js`, `enterprise.js`, `logistics.js`, `fiscal.js`, and the flow-attribution tooling in `docs/economy-health.md`.
   - *Gap:* agent price beliefs, and price discovery below the floor.
   - *External:* only references. BazaarBot (MIT, stale) and the Doran & Parberry "Emergent Economies" paper are the standard references for per-agent price beliefs with double-auction clearing. Economies of scale can be expressed as a decreasing marginal labour cost in `property-production.js`; no library helps.
3. **NPC intelligence.**
   - *Have:* `intentions.js`, `ambition.js` (aims over two years), `autonomy.js`, `rowan.js`, `layers.js` `agendaTick`.
   - *Gap:* military and commercial decision layers (war-009 and economy-010 plans in engines-012).
   - *External:* Yuka (MIT, active) has Buckland-style goal evaluators and fuzzy logic that map directly onto "score threat and opportunity, pick a goal". Use it as a reference, or adopt `FuzzyModule` only. GOAP and HTN JavaScript libraries are small and unmaintained, so none was found worth adopting [search-level check only]. Rowan's autonomy is untouched.
4. **Politics, diplomacy, succession and governance.**
   - *Have:* `politics.js`, `diplomacy.js`, `alliances.js`, `succession.js`, `governance.js`, `fealty.js`, `great-houses.js`, `rebellion.js`, `intrigue.js`.
   - *Gap:* no faction-level interest model.
   - *External:* reading references only. Unciv is MPL-2.0 and Kotlin, so its diplomacy and AI managers are readable as design and could even be ported file-by-file under MPL; that is not recommended. Freeciv is GPL. No adoptable library exists.
5. **Dialogue, narrative and memory.**
   - *Have:* `character-voice.js`, `correspondence.js`, `chronicles.js`, `social-memory.js`, `library.js`; the free-text lock.
   - *Gap:* procedural prose variety, and memory salience.
   - *Adopt:* Tracery (§1.10). Pilot inkjs (audit).
   - *Reference:* the generative-agents memory scoring, implemented deterministically and without an LLM.
   - *Reject:* Yarn Spinner (no official JS runtime).
6. **Characters, equipment and animation.**
   - *Have:* the `paperdoll.js` contract, `appearance.js`, `wardrobe-ui.js`, `gear-view.js`, `docs/character-rendering.md`.
   - *Gap:* real art masters and animation.
   - *Adopt:* MPFB2 and Quaternius UAL (§1.2).
   - *Reject:* LPC (share-alike). Spine, DragonBones and Mixamo verdicts stand (audit).
7. **Architecture, settlements and interiors.**
   - *Have:* `iso-layout.js` (lane-first), `settlement-art.js`, `regional-architecture.js`, `regional-styles.js`, `settlement-interiors.js`, the Westmark baked kit.
   - *Gap:* building masters at scale, and interior furnishing variety.
   - *Adopt:* building_tools (§1.3).
   - *Adapt:* WFC for furnishing interiors and field strips.
   - *Reference:* Watabou (GPL).
8. **Terrain, weather and vegetation.**
   - *Have:* `atlas-terrain.js`, `weather.js`, `ecology.js`, `atlas-season.js`.
   - *Gap:* the engines-012 P1 dual weather source (a correctness fix, not a library problem), spatial fronts, and vegetation art.
   - *Adopt:* ez-tree and Poisson placement (§1.9).
   - *Reference:* Azgaar's climate model for P6, never to change canonical geography.
9. **Exploration and pathfinding.**
   - *Have:* `travel-network.js` Dijkstra (it uses a **linear-scan "heap"**, O(n²): a cheap in-house fix), `atlas-network.js` (a real binary heap), `settlement-map.js` BFS.
   - *Result:* no library needed. Navmesh is still deferred.
10. **Multiplayer.**
    - *Have:* HTTP plus polling, and a rate limiter.
    - *Gap:* push updates, presence and reconnection.
    - *Adopt:* SSE (§1.5).
    - *Reject:* Colyseus and Yjs.
11. **Offline protection, delegated administration and protected exile.**
    - *Have:* army delegation (`army-movement.js` `delegatedTo`, `commanderAway`), stewards and regents (`ancestry.js`, `advancement.js`).
    - *External:* there is no library; these are design patterns. These well-known designs are cited from general knowledge [unverified live]:
      - "vacation mode" (OGame-style: no production, no attack while away);
      - "beginner protection" (Travian-style: time-limited immunity);
      - "offline raid protection" (ARK and Rust community servers: reduced damage while the owner is offline);
      - "regency" (Crusader Kings-style: an appointed regent rules with limited powers).
    - *Recommendation:* one in-house `stewardship` state per account, built on the existing delegation fields:
      - capped losses per day while absent;
      - a steward NPC who follows standing orders;
      - "protected exile" as a voluntary, time-limited withdrawal with a cooldown, so it cannot be abused to dodge a war already declared;
      - every protective event notified through Web Push (§1.6).
    - *Effort:* 4–6 days, in-house.
12. **Push and email.** See §1.6 and §1.7. Railway's SMTP block is the decisive constraint.
13. **Heraldry.** Armoria (§1.8).
14. **Audio.**
    - *Have:* `soundtrack.js`, which selects tracks by mood (birth, war, death, anthem and so on), and one `AudioContext` use in `mobile.html`.
    - *Gap:* layered adaptive music and spatial ambience.
    - *Recommendation:* Web Audio `GainNode` crossfades between stems keyed by the mood the server already computes, plus `PannerNode` for forge, tavern and rain sources in `iso-town.js`. ZzFX for UI SFX. No library is needed (the audit verdict stands).
15. **Autonomous playtesting.** §1.1.
16. **Art automation.** §1.2–§1.4, §1.9, plus image-to-3D: TripoSR for greybox only; TRELLIS and Hunyuan3D flagged.

---

## 4. Unexploited capabilities already in our dependencies

Checked by grepping `atlas-*.js`, `game-engine.js`, `settlement-client.js`, `iso-town.js` and `tactical-ui.js` on 2026-12-20 [verified].
- **MapLibre:** we use only the `line`, `fill`, `symbol`, `circle`, `raster`, `image`, `background` and `geojson` types.
- **Phaser:** we use `add.graphics`, `image`, `text`, `particles`, `sprite` and `container`, plus camera `pan` and `fade`.

The audit already listed Phaser lights, Filters, SpriteGPULayer, Tilemaps/Tiled, KTX and render textures, and MapLibre `raster-dem`, hillshade and color-relief. They remain unused and remain recommended. Additional items:

| Dependency | Capability | Not used today | Use for | Effort |
|---|---|---|---|---|
| MapLibre 5.24 | `setFeatureState` with `feature-state` expressions | yes | Hover and selection highlights of settlements and realms without `setData` churn; this fixes part of the phone bottleneck the audit measured | 0.5–1 d |
| MapLibre | GeoJSON `cluster: true` (supercluster built in) | yes | 2,832 settlements: clusters at continent zoom instead of hand-tuned zoom bands | 0.5 d |
| MapLibre | `heatmap` layer | yes | Unrest, plague, famine and population overlays from existing region data | 1 d |
| MapLibre | `line-gradient` (needs `lineMetrics`), `line-dasharray`, `line-pattern` | yes | Planned march routes fading by day, and an animated dashed "marching" line | 0.5–1 d |
| MapLibre | `fill-pattern` and sprite sheets | yes | Hatched forests and marsh in an illustrated style, with no new raster | 1 d |
| MapLibre | `setSky` / fog, `setProjection` (globe) | yes | Atmospheric continent view; globe only if the world is meant to be spherical (a canon question) | 0.5 d |
| MapLibre | `addProtocol` | yes | Serve the audit's DEM pyramid or PMTiles through a custom protocol with no extra server route | 0.5 d |
| MapLibre | symbol collision options (`symbol-sort-key`, `text-variable-anchor`) | yes | Seat labels by rank, with fewer overlapping names | 0.5 d |
| kdbush (installed via MapLibre) | static 2D point index | yes | Nearest-settlement and in-range queries in Node (atlas hit-testing, tactical range) | 0.5 d |
| Phaser 4.3 | `Rope`, `NineSlice`, `BitmapText`, `Layer`, `Blitter` | yes | Waving banners carrying Armoria arms; scalable parchment UI frames; cheap crowds of labels | 1–2 d |
| Phaser | Curves/Path and tween chains | yes | Smooth NPC walk paths along lanes instead of tile hops | 1 d |
| Phaser | camera `shake`, `flash`, `zoomTo` | yes | Siege impacts, lightning and battle feedback | 0.5 d |
| Phaser | Sound manager (Web Audio backed, per-sound pan) | not for SFX | Positional ambience tied to scene objects | 1 d |
| Browser | `EventSource`, Push API, Notification API, `navigator.setAppBadge` | yes | §1.5 and §1.6 | — |
| Node 22 | `node:sqlite` (already used) for indexed history | partially | Extend `historical_events` with war and trade types (engines-012). Whether FTS5 is compiled in is [unverified] | 1 d |

---

## 5. Immediate opportunities (this week, free)

1. **Licence gate in Merlin approval.** Add `model` and `modelLicence` to provenance; deny FLUX dev-family and RMBG-2.0; default to Qwen-Image or FLUX.1-schnell plus BiRefNet. (§1.4) 1–2 days.
2. **Rowan's browser runbook** with Playwright MCP against an isolated QA server. (§1.1) 1–2 days.
3. **SSE `/events`** for notices, clock and atlas deltas, with polling kept as the fallback. (§1.5) 2–3 days.
4. **Email design for P0:** write `mailer.js` against an HTTPS API with a console transport, so the password-reset code is ready before the provider is approved. Do **not** build on SMTP. (§1.7) 1 day.
5. **Web Push** (after dependency sign-off): `sw.js` handlers, subscription storage, VAPID keys in a Railway environment variable. (§1.6) 2–3 days.
6. **MapLibre quick wins:** feature-state highlights, clustering, march-route gradients. (§4) 1–2 days.
7. **Tracery wrapper** on `variation.js` for chronicles and rumours. (§1.10) 1–2 days.
8. **`travel-network.js` heap fix:** hours, no dependency.

## 6. Longer-term investments

1. **Character pipeline** (MPFB2 + UAL → bake → paperdoll, portraits, wardrobe). 2–3 weeks including art direction; this is the audit's Phase 3, now with masters available.
2. **Building masters** (building_tools presets per kingdom → bake). 2 weeks across the kingdoms.
3. **Heraldry service** (Armoria, CC0 allow-list), driving banners (Phaser `Rope`), atlas symbols and letters. 1 week.
4. **Stewardship and protected exile** (in-house, with push notifications). 1 week; needs design sign-off from Nicholas and Rowan.
5. **Tactical lookahead AI** (MCTS over `tacticalView`), and siege assaults on the tactical grid. 1–2 weeks.
6. **Agent price beliefs** (BazaarBot-style) after economy-010's attribution results. 1–2 weeks.
7. **Adaptive stem soundtrack and spatial ambience** (Web Audio). 1 week, plus stems from the composer.
8. **Image-to-3D greybox** (TripoSR on the pod) → Blender clean-up → bake. Revisit TRELLIS.2 only if Nicholas obtains a legal view on its NVIDIA and Inria dependencies.

## 7. Rejected candidates

| Candidate | Reason |
|---|---|
| Colyseus | It would restructure server authority and state sync around rooms; SSE plus the existing HTTP actions cover our needs |
| Yjs | CRDT co-editing solves a problem we do not have; the server is authoritative |
| LPC spritesheet generator and art | GPL-3.0 code; CC-BY-SA and GPL art imposes share-alike obligations |
| Watabou TownGeneratorOS, Freeciv, Wesnoth, OpenTTD (GPL), Endless Sky | GPL: reading only, no code |
| Hunyuan3D-2 / 2.1 | Community licence excludes the EU, UK and South Korea, and has extra terms; jurisdictional risk |
| TRELLIS / TRELLIS.2 (for shipped assets) | MIT itself, but depends on NVIDIA nvdiffrast/nvdiffrec ("non-commercial … research or evaluation only") and diffoctreerast (research-only) |
| FLUX.1-dev, FLUX.1-Kontext-dev, FLUX.2-dev | Non-commercial model licences |
| briaai RMBG-2.0 | Non-commercial without a Bria agreement |
| Yarn Spinner (JS) | No official JS runtime; community ports are thin, and yarn-bound has no licence |
| Stagehand, browser-use | Require a paid LLM API (cost); Rowan is already the agent |
| Puppeteer | Redundant with our CDP script and Playwright MCP |
| Tone.js, Howler | Unchanged from the audit: Web Audio suffices |
| behavior3js | Stale since 2021 |
| Nodemailer over SMTP on Railway Hobby | Ports are blocked; it would only work after a paid plan upgrade |
| Any engine migration | No new measured evidence; the audit and engines-012 stand |

## 8. Method and verification notes

- **When:** 2026-12-20, in a single session, read-only.
- **Where the facts came from:**
  - **Licences, last push, stars, archived flag:** the GitHub REST API (`api.github.com/repos/<owner>/<repo>`). Where the API said `NOASSERTION`, I read the LICENSE text from `raw.githubusercontent.com`:
    - web-push: MPL-2.0;
    - nodemailer: MIT-style with no attribution condition (MIT-0);
    - Yjs: MIT;
    - Azgaar FMG: MIT;
    - mxgmn WFC: MIT;
    - MPFB2: GPL-3 code, CC0 assets, outputs belong to the user;
    - Hunyuan3D-2: community licence with territorial exclusions;
    - ComfyUI: GPL-3.0;
    - nvdiffrast: non-commercial use limitation in §3.3;
    - diffoctreerast: research-only.
  - **Armoria:** README licence section.
  - **TRELLIS and TRELLIS.2 dependencies:** the repo READMEs' licence sections.
  - **Model licences:** the Hugging Face model API (`cardData.license`).
  - **Railway SMTP policy, Resend free tier, iOS Web Push requirements, Quaternius UAL licence and the absence of an official Yarn Spinner JS runtime:** web search, which summarised the official Railway docs and staff answers, Resend's pricing and quota pages, the WebKit blog and the Quaternius pack pages. I did not open each page individually.
  - **Inventory:** greps of this worktree; nothing was executed.
- **Not verified:**
  - which checkpoints and nodes Merlin's pod uses today (it is not in the repository);
  - the LayerDiffuse weight licence;
  - Stability Community Licence details (revenue cap, registration);
  - free-tier terms for Postmark, Mailgun and SendGrid;
  - Railway's SSE and idle-timeout behaviour;
  - whether `node:sqlite` includes FTS5;
  - the offline-protection designs (cited from general knowledge);
  - GOAP and HTN library landscape (search-level only);
  - whether `/manifest.webmanifest` sets `display: standalone`;
  - Quaternius UAL2's exact free-tier contents.
- **Estimates:** all days-saved and effort figures are judgement, not measurement. No benchmarks were run, to keep CPU and memory free for the other agents.
- **Needs Nicholas's approval:**
  - the email provider sign-up and DNS (§1.7);
  - adding `web-push` as a runtime dependency;
  - accepting the Stability Community Licence, if SF3D or SD3.5 is wanted;
  - any Quaternius Pro or Source purchase;
  - exposing any MCP endpoint remotely for Rowan;
  - a legal view before any TRELLIS use;
  - review of any already-approved art made with non-commercial checkpoints.
