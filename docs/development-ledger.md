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
| integration-ui 0.40.49 | a56fa02 | The property picker offers only property still for sale (NPC ambitions buy homes); the tour counts baked buildings |

Live world: there have been no resets. Day 17 began at about 15:47Z on 2026-12-20, with no clock failures. The day counter carried on across every deploy.

## Active assignments (isolated worktrees)

| Workstream | Priority | Worktree / branch | Notes |
|---|---|---|---|
| Authentication: password login, operator-assisted recovery, character selection | P0 | iron-oath-wt-auth / auth-login | No email provider exists, so reset is by signed-in change, recovery key or an operator one-time link |
| Westmark round 4: lighting, haze, ground, density, materials, against the Merlin references | P1 | iron-oath-wt-westmark / westmark-round4 | Blender renders on RunPod |
| Atlas round 2: phone labels, sea-lane fleets, mover verification, hillshade, seasons | P1 | iron-oath-wt-atlas / atlas-round2 | |
| TECH-ACQ-013: technology acquisition review | — | iron-oath-wt-research / tech-acq-013 | Research only |
| Right of Absence and Law of the Displaced Crown | P1 | iron-oath-wt-library / phase3-absence | |
| Economic audit, catalogue and economies of scale | P1 | iron-oath-wt-economy / phase3-economy | |

## Queue (in order; started as capacity frees up)

1. **Real-world notifications:** Web Push/VAPID, a delivery queue, preferences, quiet hours and delivery records. Waits for the authentication merge. Email needs an authorised provider: none was found, so Nicholas decides. SMS needs a cost approval.
2. **Rowan as a living inhabitant:** travel, visits, correspondence, finances, commissions and memoirs.
   - Verify Keeper of History and repair it with an idempotent migration if needed.
   - Must follow ordinary rules: no free wealth and no privileged knowledge.
3. **Rowan browser playtest agent:** drives the real graphical interface on isolated test worlds only. It stays separate from the in-world Rowan.
4. **Exploration-first settlements, phase 2:**
   - NPC schedules shown in their actual graphical locations;
   - walkable interiors;
   - graphical markets, workshops and courts;
   - visible prosperity, damage and seasons.

   Starts after Westmark round 4 lands, then rolls out to the other kingdoms.
5. **Atlas phase 3:**
   - continuous zoom into settlements;
   - siege effects;
   - contextual actions;
   - historical ownership.

   Starts after round 2.
6. **Tactical warfare round 2:**
   - recognisable commanders;
   - standing orders;
   - autonomous NPC campaigns;
   - siege warfare;
   - visible troop identity.

   Waits for TECH-ACQ-013 so we don't build infrastructure that a library already provides.
7. **TECH-ACQ-013 adoption:** adopt only commercially compatible, lightweight wins; escalate the rest.

## Resource rules (8 GB Mac)

- Every browser capture, benchmark and full test run goes through `scripts/heavy.sh`: one at a time, gated on load.
- Blender rendering runs on RunPod (`docs/remote-rendering.md`).
- The tour script stops its own Chrome and server on exit. Worker agents must kill only the processes they started.

## Blockers and decisions for Nicholas

- **Login recovery:** run `scripts/operator-login-setup.mjs` with the operator secret once the authentication work is deployed. Claude has no operator secret or Railway access.
- **Email delivery:** no authorised provider exists. Choose one, or accept Web Push plus in-game mail only.
- **Economy decisions:** eight are pending (listed in continuation.json → overnight).
- **NPC claims against canonical crowns:** currently switched off pending Nicholas's decision.
- **McCray repair:** awaiting Nicholas's live acceptance.
- **Rowan's MCP connector:** needs a refresh to show the new review tools.
