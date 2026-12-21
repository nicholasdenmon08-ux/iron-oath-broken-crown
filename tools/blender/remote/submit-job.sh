#!/bin/zsh
# Package a Blender bake as a signed job and drop it in the RunPod render inbox (write-only key).
#   tools/blender/remote/submit-job.sh [--worktree DIR] [--dry-run] -- <hd.py args, e.g. --only house,tree --samples 96>
# The job carries tools/blender/*.py, the current baked manifest and (optionally) the walls file; nothing else.
# Results come back through the existing read-only artwork sync (collection "renders").
set -euo pipefail
WT=${0:A:h:h:h:h}; DRY=0; SCRIPT=hd
while (( $# )); do case $1 in --worktree) WT=$2; shift 2;; --dry-run) DRY=1; shift;; --script) SCRIPT=$2; shift 2;; --) shift; break;; *) break;; esac; done
KEY=~/.ssh/merlin_render_ed25519; KH=~/.ssh/known_hosts_merlin
CONF=~/.config/merlin/runpod.json
SSHDEST=$(python3 -I -c "import json;print(json.load(open('$CONF'))['ssh'].split()[0])")
PORT=$(python3 -I -c "import json;print(json.load(open('$CONF'))['ssh'].split('-p')[1].strip())")
[[ $SCRIPT == hd || $SCRIPT == ground ]] || { echo "script must be hd or ground"; exit 2; }
# Compute-pilot guard (mailbox #14: USD 10 per America/New_York day, Dec 20-22, USD 30 total; existing pod only).
# Cloud is an accelerator, never a dependency: exit 3 (refused or halted), 4 (identical job already queued) and
# 5 (pod unreachable) all mean "do not submit"; exit 4 also covers output already held (preflight.py). tools/blender/remote/render.sh falls back to the local load gate.
# Each job reserves a conservative estimate at the full pod rate (at least 2 min) under a file lock, before upload.
# Creating the file $PILOT/STOP halts every remote submission at once.
PILOT=${IRON_OATH_PILOT_DIR:-$HOME/.local/share/iron-oath-render}; mkdir -p $PILOT
LEDGER=$PILOT/ledger.jsonl; HERE=${0:A:h}; RATE=${IRON_OATH_POD_USD_PER_HOUR:-0.89}
[[ -e $PILOT/STOP ]] && { echo "remote rendering halted: $PILOT/STOP exists"; exit 3; }
CHARGE=$(python3 -I -c "import sys;print(round(max(120,int(sys.argv[1]))/3600*float(sys.argv[2]),4))" ${IRON_OATH_JOB_EST_SECONDS:-120} $RATE)
COMMIT=$(git -C $WT rev-parse HEAD)
ID=westmark-$(date -u +%Y%m%dT%H%M%SZ)-${COMMIT[1,8]}
T=$(mktemp -d); mkdir -p $T/$ID/repo/tools/blender $T/$ID/repo/assets/baked/westmark
cp $WT/tools/blender/*.py $T/$ID/repo/tools/blender/
[[ -f $WT/assets/baked/westmark/manifest.json ]] && cp $WT/assets/baked/westmark/manifest.json $T/$ID/repo/assets/baked/westmark/
ARGS=("$@")
for i in {1..$#ARGS}; do [[ ${ARGS[i]} == --walls ]] && { cp ${ARGS[i+1]} $T/$ID/walls.json; ARGS[i+1]=walls.json; }; done
python3 -I - "$T/$ID/JOB.json" "$ID" "$COMMIT" "tools/blender/$SCRIPT.py" "${ARGS[@]}" <<'PY'
import json,sys,time,hashlib,glob,os
p,i,c,sc,*a=sys.argv[1:]
scripts={os.path.basename(f):hashlib.sha256(open(f,"rb").read()).hexdigest() for f in sorted(glob.glob(os.path.join(os.path.dirname(p),"repo/tools/blender/*.py")))}
json.dump({"schema":"iron-oath-render-job/1","id":i,"commit":c,"scriptSha256":scripts,"script":sc,"args":a,"blender":"5.3.1","created":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"pendingReview":"Rowan/Merlin"},open(p,"w"),indent=1)
PY
# preflight (Rowan 7906410130): refuse when the merged manifest or an earlier synced job already holds equivalent output
RENDERS=${IRON_OATH_RENDERS_DIR:-"$HOME/Movies/Merlin Studios/Inbox/RunPod/renders"}; WF=(); [[ -f $T/$ID/walls.json ]] && WF=($T/$ID/walls.json)
python3 -I $HERE/preflight.py $WT/assets/baked/westmark/manifest.json "$RENDERS" $T/$ID/JOB.json $WF || { rc=$?; rm -rf $T; exit $rc; }
tar -C $T -cf $T/$ID.tar $ID
ssh-keygen -q -Y sign -f $KEY -n iron-oath-render $T/$ID.tar   # -> $ID.tar.sig
shasum -a 256 $T/$ID.tar | awk '{print $1}' > $T/$ID.tar.sha256
echo "job $ID ($(du -h $T/$ID.tar | cut -f1)) args: ${ARGS[*]}"
if (( DRY )); then echo "dry run: $T"; exit 0; fi
# identical work (same script, args, script hashes and inputs) is never queued twice
KEYHASH=$(python3 -I -c "import json,sys,hashlib;d=json.load(open(sys.argv[1]));[d.pop(k,None) for k in('id','created','commit')];d['repeatTag']=sys.argv[2];print(hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest())" $T/$ID/JOB.json "${IRON_OATH_REPEAT_TAG:-}")
python3 -I $HERE/pilot_ledger.py reserve $LEDGER $ID $KEYHASH $CHARGE || exit $?
SSH="ssh -i $KEY -p $PORT -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KH"
# the .sha256 marker goes last: the runner starts only when all three files are present
if ! rsync -e "$SSH" --timeout=60 $T/$ID.tar $T/$ID.tar.sig $SSHDEST:./ || ! rsync -e "$SSH" --timeout=60 $T/$ID.tar.sha256 $SSHDEST:./; then
  python3 -I $HERE/pilot_ledger.py release $LEDGER $ID "upload failed: pod unreachable"
  echo "pod unreachable: reservation released; fall back to local rendering"; exit 5
fi
rm -rf $T; echo "submitted $ID"
