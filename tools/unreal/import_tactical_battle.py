"""
ROUND 165: Offline Unreal Engine 5.9 Battlefield Importer (Lane B — Tactical Warfare)
-----------------------------------------------------------------------------------
Consumes Merlin/Claude's verified `replayVersion: 1`, `kind: 'battle'` JSON (e.g. `battle-plains.json`,
18x12 grid @ 12m cells, origin at (0,0), formation centers at ((x+0.5)*12, (y+0.5)*12)) and builds
a UE 5.9 Level Sequence + terrain height grid payload for all formations & commanders.

Coordinate mapping (matches `castle-delmont-scene.json` & `import_company_skirmish.py`):
  Battlefield metres (x east, y up, z south) -> Unreal centimetres (X = x*100, Y = z*100, Z = y*100)
"""

import argparse
import json
import math
import os
import sys


def cell_height_m(terrain_kind: str) -> float:
    return {"hill": 3.2, "rough": 0.65, "woods": 0.35}.get(terrain_kind, 0.0)


def build_battle_sequencer_payload(replay: dict, frames_per_turn: int = 45, fps: int = 30) -> dict:
    if replay.get("kind") != "battle":
        raise ValueError(f"Expected kind='battle', got {replay.get('kind')!r}")
    grid = replay.get("grid") or {}
    cell_m = float(grid.get("cellMetres", 12))
    width = int(grid.get("width", 18))
    height = int(grid.get("height", 12))
    terrain = grid.get("terrain") or []
    turns = replay.get("turns") or []
    units = replay.get("units") or []

    def height_at(cx: int, cy: int) -> float:
        if cx < 0 or cy < 0 or cx >= width or cy >= height or not terrain:
            return 0.0
        return cell_height_m(terrain[cy * width + cx])

    ue_units = []
    for meta in units:
        uid = meta["id"]
        keys = []
        for t_idx, turn in enumerate(turns):
            snap = next((u for u in turn.get("units", []) if u["id"] == uid), None)
            if not snap:
                continue
            on_field = not snap.get("offField") and not snap.get("withdrawn") and not snap.get("reserve") and snap.get("count", 0) > 0
            cx, cy = int(snap.get("x", 0)), int(snap.get("y", 0))
            wx = (cx + 0.5) * cell_m
            wz = (cy + 0.5) * cell_m
            wy = height_at(cx, cy) if on_field else 0.0
            fx, fy = (snap.get("facing") or [1, 0])[:2]
            yaw_deg = round((-math.degrees(math.atan2(fx, fy)) + 90.0) % 360.0, 2)
            keys.append({
                "frame": t_idx * frames_per_turn,
                "turn": turn.get("turn", t_idx + 1),
                "visible": on_field,
                "location_cm": (round(wx * 100.0, 2), round(wz * 100.0, 2), round(wy * 100.0, 2)),
                "yaw_deg": yaw_deg,
                "count": snap.get("count", 0),
                "morale": snap.get("morale", 0),
                "formation": snap.get("formation", "line"),
                "routed": bool(snap.get("routed")),
            })
        ue_units.append({
            "id": uid,
            "name": meta.get("name", uid),
            "side": meta.get("side", 0),
            "type": meta.get("type", "infantry"),
            "mounted": bool(meta.get("mounted")),
            "initial": meta.get("initial", 0),
            "commander": meta.get("commander"),
            "heraldry": (meta.get("look") or {}).get("heraldry"),
            "keys": keys,
        })

    return {
        "schema": "iron-oath-ue-battle-1",
        "fps": fps,
        "framesPerTurn": frames_per_turn,
        "totalFrames": max(1, (len(turns) - 1) * frames_per_turn + frames_per_turn),
        "fixture": replay.get("fixture"),
        "seed": replay.get("seed"),
        "rulesSha256": (replay.get("rules") or {}).get("sha256"),
        "grid": {"width": width, "height": height, "cellMetres": cell_m},
        "outcome": replay.get("outcome"),
        "units": ue_units,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Validate/Convert Iron Oath Lane B battle replay for UE 5.9")
    ap.add_argument("--replay", required=True, help="Path to battle-plains.json")
    ap.add_argument("--dump-json", default="", help="Optional output path for UE battle sequencer JSON")
    ap.add_argument("--fps", type=int, default=30)
    args = ap.parse_args(argv)

    with open(args.replay, "r", encoding="utf-8") as fh:
        replay = json.load(fh)
    payload = build_battle_sequencer_payload(replay, fps=args.fps)

    if args.dump_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.dump_json)), exist_ok=True)
        with open(args.dump_json, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
        print(f"Wrote UE battle payload ({len(payload['units'])} units, {payload['totalFrames']} frames) -> {args.dump_json}")
        return 0

    print(f"Validated UE Lane B battle payload offline: {len(payload['units'])} units, {payload['totalFrames']} frames @ {args.fps}fps (grid {payload['grid']['width']}x{payload['grid']['height']} @ {payload['grid']['cellMetres']}m)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
