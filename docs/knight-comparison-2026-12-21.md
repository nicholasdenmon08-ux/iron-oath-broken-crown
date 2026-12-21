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
