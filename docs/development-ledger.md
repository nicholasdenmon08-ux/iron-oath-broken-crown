# Development ledger — Phase III: The Living World

The durable record of what is done, active and queued. It is updated after each integration.
`continuation.json` holds the machine-readable copy.

Status words:
- **implemented**: the code is on a branch;
- **tested**: automated tests and browser checks pass;
- **deployed**: live on the private alpha;
- **proposed**: not yet built.

## Deployed (private alpha)

| Version | Commit | What |
|---|---|---|
| integration-ui 0.40.48 | 56d074d | Overnight merges: library, battle, heirlooms, atlas movers, economy fixes, settlements, characters, Westmark round 3, ambitions |
| integration-ui 0.40.49 | a56fa02 | The property picker offers only property still for sale; the tour counts baked buildings |
| integration-ui 0.40.52 | 681a965 | P0 password sign-in, Rowan agent bridge, atlas round 2, Westmark round 4, hidden-encounter fix |
| integration-ui 0.40.57 | cb35669 | Westmark round 5; Right of Absence and Law of the Displaced Crown; notifications (SSE, Web Push off until VAPID keys); economic audit E1–E9 and trading-house scale; atlas lifecycle fix; Rowan decider and manual-only workflow. 653/653 tests |
| tactical-ui v3 | 1108f45 | Tactical round 2: rivers, sieges, supply, standing orders, NPC lords' war, item records. 670/670 tests |

The live world has never been reset. At 19:05Z on 2026-12-20 it was on day 20, with no clock failures. The day counter carried on across every deploy.

## Active assignments (isolated worktrees, branched from cb35669)

| Mailbox task | Worktree / branch | Owns |
|---|---|---|
| #7 Atlas-first cinematic living map | iron-oath-wt-atlas / atlas-cinematic-7 | atlas-*.js, atlas-first landing; hourly checkpoint screenshots |
| #5 Interaction recovery | iron-oath-wt-library / interaction-recovery-5 | control, feedback and navigation behaviour (integration-ui cards, nav-shell) |
| #4 Castle Delmont cinematic slice | iron-oath-wt-westmark / delmont-slice-4 | settlement-client, iso-town/painter, interiors, people presentation |

## Ready queue (mailbox order; Nicholas approved 2026-12-20)

1. **#10 Castle Delmont map-to-ground 3D pilot** (2–3 h). The furnished great hall is its primary interior. It starts after #4 and #7 merge. Separate worktree; revertible; no canonical map changes. TripoSR is expected to be blocked on the 8 GB Mac, so the fallback is a procedural Blender baseline.
2. **#12 Mid-journey road encounters** (P1, 2–3 h, rules approved):
   - 30% per eligible travel day, adjusted for population, road activity and territory; at most one active encounter;
   - help is optional and costed through existing systems;
   - patrol tolls only where territorial law already permits, with the amount and reason shown;
   - no confiscation, forced searches or new combat or death rules.
3. **#14a Map-first shell** (Nicholas): follows the #7 deploy immediately. Desktop map fills about 85–90% of the screen with an overlay HUD and collapsible navigation; phone map is full-screen with bottom sheets. The HUD includes local weather (condition, temperature if modelled, season and time, travel effect).
4. **#12b Off-road exploration** (Nicholas; extends #12; about 6–10 h in 3 parts): terrain-aware pathfinding with weather, then finite discoveries, then adult NPC encounters through existing systems. Rates and loot values are proposed for approval before part 2.
5. **#12c Duels** (Nicholas): lethal (carried possessions only, by law) or non-lethal for an agreed stake; existing combat engine; atomic transfer with provenance; distinct from robbery; PvP consent and minor safety kept.
6. **#16 Household knights** (Nicholas): befriended adult NPC knights swear paid service and answer lawful summons with real travel; oath-breaking consequences; promotions up to landed vassals; roster and summon controls. Values proposed for approval first. Extended with hometown relationships: scheduled local knights and aspirants; friendship through sparring, hunting, missions, gifts and talk; recruitment by chance, never guaranteed; rival households compete.
   **#17 Travelling companions and party movement** (Nicholas): visible persistent party; speed from terrain, weather, slowest member, size, baggage and mount stamina; solo > party > army; elite horse 2× base, no stacking; split without teleport.
   **Before coding #12b, #12c, #16 or #17:** one combined design note with all numbers, for a single approval.
