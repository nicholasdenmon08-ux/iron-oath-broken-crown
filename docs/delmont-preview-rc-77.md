# DELMONT-PREVIEW-RC-77 — Nicholas-Only Authenticated Opt-In 3D Journey Preview RC

> **Status:** Release Candidate Design & Gate Implementation (NOT deployed; provisional art requires Nicholas's explicit visual approval before enabling in production).

---

## 1. Scoped Production-Safe Route & Feature Gate Design

Implemented in [preview-3d-gate.js](../preview-3d-gate.js) and wired into the authenticated section of [server.js](../server.js):

| Control | Behavior |
|---|---|
| **Default State** | **OFF everywhere.** Every `/preview/delmont-3d/*` route returns `404` unless `IRON_OATH_PREVIEW_3D=1` **AND** a non-empty allowlist (`PREVIEW_3D_ACTORS` and/or `PREVIEW_3D_ACCOUNTS`) is configured. |
| **Authentication & Allowlist** | Enforced strictly after Bearer session verification. Unauthenticated callers and authenticated non-allowlisted accounts ALWAYS receive **`404`** (never advertising endpoint existence or leaking assets). |
| **Dev Endpoints Untouched** | `/dev/slice/*` ([slice-dev.js](../slice-dev.js)) and `IMMERSIVE_DEV` remain **100% locked to `404`** on Railway and whenever `NODE_ENV=production`. No production guard is weakened. |
| **Atlas Fallback & Automatic Entry (`SETTLEMENT-3D-ENTRY-78`)** | Existing MapLibre/Phaser Atlas (`/`) remains the default primary experience. For Nicholas (`preview3d: true`), choosing **"Walk around town"** at supported Castle Delmont locations (`region-5-p0-c0-f0-fort`, `region-5-p0-c0-f0`) **automatically enters 3D settlement mode** in-place via [settlement-3d-entry.js](../settlement-3d-entry.js) — no separate preview button required. Unsupported settlements automatically keep the existing 2D settlement view with clear notice; loading/WebGL errors recover cleanly to 2D; exiting restores exact Strategic Atlas position or active Road Journey. |
| **Isolated Nonpersistent 3D Mode** | Local 3D walking, horse mounting, gate crossing, tavern walk-in, and companion follow run in **explicitly labeled nonpersistent client sandbox state** (`mode: 'isolated-nonpersistent'`, `provisional: true`). Live state (`GET /state`, `GET /wardrobe`, `GET /settlement`) is read-only unless Nicholas explicitly invokes an existing authoritative route (`/wardrobe`, `/tavern-conversation`, `/venue`, `/recruit`) under full rate limits, gold conservation, and daily caps — **zero teleportation, zero duplicate rewards, zero live DB corruption**. |
| **Response Hardening** | `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `X-Iron-Oath-Preview: authenticated-only; provisional; nonpersistent`. |

---

## 2. Licensed Asset Manifest & Private Delivery (`$0` Additional Spend)

All **21 preview GLBs** are **`CC0-1.0`** (commercial use + live WebGL delivery permitted, zero CC-BY credit obligations, zero proprietary assets, zero binaries committed to git). Total combined payload across all 21 models is **`6.97 MB`** (`47,047` triangles total; active exterior/tavern scene renders `< 35,000` triangles):

| Model ID | Tier | Triangles | Size | SHA-256 (12) |
|---|---|---:|---:|---|
| `slice:g6-walk:g6_male_loadout` | hero | 3,776 | 1,167.2 KB | `c8ddc0b71136` |
| `slice:g6-walk:g6_male_guard_heavy` | hero | 3,702 | 1,202.4 KB | `f4a6d649b664` |
| `slice:quaternius-knight:quaternius_knight` | hero | 5,058 | 657.0 KB | `3cd6f3010bce` |
| `slice:quaternius-horse:quaternius_horse` | mount | 690 | 329.7 KB | `bf0a4232392a` |
| `slice:g6-walk:g6_male_villager_a` | hero | 2,794 | 1,148.0 KB | `eef30f52a35f` |
| `slice:g6-walk:g6_female_villager_a` | hero | 2,800 | 1,025.0 KB | `a3bb78b09e1a` |
| `slice:kenney-castle:{gate,wall,tower-base,tower-top,flag-banner-long,bridge-straight,tree-large}` (7) | building/prop | 1,465 | 192.4 KB | verified in `dev/slice/models.json` |
| `slice:quaternius-village:{inn,stable,house-1,well,barrel,bench-1,crate,cart}` (8) | building/prop | 26,762 | 1,415.8 KB | verified in `dev/slice/models.json` |

### Private Delivery Approach (Railway Volume, `$0` Spend)
1. Copy ONLY these 21 verified CC0-1.0 `.glb` files from `/Users/nicholasdenmon/Movies/Merlin Studios/Inbox/optimized` into a private directory on the existing Railway persistent volume (e.g. `/data/preview-3d-assets/`).
2. Configure Railway environment variables ONLY after Nicholas approves the visual preview and exact commit SHA:
   - `IRON_OATH_PREVIEW_3D=1`
   - `PREVIEW_3D_ACTORS=delmont` *(optionally `PREVIEW_3D_ACCOUNTS=<nicholas-account-id>`)*
   - `PREVIEW_3D_ASSET_DIR=/data/preview-3d-assets`
3. Every binary fetch through `/preview/delmont-3d/model/<id>` enforces session auth, allowlist, path-escape refusal, `CC0-1.0`/`MIT` license check, and exact `sha256` + `verifyModelFile` validation on disk.

---

## 3. Visual Approval Gate (Mandatory Before Production Enablement)

Provisional art MUST be explicitly approved by Nicholas prior to enabling `IRON_OATH_PREVIEW_3D=1` in production:
- [ ] Desktop (1280×800) & Mobile (390×844) WebGL screenshots of `/dev/slice/delmont.html` with `SLICE_ASSET_DIR` mounted:
  1. Approach road + equipped knight walking + tethered horse
  2. Mounted knight riding through Castle Delmont gatehouse archway
  3. Courtyard + Delmont Tavern exterior & interior with named Innkeeper on duty
  4. Recruited companion following knight out of tavern
- [ ] FPS / draw-call / load-time measurement on desktop & mobile viewport (target `>= 30 FPS` mobile, `< 5s` cold asset load on 4G).
- [ ] Visual comparison against existing 2D Atlas / Castle Delmont settlement view.

---

## 4. Rollback Plan (Instant, Zero Schema/World Risk)

1. **Feature-flag kill switch (< 30 seconds, zero redeploy required if env reload restarts cleanly):** Set `IRON_OATH_PREVIEW_3D=0` (or unset `PREVIEW_3D_ACTORS`) in Railway → all `/preview/delmont-3d/*` routes immediately return `404` and `/state` sets `preview3d: false`.
2. **Code rollback:** Redeploy previous known-good commit (`04058b5` or `c5a9f48`). Zero database schema changes, zero world migrations, zero live world resets.

---

## 5. Signed-In Smoke Plan (Post-Approval Staging / Production Verification)

1. **Unauthenticated check:** `GET /preview/delmont-3d/config` and `GET /preview/delmont-3d/models` → **`404`**.
2. **Dev-endpoint lock check:** `GET /dev/slice/delmont.html` and `GET /dev/slice/models` → **`404`**.
3. **Non-allowlisted signed-in player check:** `GET /preview/delmont-3d/config` with non-Nicholas Bearer token → **`404`**; `GET /state` returns `preview3d: false`.
4. **Nicholas (`delmont`) signed-in check:**
   - `GET /state` returns `preview3d: true`.
   - `GET /preview/delmont-3d/config` returns `200`, `mode: "isolated-nonpersistent"`, `provisional: true`, `availableModels: 21`, `refused: []`.
   - Open opt-in 3D preview on desktop & mobile via **"Walk around town"** at Castle Delmont: verify walk (`WASD`/touch D-pad), mount (`M`), gate archway passage (wall collision blocks flanking wall), tavern entry/hours/innkeeper, companion follow, **`Open Map (Tab)` → `Close Map`** preserving exact position/zone/mount state, and **`Leave Town`** returning cleanly to World Atlas for onward journey selection.
   - Verify live world day, actor coordinates, gold, and soldiers remain untouched during nonpersistent 3D walk/ride preview.
