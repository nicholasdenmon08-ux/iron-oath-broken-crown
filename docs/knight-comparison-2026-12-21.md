# Existing knight models compared with continuing the custom build (2026-12-21)

**Status: web research only.** Nothing was bought, downloaded, signed up for or approved. Claude never accepts art. Assets go to Rowan and Merlin for approval, and Nicholas gives final artistic acceptance.

**The request.** Nicholas asked, via Rowan (mailbox #14, comment 7899039967), why we aren't using an existing high-quality knight after bake 8 was rejected.

**Target look.** The dark cinematic master: realistic, high-medieval, a great helm or nasal helm, mail, surcoat and heater shield.

**Labels.**
- **QUOTED:** text copied from the public listing page or the licence.
- **LISTING:** a figure the seller states (not measured by us).
- **SNIPPET:** the page was blocked to tools (CGTrader), so the figure comes from a search-engine summary. Treat it as unverified.
- **ESTIMATE:** my judgement.

**Shipped sizes.** The game ships **96 × 128** and **48 × 92** sprites. A standing knight is about 1.9 m with the helm and fills about 110 px or 80 px of height. That is roughly **1.7–2.4 cm per pixel**.

---

## 1. Licence rules per store (QUOTED), for (a) baked Blender sprites and portraits and (b) a live GLB in the browser

| Store and licence | (a) Baked sprites and portraits | (b) Live mesh in the browser (WebGL/GLB) |
|---|---|---|
| **Fab Standard License** (Personal and Professional) | ✅ Summary: "Use the assets commercially or privately … Commercially distribute your Projects with the Fab assets incorporated into it … Use the assets with any compatible tools (usage is not limited to Unreal Engine)". "Both pricing tiers (Personal and Professional) grant you the same scope of rights." | ⚠️ **Not cleared.** The summary forbids redistribution "on a standalone basis or allow others to do the same". Forum quotes of the full EULA bar attempts to "derive … data from the Content". A GLB served to a browser can be saved as a standalone file. The full EULA renders only in a browser, and I found no Epic answer on web apps (the forum thread 2453541 has no staff answer). **Treat as baked imagery only unless the seller confirms in writing** (REUSED from review #20). |
| **TurboSquid Standard** | ✅ | ❌ II.7(b): real-time delivery only through Unity, Unreal or Lumberyard exports; also II.6(d), no AI use (REUSED). |
| **CGTrader "Royalty Free License"** (General Terms §21A) | ✅ §21A.2 allows use "as rendered still images or moving images; resold as part of a feature film, broadcast". | ⚠️ **Conditional.** §21A.2 allows a game "if the Product is contained inside a proprietary format". §21A.3: "you must take all commercially reasonable measures to prevent the end user from gaining access to the Product". A plain GLB doesn't meet this; a custom packed or encrypted mesh format might, which is a legal judgement for Nicholas. **"Editorial"** items (§22) are rejected. "Royalty Free, No AI" is the same, plus a ban on ML use. |
| **Sketchfab Store "Standard"** (sketchfab.com/licenses) | ✅ | ❌ §2.2(b): you may not "make available the Licensed Material … in a way that allows third parties to use, download, extract or access the Licensed Material as a stand-alone file". §2.7 requires terms that prohibit standalone republication. A browser GLB is the textbook case. **"Editorial"** is rejected. |
| **Sketchfab CC-BY 4.0** | ✅ with credit | ✅ with credit. §2(a)(4): "all media and formats whether now known or hereafter created". **This is the only clean live-mesh route found.** |
| **Unity Asset Store EULA** | Not evaluated in this pass | Not evaluated. The strongest Unity-sourced packs (Novozhilov, Naked Singularity, SDKwarrior) are also on Fab, where the Fab terms above apply. |

---

## 2. Comparison (the strongest seven, ranked for our target)

All "h" figures are ESTIMATE and cover adaptation to our pipeline only. They exclude the purchase decision and approval time.

| # | Candidate (preview) | Price | Licence: (a) baked / (b) live | Polycount and textures | Rig, retarget to MPFB `game_engine` + UAL, animations | Modularity and heraldry | Mobile live mesh (≤ 12k `hero`) | Adaptation h, sprite / live |
|---|---|---|---|---|---|---|---|---|
| 1 | **Novozhilov 3D, "European Knight 05"**: https://www.fab.com/listings/b4e4563d-825d-4c35-9b2b-e6b9d210192a (also the "European Knights Pack", 27 characters, $249.99: https://www.fab.com/listings/571a3959-983b-4d76-a94b-5571f09115c9) | $59.99 Personal / $179.99 Professional | Fab: (a) ✅ (b) ⚠️ written permission needed | LISTING: "Character: tris 23 952 – 35 156"; shield 1,484 tris; sword 1,842; "4K Textures – Body, Outfit, Armor, Weapons, 2K – Hair" | "Rigged with UE4 and UE5 Epic Skeleton" plus jaw and eye bones; no animations listed. The Epic-mannequin layout is close to MPFB `game_engine`, so mapping UAL is routine (4–8 h). | **Best fit.** "Body Outfit has 2 Types – Chainmail and Gambeson"; "5 Masks of Different Crosses for the Cloth and 6 Masks of Different Crosses for Shields"; "You can change the color of every part separately"; "Separated Skeletal Meshes for all parts". Helm type not stated in the text, so check the preview. | Feasible: decimate 24–35k → 12k, 4K → 1K/2K KTX2 | **18–30 / +12–20** (live only after written permission) |
| 2 | **Naked Singularity, "Dark Knight"**: https://www.fab.com/listings/357de902-23f6-4a90-bc0f-1fe4a64e584a | $59.99 / $74.99 | Fab: (a) ✅ (b) ⚠️ | Not stated in the text; 2.3 GB download | UE4 mannequin and UE5 Manny-simple skeleton; "Special .FBX files that work well with Essential Sword and Shield anim pack"; no animations included | "Parts are separated"; "Can add/change coat of arms in all asset easily"; sword, shield and knife; Substance Painter files; "(noAI)". **Gothic and dark-fantasy design, not high-medieval.** | Likely heavy; unknown | 20–35 / +15–25 |
| 3 | **SDKwarrior, "Crusader Knights (Modular)"**: https://www.fab.com/listings/fdeda94f-850d-4865-ae37-5772a7aeb52b | $79.99 / $239.99 | Fab: (a) ✅ (b) ⚠️ | LISTING: Swordsman "LOD 0: ~ … tris 59290"; four characters at 57–62k tris | Epic skeleton ("Test Animation Epic Skeleton" video). Formats are Unreal and Unity only, so Blender access means exporting from Unity, +3–5 h. | Modular crusader set (swordsman, archer, spearman, chief) | Hard: needs a 5× reduction | 25–40 / +20–30 |
| 4 | **Quantum Assets, "Modular Medieval Knights"**: https://www.fab.com/listings/bd6208a3-c862-4844-8a15-4f8b52266103 | $199.99 / $299.99 | Fab: (a) ✅ (b) ⚠️ | Not stated; 6 GB | "Modular SKM meshes rigged to a single UE5 Skeleton"; MetaHuman pipeline; FBX and Maya | "over 500 different modules … 43 pre-made character presets": the richest kit, also covering lords and men-at-arms | Per-module decimation; heavy | 30–50 / +25–40 (kit-wide) |
| 5 | **everlastinggrey, "Templar Knight (rigged, game-ready)"**: https://sketchfab.com/3d-models/e57edad1bb8e4dbd8573f85695ceecde and "Hospitalier Knight [Mixamo rigged, game ready]": https://sketchfab.com/3d-models/6a6657a61d694fa59700da7f05d0219b | **Free** | **CC BY 4.0** (API: "Author must be credited. Commercial use is allowed."): (a) ✅ (b) ✅ with credit | 26,402 and 43,901 faces (API); texture sizes not stated; made in 2018 | Mixamo-style rig (the Hospitaller states it). Retargets the same way as UAL, 4–8 h. No clips. | Mail, surcoat with cross, sword; modularity unknown; heraldry is a repaint (4–8 h) | Feasible for the Templar (26k → 12k) | **15–25 / +10–16.** Quality unverified (2018 hobby work); likely below the cinematic master in close-up. |
| 6 | **Andywoodhead, "Medieval Knight – rigged for UE4/5"**: https://sketchfab.com/3d-models/1c7a83c0832a4ab28d9f1a46d282fcf9 | Free | CC BY 4.0, plus author: "You are free to use this model in any way." (a) ✅ (b) ✅ with credit | 51,054 faces (API); colour and normal maps embedded | UE mannequin skeleton; no clips | Single figure; ZBrush-sculpted plate. The period looks later than our target (check the preview). | Hard (51k → 12k) | 18–28 / +15–22 |
| 7 | **CGTrader "Templar Knight Rigged"**: https://www.cgtrader.com/3d-models/military/military-character/templar-knight-rigged | ≈ $12 (SNIPPET) | CGTrader RF: (a) ✅ (b) ⚠️ proprietary format plus protection measures | SNIPPET: chainmail, white surcoat with red cross, "game-friendly skeleton", Unity and Unreal | Unverified | Unverified | Unknown | 18–30 / conditional |

**Not shortlisted:**
- TalkingDrums "Gothic Knight" ($84.99, ★4.83 from 70 ratings): Unreal only, and late-medieval gothic plate.
- Shao-Khan "Knight Errant" ($47.99): about 100k tris; the seller warns its "different proportions than the standard Epic Skeleton … may cause some animation difficulties".
- Sketchfab "Crusader Knight" (juanmartin): **Editorial**, rejected.
- "The Forgotten Knight" (CC-BY, 223k): a fantasy design with roses.
- Several CGTrader listings disclose AI-assisted creation (SNIPPET); rejected under our provenance rules.
- Low-cost "rigged and animated" Fab knights at $3.99–$35.99 (several sellers, glb, no ratings): no quality evidence.

---

## 3. The shipped sprite size decides where cinematic detail matters (lane #9's caveat)

At **96 × 128** (about 1.7 cm per px) and **48 × 92** (about 2.4 cm per px):

**Invisible:**
- individual mail rings (≈ 1 cm);
- rivets, buckles and strap edges;
- sculpted dents and edge wear;
- pore-level skin;
- most texture detail above **1K**.
- Every candidate's 4K maps are wasted on sprites.

**Decisive:**
- **silhouette:** helm shape (a great helm's flat top or a nasal helm's point), surcoat hem, the heater shield's outline;
- **value grouping:** dark mail against a light surcoat;
- **large heraldic colour fields:** the House field and one charge, which must survive 2 px;
- **posture**, and the **readability of the walk and attack cycle**.

Cloth simulation shows only as the hem's silhouette in motion.

**Where cinematic detail starts to matter:** portraits (head and shoulders at ≥ 256 px), close-up cutscenes and TV. Only there do mail texture, sculpted armour and face quality count.

**Consequence.** For sprites, any candidate at roughly 25k tris and 1–2K textures, with a clean silhouette and maskable heraldry, is enough. The custom build's hardest items (cinematic cloth, sculpted armour, faces: 40–65 h for cloth alone, per lane #9) buy almost nothing at 96 × 128.

---

## 4. Against continuing the custom build

Lane #9's estimate, via the coordinator, has low confidence: **120–220 h** for one master plus its kit.
- cloth 40–65 h;
- intersections 15–30 h, recurring;
- posture and rig 20–40 h;
- armour 20–40 h;
- materials and grade 25–45 h.

Lane #9 says it "can't realistically reach" cinematic cloth, sculpted armour, animation quality or a cinematic face. The mail stripe (cloth intersection) is still open.

Adopting #1 costs about **18–30 h** for sprites and portraits (ESTIMATE):
- convert Unreal materials to Principled in Blender: 4–6 h;
- map UAL to the Epic skeleton, or transfer weights to MPFB `game_engine`: 4–8 h;
- House colour and charge masks: 2–4 h;
- sprite and portrait render setup and checks at 96 × 128 and 48 × 92: 6–10 h;
- intersection fixes for the clips we use: 2–4 h.

That is **roughly 100–190 h less** than the custom build. It also brings sculpted armour and authored cloth that the custom build can't reach.

---

## 5. Recommendation per use (purchases are recommendations only; Nicholas decides)

**Sprite and portrait source (baked in Blender):** Novozhilov 3D **"European Knight 05"** on Fab ($59.99, Personal tier).
- Fab Standard clearly permits baked output.
- It has the closest match to the target: mail or gambeson, a surcoat with cross masks, shield masks, per-part colour and separate meshes.
- Check the preview images for helm type before buying.
- Free fallback: the **everlastinggrey Templar** (CC-BY). It needs a free Sketchfab account, which is Nicholas's decision, and it is likely below cinematic quality in close-up.

**Live mesh in the browser:**
1. Use a **CC-BY** model (everlastinggrey Templar, decimated to ≤ 12k and credited), or keep the existing MPFB path at sprite-level fidelity.
2. Or ask Novozhilov 3D **in writing** before purchase whether a decimated, KTX2-textured mesh may ship in our three.js client. Only a yes moves #1 into the live column.
3. Fab, Sketchfab Store and CGTrader terms do not clear a plain GLB (§1).

**Custom knight (lane #9):** stop the cinematic push on the sprite path. Keep the MPFB rig and the UAL retarget, which any purchased mesh reuses. Spend lane #9's time on the House heraldry masks and posture instead.

**Dissent.**
- Buying Fab art locks the cinematic master into baked-only use. If TV and live must share one master, the CC-BY or custom route keeps the rights clean at a quality cost.
- The everlastinggrey and CGTrader quality claims are unverified until someone looks at the previews.

Sources: the Fab listing JSON (`fab.com/i/listings/<id>`), the Fab Standard License summary (fab.com/eula), CGTrader General Terms §21A–22, sketchfab.com/licenses, the Sketchfab API v3, and a web search for CGTrader listings (pages blocked to tools).

---

# Deep comparison v2 (Nicholas, mailbox 7899197822, 7899209042 and 7899408033)

Scope changes since v1:
- **Eras are open.** Iron Oath is fictional, so the Gothic, later-plate, crusader and dark-fantasy candidates that v1 excluded for period are back in. The canon character designs and House heraldry stay locked.
- **Free library first.** Lower-detail free assets serve distance, crowds, the atlas and mobile. Paid items are recommended only for high-visibility characters where a real gap shows.

Rules for this document:
- No spending is authorised and nothing here is a purchase or an art approval. Rowan and Merlin approve assets; Nicholas gives final acceptance.
- All hours are ESTIMATE. Counts marked (est.) are my reading of the seller previews.
- Links only: no seller images are stored in this repository. To label the previews I viewed temporary 640 px copies in a scratch folder and then deleted them.

## 6. Previews (seller renders; image URL plus gallery page)

### Novozhilov 3D 'European Knights Pack' ($249.99 Personal). Gallery: https://www.fab.com/listings/571a3959-983b-4d76-a94b-5571f09115c9 (all seller renders)
- #0: Knight 01: nasal helm, mail, black surcoat, red kite shield (Norman look), 3 views: https://media.fab.com/image_previews/gallery_images/0f5ab350-c16c-47ac-aab5-3339b8c24a9d/559fc68a-79d6-4b7f-b5be-3deac49d6b26.jpg
- #1: Knight 02: great helm, quartered black/white surcoat with chequy sleeves and cross, plate legs: https://media.fab.com/image_previews/gallery_images/82a18169-9f8f-4ecc-b156-7acd528d472c/980fa4b1-151c-459b-a07c-50573cb99e5b.jpg
- #2: Knight 03: full Gothic plate (sallet/armet) with longsword: https://media.fab.com/image_previews/gallery_images/d18d441d-7d80-46ad-8c7f-a39ecc39611f/ac0c1d3b-7699-4400-951f-133ef03aab88.jpg
- #3: Knight 04: visored bascinet, blue studded coat of plates, white/black cross heater shield, war hammer: https://media.fab.com/image_previews/gallery_images/aae30b67-55fe-412c-90d9-b6dc9bc88dd0/029576f7-88ff-4a98-a6e1-f18d95c98e29.jpg
- #4: Knight 05: great helm, black surcoat with white cross, heater shield, spear (Hospitaller look): https://media.fab.com/image_previews/gallery_images/9b075fdd-9775-430a-b637-4abe1c77fba3/8f8ee0f2-ba7b-4278-acfa-230915babe46.jpg
- #5: Knight 05: 5 cross masks on a white surcoat (Templar variants), UE viewport: https://media.fab.com/image_previews/gallery_images/2d92b7da-373b-4e17-8d45-b3723a85f46a/a1d9c5a5-cd13-40b3-986d-902e394649d0.jpg
- #6: Knight 03: Gothic plate close-up, visored sallet: https://media.fab.com/image_previews/gallery_images/d6d83fec-036c-4be1-9c72-b51ca983ff61/9f142e2b-1bd9-42aa-a038-b6d45e27b127.jpg
- #7: Knight 01: '8 pre-made characters' (nasal helms and coifs, surcoat colours, gambeson variant): https://media.fab.com/image_previews/gallery_images/f2bd7298-0828-4704-bc3d-9e7ca7901d86/9d269a8f-a918-452c-9bd1-d879684de4c5.jpg
- #8: Knight 02: '6 cloth colors', quartered heraldic surcoats: https://media.fab.com/image_previews/gallery_images/179b559e-0cae-4553-9386-68d2213ffae9/92f296df-e3af-4b12-a74c-f646c9b76bf5.jpg
- #9: Knight 02: modular parts sheet (body, surcoat, gambeson, 4 helmets, plate pieces): https://media.fab.com/image_previews/gallery_images/ea13da84-1206-4a75-8603-95bfe021c61b/725b46c8-351c-4f06-8af0-fd78a86b9b07.jpg
- #10: Knight 01: shield masks (6 kite shields: plain, red, wood, quartered, bendy, cross): https://media.fab.com/image_previews/gallery_images/35da8abe-233b-491f-890a-9f802652ef5d/dcc3873e-93de-4a5b-a896-efd68b8524c3.jpg
- #11: Knight 01: surcoat masks (yellow/red per pale, green): https://media.fab.com/image_previews/gallery_images/ff88b10e-9531-49c1-b1dc-453d2f527f73/82669f75-08ba-42f9-bdbd-aed2825c6547.jpg
- #12: Knights 02/04: heater shield masks (quartered, per pale, fess) and a crowd of presets: https://media.fab.com/image_previews/gallery_images/dd22c2cc-a979-47e7-bf12-c7e86ff0a5fb/58d5d6af-c986-4719-af82-4cb80373503d.jpg
- #13: Knight 01: two presets in the UE viewport (red and grey surcoats): https://media.fab.com/image_previews/gallery_images/47842bbe-5637-40a2-9d18-20571f9b9d06/0d10ccdc-a0d4-4ae3-a7ab-8c454a11d119.jpg
- #14: Knight 02: UE viewport, great helm with chequy surcoat, crowd of presets: https://media.fab.com/image_previews/gallery_images/a9bebf4c-b7ab-44d8-a048-ab28693f229f/161b9753-8ca9-477e-a9fb-84e29a2756e1.jpg
- #15: Knight 03: UE viewport, Gothic plate presets: https://media.fab.com/image_previews/gallery_images/cef6af41-ed20-43db-8c43-1e57b8b15ac4/6b3e6847-15a1-41fe-b956-26edb92e6c9d.jpg
- #16: Knight 04: UE viewport, bascinet and coat-of-plates presets (blue and red): https://media.fab.com/image_previews/gallery_images/c6ae33b7-18fb-45d8-9aab-2002040eabbb/c16e6ab3-0bcf-4f20-af8c-6841b55cacad.jpg
- #17: Knight 05: UE viewport, black Hospitaller and white Templar presets: https://media.fab.com/image_previews/gallery_images/e9f014c9-da91-475b-9423-e6c1c9c5b12e/d1044308-06d1-4845-b35b-4fb5e845e616.jpg
- #18: Knight 03: modular parts sheet in UE (plate pieces, helmets, heads): https://media.fab.com/image_previews/gallery_images/9fa63d96-d990-4ada-93ff-0d659f1722e9/93423486-afcb-49c8-a153-7538871be1f9.jpg

### Quantum Assets 'Modular Medieval Knights' ($199.99 Personal). Gallery: https://www.fab.com/listings/bd6208a3-c862-4844-8a15-4f8b52266103. Seller videos: https://epic-games-store-cdn.qstv.on.epicgames.com/output/a30c895b-2aa1-42c0-b8ea-a1b92acca731/output.mp4 and (movement) https://epic-games-store-cdn.qstv.on.epicgames.com/output/24f913c7-916a-4fb4-b159-f948ec8d2c98/output.mp4 (all seller renders)
- #1: Presets: 4 heraldic knights (kettle and sallet helms; 'ADD YOUR LOGO' shield, blue eagle, red chevrons, yellow eagle): https://media.fab.com/image_previews/gallery_images/c397bf8e-540b-42df-a226-c56fd345ea67/05764eef-81d4-4bba-ab13-2f8abb070595.jpg
- #2: Presets: 4 mail-clad soldiers (coifs, kettle hat, nasal helm, round shield): https://media.fab.com/image_previews/gallery_images/81eebf6a-f199-483d-b03f-ca17ebbec9cf/d7a283e4-209c-420c-8303-e4a451730c67.jpg
- #3: Presets: 4 full-plate knights (armet, sallet, great bascinet, pig-face bascinet with mace): https://media.fab.com/image_previews/gallery_images/6efecca0-1011-4882-a406-011c0cd4c0ae/0fe0d5cf-202c-46f2-9732-354640404154.jpg
- #4: Presets: 4 mixed (blindfolded brigand in plate, chequy great-helm knight, hooded figure in plate, bearded elder in brigandine): https://media.fab.com/image_previews/gallery_images/9c8044e2-1cc8-4d3e-8b78-7ac8c4c61e79/78c3375e-bf85-4823-b76b-2cbe1172c78f.jpg
- #5: Presets: 4 mixed (kettle-hat militiaman, leather-clad swordsman with falchion, nasal-helm soldier, red-tunic spearman with heater shield): https://media.fab.com/image_previews/gallery_images/954f3df5-fe39-4c0f-b3ca-14ed04803410/c8c7b2ec-47fc-488d-acdd-3a7371cf48d6.jpg
- #6: Presets: 4 heraldic knights (sun shield, red brigandine, red/white surcoat unhelmed, blue/white eagle with heater shield): https://media.fab.com/image_previews/gallery_images/5a5f6f12-ec38-4d16-8487-ff1007f7dc5e/9dcdd498-f4ef-432b-b042-fc5bcb246be3.jpg
- #7: Presets: 4 men-at-arms (red cap and gambeson, morion halberdier, blue brigandine with kettle hat, black gambeson): https://media.fab.com/image_previews/gallery_images/f8765bb0-4bcf-4e8a-a5e0-ff49baed2bab/6a79781f-c1f0-4f5e-a352-7b7b0b5076aa.jpg
- #8: Modular system: coif, mail, trousers, boots, plate and hood laid out: https://media.fab.com/image_previews/gallery_images/a471411f-f3f4-4174-acdb-1f40920f415d/9887e65f-bb49-4c71-9baf-39f1d4d3fc31.jpg
- #9: MetaHuman faces in helms (sallet, kettle hat; a range of faces): https://media.fab.com/image_previews/gallery_images/91ce9bd2-db1d-4f75-9e05-da51ea80b24e/269461e7-11be-4419-9c5d-cd5aa439adbb.jpg
- #10: Wardrobe items in MetaHuman Creator (female in plate, male in surcoat): https://media.fab.com/image_previews/gallery_images/a8d152fe-e7a9-4f0b-942f-1ad1e004b92c/599fa815-d96a-4270-b77e-6e105ad26852.jpg
- #11: MetaHuman close-ups (faces in sallet and morion): https://media.fab.com/image_previews/gallery_images/cb6a50aa-c35a-4282-b815-3af09e435d77/539edd98-53cb-4ef3-b46f-ccdd5741b06e.jpg
- #12: MetaHuman body: base, plate armour pieces, running pose: https://media.fab.com/image_previews/gallery_images/6c75bc5e-8703-44f7-b351-a10ea5146e5e/63f0ac78-6233-4c1f-a132-b9ab95d0f121.jpg
- #13: UE5 Mannequin skeleton meshes (armour on Manny): https://media.fab.com/image_previews/gallery_images/778b22ed-3da1-45eb-a4cf-878b53eb7277/a57ef15e-47ae-402d-a613-5e785cc46505.jpg
- #15: Character Builder map: UI with Head/Hats/Helmet/Arms/Clothes/Hood/Chest/Pants slots: https://media.fab.com/image_previews/gallery_images/bab8c81e-fe51-4d97-9180-32766ee470df/a33ab577-c27f-4e59-bed7-4519aafc957b.jpg
- #16: Content browser: all skeletal meshes (catalogue PDF in the description): https://media.fab.com/image_previews/gallery_images/3e7f3e02-b990-48b9-bae6-6204d4ff411c/f41eb275-34bd-4ce8-a07c-7298133bf749.jpg
- #17: UE5 Control Rig and retargeting demo: https://media.fab.com/image_previews/gallery_images/b656f6eb-91d2-45e9-8c6b-6ec628494d7a/bddd33b6-2dcd-4380-b324-0bbcdb121a65.jpg
- #18: Master material: recolour, 'ADD YOUR LOGO' shield/surcoat decals, chequy pattern: https://media.fab.com/image_previews/gallery_images/5a12a3a9-2d60-48f3-83ea-b501d7984c1a/23f56fb4-8c08-406e-b6c5-0c1abc8e68a7.jpg
- #19: 7 bald head variants (varied faces and ages): https://media.fab.com/image_previews/gallery_images/aec42c7c-8983-43c9-820e-0cf89cd71685/eed99668-2ccf-44bd-954e-49664b0271db.jpg
- #20: Melee weapons set (swords, falchion, halberd, poleaxe, mace, axe): https://media.fab.com/image_previews/gallery_images/3045a9a2-ce52-4dcd-9035-a9a787d8edf2/ff7d5087-89aa-4d1e-9a48-33866abdd29e.jpg
- #21: Advert for other products (post-apocalyptic): https://media.fab.com/image_previews/gallery_images/5576b64b-81f6-421b-a25e-996eda61a9a8/2845ff4a-bdb0-4684-af8c-de766016b278.jpg
- #22: Advert for other products (modern military): https://media.fab.com/image_previews/gallery_images/8861c2f1-db3d-4561-8e44-0793f0d01159/41b877a9-f5bc-4a2b-902e-80329172dc0b.jpg
- #23: What's included: .mhpkg MetaHuman file, PBR textures, FBX on the UE5 skeleton: https://media.fab.com/image_previews/gallery_images/7dea6345-753c-45ed-94f3-3088fb59bcdf/09731e33-8dca-4a7d-a852-772cceca19d8.jpg

### Quantum 'Modular Character Free Sample' ($0). Gallery: https://www.fab.com/listings/8e200050-3158-4762-b297-f785b5b1533d (all seller renders)
- #0: FREE sample: a MODERN tactical contractor (cap, plate carrier, rifle) in 4 poses. NOT medieval.: https://media.fab.com/image_previews/gallery_images/183e63db-1a6c-4848-8f67-b16a2b28422d/44b4dd98-b46f-4269-968a-76e97daf425f.jpg
- #1: FREE sample: the same modern character, turnaround: https://media.fab.com/image_previews/gallery_images/52039e9c-c7c3-49f4-bd69-62fb4ad483a3/9a757e46-cb5a-40df-9dd3-54821f2dab39.jpg
- #2: FREE sample: MetaHuman faces with the modern outfit: https://media.fab.com/image_previews/gallery_images/8fdee3b7-f2d0-473a-b15d-f218ea6a0cb6/2c75f3ba-423e-45ed-90ed-b1b0cb9be7f4.jpg
- #10: FREE sample: modular breakdown (body, vest, trousers) on the UE5 skeleton: https://media.fab.com/image_previews/gallery_images/429ac38d-a3cd-4875-bb2e-580a26c1d21f/bc451c93-1299-4bf5-b387-5e3c06fd52ad.jpg

### Cheaper picks (first gallery image of each; seller renders)
- artistofthemonth 'Medieval Knight With Sword – Rigged' ($14.99): armet, full plate, blue fauld cloth, sword (T-pose): https://media.fab.com/image_previews/gallery_images/70481a37-08ef-499b-be73-a520a637a66d/66891fb5-570a-49b5-9604-0cbfe56c4f81.jpg (gallery https://www.fab.com/listings/d1bc23e5-22d3-4e2d-9616-c4e3a62c8439)
- Dmitriy Poskrebyshev 'Knight' ($14.99, UE/Unity): sallet, plate over a gambeson skirt, round shield (action pose): https://media.fab.com/image_previews/gallery_images/9ad2c69e-39fe-4125-80e6-7d6c174f34b0/fca7ae95-0f06-4ae7-845c-25a4a3af232f.jpg (gallery https://www.fab.com/listings/4b30a2ec-7484-4f5e-8926-e2c15e261b50)
- SpatialNeglect 'Templar Knight' ($16.99): great helm, white surcoat with red cross, kite shield: https://media.fab.com/image_previews/gallery_images/30884164-b19f-4ae1-be43-a08abca3430e/88dfbd78-e467-458e-ab99-08e42b4ba24c.jpg (gallery https://www.fab.com/listings/ff906754-85d0-4636-9cbb-ce4b55ebd49f)
- artistofthemonth 'Templar Knight – Rigged' ($19.99): great helm, white surcoat with red cross, heater shield, sword (T-pose): https://media.fab.com/image_previews/gallery_images/09ad5233-9c61-472e-af86-139c39eca6bb/95f61f4f-ca72-4235-926e-da5238b72b34.jpg (gallery https://www.fab.com/listings/87636872-6cf6-4b63-8069-e844efadc822)
- Shao-Khan 'Knight Errant' ($47.99): UE5 render, visored helm, eagle heater shield, worn plate: https://media.fab.com/image_previews/gallery_images/ce674bd2-ea9f-4c28-ad05-35ec86c47941/1f02c1f9-595f-49d8-a096-92503ef9be14.jpg (gallery https://www.fab.com/listings/bc58dd1a-5635-4a83-9a6e-04c3e956c1f0)
- Naked Singularity 'Dark Knight' ($59.99): ornate gilded dark-fantasy plate, crested helm, cloak: https://media.fab.com/image_previews/gallery_images/2fbb1cd1-1f12-4250-a4e8-b475891047f9/28b5b70f-f444-456f-811f-392d79d7847e.jpg (gallery https://www.fab.com/listings/357de902-23f6-4a90-bc0f-1fe4a64e584a)
- SDKwarrior 'Crusader Knights (Modular)' ($79.99): 4 figures (2 great-helm Templars, hooded archer, gilded chief): https://media.fab.com/image_previews/gallery_images/86c1be85-3d2b-436b-afa3-62c15b6a8fe7/2906c7b9-911c-4198-a80f-2d8a10da2478.jpg (gallery https://www.fab.com/listings/fdeda94f-850d-4865-ae37-5772a7aeb52b)
- TalkingDrums 'Gothic Knight' ($84.99, Unreal only): 4 Gothic plate variants, diamond-pattern skirts, tattered cross tabard: https://media.fab.com/image_previews/gallery_images/c4bd0f48-33d2-4679-902f-d9d1853bf445/3128c0cb-26a7-4631-b47b-ed74d0edf5a1.jpg (gallery https://www.fab.com/listings/0641220a-cff6-4833-aaab-52eb1e4b3ec5)
- Free CC-BY on Sketchfab (thumbnails not viewed; labels are the model titles): everlastinggrey 'Templar Knight' https://media.sketchfab.com/models/e57edad1bb8e4dbd8573f85695ceecde/thumbnails/10e114a4b08e464eb811e7a7f5e82900/9c4051698932471fa6586918f6da52bd.jpeg (page https://sketchfab.com/3d-models/e57edad1bb8e4dbd8573f85695ceecde); 'Hospitalier Knight' https://media.sketchfab.com/models/6a6657a61d694fa59700da7f05d0219b/thumbnails/9ccc4f1f15db42058e2898f29ab2ce96/2f7717dcb5a74a5cb313074430efcc00.jpeg; Andywoodhead 'Medieval Knight' https://media.sketchfab.com/models/1c7a83c0832a4ab28d9f1a46d282fcf9/thumbnails/cc56aa725fc34093b42cbb574e56ad09/d3d67b5717014b5aa6e14de7ce9528f9.jpeg

The Quantum free sample is a **modern tactical contractor** (images #0–#2 and #10). It tests the Quantum body, the UE5 skeleton and the material pipeline, but it adds **no medieval look**.

## 7. What each option actually contains

How the columns are counted:
- **Authored** = separately modelled characters.
- **Silhouettes** = looks that read as different at 96 × 128 (helm shape, torso outline, hem, shield outline): my estimate from the previews.
- **Presets** = seller-assembled combinations.
- **Modules** = separately swappable meshes.
- **Recolours** = material and mask variants.
- **Adaptation h** = time to reach our layered bake (`tools/blender/character/bake_master.py` contract), at sprite and portrait level.
- **$/look** = price ÷ silhouettes. A second figure in brackets counts mixing parts within the kit.

| Option | Price (Personal) | Authored | Silhouettes (est.) | Presets | Modules | Recolours | Rig | Mobile (≤ 12k hero) | Adaptation h | $/look |
|---|---|---|---|---|---|---|---|---|---|---|
| **Ours**: MPFB + `bake_master.py` layers (great helm, hauberk, chausses, surcoat, cloak, heater, sword, belt, gloves, boots, shoes, tunic, hose) | $0 | 1 body | 3–4 now (hooded, mailed, great-helmed, cloaked) | — | 13 layers | runtime tint (cloth, trim, field, cloak, hair) | MPFB `game_engine` + UAL | ✅ baked | already built; ~3–6 h per new slot item | $0 |
| everlastinggrey Templar + Hospitaller (CC-BY) | $0 | 2 | 1–2 (both great helm and surcoat) | — | unknown | repaint | Mixamo-style | Templar 26k → 12k feasible | 15–25 for the first, +8–12 for the second | $0 |
| Andywoodhead Medieval Knight (CC-BY) | $0 | 1 | 1 (later plate) | — | unknown | — | UE mannequin | 51k → hard | 18–28 | $0 |
| BLACK SKY "Knight 2" (Fab $0, Fab Standard: **baked only**): https://www.fab.com/listings/c01bb556-61f3-4844-ba59-c99ea69aac20 | $0 | 1 | 1 | — | unknown | — | unknown | — | not previewed | $0 |
| artistofthemonth Medieval Knight (armet, plate) | $14.99 | 1 | 1 | — | probably single mesh; sword separate in AM00 | — | "Rigging: Yes" | **11,398 polys** ✅ | 8–14 | $15 |
| artistofthemonth Templar (great helm, surcoat) | $19.99 | 1 | 1 | — | as above; shield and sword separate in AT00 | — | "Rigging: Yes" | **10,133 polys** ✅ | 8–14 | $20 |
| SpatialNeglect Templar | $16.99 | 1 | 1 | — | "Separate materials for the Body and the Weapons" | — | "Rig compatible with mixamo" | unknown | 10–16 | $17 |
| Dmitriy Poskrebyshev "Knight" (UE/Unity) | $14.99 | 1 | 1–2 (visor up or down) | — | "all parts are separate": gambeson, cuirass, trousers, boots, chain mail, gloves, helmet, visor, sword, shield | — | Epic skeleton + face bones | 2K/1K maps | 12–20 (+export) | $8–15 |
| Shao-Khan Knight Errant | $47.99 | 1 | 3–5 (61 parts, 10 sets) | 10 sets | 61 | — | Epic; seller warns about "different proportions" | ~100k → hard | 20–35 | $10–16 |
| Novozhilov **European Knight 05** (single) | $59.99 | 1 | 1–2 (great helm with surcoat, over mail or gambeson) | 5 | separate meshes | armour 2, cloth 3, 5 cloth-cross masks, 6 shield masks | Epic + jaw and eye bones | 24–35k → decimate | 18–30 (§4) | $30–60 |
| Naked Singularity Dark Knight | $59.99 | 1 | 1 (dark fantasy) | — | "Parts are separated" | RGB vertex paint, coat of arms | UE4 + UE5 | heavy | 20–35 | $60 |
| SDKwarrior Crusader Knights | $79.99 | 4 | 3–4 | 4 | modular | — | Epic | 57–62k → hard | 25–40 | $20–27 |
| TalkingDrums Gothic Knight (Unreal only) | $84.99 | 1 | 1–2 (with or without tabard; GK00 shows 4 material variants) | — | unknown | per-part material, decals | UE mannequin; APEX cloth (doesn't port) | unknown | 25–40 (+export) | $42–85 |
| **Quantum Modular Medieval Knights** | $199.99 | ~43 presets from one base body | **15–20** (Q01–Q07 show 28 presets: kettle, morion, sallet, armet, great helm, bascinet, pig-face bascinet, nasal, coif, hood, unhelmed; mail, gambeson, brigandine, full plate, tabards) | 43 | "over 500" | master material with logo and pattern (Q18) | single UE5 skeleton; MetaHuman | per module; heavy (6 GB) | 30–50 kit-wide, then ~1–2 per extra preset | **$10–13** ($4.65 per preset) |
| **Novozhilov European Knights Pack (EK01–05)** | $249.99 | 5 | **6–8** (Norman nasal and kite; great helm and chequy surcoat; Gothic plate; bascinet and coat of plates; Hospitaller/Templar) (10–15 if helmets cross between knights) | 27 | "Separated Skeletal Meshes for all parts" (EK02 sheet N09 shows 4 helmets) | cloth 6 per type, gambeson 5, armour 3–4, gold-rivet 4, cross and shield masks | UE4 + UE5 Epic skeleton, shared by 01–05 | 24–73k → decimate | 35–55 for all five | $31–42 (**$17–25**); $9.26 per preset |
| **Both packs** | $449.98 | 5 + 43 presets | **20–28** | 70 | 500+ and separated parts | both systems | UE4/UE5 Epic + UE5 (same family; bodies differ) | heavy | 60–95 | $16–22 |

**Double counting:** European Knight 05 is one of the five knights in the 27-character pack. Buying the pack after EK05 adds EK01–04 for $190 more, compared with $239.96 for those four singles.

## 8. Cost mixes (free first)

All prices are at the Personal tier. Eligibility per Vampawn's listing paraphrase: "annual revenue or funding under $100K in the last 12 months". That is seller wording; Fab's own text is still unverified.

| Budget | Mix | Silhouettes (est.) | Live rights | Marginal benefit of each add-on |
|---|---|---|---|---|
| **$0** | Ours (13 layers, runtime House tint) + everlastinggrey Templar and Hospitaller (CC-BY) + Andywoodhead plate (CC-BY) + MakeHuman CC0 `culturalibre_warrior_helmet`; BLACK SKY Knight 2 for baked use only | 5–7 | ✅ (CC-BY credit) | The CC-BY knights add the great-helm and Templar looks and a plate look for crowds and distance. Quality up close is unverified. |
| **< $25** | $0 mix + artistofthemonth Medieval Knight **$14.99** | 6–8 | ⚠️ (Fab) | The only paid plate knight already inside the 12k hero budget, with Blender/GLB. 0 reviews. |
| **< $50** | $0 mix + artistofthemonth Medieval Knight and Templar **$34.98**; or add Dmitriy Poskrebyshev Knight for **$49.97** | 7–10 | ⚠️ | The Templar adds a mobile-budget crusader look. The Poskrebyshev knight adds the best per-slot separation evidence at this price, but it is UE/Unity only (export +3–5 h). |
| **< $100** | $0 mix + **EK05 $59.99** + artistofthemonth pair $34.98 = **$94.97** | 8–11 | ⚠️ | EK05 is the high-visibility hero source: sculpted armour, cross and shield masks, portrait quality. It is the step up for named knights in portraits and cutscenes. |
| Premium A | **Quantum $199.99** | +15–20 | ⚠️ | Most looks per dollar. Covers levies, men-at-arms and lords from one skeleton and one material. Its faces depend on MetaHuman, and MetaHuman is not included. |
| Premium B | **Novozhilov pack $249.99** | +6–8 (10–15 mixed) | ⚠️ | Fewer looks but the strongest classic-knight silhouettes and heraldic surcoats; covers the crusader and Norman houses. |
| Premium A + B | **$449.98** | +20–28 | ⚠️ | The second pack adds about 8–12 silhouettes for about $200–250, which is about $20–25 per extra look. Its value is variety, not quality. |

**Named picks:**
- **Best free / low-cost:** the $0 mix. Add artistofthemonth Medieval Knight ($14.99) only if a mobile-ready plate figure is needed before our own plate layer exists.
- **Best value:** **Quantum Modular Medieval Knights ($199.99)**, at the lowest cost per distinct look ($10–13). The caveats are a UE5 and MetaHuman-oriented pipeline, a 6 GB download, and no Blender format listed (FBX/Maya).
- **Maximum useful variety:** both premium packs ($449.98).
- **Strategy fit (free first, paid only for high visibility):** $0 for crowds, distance, the atlas and mobile, plus **EK05 ($59.99)** for named knights in portraits and cutscenes. Step up to the Novozhilov pack only if several Houses need hero-grade knights.

**Grouping (for when Nicholas picks):**
- **By rank:**
  - levy and militia: Quantum Q02/Q05/Q07 (kettle hats, gambesons); our tunic and gambeson;
  - serjeant and man-at-arms: EK01 nasal and mail; Quantum Q02; everlastinggrey;
  - knight: EK02/EK05 great helm with surcoat; artistofthemonth Templar; SpatialNeglect;
  - lord and champion: EK03 Gothic plate; EK04 coat of plates; Quantum Q03; artistofthemonth plate; Gothic Knight;
  - antagonist: Dark Knight; Quantum Q04.
- **By region or tradition:**
  - Norman (EK01, kite shields);
  - crusading orders (EK05 cross masks, the Templars);
  - later-plate courts (EK03, Gothic Knight, Knight Errant);
  - mercenary companies (Quantum Q07 striped hose and morions).
- **By House:** every candidate's heraldry is a material or mask. House arms stay ours, baked as a neutral field and tinted at runtime (§9).

## 9. Can a knight visibly change with the items equipped in the game?

**The game's slots** (`apparel.js`): head, torso, shoulders, arms, hands, legs, feet, cloak/surcoat, main hand, off hand, accessory, mount. The rules are one item per slot, and a two-handed weapon puts the shield away.

**Our bake contract** (`tools/blender/character/bake_master.py`): "Every equipment item is rendered as its own transparent LAYER with the same camera and frames, with the body as a holdout, so the game composites any combination". Tintable layers are "rendered with a neutral albedo; the game multiplies in the wearer's house and dress colours".

- Layers today: `head.greathelm.steel`, `torso.tunic.wool`/`.trim`, `torso.hauberk.mail`, `legs.hose.wool`, `legs.chausses.mail`, `hands.gloves.wool`, `feet.boot.leather`, `feet.shoe.leather`, `cloak.surcoat.field`/`.trim`, `cloak.cloak.wool`/`.fur`, `accessory.belt.leather`, `main.sword.steel`, `off.heater.field`/`.iron`.
- `apparel.js` items with **no layer yet:** linen coif, kettle hat, nasal helm, gambeson, coat of plates, both pauldron items, bracers/vambraces, gauntlets, bearded axe, war spear, pollaxe, round shield, signet ring.

**Key:**
- **G** = swappable geometry;
- **H** = hideable separate part;
- **M** = material, mask or tint change;
- **P** = fixed preset (baked into one mesh);
- **?** = unknown.

Evidence is a seller gallery image (numbers as in §6) or quoted listing text.

| Set | Helmet | Torso / surcoat | Arms / gloves | Legs / boots | Weapon | Shield | Heraldry |
|---|---|---|---|---|---|---|---|
| **Ours** (MPFB layers) | G (`head.greathelm.steel`); coif, kettle and nasal not yet built | G (tunic, hauberk) + G/M (surcoat with `tint='field'`) | G (`hands.gloves.wool`); arms and shoulders missing | G (hose, chausses, boots, shoes) | G (`main.sword.steel`); axe, spear and pollaxe missing | G + M (`off.heater.field`, tinted) | **M at runtime**, any House colour without a re-bake; charges need mask layers |
| everlastinggrey Templar / Hospitaller (CC-BY) | ? (likely P) | P | P | P | ? | ? | M by repaint only |
| artistofthemonth Medieval Knight / Templar | P (helm part of the figure in AM00 and AT00) | P | P | P | H (sword laid out separately in AM00 and AT00) | H (shield separate in AT00) | M by repaint |
| SpatialNeglect Templar | P | P | P | P | H ("Separate materials for the Body and the Weapons"; SN01 shows sword and shield apart) | H | M by repaint |
| Dmitriy Poskrebyshev Knight | **G/H** ("Helmet: visor are separate") | **G/H** ("Gambeson", "Gambeson cuirass", "Chain mail" listed as separate parts) | **G/H** ("Gloves") | **G/H** ("Trousers", "Trousers slim for armor", "Boots") | G ("Sword: static mesh") | G ("Shield: static mesh") | M (emblem on the shield face in DP00) |
| Novozhilov EK01–05 / pack | **G** (EK02 parts sheet #9 shows 4 helmets; "Separated Skeletal Meshes for all parts") | **G** ("Body Outfit has 2 Types – Chainmail and Gambeson") + **M** (surcoat "Cloth has 3/6 Color Variations"; "5 Masks of Different Crosses for the Cloth", #5, #8, #11) | G (plate arm pieces in #9 and #18) + M ("Gloves has 2 Color Variations") | G (plate legs in #1, #9 and #18) | G ("15 Weapons"; sword, axe, mace and spear as separate meshes with their own tri counts) | G + **M** ("6 Masks of Different Crosses for Shields"; kite masks #10, heater masks #12) | **M** (fixed mask set: crosses, quartered, per pale, bendy, fess); House charges need new masks |
| Quantum Modular Medieval Knights | **G** (Character Builder slots "Helmet", "Hats", "Hood", #15; 10+ helm types across #1–#7) | **G** ("Chest", "Clothes" in #15; mail, gambeson, brigandine and plate in #8) + **M** (tabard logo and pattern, #18) | **G** ("Arms" slot, #15) | **G** ("Pants" slot, #15; boots in #8) | G (#20 melee set; "Free Bonus: Weapon Static Mesh") | G + M (logo shields in #1, #6, #18) | **M** ("unified Master Material"; "ADD YOUR LOGO" decals, #18) |
| Naked Singularity Dark Knight | H ("Parts are separated. Each small parts are rigged") | H | H | H | G ("sword, shield and knife … skeletal weapon – ready to equip") | G | **M** ("Can add/change coat of arms in all asset easily"; "vertex painting (R,G,B)") |
| TalkingDrums Gothic Knight | ? | M ("Each body/armor part can be tweaked separately") + cloth on APEX (Unreal only) | M | M | G ("included a weapon asset") | ? | **M** ("use provided decals or simply add your own logos") |
| Shao-Khan Knight Errant | G ("How to put on a weapon or assemble your character"; "Added a basic body"; 61 parts) | G | G | G | G | G (eagle heater in KE00) | M (painted emblem) |

**Within one kit versus across kits:**
- **Works within a kit:**
  - Quantum: "All assets have a single UE5 skeleton and they are compatible with each other". The free sample adds "All modules in all packs are fully compatible with each other".
  - Novozhilov: "Rigged with Epic skeleton, no retargeting", the same across EK01–05, so parts should swap between the five knights. They are modelled on different bodies (character tris differ), so **clipping across knights is unverified**.
- **Across vendors: not drop-in.**
  - Each kit is fitted to its own base body. Quantum's body is MetaHuman-compatible; the free sample lists "Body Types Supported: Tall/Masculine". Novozhilov's body is its own.
  - Mixing a Novozhilov helmet with a Quantum torso means refitting and re-weighting to one body (ESTIMATE 2–4 h per part) plus clipping checks.
  - For our sprites, every adopted part must be transferred onto **our** MPFB body (weight transfer, the same method `bake_master.py` already uses) so it composites with our other layers. Done once, it then works across all sources.
- **Body-shape morphs:**
  - Novozhilov lists "18 Morph Targets" alongside beard and moustache options. Most likely facial, but the listing doesn't say: **body morphs unknown**.
  - Quantum supports body variation only through MetaHuman body types, "Tall/Masculine" per the sample.
  - The budget singles have no morph evidence.
  - Armour fitted to one body will clip on another without morph-aware fitting (**rig limitation**).

**How the equipped state would show:**
- **Baked sprites (current game):**
  - Each adopted part becomes one layer per item (`<slot>.<part>.<mat>`), baked once per animation row and direction. The game composites whatever is worn, so the bake count grows **per item**, not per combination.
  - Heraldry stays a tinted neutral layer, so House colours change without a re-bake.
  - At 96 × 128 and 48 × 92 the readable slots are the helmet, the surcoat field, the shield outline and field, the weapon silhouette and cloak/hem. Gloves, vambraces and boots are 1–3 px, so they are low priority.
  - Hideable parts (Novozhilov, Quantum, Poskrebyshev, Dark Knight) split cleanly into layers. Fixed presets (the budget singles, the CC-BY knights) give **one look per figure** and only work as whole-figure presets or as donors for one slot after manual cutting (ESTIMATE 3–6 h per slot).
- **Live meshes (only where rights allow; see the licence section):**
  - Attach each part to the shared skeleton and hide or show it per equipped slot.
  - Hide the body polygons under armour to avoid poke-through, which needs body-region masks. Neither seller says whether these exist (unknown).
  - On mobile, each worn part counts toward the 12k hero budget, so each part needs its own LOD.

## 10. Licence per asset for three uses (primary text, 2026-12-21)

The three uses:
- **(a)** rendered sprites and portraits;
- **(b)** embedded gameplay where the asset is delivered protected (packed or encrypted in our own format, not offered as a file);
- **(c)** a directly downloadable GLB or glTF.

### 10.1 Primary terms

**Fab Standard License: CORRECTION to §1 and to the shortlist licence key.**

The full licence text is now read. It is the "Epic Marketplace Content License Agreement", served as Epic's EULA PDF at https://cdn1.epicgames.com/eulatracking-download/emporium/en/v4/r1/2b42ccdae5f8a8b42f1d7e7f869e4c9c.pdf. fab.com/cla points to the same agreement, and fab.com/eula shows only the summary.

It permits more than v1 assumed for (b), and it rules out (c) explicitly:

- **Distribute includes the network.** "'Distribute' means, with respect to a Project, to provide or otherwise make a copy of the Project available publicly or to any other person or entity or make the Project's functionality available on a network." A browser game is therefore a Distributed Project.
- **(a) is permitted.** "you may freely Distribute a Project that is a rendered linear media product … rendered video files (e.g., broadcast or streamed video files, cartoons, movies, or images) and images created using Content." Sprites, portraits, plates and TV are clear.
- **(b) is permitted on a condition.** "you may Distribute a Project that incorporates Content as an included dependency to end users. When you make such a Distribution, you may, however, only authorize end users to make use of Content solely as incorporated in the Project in object code and you must restrict end users from extracting or otherwise using Content outside of the Project." Also: "you may Distribute software applications (such as video games) that include Content to the general public".
  - **Unresolved:** whether a browser client's packing or encryption together with our Terms of Service counts as "restrict[ing] end users from extracting". Epic gives no guidance on web clients, and forum thread 2453541 has no staff answer.
- **(c) is NOT permitted.** A served, directly downloadable GLB doesn't restrict extraction. It also conflicts with "you may not Distribute Content on a standalone basis to third parties" (except to collaborators) and with "sell, rent, lease, or transfer the Content on a 'stand-alone basis' … the Content must be merely a component of the Project".
- **Other restrictions that apply to us:**
  - "attempt to reverse engineer, decompile, translate, disassemble, or derive source code or data from the Content";
  - "allow any third party to incorporate Content into their own products … (… you may not make Content available in world- or level-editing tools … that allow works to be exported)", which matters if a player editor ever exports meshes;
  - "use Content designated as 'UE-Only Content' to develop Projects built using creator tools other than Unreal Engine".
  - The listing JSON exposes no UE-Only flag. **Unresolved** for the Unreal-only listings: Gothic Knight, Crusader Knights.
- **NoAI.** Listings tagged noAI may not be used "in datasets utilized by Generative AI Programs … or as training inputs". This doesn't affect rendering or gameplay.
- **No credit required.** The summary says: "You are not required to give credit to the publisher".
- **Personal tier eligibility, now verified.**
  - Agreement: "You are only eligible for a Personal - Reference Only tier or Personal tier if, at the time of the Transaction you, together with any controlling entity and other entities under common control with you, have not generated more than $100,000 USD in gross revenue from commercial activity in the last 12 months. … revenue includes any advances received or other funds raised."
  - Epic docs (https://dev.epicgames.com/documentation/fab/licenses-and-pricing-in-fab) say the same.
  - Summary: "Both pricing tiers (Personal and Professional) grant you the same scope of rights" and "There is no need for upgrading … if you cross the revenue threshold after the purchase".
- **Version caveat:** the PDF is v4 r1. Before any purchase, check that it is still the version fab.com/eula links to.

**CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/legalcode.en):
- §2(a)(4): "all media and formats whether now known or hereafter created, and to make technical modifications necessary to do so". So (a), (b) and (c) are all allowed with attribution under §3(a). Attribution "in any reasonable manner based on the medium" (§3(a)(2)): an in-game credits page.
- **Caveat for (b):** §2(a)(5)(B): "You may not … apply any Effective Technological Measures to, the Licensed Material if doing so restricts exercise of the Licensed Rights by any recipient". If CC-BY meshes ship inside an encrypted pack, credit them with a link to the original, freely downloadable source, so recipients' rights aren't restricted. Simplest: don't encrypt CC-BY items.

**MetaHuman (Quantum):** Quantum's faces assume MetaHuman ("METAHUMAN IS NOT INCLUDED"). Epic now licenses MetaHuman under the Unreal Engine EULA (UE 5.6+). I found no official statement on real-time use in a non-Unreal web client. **Unresolved. Avoid MetaHuman heads**; use Quantum's own head meshes (#19) or our MPFB heads.

**CGTrader Royalty Free** (as in §1):
- (a) ✅ (§21A.2);
- (b) only "if the Product is contained inside a proprietary format" with "all commercially reasonable measures to prevent the end user from gaining access" (§21A.3);
- (c) ❌.

### 10.2 Per asset

All Fab items below are under the Fab Standard License (the listing JSON `licenses[].group = "standard"`), except where noted.

| Asset | Licence | (a) Sprites/portraits | (b) Protected embed | (c) Downloadable GLB | Seller-specific evidence | Unresolved |
|---|---|---|---|---|---|---|
| Ours (MPFB + `bake_master.py`; CC0 Poly Haven inputs) | own + CC0 | ✅ | ✅ | ✅ | "Everything is original output of this script; the third-party inputs are CC0" (bake_master.py) | — |
| everlastinggrey Templar / Hospitaller (Sketchfab) | CC BY 4.0 | ✅ credit | ✅ credit (see the ETM caveat) | ✅ credit | API: "Author must be credited. Commercial use is allowed." | Quality only |
| Andywoodhead Medieval Knight (Sketchfab) | CC BY 4.0 | ✅ credit | ✅ credit | ✅ credit | Author: "You are free to use this model in any way." | — |
| BLACK SKY "Knight 2" (Fab $0) | Fab Standard | ✅ | ✅ if extraction is restricted | ❌ | none | Not previewed |
| artistofthemonth Medieval Knight / Templar | Fab Standard | ✅ | ✅ if extraction is restricted | ❌ | Formats include GLB and Blend. Description invites "custom modifications"; nothing on web delivery. | — |
| SpatialNeglect Templar | Fab Standard | ✅ | ✅ if extraction is restricted | ❌ | nothing on web | — |
| Dmitriy Poskrebyshev Knight | Fab Standard (noAI) | ✅ | ✅ if extraction is restricted | ❌ | Formats: UE, Unity | — |
| Shao-Khan Knight Errant | Fab Standard (noAI) | ✅ | ✅ if extraction is restricted | ❌ | Formats: UE, FBX | — |
| Novozhilov EK05 / European Knights Pack | Fab Standard (noAI) | ✅ | ✅ if extraction is restricted | ❌ | Formats: UE, Unity, FBX. Nothing on web. Contact email is in the listing. | Protection adequacy |
| Naked Singularity Dark Knight | Fab Standard (noAI) | ✅ | ✅ if extraction is restricted | ❌ | "Unity format included"; "Source .FBX files are available" | — |
| SDKwarrior Crusader Knights | Fab Standard | ✅ | ✅ if extraction is restricted | ❌ | Formats: UE, Unity only | Possible UE-Only designation? (No: Unity is listed, so it is not UE-only in practice.) |
| TalkingDrums Gothic Knight | Fab Standard | ✅ | ⚠️ | ❌ | **Unreal-only format**, APEX cloth | **Is it "UE-Only Content"?** If so, even (a) via Blender would be barred ("Projects built using creator tools other than Unreal Engine"). |
| Quantum Modular Medieval Knights | Fab Standard (noAI) | ✅ | ✅ if extraction is restricted (non-MetaHuman parts) | ❌ | Formats: UE, MetaHuman, FBX, Maya | MetaHuman heads in a web client |
| Quantum Free Sample | Fab Standard | ✅ | ✅ if extraction is restricted | ❌ | modern character | — |
| CGTrader "Templar Knight Rigged" | CGTrader RF (SNIPPET) | ✅ | ⚠️ "proprietary format" plus "commercially reasonable measures" | ❌ | page blocked to tools | Listing unverified |

**What this changes:**
- Fab purchases are **not** limited to baked use. A protected, packed, non-downloadable delivery inside the game appears to be permitted by the licence text itself.
- What remains unresolved is only whether our browser protection is enough to "restrict end users from extracting".
- The same correction applies to the castle and town comparisons (Elysias3D, Umanets, Darek Dubiniec and the others): (b) ✅ if extraction is restricted, (c) ❌.
- Not legal advice: Nicholas decides, and may want counsel's view on browser delivery.

### 10.3 Draft questions for Nicholas to send (NOT sent; no seller contact has been made)

1. **To Novozhilov 3D (EK05 / pack):** "We are considering European Knight 05 for a commercial browser game. We would render sprites and portraits in Blender, and ship decimated, re-textured meshes inside our own packed binary format, never offered as a downloadable file, with Terms of Service that forbid extraction. Do you consider that consistent with the Fab Standard License's requirement to 'restrict end users from extracting', and are you comfortable with it?"
2. **To Quantum Assets:** "Can your Modular Medieval Knights modules be used in a non-Unreal web client without MetaHuman heads? Are any modules derived from MetaHuman assets that would carry MetaHuman licence terms?"
3. **To TalkingDrums (only if Gothic Knight is ever chosen):** "Is Gothic Knight designated 'UE-Only Content'? May it be rendered in Blender for 2D sprites?"
4. **To Epic / Fab support (optional):** "For a WebGL game, does delivering Fab Standard content in an obfuscated or encrypted binary pack, with end-user terms forbidding extraction, satisfy 'you must restrict end users from extracting'?"