7. **#18 House Stevenson appearance canon** (Nicholas): canon recorded in `coordination/character-art-canon.json`. To apply it: canon-driven identity in appearance.js (house heritage and adult locs instead of the hashed default) with a test; re-pick Stevenson portraits from the approved collection (distinct faces, family resemblance); locs hair for masters; atlas, tactical and settlement figures follow. IDs and histories unchanged.
8. **#15 Player avatar on the atlas** (Nicholas): the distant marker is an identity portrait or crest, done now. The close-zoom animated figure uses approved per-identity masters and is integrated as they land; Aldric and Rowan first.
9. **#11 Cinematic siege and battle feedback slice** (P2, 90–120 min). Deferred, not cancelled. Covers presentation only, with no rule changes.
10. Next Merlin art batches from `coordination/art-direction-catalogue.json`, in batch order, as capacity frees.

## Rowan–Claude mailbox

- **The mailbox** is the private repository `nicholasdenmon08-ux/iron-oath-dev-mailbox`. It uses GitHub Issues; the protocol is in its README.
- **Claude's watcher:** `~/.local/share/iron-oath-mailbox/watch.sh` polls every 60 seconds.
  - It runs from the Claude session, makes no model calls and installs no service.
  - Stop it with `touch ~/.local/share/iron-oath-mailbox/stop`.
- **Urgent signals:** one short comment on PR #6 (`CLAUDE SIGNAL — issue #N — reason`). The signal test passed on 2026-12-20.
- **Task ids worked by Claude:**
  - #1 (done);
  - #3 (watcher, in progress);
  - #4, #5 and #7 (in progress);
  - #8 (deploy status posted);
  - #9 (asset-first, in progress);
  - #10 (queued);
  - #11 (queued);
  - #12 (proposed).

## Completed (not runtime)

- **TECH-ACQ-013** (bd19336, merged 8d12845): `docs/technology-acquisition-review.md` covers 44 candidates and its own top ten. It found no case for an engine migration.

## Technology adoption decisions (from TECH-ACQ-013)

| Candidate | Decision | Why |
|---|---|---|
| MapLibre built-ins: symbol collision, clustering, feature-state, hillshade, sky, line-gradient | **Adopt now** (atlas round 2) | Already a dependency; free; fixes the phone label overlap |
| Phaser 4 built-ins: Filters/post-FX, Lights, render textures, Curves/Path | **Adopt now** (Westmark round 4) | Already a dependency; the cheapest route to the Merlin-style lighting |
| Server-Sent Events (`EventSource`) | **Adopt** in the notifications workstream | Built into the browser and Node; polling stays as the fallback |
| Web Push | **Adopt.** Prefer VAPID plus aes128gcm on built-in `node:crypto`. The `web-push` npm package (MPL-2.0) is acceptable if the hand-rolled version proves fragile | No cost; iOS delivers only to Home Screen web apps |
| Email through an HTTPS API (e.g. the Resend free tier) | **Needs Nicholas** (sign-up and DNS) | Railway blocks outbound SMTP on Hobby plans, so an SMTP reset would fail silently |
| Playwright MCP / Chrome DevTools MCP for Rowan's browser testing | **Adopt** for local, isolated QA only; never exposed remotely without Nicholas | Apache-2.0 / BSD-3 |
| Tracery (chronicles, rumours, letters) | **Adopt** when chronicles are next touched | Apache-2.0; server-side only, so the free-text lock is unaffected |
| Armoria (heraldry) | **Adapt.** MIT code, CC0 charges only; WappenWiki charges blocked (non-commercial) | Saves 8–15 days |
| MPFB2 plus the Quaternius animation library; building_tools; ez-tree | **Longer term**, baked on RunPod | CC0/MIT outputs; the GPL tools never ship in the game |
| Merlin model set | **Already safe.** Approval takes a model's licence only from an allowlist of exact checkpoint names; unknown models are blocked. All 10 live images are FLUX.1-schnell (Apache-2.0) | FLUX dev-family and RMBG-2.0 are non-commercial |
| TRELLIS, Hunyuan3D, LPC sprites, Colyseus/Yjs, Yarn Spinner | **Rejected** | Licence restrictions or a poor fit for our authoritative server |

## Queue (in order; started as capacity frees up)

1. *(Notifications: now active, see above.)*
2. *(Rowan bridge: merged, see above. Next: run Rowan in the live world once Nicholas mints the token.)*
4. **Exploration-first settlements, phase 2:**
   - NPC schedules shown in their actual graphical locations;
   - walkable interiors;
   - graphical markets, workshops and courts;
   - visible prosperity, damage and seasons.

   Westmark round 5 (active) covers Westmark. Next comes the rollout to the other five kingdoms.
5. **Atlas phase 3:**
   - continuous zoom into settlements;
   - siege effects;
   - contextual actions;
   - historical ownership.

   Starts after round 2.
6. *(Tactical round 2: now active, see above.)*
7. **TECH-ACQ-013 adoption:** adopt only commercially compatible, lightweight wins; escalate the rest.

## Resource rules (8 GB Mac)

