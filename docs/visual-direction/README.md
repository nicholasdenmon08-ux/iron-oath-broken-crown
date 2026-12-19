# Iron Oath — future-state visual direction

**Deferred reference library.** Read after the active Phase II assignment; do not interrupt it. These are design targets, not current screenshots or claims of completed functionality. Third-party galleries are for internal study only; never ship their art, UI assets or audio. Links below include publisher galleries and third-party design references; individual image selection and local capture remain pending.

## Shared visual grammar

Charcoal, parchment, antique gold, restrained steel-blue accents; readable serif headings and legible body text. Characters and world occupy the primary viewport; contextual actions replace generic button walls. Keep five navigation destinations. Desktop and mobile share state and actions. Use actual server data, meaningful empty states, and plain medieval language. No invented NPC activity. Preserve saves, permissions, canonical geography and privacy. No paid assets without Nicholas approval.

## Atlas

**Benchmark:** Crusader Kings III / Thrones of Britannia. [Publisher screenshot gallery](https://store.steampowered.com/app/1158310/) · [Publisher screenshot gallery](https://store.steampowered.com/app/712100/)

**Adapt:** Layered shaded relief, organic forests, readable heraldry, recognizable settlement types; remove legacy baked roads.

**Acceptance:** Continental, kingdom and local views show coherent terrain and only the intended transport layers.

## Roads and countryside

**Benchmark:** Manor Lords. [Publisher screenshot gallery](https://store.steampowered.com/app/1363080/)

**Adapt:** Worn dirt roads, irregular fields, riverbanks, bridges and terrain-following routes.

**Acceptance:** Visible road surface and water banks; displayed route matches server journey.

## Character profile

**Benchmark:** Crusader Kings III. [Publisher screenshot gallery](https://store.steampowered.com/app/1158310/)

**Adapt:** Large recognizable character, heraldry, traits, family portraits and contextual actions.

**Acceptance:** Identity remains recognizable across age, clothing and views; no repeated resource cards.

## Equipment

**Benchmark:** Mount & Blade II: Bannerlord. [Publisher screenshot gallery](https://store.steampowered.com/app/261550/)

**Adapt:** Full-body preview, illustrated slots, inventory comparison, visible equipment.

**Acceptance:** Equip owned helmet, weapon, armor and shield; appearance updates in settlement and persists after login.

## Training

**Benchmark:** Skyrim Special Edition. [Publisher screenshot gallery](https://store.steampowered.com/app/489830/)

**Adapt:** Graphical skill progression and meaningful unlocks, not six purchase buttons.

**Acceptance:** Show current skill, cost, instructor, time and actual benefit before training.

## Professions

**Benchmark:** Bannerlord. [Publisher screenshot gallery](https://store.steampowered.com/app/261550/)

**Adapt:** Illustrated careers, rank progression, apprenticeships, wages and opportunities.

**Acceptance:** Each career explains eligibility, current rank, next milestone and actual available work.

## Court and patronage

**Benchmark:** Crusader Kings III: Royal Court. [Publisher screenshot gallery](https://store.steampowered.com/app/1303182/)

**Adapt:** People and places first; portraits, household allegiance, obligations, offers.

**Acceptance:** Select a patron and see actual eligible service actions; separate faith and institutional actions.

## Settlements and interiors

**Benchmark:** Manor Lords. [Publisher screenshot gallery](https://store.steampowered.com/app/1363080/)

**Adapt:** Organic architecture, inhabitants, market streets, distinct interiors.

**Acceptance:** Enter tavern, workshop or court and interact with actual occupants; no fake named activity.

## Military

**Benchmark:** Thrones of Britannia. [Publisher screenshot gallery](https://store.steampowered.com/app/712100/)

**Adapt:** Unit cards, army banners, campaign routes and contextual command.

**Acceptance:** Select army or castle to inspect and issue eligible orders; show supplies, morale and ETA.

## Dynasty

**Benchmark:** Crusader Kings III. [Publisher screenshot gallery](https://store.steampowered.com/app/1158310/)

**Adapt:** Portrait-based family trees, inheritance and relationship context.

**Acceptance:** Show known relatives, heirs and succession rules without exposing concealed identities.

## Dialogue

**Benchmark:** Baldur's Gate 3. [Publisher screenshot gallery](https://store.steampowered.com/app/1086940/)

**Adapt:** Speaker-focused scenes, readable choices, expressive portraits.

**Acceptance:** Choices reflect actual eligibility and persist consequences; preserve consent and minor safety.

## Commerce and guilds

**Benchmark:** Anno 1800. [Publisher screenshot gallery](https://store.steampowered.com/app/916440/)

**Adapt:** Illustrated production chains, stock, routes, contracts and economic feedback.

**Acceptance:** Inspect actual goods, prices, wages, guild membership and obligations; show empty states with useful next actions.

## Soundtrack

Audit existing tracks and household assignments. Use stable household IDs, regional and situational tags, shuffle without immediate repeats, crossfades, persistent playback across navigation, mute/volume/skip. Respect browser autoplay restrictions. Verify McCray, Delmont, Halvar and Rowan receive appropriate approved tracks; do not invent missing assets or spend credits.

## The Hall of Arms — owner-directed heraldry workshop

**Deferred refinement, not a basic dropdown generator.** Visual benchmarks: [CK3 Better Coat of Arms Designer](https://steamcommunity.com/workshop/filedetails/?id=2766055258), [Bannerlord banner editor](https://bannerlord.party/banner/), [Heraldry Studio reference](https://www.nexusmods.com/mountandblade2bannerlord/mods/12485). These are external reference links, not locally captured images; verify their availability and select screenshots before implementation.

**Visual target:** A premium royal herald's workshop, with a large live shield/banner canvas, illustrated searchable emblem library, layered composition, drag/resize/rotate/mirror/duplicate, alignment guides, undo/redo, shield divisions and patterns. True color wheels with hue, saturation and brightness, accessible numeric alternatives and touch controls. Preview embroidered cloth, painted shields, surcoats, mounted knights and castle standards. Original modular artwork coordinated with Merlin; eventual target 500 elements is a proposed art goal, not a launch requirement.

**Identity:** Players freely select primary/secondary interface colors during creation, preview them, then explicitly seal them permanently. Server enforces the lock; accessibility contrast and text size remain adjustable. Existing characters without chosen colors receive a one-time selection without losing their identity. Keep personal colors, personal mark, hereditary arms and political allegiance as separate persistent fields.

**Earned arms:** Commoners may create a personal mark; professional achievement unlocks insignia; knighthood or recognized deeds unlock formal arms; landed nobility unlocks hereditary household standards; vassalage and sovereignty unlock appropriate political displays. Actual achievements unlock distinctions, never real-money purchases. Preserve inherited arms and chronicle changes; cadet-house variations require legitimate founding. Rank and eligibility are server-authoritative.

**Fealty:** When swearing fealty, display the liege's standard above the player's own, or a combined standard with the liege's arms above and a larger personal emblem beneath. Retain personal colors and arms. Change only allegiance display when fealty changes; record oath, rebellion or independence in the chronicle. Apply consistent standards to armies, estates, clothing and relevant profiles. Use immutable dynasty IDs, not mutable surnames.

**Acceptance:** Demonstrate desktop and mobile graphical editing, explicit permanent confirmation, server rejection of unauthorized color edits and locked symbols, save/relogin persistence, earned unlocks, inherited arms, and fealty changes without erasing personal identity. Show visual previews in actual world contexts. No generic form as final interface. Preserve privacy, canon and existing saves. Nicholas approves artistic quality separately.

## Review gate

For every system capture desktop and 390×844 mobile screenshots, compare against selected benchmark, demonstrate real actions and persistence, record performance and known limitations. Nicholas approves artistic quality separately from engineering tests. Keep reference media out of production bundles. Do not merge this branch wholesale over active work; read or copy only docs/visual-direction.
