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
tar -C $T -cf $T/$ID.tar $ID
ssh-keygen -q -Y sign -f $KEY -n iron-oath-render $T/$ID.tar   # -> $ID.tar.sig
shasum -a 256 $T/$ID.tar | awk '{print $1}' > $T/$ID.tar.sha256
echo "job $ID ($(du -h $T/$ID.tar | cut -f1)) args: ${ARGS[*]}"
if (( DRY )); then echo "dry run: $T"; exit 0; fi
SSH="ssh -i $KEY -p $PORT -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KH"
# the .sha256 marker goes last: the runner starts only when all three files are present
rsync -e "$SSH" $T/$ID.tar $T/$ID.tar.sig $SSHDEST:./
rsync -e "$SSH" $T/$ID.tar.sha256 $SSHDEST:./
rm -rf $T; echo "submitted $ID"