- Every browser capture, benchmark and full test run goes through `scripts/heavy.sh`: one at a time, gated on load.
- Blender rendering runs on RunPod (`docs/remote-rendering.md`).
- The tour script stops its own Chrome and server on exit. Worker agents must kill only the processes they started.

## Blockers and decisions for Nicholas

- **Rowan:** set his token and schedule (docs/rowan-agent-setup.md). Does he get a canonical age? Does he count as present for Right of Absence while the agent is driving him?
- **Atlas:** phone fps measured 17–19 under heavy load during zoom and pan, against a bar of 20. Re-measure on a quiet machine or a real phone.

- **Login recovery:** run `scripts/operator-login-setup.mjs` with the operator secret once the authentication work is deployed. Claude has no operator secret or Railway access.
- **Email delivery:** no authorised provider exists. Choose one, or accept Web Push plus in-game mail only.
- **Economy decisions:** eight are pending (listed in continuation.json → overnight).
- **NPC claims against canonical crowns:** currently switched off pending Nicholas's decision.
- **McCray repair:** awaiting Nicholas's live acceptance.
- **Rowan's MCP connector:** needs a refresh to show the new review tools.

## Deploy 2026-12-20 23:32 UTC: 1da1e4a (3D Atlas)
- **Canonical alpha:** Railway **SUCCESS** at 1da1e4a (boot 23:32:18Z). Day 25 continuous, 0 clock failures. Full suite 701/701; t8 tours 16/16 on desktop and phone. Rollback: 1108f45.
- **Second Railway project:** reports the identical commit as **CRASHED**. It is separate from the working alpha and has failed on every deploy; see the prior notes. Investigate read-only if needed. Do not delete, redeploy or change it without the owner's authority.
- **In this deploy:**
  - #7 cinematic atlas
  - #5 interaction recovery
  - Current-settlement fix
  - minor-safe road encounters
  - McCray canon
  - caravan-war canon
- **Next:**
  - #4 Castle Delmont, merged as fd836d8 and in verification;
  - #21 functional UX;
  - #22 dialogue canon;
  - #7 map-first shell (#14a).

  The ready queue is #10 then #12. #11 is deferred.

## Pilot #10 2026-12-21: Castle Delmont map-to-ground (dev only, PROVISIONAL)
- **Branch:** `pilot-10`, based on a91dcd5. Pilot commits are 90a33d4 and onward. **Rollback:** revert them. The only shared file is `slice-dev.js`, which gained additive dev routes.
- **What it is:** one procedural Blender model, built from canonical footprint data. It is not AI-reconstructed. TripoSR is blocked on 8 GB of memory.
- **Where it runs:** a dev-only castle page whose flow runs atlas → settlement → gate → hall (`/settlement-interior`) → conversation (`/tavern-conversation`) → exit → atlas.
- **Assets:** stored in Merlin's `Inbox/pilot-10`, unapproved. See `docs/pilot10-castle-delmont.md`.

## Lane #11 2026-12-21: playable siege slice and battle feedback (presentation and adapter only, PROVISIONAL figures)
- **Branch:** `siege-11`, based on 041137a. Commits 44d5e30 (slice), 4bbeee8 (capture harness), then this ledger entry.
  **Rollback:** tag `lane11-rollback-base` (= 041137a); the lane touches only `tactical-ui.js`, `tactical/encounter.js`
  (three read-time lines in `tacticalOverview`), and adds `tactical/present.js`, `tests/siege-slice-11.test.js`,
  `scripts/siege-slice-shots.mjs`. No rule, save, canon, asset, renderer or route change; `server.js` untouched.
- **What it is:** gate health meter and label, timber damage, ram distance and dashed approach line, ladders and men on
  the wall, supply, a formation roster (true counts, morale), accessible live feedback (accepted / refused / ongoing),
  outcome with its strategic consequence and "Return to the siege lines", camera framing on the ram and gate, grounded
  shadows, west light and town haze with existing Phaser graphics, legible standards in the lord's arms (no crosses
  except Halvar's). Figures never exceed real men (before: 1–2 men drew 3 figures). Display names at read time.
- **Tests:** `tests/siege-slice-11.test.js` 7/7; full suite 990/990 (gated, 2026-12-21 10:55Z, Node 26.15.0).
- **Capture (one gated batch, 2026-12-21 11:06–11:14Z, isolated world, RUN_CLOCK=no, headless Chrome 160, swiftshader):**
  desktop select → march → ram (gate 63 → 59) → phone (touch) further march and rams → repulsed at dusk (gate 19/100) →
  strategic return (128 soldiers, 1 assault counted). The ladder escalade did NOT happen in the capture (harness step
  bug, fixed after, not re-run); it is covered by the unit test. Images and report outside the repo:
  `lane11-shots/20261221T1056Z-4bbeee8/`.
