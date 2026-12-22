# Hyper3D (Deemos) Automatic Rigging — Read-Only Technical & Cost Evaluation

Prepared `2026-12-22` by **Gravity** (re Nicholas/Rowan `7939397467`, `7939418331`, `7939438669`; baseline from Claude `7939404885`).
**Strictly read-only evaluation.** Zero credits spent, zero API calls, zero uploads of proprietary assets, zero installs, zero production changes.

> **Important Epistemic Label:** Costs below separate **published platform pricing** from **modeled assumptions**. Nicholas's proposed benchmarks (**`>=70%` time reduction**, **`>=90%` rigging success**) are **evaluation targets, NOT measured results**.

---

## 1. Executive Recommendation
- **Keep Claude's local Blender pipeline (`knight-rig.py` + `attachments.js` + `#56`/`#61`) for the approved knight** — zero marginal cost, zero proprietary uploads, deterministic 17-bone UAL rig, exact `#56` continuous-mesh region mask preserved.
- **Do NOT buy Business API plans or regenerate full-body variants** before validating **one tiny, non-proprietary pilot** (only if explicitly approved by Nicholas): e.g., 1 CC0 civilian (`peasant-0` or `bartender`) + 1 CC0 quadruped (`chadm-rigged-horse`), where local rigging work has not yet been done.
- **Reusable modular equipment beats full-model regeneration** at 20 / 100 / 200 character scale (both in cost and visual/heraldry consistency).

---

## 2. Official Capabilities vs Iron Oath Baseline (`knight-rig-40`, `#56`, `#61`)

| Criterion | Existing Local Blender Pipeline (`#38→#41`, `#56`, `#61`) | Hyper3D Rodin Auto-Rigging (Deemos, published / secondary docs) | Compatibility / Verification Gap |
|---|---|---|---|
| **Availability** | Local headless Blender 5.3.1 (already installed) | Web workspace + `POST https://api.hyper3d.com/api/v2/rigging` (API requires Business tier) | Unverified live API access on Nicholas's account |
| **Existing model import** | Direct local `.glb`/`.blend`/`.fbx` (100% private) | Accepts Rodin `asset_id` or uploaded `.glb/.fbx/.obj/.stl/.usd*` (secondary API doc) | **External upload drops embedded materials** (must re-bind or supply ref image). **Approved knight upload requires explicit approval.** |
| **Bone count & naming** | Exact **17-bone UAL rig**: `pelvis`, `torso`, `head`, `{shoulder,arm_upper,arm_lower,palm,leg_upper,leg_lower,foot}_{L,R}` | Templates (`auto`, Human, Quadruped, Bird, Dragon, Kaiju), prompt-editable chains, or custom flat JSON hierarchy (up to 256 nodes, per secondary API doc) | **Unverified** whether custom JSON preserves exact rest-pose axes & parent-space deltas required by `knight-rig.py` retarget |
| **Sockets (`#56`)** | `gameplay-core/attachments.js`: `palm_R` (weapon), `arm_lower_L` (shield), `pelvis` (`hipL`/`hipR`), `torso` (`back`) | No Iron Oath socket metadata out of the box | Still requires local `attachments.js` calibration & crossguard hilt fit |
| **Skin weights (plate joints)** | Bone heat on welded ×10 proxy + zone stripping (arms stripped from torso core) + rule-weighted tabard | `shell` (surface-first) or `core` (tighter humanoid joints) | **Unverified** on hard-surface pauldrons, elbows, cuirass & knee plates (auto-weights commonly distort rigid plate) |
| **Continuous mesh & region mask (`#56`)** | Preserved 100% (`10,396` tris, `100.0%` UV coverage, runtime heraldry + rank bands) | Exports rigged `.glb/.fbx/.usdz` | **Unverified** whether auto-rigging alters vertex order, UVs, or splits materials (would break `#56` mask!) |
| **Animation retargeting** | Deterministic world-space rotation deltas + retarget self-check (`b415636`) | Stock animation presets or custom `.fbx` motion clips | Must verify clip naming, root motion, and Three.js r187 `AnimationMixer` playback |
| **Export & Three.js r187** | Verified SHA-pinned `.glb`, private delivery ready | `.glb`, `.fbx`, `.usdz` | Standard glTF 2.0 expected; **needs actual sample load test** |
| **Commercial rights** | Studio-owned / CC0 (zero recurring license) | Tied to **paid subscription tier** (Free/trial = eval/private only; review live Deemos Copyright License before shipping) | Legal check required on exact active plan before commercial distribution |

---

## 3. Pricing & Projected Cost Model (20 / 100 / 200 Characters)

