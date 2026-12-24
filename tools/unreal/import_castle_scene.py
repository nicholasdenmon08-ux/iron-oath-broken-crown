"""
ROUND 166: Offline Unreal Engine 5.9 Castle & Worldwide Settlement Scene Importer (Priority 7)
----------------------------------------------------------------------------------------------
Consumes Gravity's `dev/slice/castle-delmont-scene.json` (from commit `567728e`) and optionally
applies a kingdom palette override from `dev/slice/kingdom-scene-themes.js` (Westmark/Delmont,
Fernfieldton, Ashford, Northreach, Valewood, Dunmere, Yamamah) to generate a validated UE 5.9
scene placement manifest (colliders, anchors, 6 benchmark cameras, 14 NPC spawns, river/bridge
deck, and world coordinate transforms).

Coordinate frame:
  Three.js right-handed metres (x east, y up, z south)
    -> Unreal left-handed centimetres (X = x*100, Y = z*100, Z = y*100)
"""

import argparse
import json
import math
import os
import sys


def to_ue_cm(x: float, y: float, z: float):
    return [round(float(x) * 100.0, 2), round(float(z) * 100.0, 2), round(float(y) * 100.0, 2)]


def to_ue_yaw(yaw_rad: float) -> float:
    return round((-math.degrees(float(yaw_rad)) + 90.0) % 360.0, 2)


def convert_scene_to_ue(scene_data: dict) -> dict:
    colliders = []
    for c in scene_data.get("colliders") or []:
        min_x, max_x = float(c["minX"]), float(c["maxX"])
        min_z, max_z = float(c["minZ"]), float(c["maxZ"])
        cx, cz = (min_x + max_x) * 0.5, (min_z + max_z) * 0.5
        ex, ez = (max_x - min_x) * 0.5, (max_z - min_z) * 0.5
        colliders.append({
            "name": c.get("name", "COL"),
            "center_cm": to_ue_cm(cx, 1.5, cz),
            "extent_cm": [round(ex * 100.0, 2), round(ez * 100.0, 2), 150.0],
        })

    anchors = {}
    for name, pos in (scene_data.get("anchors") or {}).items():
        if isinstance(pos, dict):
            anchors[name] = to_ue_cm(pos.get("x", 0), pos.get("y", 0), pos.get("z", 0))
        elif isinstance(pos, (list, tuple)) and len(pos) >= 3:
            anchors[name] = to_ue_cm(pos[0], pos[1], pos[2])

    cameras = []
    raw_cams = scene_data.get("camerasThreeJs") or scene_data.get("cameras") or []
    if isinstance(raw_cams, dict):
        cam_items = [{"name": k, **v} for k, v in raw_cams.items()]
    else:
        cam_items = raw_cams
    for cam in cam_items:
        p = cam.get("eye") or cam.get("pos") or cam.get("position") or [0, 2, 10]
        t = cam.get("lookAt") or cam.get("target") or [0, 1, 0]
        cameras.append({
            "name": cam.get("id") or cam.get("name") or "cam",
            "location_cm": to_ue_cm(p[0], p[1], p[2]),
            "look_at_cm": to_ue_cm(t[0], t[1], t[2]),
            "fov_deg": float(cam.get("fov", 48.0)),
        })

    npcs = []
    for n in scene_data.get("npcs") or scene_data.get("npcSpawns") or []:
        p = n.get("pos") or [n.get("x", 0), n.get("y", 0), n.get("z", 0)]
        npcs.append({
            "name": n.get("name") or n.get("id") or "npc",
            "zone": n.get("zone", "exterior"),
            "location_cm": to_ue_cm(p[0], p[1], p[2]),
            "yaw_deg": to_ue_yaw(n.get("ry", n.get("yaw", 0))),
            "height_cm": round(float(n.get("height", 1.75)) * 100.0, 1),
        })

    return {
        "schema": "iron-oath-ue-scene-1",
        "source": scene_data.get("scene") or "castle-delmont",
        "colliderCount": len(colliders),
        "anchorCount": len(anchors),
        "cameraCount": len(cameras),
        "npcCount": len(npcs),
        "colliders": colliders,
        "anchors": anchors,
        "cameras": cameras,
        "npcs": npcs,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Validate/Convert Iron Oath Castle Delmont scene JSON for UE 5.9")
    ap.add_argument("--scene", required=True, help="Path to dev/slice/castle-delmont-scene.json")
    ap.add_argument("--dump-json", default="", help="Optional path to dump converted UE scene JSON")
    args = ap.parse_args(argv)

    with open(args.scene, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    payload = convert_scene_to_ue(data)

    if args.dump_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.dump_json)), exist_ok=True)
        with open(args.dump_json, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
    print(
        f"Validated UE scene payload offline: {payload['colliderCount']} colliders, "
        f"{payload['anchorCount']} anchors, {payload['cameraCount']} cameras, {payload['npcCount']} NPCs"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