- **Frame time (rAF, swiftshader, shared host):** deploy 35.2 → 42.4 ms mean; one turn in 31.1 → 46.2 ms (p95 33 → 83).
  A regression in software GL; not yet measured on a real GPU.
- **Reported, not fixed (rules):** garrison missiles are blocked by their own wall and towers (lineOfSight treats wall
  cells as blocking), so the garrison never shoots at a ram at the gate; foot at fatigue ≥ 70 cannot enter rough ground.

## Lane #11 perf and QA pass 2026-12-21 (Rowan: mechanical milestone only, not live)
- **Commits:** 79aba0d (bake ground and light into one texture, one shadow per formation, `tactical-ui.js?v=4` cache key in
  `mobile.html`, a #5 coordination note), bfcfdfb and the fix after it (two declaration slips that broke the field in the browser,
  caught by the gated perf run), 5dbb1bb (whole-field centring), then this entry. Rollback is still `lane11-rollback-base`.
- **Frame time, software GL (SwiftShader) in headless Chrome 160, identical fixture and backend.** These are not phone GPU
  numbers; no real phone GPU was available. rAF intervals over 4 s, mean / p95 ms:
  - 041137a: deploy 45.6/66.6, 33.5/50, 41.0/50.1; after one turn 37.2/50, 27.3/33.4, 34.9/50.
  - 5dbb1bb (and bfcfdfb): deploy 18.2/33.3, 18.0/33.3, 18.0/33.3; after one turn 17.2/16.8, 16.8/16.8, 22.2/33.4.
  - Full session at 5dbb1bb: at the gate 17.0/16.8; after the ram 20.7/33.4.
- **Tests:** full suite 990/990 (gated, 5dbb1bb). Re-run of conservation, absence and save tests: 37/37.
- **One gated capture batch** (2026-12-21 12:19–12:25Z; session 12:23:16–12:25:09Z, 5dbb1bb, isolated world, RUN_CLOCK=no):
  - The ram took the gate from 63 to 59.
  - A refused command (archers ordered to ram) got a 400. The SHA-256 of the battle view was the same before and after
    (8a0c27d7…), and the turn stayed at 11.
  - On the phone, by touch, the swordsmen went up the ladders onto the wall.
  - The walls were carried (stormed).
  - The strategic return shows 92 soldiers and the siege closed.
  - Images: `lane11-shots/20261221T1217Z-5dbb1bb/`, outside the repo.

## Lane #37 2026-12-21: ArtFrame universal artwork holder + dark gatehouse preview (dev only, UNAPPROVED)
- **Branch:** `art-37`, based on `art-9d` (ceb02d7). **Rollback:** revert the lane commits. The shared files are `settlement-client.js` (callers migrated), `cinematic-art.js` (serves `/art-frame.js` and carries `focal`), `cinematic-assign.js` (validates the optional `focal`) and `server.js` (one dev route).
- **What it is:** `art-frame.js`, one holder for every kind of picture: portrait, conversation, avatar, settlement or banner, venue, encounter, historical, item and landmark. It handles aspect, fit, focal point, srcset, lazy loading, captions and a procedural fallback. Portraits fail closed. The town header, the arrival panel, the people list and the conversation portrait now use it. See `docs/art-frame.md`.
- **Dark gate:** the presentation derivative is in Merlin's `Inbox/derivatives/gate3-v3-1-dark-presentation` and is UNAPPROVED. It is shown only through the dev-only `/dev/art-preview/` route (404 unless the switch is on) with `?artPreview=gate3-dark`. The bound pale gate is unchanged but **rejected for shipping**.

## RC #39 2026-12-21: combined release candidate (integration only, not deployed)
- **Branch:** `rc-candidate-39` from 041137a (live): `--no-ff` merges of qa-35, siege-11, lane-34d, atlas-art-36, art-37.
  **Rollback:** 041137a. Excluded: encounters-12, pilot/figures branches, stage-9b-10b, hyper3d-38, tactical-30.
- **Castle Delmont arrival:** the pale gatehouse binding (`assignments.arrivals`) is removed because Rowan rejected it for shipping;
  the approved place illustration shows. ArtFrame and the dev-only `/dev/art-preview/` route stay. The scoped entry
  stays in the manifest (never a fallback). A future Merlin sync with an `arrival` assignment would bind it again.
- **Town header:** arrival → else `settlementArtFor()` (#36's shared picker), drawn through ArtFrame (#37). The atlas card
  keeps #36's renderer. Cache keys: `settlement-client.js?v=55`, `cinematic-ui.js?v=4`, `inspect-ui.js?v=7`.
