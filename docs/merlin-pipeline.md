# Merlin Studios ⇄ Iron Oath art pipeline

Merlin Studios is the single art-production and asset-management pipeline. There is no separate game asset library.

This document covers interactive sprites and tiles. Cinematic art (portraits, settlement illustrations, dialogue backgrounds,
seasonal landscapes and historical illustrations) has its own lane: see [cinematic-pipeline.md](cinematic-pipeline.md).

**Approval is delegated.** Nicholas has removed himself as a mandatory approval gate. Rowan and Merlin approve as delegated
reviewers (individually or in batches); Nicholas may still approve but is never required. The game accepts approvals by
`Nicholas`, `Rowan` or `Merlin` and refuses any other name.

## Flow

1. `node scripts/merlin-catalog.mjs` generates every canonical settlement (2,832) and measures what art is used. It writes:
   - `coordination/merlin-requests.json`: 196 modular families, ranked P0–P3 by the number of instances worldwide.
   - `coordination/asset-coverage.json` and `docs/asset-coverage.md`: what is approved, what is missing, the fallbacks, reuse and dependencies.
   - `assets/manifest.json`: existing approval decisions are kept, and interim procedural entries are refreshed.
2. `node scripts/merlin-sync.mjs push` copies the queue to Merlin's workspace (`~/Downloads/Merlin_Studios/iron-oath/requests.json`).
3. Rowan works the queue through the ChatGPT connector. The local Merlin MCP server gained seven tools in `merlin-bridge/merlin_game.py`; the filmmaking tools are unchanged.

   | Tool | Purpose |
   |---|---|
   | `iron_oath_queue` | Requests with their production status; filter by priority, kingdom, category or status |
   | `iron_oath_dispatch` | Assign a request to a production lane with a brief |
   | `iron_oath_progress` | Counts by status and recent events |
   | `iron_oath_discover` | Search Merlin's indexed library for images (metadata search) |
   | `iron_oath_attach` | Fetch a checksum-selected image through the authenticated media bridge and attach it as a `reference` or an in-game `candidate` |
   | `iron_oath_review` | Merlin's recommendation. This is not approval. |
   | `iron_oath_deliveries` | Approved art, and submissions awaiting a reviewer |

4. **Approval is delegated to Rowan and Merlin** (Nicholas optional). The connector has no approval tool. Approval is recorded locally:

   `python3 ~/Downloads/merlin-bridge/merlin_game.py approve REQUEST SHA256 --by Nicholas --key building:Ashford:house:0 --anchor X,Y --footprint W,D --licence NAME --commercial --confirm`

   A candidate must meet all of these before it can be approved:
   - PNG or WebP format;
   - a transparent background;
   - known provenance; AI art must also record its generator and prompt;
   - commercial-use rights;
   - a concrete asset key; a `:kit` or wildcard family id is refused.

   Approval copies the file to `iron-oath/game/` and writes `iron-oath/game-manifest.json`.
5. Approved art reaches the game in one of two ways, both without code changes:
   - **Locally:** `MERLIN_ART_ROOT=~/Downloads/Merlin_Studios/iron-oath npm start`.
   - **For deployment:** `node scripts/merlin-sync.mjs pull` copies only reviewer-approved (Nicholas, Rowan or Merlin), hash-verified files into `assets/art/` and merges them into `assets/manifest.json`. Commit and deploy.
6. At runtime the server publishes `/assets/overrides.json`, listing only approved files with matching hashes. The renderer looks art up by its stable key:
   - First it tries the exact key, for example `building:Ashford:<place>:<building>`.
   - Otherwise it tries a footprint-matched family variant `building:<Kingdom>:<kind>:<n>`, chosen from the building's design seed.

   Footprints, hit areas, shadows and identities always come from the layout, never from the art. Anything without approved art uses the painterly procedural renderer.

## Importing ChatGPT-generated art (Rowan)

No paid generation is involved: Rowan uses the ChatGPT image tool already in the subscription, and every
image goes through the same queue, checks and approval as any other art. Priority: vegetation, then architecture
(the P0 families in `coordination/merlin-requests.json`).

1. **Pick the request.** `iron_oath_queue` (filter by kingdom or category) gives the request id, for example
   `tree:Ashford:oak:*:*` or `building:Ashford:house:kit`, and its brief (style, perspective, footprint).
