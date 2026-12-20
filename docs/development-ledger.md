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

## Ready queue (mailbox order)

1. **#10 Castle Delmont map-to-ground 3D pilot** (2–3 h). The furnished great hall is its primary interior: modular stone, doors and windows, table, hearth, canonical banners, collision and entrance anchors. Starts after #4 and #7 are merged. It goes in a separate worktree and branch, is revertible, and does not touch the canonical map. TripoSR is expected to be blocked on the 8 GB Mac, so the fallback is a procedural Blender baseline.
2. **#11 Cinematic playable siege and battle feedback slice** (P2, 90–120 min). Starts after #7, #5 and #4 merge and #10 runs. It covers tactical presentation, adapters and tests only, with no rule changes.
3. **#12 Mid-journey road encounters** (proposed, 2–3 h). Covers pause and resume, choices mapped to existing rules, and patrol and messenger kinds. It needs Nicholas's decisions on frequency, "help" and patrol demands.
4. Next Merlin art batches from `coordination/art-direction-catalogue.json`, in batch order, as #9's capacity frees.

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
