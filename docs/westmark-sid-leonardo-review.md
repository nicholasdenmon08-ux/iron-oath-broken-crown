# Sid & Leonardo Review — Westmark Sprint (`westmark-sprint-68`)

**Scope:** `westmark-rc-67` (`3164832` privacy fix) → `westmark-sprint-68` (`treasurySummary`, `worksitePreview`, `worksiteControls`, expandable Treasury & Supply Breakdown).
**References read:** `skills/sid/SKILL.md`, `skills/sid/references/realm-economy.md`, `skills/leonardo/SKILL.md`, `skills/leonardo/references/interface-system.md` (`iron-oath-dev-mailbox`).
**Status:** Design/integration review grounded in live repository code and isolated fixtures — **NOT** a claim of completion of Sid's full 48-action library.

## 1. Sid Perspective (Gameplay Interconnectivity & Simulation Integrity)

- **Applied in this sprint:**
  - `Steward's Briefing` → `Treasury & supply breakdown` → `Estates & worksites` → `Market & trade` → `Tax & programs` connects existing read-only `public-finance.js` (`treasuryReserve`, `wagePoolDaily`, `MARKET_FOOD_TARGET`), `demography.js` (`workers`, `recruitable`), `estates.js`, and `property-production.js` (`sawmill`: 3 food→5 wood, `smithy`: 2 wood→3 iron).
  - Real `POST /property {action:'open'|'close'}` command executes server-side validation, moves real gold (`15g` open → treasury, `2g/wk` wage → follower), consumes granary/market inputs, and persists weekly output across reloads (`tests/westmark-sprint-68.test.js`).
  - Autonomous houses (`westmarkCourt`, `humphreys-fief`, `mccrayHouse`) and NPCs operate under the same economic/workforce constraints.
  - Deny-by-default privacy (`politics.js` `politicalView()`) prevents omniscient targeting of concealed heirs, minors, provisional ages, other players, and third-party private oaths.
- **Tradeoff / Deferred (honest gap):**
  - Sid's `Barracks` contract calls for multi-day queued construction with reserved workers, pause/resume, cancel-refund, and seasonal harvest comparison. Today `estates.js` / `property-production.js` uses instant purchase + weekly production ticks. **Tradeoff:** We intentionally shipped the real existing `open`/`close` worksite loop first instead of inventing a parallel queue schema that could diverge from live saves. Full build-queue schema remains a proposed follow-up requiring Rowan/Nicholas approval.
  - **Idempotency / stale-quote tokens:** `POST /property` re-validates on the server and wraps mutations with `structuredClone(w)` rollback, and the UI locks buttons via `aria-busy` (`action-outcome.js`), but explicit client `expectedVersion` / idempotency keys are not yet required on `/property`.

## 2. Leonardo Perspective (UI Clarity, Unknown States & Visual Quality)

- **Applied in this sprint:**
  - **Palette & hierarchy:** Reuses the antique gold / slate / bronze tokens (`#a07a45`, `#e0c78f`, `#cf ae6b` border-left accent) without nesting excess boxes inside existing cards.
  - **Honest unknown states:** Replaced omniscient `"unsworn"` labels with `"allegiance unconfirmed"` / `"allegiance unknown"`, `"your liege"`, `"sworn to your liege"`, and `"location unknown"` when `regionId` is null.
  - **Actionable disabled states:** Disabled `Open worksite (15 gold)` shows exact plain-language blockers (`Opening costs 15g; you have Xg.`, `No unassigned follower available in your service.`) plus a direct button to `Service →` rather than silently failing after tap.
  - **Mobile clearance:** `#ioNotices` lifted above the `64px` bottom navigation bar (`bottom: 74px`), `>=36px–44px` tap targets on interactive summaries & buttons, `overflowX: false` verified at `390×844` and `1440×900`.
- **Tradeoff / Deferred (honest gap):**
  - **Nested disclosure vs flat scan:** `<details class="ioTreasuryBreakdown">` keeps `Overview` uncluttered on phone while keeping deep treasury/supply math 1 tap away on desktop — tradeoff is slightly lower first-glance discoverability of `wagePoolDaily` until expanded.
  - **`Realm / Westmark` stat tile width (`shell-64`):** Slightly tight right padding inside `page-shell.js` on `1440×900`; deferred until Claude's `shell-64` follow-up or explicit cross-file approval.
  - **Character & equipment art:** Delmont's crest still shows a sable crescent on `westmark-sprint-68` until Claude's `crescent-67` (`d676558`) is merged. Option C remains active (`NO_STICK_FIGURES = true`, zero placeholders/standees).

## 3. Reconciled Engineering Priority Next
1. Wait for Claude's independent preflight on frozen **`westmark-rc-67` @ `3164832`**.
2. Keep **`westmark-sprint-68`** isolated for worksite + treasury breakdown + (next) **safe merge evaluation of `crescent-67` @ `d676558`** and **contrasting-kingdom fixture measurement** for the 6-kingdom scale-out estimate (`7957040244`).
