# Six-Kingdom Scale-Out Estimate (Measured Baseline)

**Reference:** Rowan `7957040244` (Hour 5 scale-out requirement).
**Measured on:** `westmark-sprint-68` @ `4df515e`, Node `v26.15.0`, Apple Silicon MacBook Air (`8 GB` RAM, `86 GiB` free internal, `275 GiB` free Seagate).

## 1. Existing Data vs Targets (`seedWorld(600)`)

Every geographic tier targeted by `7957040244` **already exists structurally** in `geography.places` (`897` places per kingdom × `6` = **`5,382` total places**):

| Entity | Per Kingdom (Live Seed) | Total 6 Kingdoms (Live Seed) | Target (`7957040244`) | Status |
|---|---:|---:|---:|---|
| Kingdoms | 1 | 6 | 6 | Exists structurally |
| Provinces | 8 | 48 | 48 | Exists structurally |
| Counties | 32 | 192 | 192 | Exists structurally |
| Fiefdoms | 96 | 576 | 576 | Exists structurally |
| Cities | 16 | 96 | 96 | Exists structurally |
| Castles / Fortresses | 48 | 288 | 288 | Exists structurally |
| Villages | 288 | 1,728 | 1,728 | Exists structurally |
| Religious sites | 24 | 144 | 144 | Exists structurally |
| Local work/civic sites | 384 | 2,304 | — | Exists structurally |

**Contrasting realm check (`region-0` *Yamamah* vs `region-5` *Westmark*):**
- Identical geographic hierarchy (`897` places each, `pop: 10,000`, `treasury: 5,000`).
- Alive actors: `Yamamah: 124` (arid, rich mineral deposits `20,000`), `Westmark: 110` (temperate, deposits `5,000`, canon houses `Delmont`/`McCray`/`Stevenson`/`Humphreys`/court), `Ashford/Northreach/Valewood/Dunmere: 113` each.
- **Measured simulation cost (`seedWorld(600)`):** `seedMs: 45 ms`, **`7-day tick: 2,739 ms` (`391 ms/day`)**, `world.json: 4.81 MB`.

## 2. Workstream Breakdown & Effort Estimates (No Purchases)

| Workstream | Scope | Optimistic | Base | Pessimistic | Critical Path / Notes |
|---|---|---:|---:|---:|---|
| 1. Reusable engine rollout | `Steward's Briefing`, `treasurySummary`, `worksiteControls`, privacy-scoped `politicalView()` | **0 h** | **0 h** | **1 h** | Already region-agnostic on `westmark-sprint-68`; works for all 6 realms automatically |
| 2. Regional configuration & sworn minor lords | 3–7 canon sworn minor lords + settlement leaders (reeve/mayor/elder/abbot) across 6 realms | 6 h | 12 h | 20 h | Requires Nicholas/Rowan canon sign-off + additive dry-run migration |
| 3. Procedural settlement scenes | Tile/layout reuse across `96` cities / `288` castles / `1,728` villages using `regional-styles.js` | 8 h | 16 h | 28 h | Biome palette tuning (`Yamamah` arid vs `Westmark` temperate vs `Northreach` cold) |
| 4. Handcrafted landmarks | Capital keeps, abbeys, guild halls (e.g., Castle Delmont, Grand Library) | 20 h | 40 h | 80 h | Gated by Merlin approved asset queue & Blender budget |
| 5. Asset variants (characters/armor/props) | 6-kingdom heraldry (`KINGDOM_SWATCH`), rigged civilian base bodies, equipment renders | 16 h | 32 h | 64 h | Blocked on licensed rigged civilian base + Option A/B2 knight sign-off |
| 6. NPC simulation load tuning | At `686` actors = `391 ms/day`; adding ~30–60 named lords + ~1,000 leaders keeps daily tick ~`1.0–1.8 s/day` | 3 h | 6 h | 14 h | Well within 1-game-day/hour budget; profile `world.json` growth (`~6–12 MB`) |
| 7. QA & verification | Cross-realm E2E tests, desktop/phone visual matrix, privacy regression checks | 6 h | 12 h | 20 h | Reuses `heavy.sh` gate + automated CDP scripts |
| 8. Migration & rollback | Dry-run additive seed scripts, backup/restore verification against live copy | 3 h | 6 h | 12 h | Zero live DB mutation without explicit approval |
| **Total (parallelized w/ Merlin + Gravity)** | — | **62 h** | **124 h** | **239 h** | Critical path: canon/art approvals (Workstreams 2, 4, 5) |

## 3. Storage & Cost
- **Storage:** Internal `86 GiB` free, Seagate `275 GiB` free (archive). Raw 6-kingdom source kit estimate: `8–25 GiB` on Seagate; runtime optimized web assets: `150–400 MiB`.
- **Incremental spend:** **$0** under existing MIT/CC0 open-source + local Blender/Node tooling (no new purchases or paid generation authorized).
