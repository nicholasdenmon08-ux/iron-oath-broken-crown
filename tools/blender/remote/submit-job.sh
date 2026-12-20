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
# Compute-pilot guard (Nicholas, 2026-12-20: at most $10 on the existing pod; no new machines, no top-ups).
# Each job is charged conservatively at the pod's full hourly rate for at least 2 minutes, though the pod runs anyway.
# Creating the file $PILOT/STOP halts every remote submission at once.
PILOT=${IRON_OATH_PILOT_DIR:-$HOME/.local/share/iron-oath-render}; mkdir -p $PILOT
CAP=${IRON_OATH_PILOT_CAP_USD:-10}; RATE=${IRON_OATH_POD_USD_PER_HOUR:-0.89}
[[ -e $PILOT/STOP ]] && { echo "remote rendering halted: $PILOT/STOP exists"; exit 3; }
SPENT=$(python3 -I -c "import json,sys,os;f=sys.argv[1];print(round(sum(json.loads(l).get('chargedUsd',0) for l in open(f) if l.strip()),4) if os.path.exists(f) else 0)" $PILOT/ledger.jsonl)
CHARGE=$(python3 -I -c "import sys;print(round(max(120,int(sys.argv[1]))/3600*float(sys.argv[2]),4))" ${IRON_OATH_JOB_EST_SECONDS:-120} $RATE)
python3 -I -c "import sys;sys.exit(0 if float(sys.argv[1])+float(sys.argv[2])<=float(sys.argv[3]) else 1)" $SPENT $CHARGE $CAP || { echo "remote rendering refused: the pilot cap of USD $CAP would be exceeded (spent USD $SPENT)"; exit 3; }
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
python3 -I -c "import json,sys,time;open(sys.argv[1],'a').write(json.dumps({'id':sys.argv[2],'submitted':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'chargedUsd':float(sys.argv[3]),'basis':'conservative minimum at full pod rate'})+'\n')" $PILOT/ledger.jsonl $ID $CHARGE
echo "pilot ledger: charged USD $CHARGE (running total $(python3 -I -c "import sys;print(round(float(sys.argv[1])+float(sys.argv[2]),4))" $SPENT $CHARGE) of $CAP)"
rm -rf $T; echo "submitted $ID"