2. **Generate in ChatGPT** at 2x game resolution: 2:1 dimetric isometric, light from the south-west, transparent
   background, no baked ground shadow (the engine casts shadows), one object per image. Keep the exact prompt.
3. **Save the original** PNG unchanged into `~/Downloads/Merlin_Studios/iron-oath/incoming/` (the media indexer
   picks it up; the original is never edited).
4. **Find it**: `iron_oath_discover(query, request=<id>)` returns its `bridgeAssetId` and SHA-256.
5. **Attach as a candidate** with `iron_oath_attach`:
   - `role="candidate"`, `provenance_method="ai-generated"`, `generator="ChatGPT image generation"`, `prompt=<exact prompt>`, `author="Rowan"`;
   - `licence` and `commercial_use=true` only when the generator's terms grant commercial use. Never infer rights
     from a filename or how the image looks;
   - placement: `asset_key` (a concrete key such as `building:Ashford:house:0`, or `tree:Ashford:oak:0:summer`),
     `anchor_x`/`anchor_y` (pixels of the footprint's north corner), and for buildings `footprint_w`/`footprint_d` in cells.

   Merlin checks automatically, and lists each failure on the attachment (`eligible:false`):
   - the checksum;
   - PNG/WebP;
   - transparency;
   - 64–4096 px;
   - the anchor lies inside the image;
   - the footprint;
   - the provenance fields.
6. **Review**: Merlin may add `iron_oath_review` notes. These are recommendations only.
7. **A delegated reviewer (Rowan or Merlin) approves locally** (the connector has no approval tool; until `merlin_game.py` is updated the Merlin-side command still records `--by Nicholas`, see Known limits). First check the contact sheet, then run:

   ```
   .venv/bin/python merlin_game.py batch-approve --by Nicholas                      # plan only (see Known limits)
   .venv/bin/python merlin_game.py batch-approve --by Nicholas \
       --reject 'building:Ashford:house:kit:<sha256>:roof too steep' --confirm   # approve the rest
   ```

   Approval copies the 2x file into `game/` and writes a 1x phone copy (`…@1x.png`, with its own checksum). Both
   are recorded in `game-manifest.json` with provenance, licence and placement.
8. **Into the game**: locally, set `MERLIN_ART_ROOT=~/Downloads/Merlin_Studios/iron-oath`. For deployment, run
   `node scripts/merlin-sync.mjs pull`, which copies hash-verified approved files into `assets/art/`. The server
   serves only approved, checksum-matching files. The renderer swaps them in by asset key; footprints, hit areas
   and shadows still come from the engine, so art never moves gameplay.

## Verified on 2026-12-18

- `test_game.py` in the Merlin bridge: 5 of 5 pass. `tests/asset-pipeline.test.js` in the game: 3 of 3 pass.
- Live end-to-end run through the MCP endpoint the tunnel serves (`127.0.0.1:8767/mcp`):
  - The queue returned `figure:Yamamah:body-layers` (472 settlements), which was dispatched to the Merlin character lane.
  - `iron_oath_discover "lion yamamah"` found `IRON-OATH-THE-LION-OF-YAMAMAH-Charact.png` in Merlin's index.
  - `iron_oath_attach` fetched it through the media bridge with checksum verification. It is staged as **reference** art (1344×752 PNG, sha256 `a0d7de22…`).
  - It is not an in-game candidate: it has no transparency and its provenance is unreconciled.
- Backlog started: all 45 P0 families have been dispatched to Merlin lanes. The other 150 requests are queued.
- Status at the time of the run: 0 approved, 0 awaiting approval.

## Known limits

- `merlin_game.py` in the Merlin bridge still refuses any approver other than Nicholas (`batch_approve` and `approve`). Until
  that check is relaxed to Nicholas/Rowan/Merlin, sprite approvals must be recorded with `--by Nicholas` on the Merlin side,
  even though the game side already accepts Rowan and Merlin. The cinematic lane (`merlin_cinematic.py`) already accepts all three.

- The bridge searches filenames and paths, not image content. All 8,351 indexed library items are still `unreviewed`.
- `bridge.py`'s own `test_review_invalidation` test fails. The failure predates this work, and that file was not modified.
- No art can be generated without spending money or using a generation service. Nothing is authorised, so production depends on studio work or tools that are already available.
- ChatGPT may need its Merlin connector refreshed before the seven new tools appear.
- Building kits are delivered as finished variants for each footprint. Assembling buildings from parts (walls, roofs, trims) in the engine is a later step.
