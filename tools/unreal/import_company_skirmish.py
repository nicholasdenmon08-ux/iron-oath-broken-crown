"""
ROUND 163: Unreal Engine 5.9 Sequencer Importer for Iron Oath 10v10 Company Skirmish Timeline
---------------------------------------------------------------------------------------------
Consumes Gravity's engine-neutral `dev/slice/company-10v10-timeline.json` (generated strictly from
Clive's authoritative `2f902c6` `tests/fixtures/company-10v10.json` without computing damage) and
creates a UE 5.9 Level Sequence placing all 20 combatants with per-keyframe transforms.

Coordinate frame (matches `dev/slice/castle-delmont-scene.json`):
  Three.js right-handed metres (x east, y up, z south)
    -> Unreal left-handed centimetres (X = x * 100, Y = z * 100, Z = y * 100)
    -> Unreal Yaw (deg) = -degrees(three_yaw) + 90

Usage inside UE 5.9 Python (headless on RunPod or interactive):
  UnrealEditor-Cmd IronOathUE.uproject -ExecutePythonScript="import_company_skirmish.py" \
    -- --timeline /workspace/company-10v10-timeline.json --out /Game/Cinematics/SEQ_Company10v10
"""

import argparse
import json
import math
import os
import sys


def three_to_ue_location_cm(x_m: float, y_m: float, z_m: float):
    """Convert Three.js right-handed metres to Unreal left-handed centimetres."""
    return (round(x_m * 100.0, 2), round(z_m * 100.0, 2), round(y_m * 100.0, 2))


def three_to_ue_yaw_deg(yaw_rad: float) -> float:
    """Convert Three.js Y-up yaw (0 = +Z) to Unreal Z-up yaw in degrees."""
    return round((-math.degrees(yaw_rad) + 90.0) % 360.0, 2)


def build_sequencer_payload(timeline: dict, fps: int = 30) -> dict:
    """Pure-Python validator & converter (runnable offline without UnrealEditor for unit tests)."""
    if timeline.get("kind") != "skirmish":
        raise ValueError(f"Expected kind='skirmish', got {timeline.get('kind')!r}")
    fighters = timeline.get("fighters") or []
    tracks = timeline.get("tracks") or {}
    if len(fighters) != 20:
        raise ValueError(f"Expected 20 combatants, got {len(fighters)}")

    total_ms = float(timeline.get("totalMs", 0))
    total_frames = max(1, int(math.ceil((total_ms / 1000.0) * fps)))
    ue_actors = []
    for f in fighters:
        fid = f["id"]
        keys = tracks.get(fid) or []
        ue_keys = []
        for k in keys:
            frame = int(round((float(k["t"]) / 1000.0) * fps))
            status = k.get("status", "fighting")
            y_m = 0.22 if status == "down" else (-0.32 if status == "surrendered" else 0.0)
            pitch_deg = -82.0 if status == "down" else (12.0 if status == "surrendered" else 0.0)
            ue_keys.append({
                "frame": frame,
                "location_cm": three_to_ue_location_cm(float(k["x"]), y_m, float(k["z"])),
                "rotation_deg": (0.0, pitch_deg, three_to_ue_yaw_deg(float(k["yaw"]))),
                "pose": k.get("pose", "guard_ready"),
                "status": status,
                "hp": k.get("hp"),
            })
        ue_actors.append({
            "id": fid,
            "name": f.get("name", fid),
            "side": f.get("side", 0),
            "place": f.get("place", 0),
            "rank": f.get("rank", "soldier"),
            "heraldry": (f.get("look") or {}).get("heraldry"),
            "keys": ue_keys,
        })

    return {
        "schema": "iron-oath-ue-sequencer-1",
        "fps": fps,
        "totalFrames": total_frames,
        "fixture": timeline.get("fixture"),
        "seed": timeline.get("seed"),
        "rulesSha256": (timeline.get("rules") or {}).get("sha256"),
        "outcome": timeline.get("outcome"),
        "actors": ue_actors,
    }


def apply_in_unreal(payload: dict, sequence_asset_path: str):
    """Build the actual UE 5.9 LevelSequence asset when executed inside UnrealEditor."""
    import unreal  # type: ignore

    asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
    pkg_path, asset_name = sequence_asset_path.rsplit("/", 1)
    seq = unreal.EditorAssetLibrary.load_asset(sequence_asset_path)
    if seq is None:
        seq = asset_tools.create_asset(
            asset_name, pkg_path, unreal.LevelSequence, unreal.LevelSequenceFactoryNew()
        )
    fps = int(payload["fps"])
    seq.set_display_rate(unreal.FrameRate(fps, 1))
    seq.set_playback_start(0)
    seq.set_playback_end(int(payload["totalFrames"]))

    editor_sub = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    for act in payload["actors"]:
        first_loc = act["keys"][0]["location_cm"] if act["keys"] else (0.0, 0.0, 0.0)
        spawned = editor_sub.spawn_actor_from_class(
            unreal.SkeletalMeshActor,
            unreal.Vector(*first_loc),
            unreal.Rotator(0.0, 0.0, 0.0),
        )
        spawned.set_actor_label(f"IO_{act['id']}_{act['name']}")
        binding = seq.add_possessable(spawned)
        tr_track = binding.add_track(unreal.MovieScene3DTransformTrack)
        section = tr_track.add_section()
        section.set_range(0, int(payload["totalFrames"]))
        channels = section.get_all_channels()
        # Channels 0..2 = Location X,Y,Z; 3..5 = Rotation Roll,Pitch,Yaw
        for k in act["keys"]:
            ft = unreal.FrameNumber(int(k["frame"]))
            lx, ly, lz = k["location_cm"]
            rr, rp, ry = k["rotation_deg"]
            channels[0].add_key(ft, lx)
            channels[1].add_key(ft, ly)
            channels[2].add_key(ft, lz)
            channels[3].add_key(ft, rr)
            channels[4].add_key(ft, rp)
            channels[5].add_key(ft, ry)

    unreal.EditorAssetLibrary.save_asset(sequence_asset_path)
    unreal.log(f"[IronOath] Wrote {len(payload['actors'])} combatants to {sequence_asset_path}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Convert/Import Iron Oath 10v10 timeline into UE 5.9 Sequencer")
    ap.add_argument("--timeline", required=True, help="Path to company-10v10-timeline.json")
    ap.add_argument("--out", default="/Game/Cinematics/SEQ_Company10v10", help="UE asset path")
    ap.add_argument("--dump-json", default="", help="Optional path to dump converted UE sequencer JSON offline")
    ap.add_argument("--fps", type=int, default=30)
    args = ap.parse_args(argv)

    with open(args.timeline, "r", encoding="utf-8") as fh:
        timeline = json.load(fh)
    payload = build_sequencer_payload(timeline, fps=args.fps)

    if args.dump_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.dump_json)), exist_ok=True)
        with open(args.dump_json, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
        print(f"Wrote UE sequencer payload ({len(payload['actors'])} actors, {payload['totalFrames']} frames) -> {args.dump_json}")
        return 0

    try:
        import unreal  # noqa: F401
    except ImportError:
        print(f"Validated UE payload offline: {len(payload['actors'])} actors, {payload['totalFrames']} frames @ {args.fps}fps")
        return 0

    apply_in_unreal(payload, args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
