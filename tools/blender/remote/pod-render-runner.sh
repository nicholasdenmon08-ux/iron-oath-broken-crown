#!/bin/bash
# RunPod side (installed by Rowan; review before installing). Polls the render inbox, verifies each job's signature
# against the Mac's render key and its checksum, renders it with Blender on the GPU (OptiX), and publishes results
# where the existing read-only artwork sync already looks. Never touches ComfyUI's other output.
#   INBOX=/workspace/render-jobs/inbox  BLENDER=/workspace/blender/blender  ./pod-render-runner.sh   (loop; run under tmux/nohup)
set -uo pipefail
INBOX=${INBOX:-/workspace/render-jobs/inbox}; WORK=${WORK:-/workspace/render-jobs/work}; DONE=${DONE:-/workspace/render-jobs/done}
OUT=${OUT:-/workspace/runpod-slim/ComfyUI/output/merlin_renders}; BLENDER=${BLENDER:-/workspace/blender/blender}
SIGNERS=${SIGNERS:-/workspace/render-jobs/allowed_signers}   # one line: merlin-render-jobs ssh-ed25519 AAAA... (the Mac's render public key)
DEVICE=${IRON_OATH_CYCLES_DEVICE:-OPTIX}
COMFYJOB=${COMFYJOB:-/workspace/render-jobs/pod_comfy.py}   # installed copy of tools/blender/remote/pod_comfy.py (review first)
mkdir -p "$INBOX" "$WORK" "$DONE" "$OUT"
while true; do
  for m in "$INBOX"/*.tar.sha256; do
    [ -e "$m" ] || continue
    tarf=${m%.sha256}; id=$(basename "$tarf" .tar); dst="$OUT/$id"
    [[ $id =~ ^[A-Za-z0-9._-]+$ ]] || { mv "$m" "$DONE/"; continue; }
    status() { mkdir -p "$dst"; printf '{"id":"%s","state":"%s","detail":"%s","at":"%s"}\n' "$id" "$1" "$2" "$(date -u +%FT%TZ)" > "$dst/status.json"; }
    if ! ssh-keygen -Y verify -f "$SIGNERS" -I merlin-render-jobs -n iron-oath-render -s "$tarf.sig" < "$tarf" >/dev/null 2>&1; then
      status refused "signature"; mv "$tarf" "$tarf.sig" "$m" "$DONE/" 2>/dev/null; continue; fi
    if [ "$(sha256sum "$tarf" | cut -d' ' -f1)" != "$(tr -d ' \n' < "$m")" ]; then status refused "checksum"; mv "$tarf" "$tarf.sig" "$m" "$DONE/"; continue; fi
    rm -rf "$WORK/$id"; tar -C "$WORK" -xf "$tarf" --no-same-owner
    jtype=$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1])).get('type','blender'))" "$WORK/$id/JOB.json" 2>/dev/null)
    if [ "$jtype" = comfy ]; then
      # Narrow ComfyUI reference job (mailbox #14, 7901196217): always the INSTALLED validator/runner ($COMFYJOB),
      # never code from the job; the job carries only JOB.json + workflow.json.
      if ! python3 -I "$COMFYJOB" validate "$WORK/$id/workflow.json" > "$dst.validate.txt" 2>&1; then
        status refused "workflow: $(tr -d '"\n' < "$dst.validate.txt" | cut -c1-160)"; rm -f "$dst.validate.txt"
        mv "$tarf" "$tarf.sig" "$m" "$DONE/"; rm -rf "$WORK/$id"; continue; fi
      rm -f "$dst.validate.txt"; status generating "comfyui"
      if python3 -I "$COMFYJOB" run "$WORK/$id" "$dst" > "$dst/render.txt" 2>&1; then
        cp "$WORK/$id/JOB.json" "$WORK/$id/workflow.json" "$dst/"; status done "$(ls "$dst/files" | wc -l) files"
      else status failed "comfy: $(tail -1 "$dst/render.txt" | tr -d '"' | cut -c1-160)"; fi
      mv "$tarf" "$tarf.sig" "$m" "$DONE/"; rm -rf "$WORK/$id"; continue
    elif [ "$jtype" != blender ]; then status refused "type"; mv "$tarf" "$tarf.sig" "$m" "$DONE/"; rm -rf "$WORK/$id"; continue; fi
    mapfile -t args < <(python3 -c "import json,sys;print('\n'.join(json.load(open(sys.argv[1]))['args']))" "$WORK/$id/JOB.json")
    script=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('script','tools/blender/hd.py'))" "$WORK/$id/JOB.json")
    commit=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('commit',''))" "$WORK/$id/JOB.json")
    case "$script" in tools/blender/hd.py|tools/blender/ground.py) ;; *) status refused "script"; mv "$tarf" "$tarf.sig" "$m" "$DONE/"; rm -rf "$WORK/$id"; continue;; esac
    status rendering "$DEVICE"
    ( cd "$WORK/$id" && IRON_OATH_CYCLES_DEVICE=$DEVICE IRON_OATH_GENERATOR_COMMIT=$commit nice -n 5 "$BLENDER" -b --factory-startup --python "repo/$script" -- "${args[@]}" ) > "$dst/render.txt" 2>&1
    rc=$?
    if [ $rc -eq 0 ]; then
      mkdir -p "$dst/files"; cp -p "$WORK/$id"/repo/assets/baked/westmark/* "$dst/files/" 2>/dev/null
      cp "$WORK/$id/JOB.json" "$dst/"; (cd "$dst/files" && sha256sum * > ../SHA256SUMS)
      "$BLENDER" -b --factory-startup --python-expr "import bpy,sys;print('blender',bpy.app.version_string)" 2>/dev/null | grep '^blender' >> "$dst/render.txt"
      status done "$(ls "$dst/files" | wc -l) files"
    else status failed "exit $rc"; fi
    mv "$tarf" "$tarf.sig" "$m" "$DONE/"; rm -rf "$WORK/$id"
  done
  sleep 20
done