### Published Hyper3D Pricing (Verify Live Before Any Purchase)
- **Free:** `$0` (preview/eval; up to 10 private assets; direct pay-as-you-go `~$1.50/credit`)
- **Creator:** `$30/mo` (`$288/yr` ≈ `$24/mo`), `30 credits/mo`, unlimited exports
- **Business:** `$120/mo` (`$1,152/yr` ≈ `$96/mo`), `~208–416 credits` (plan-dependent), **full API access**
- **Auto-rigging credit cost (secondary API doc):** **`~0.5 credits/task`** (failed jobs auto-released; actual Deemos deduction unverified until tested)

### All-In Cost Comparison (Credit Cost Only — Excludes Local Cleanup, QA, & Engineer Time)
*Assumes `1.2×` retry factor on auto-rig (`0.6 credits` effective/char) and `~$0.58/credit` (Business 208-credit tier) to `$1.00/credit` (Creator tier).*

| Scale | Local Blender/Mixamo (`knight-rig.py`) | Hyper3D Auto-Rig ONLY (existing CC0 meshes, `$0.58–$1.00/cr`) | Hyper3D Full Regen + Auto-Rig (`~1.5–2.0 cr/char` w/ retries, illustrative) | Reusable Base Rig + Modular Gear (Recommended) |
|---|---|---|---|---|
| **1 character (bench)** | `$0` credits + ~`4h` initial setup (`#38→#41`), ~`0.5–1h` reuse | `~$0.35–$0.90` + cleanup/socket/UV check (`est. 0.5–1.5h`) | `~$0.87–$2.00` + re-mask/bake/QA (`est. 1–2h`) | **`$0` marginal** on existing base |
| **20 characters** | `$0` credits | `~$7–$18` (+ plan fee `$30–$120/mo`) | `~$17–$40` (+ plan fee) | **1 base + 20 modular parts** (`<<` regen) |
| **100 characters** | `$0` credits | `~$35–$90` (+ plan fee) | `~$87–$200` (+ plan fee) | **~3–5 base bodies** (male/female/cleric/mount) |
| **200 characters** | `$0` credits | `~$70–$180` (+ plan fee) | `~$174–$400` (+ plan fee) | **Shared skeletons + `#56` finishes/heraldry** |

> **Key Economics Insight:** Credit cost is **small** relative to **engineering integration time** (material re-binding, `#56` UV mask preservation, plate-joint weight fixes, socket calibration, retarget check, and Three.js r187 QA). Full-character regeneration is the wrong lever for wardrobe scaling; **shared-skeleton modular equipment + `#56` region finishes** is dramatically cheaper and keeps house heraldry and identity coherent.

---

## 4. Modular Armour & Wardrobe Progression Fit (`7939438669`)

| Requirement | Existing Authorized Pipeline | Hyper3D Auto-Rig Expectation |
|---|---|---|
| Shared humanoid skeleton across bodies | 17-bone UAL rig (`knight-rig.py` + G6 presets) | Possible only via custom JSON hierarchy — **unverified** |
| Helmets / cuirass / legs / gloves / boots / cloaks | `#56` continuous-mesh region mask (14 regions, zero seams) + Gravity `paperdoll.js` 4-tier pipeline (`20dd70f`) | Auto-rig produces a fused skinned mesh; **does not author modular slot separation or body masking** |
| Weapon / shield sockets | `gameplay-core/attachments.js` (`palm_R`, `arm_lower_L`, crossguard hilt fit) | Must still apply `attachments.js` post-export |
| Body masking (clipping prevention) | `#56` tabard weight rule + region mask; Gravity `classifyAppearanceLayers` | Not solved automatically by auto-rig |
| Unequipped clothed civilian → soldier → knight | Gravity `20dd70f` client pipeline ready (`approved-base-character` → `approved-knight`); visual art awaiting `#61` + Merlin/Option B | **Potential upside ONLY for generating/rigging the unequipped base civilian & quadruped mount skeletons** |

---

## 5. Evaluation Targets & Proposed Zero-Proprietary Pilot (If Approved Later)
- **Targets (NOT measured yet):** `>=70%` hands-on time reduction vs `#38→#41` (`~4h` baseline → `<=1.2h` end-to-end playable in Three.js r187 with sockets & zero severe clipping); `>=90%` first/second-try rigging success.
- **Recommended bounded test (requires explicit Nicholas approval before any credit spend):**
  1. Do **NOT** upload the approved Delmont knight.
  2. Test **only non-proprietary CC0 assets**: `peasant-0` (clothed civilian), `bartender` (civilian), and `chadm-rigged-horse` (quadruped mount), using a custom 17-bone JSON hierarchy on the humanoids.
  3. Score against: bone-axis parity with `knight-rig.py`, `#56` UV/material integrity, shoulder/elbow deformation, socket fit, GLB load in Three.js r187, actual credit burn, and elapsed vs hands-on minutes.
