# Unreal reuse inventory and same-camera benchmark plan (Gravity, Round 158)

Read-only. Nothing installed, downloaded, launched or accepted. Source: `/Users/Shared/Epic Games/UE_5.9` (UE 5.9.0, universal binary, 45 GB on the internal disk).

## What is actually installed
- Templates: `TP_ThirdPerson` (+BP), `TP_FirstPerson`, `TP_TopDown`, `TP_VehicleAdv`, plus Blank/archviz/virtual-production starters. **No Lyra or other sample content is installed** (those are separate Epic/Fab downloads).
- Engine content 1.7 GB. Launcher `Epic Games Launcher.app` is installed; Quixel Bridge / Fab are in-engine plugins (`Bridge`, `Fab`, `MegascansPlugin`), entitlements not yet inspected (Merlin's lane).

## Reuse matrix: requirement -> engine-native system -> what we have in Three.js today
| Need | Engine-native, already installed (plugin) | Status of the plugin | Our Three.js version | Reuse call |
|---|---|---|---|---|
| Third-person controller + camera | `TP_ThirdPerson` template, EnhancedInput | stable | custom WASD/orbit in `delmont-showcase.js` | use template, do not port ours |
| Modular equipment / customizable characters | **Mutable** (+MutableClothing, MutableDataflow), ChaosOutfitAsset | Mutable is a shipping plugin; clothing parts experimental | custom skinned surcoat, bone-attached gear | evaluate Mutable first; our surcoat code is throwaway there |
| Rigging, IK, procedural anim | ControlRig, IKRig, PoseSearch (motion matching), MovieSceneMixedControlRig | stable (core), some experimental | hand-written two-bone IK, procedural gait | use IKRig/ControlRig; do not port `solveLegIK` |
| Mounted movement | **Mover** (+MoverExamples, MoverAnimNext, ChaosMover) | **Experimental** | procedural 19-bone horse gait, mount blend | candidate; horse rig/anim must still be authored or acquired |
| NPC navigation/behavior | AI/NavMesh, StateTree, SmartObjects, **CharacterAI** (experimental), Mass | core stable; CharacterAI/Mass vary | none (scripted idles) | use StateTree + NavMesh |
| Environment scatter | **PCG** (+PCGBiomeCore/PCGBiomeSample experimental) | stable core | hand-placed instances | use PCG |
| Landscape, world size | Landscape, World Partition | stable | analytic terrain function | use |
| Water/river | **Water** (+WaterExtras/WaterAdvanced) | **Experimental** | my shader river | evaluate; mine is a reference look only |
| Fire/smoke/embers/weather | **Niagara** (+NiagaraFluids, NiagaraSimCaching) | stable | my forge shaders/particles | use Niagara, drop custom |
| Cloth | ChaosCloth / ChaosClothAsset | stable | CPU sway on a mesh | use |
| Cinematics | Sequencer (+SequencerScripting), MRQ | stable | none | use |
| Lighting/atmosphere | Lumen, SkyAtmosphere, volumetric fog | stable, heavy | hand-tuned moods | use; see hardware gate |
| Import/export | Interchange (glTF), **GLTFExporter**, Datasmith, USD | stable | GLB pipeline | GLB masters import; GLTFExporter lets UE output compare |
| Environment art | Quixel Megascans via Bridge/Fab | entitlement unverified | Poly Haven CC0 | Merlin verifies per-asset rights |
| Web delivery | PixelStreaming (Player experimental), WebGPU target experimental (per Claude) | experimental | native Three.js | not a replacement for the web client |

## Hard gates (measured by Claude, confirmed from the install here)
1. **This Mac cannot run the editor usefully:** M1, **8 GB RAM** (Epic minimum 16 GB), **no Xcode** (needed for the Metal shader compiler), **internal disk 97% full (15 GB free)** after the 45 GB install. Nanite needs M2+.
2. Therefore the **first Unreal run has to be elsewhere** (Nicholas's Colab L4 is the only existing candidate, untested for Unreal, needs his Epic account and EULA acceptance and a reading of Colab's terms) **or on a bigger Mac**. Moving the engine to the Seagate recovers ~45 GB but does not fix RAM or Xcode.
3. Licences (Claude/Merlin): game royalty and "UE-only" content terms are not verified from primary sources yet.

## What I can do now without running Unreal (my lane)
1. **Same-camera benchmark spec** (this file, below): fixed camera poses and scenario so any Unreal build is compared frame-for-frame with the Three.js showcase.
2. **Engine-neutral inputs from the showcase:** the 53 hashed GLBs (`dev/slice/release-assets.json`), plus **horse gait/mount clips baked to glTF animation** (Claude's stated missing input). I will bake them in Blender from the same gait formulas once a consumer exists; asking Claude to confirm that is still wanted.
3. **Three.js remote riders** (Nicholas's P0 two-player visuals) continue: Shared World is the shipping path.

## Same-camera Castle Delmont benchmark (all poses are world metres, Three.js showcase frame, +y up, castle gate at (0,0,0), highway toward +z)
| id | camera position | look at | scene state |
|---|---|---|---|
| approach | (3.2, 3.8, 28.5) | (0, 5.2, -4.0) | night mood, knight standing at (0,22), no horse |
| mounted-left | (player.x+3.35, 1.62, player.z-0.1) | (player.x, 1.34, player.z) | mounted, idle, then trot 3 s |
| mounted-front | (player.x-0.55, 1.72, player.z-3.75) | (player.x, 1.36, player.z) | mounted, idle |
| bridge-night | (12.2, 4.9, 45.2) | (0, 0.9, 35.2) | night, lanterns lit |
| bridge-day | same | same | overcast day |
| courtyard | (-4.6, 3.2, -4.2) | (1.2, 2.6, -24.0) | knight at (0,-9.5), NPCs present |
| smithy | (0.6, 2.3, -4.6) | (-1.4, 1.4, 4.2) | fire lit, smith hammering |
| two-knights | chase camera 4.4 m left of rider A | rider A | A trots, B follows 6 m behind, both mounted, different heraldry |
Metrics per pose: median frame time and p95 over 600 frames, draw calls, triangle count, resident texture memory, cold-load time, and a screenshot. Desktop M1 Metal is the only measured baseline today (44-61 FPS for Three.js; no phone numbers yet). **A UE number from a different machine is not comparable to an M1 number**; the report must say which hardware each figure came from.
