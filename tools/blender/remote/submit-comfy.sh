#!/bin/zsh
# Package ONE ComfyUI reference workflow as a signed job for the RunPod render inbox (mailbox #14, 7901196217).
#   tools/blender/remote/submit-comfy.sh [--dry-run] <workflow-api.json>
# The workflow is validated here and again on the pod by the INSTALLED pod_comfy.py (approved checkpoint only, bounded
# sizes/steps/batch, output only under merlin/hyper3d_refs or merlin/refs). Same key, ledger, caps and STOP file as
# submit-job.sh; exit 2 invalid, 3 refused/halted, 4 duplicate, 5 pod unreachable.
set -euo pipefail
DRY=0; [[ ${1:-} == --dry-run ]] && { DRY=1; shift; }
WF=${1:?workflow json}; HERE=${0:A:h}
python3 -I $HERE/pod_comfy.py validate $WF || exit 2
KEY=~/.ssh/merlin_render_ed25519; KH=~/.ssh/known_hosts_merlin; CONF=~/.config/merlin/runpod.json
PILOT=${IRON_OATH_PILOT_DIR:-$HOME/.local/share/iron-oath-render}; mkdir -p $PILOT
LEDGER=$PILOT/ledger.jsonl; RATE=${IRON_OATH_POD_USD_PER_HOUR:-0.89}
[[ -e $PILOT/STOP ]] && { echo "remote jobs halted: $PILOT/STOP exists"; exit 3; }
CHARGE=$(python3 -I -c "import sys;print(round(max(120,int(sys.argv[1]))/3600*float(sys.argv[2]),4))" ${IRON_OATH_JOB_EST_SECONDS:-120} $RATE)
NAME=$(python3 -I -c "import json,sys;w=json.load(open(sys.argv[1]));print(next(n['inputs']['filename_prefix'] for n in w.values() if n['class_type']=='SaveImage').rsplit('/',1)[1])" $WF)
ID=comfy-$(date -u +%Y%m%dT%H%M%SZ)-$NAME
T=$(mktemp -d); mkdir -p $T/$ID; cp $WF $T/$ID/workflow.json
python3 -I - $T/$ID/JOB.json $ID $(shasum -a 256 $WF | cut -d' ' -f1) <<'PY'
import json,sys,time
p,i,s=sys.argv[1:]
json.dump({"schema":"iron-oath-render-job/1","type":"comfy","id":i,"workflowSha256":s,"created":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"pendingReview":"Rowan/Merlin"},open(p,"w"),indent=1)
PY
tar -C $T -cf $T/$ID.tar $ID
ssh-keygen -q -Y sign -f $KEY -n iron-oath-render $T/$ID.tar
shasum -a 256 $T/$ID.tar | awk '{print $1}' > $T/$ID.tar.sha256
echo "job $ID ($(du -h $T/$ID.tar | cut -f1))"
if (( DRY )); then echo "dry run: $T"; exit 0; fi
KEYHASH=$(python3 -I -c "import json,sys;d=json.load(open(sys.argv[1]));print('comfy:'+d['workflowSha256']+':'+sys.argv[2])" $T/$ID/JOB.json "${IRON_OATH_REPEAT_TAG:-}")
python3 -I $HERE/pilot_ledger.py reserve $LEDGER $ID $KEYHASH $CHARGE || exit $?
SSHDEST=$(python3 -I -c "import json;print(json.load(open('$CONF'))['ssh'].split()[0])")
PORT=$(python3 -I -c "import json;print(json.load(open('$CONF'))['ssh'].split('-p')[1].strip())")
SSH="ssh -i $KEY -p $PORT -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KH"
if ! rsync -e "$SSH" --timeout=60 $T/$ID.tar $T/$ID.tar.sig $SSHDEST:./ || ! rsync -e "$SSH" --timeout=60 $T/$ID.tar.sha256 $SSHDEST:./; then
  python3 -I $HERE/pilot_ledger.py release $LEDGER $ID "upload failed: pod unreachable"; echo "pod unreachable: reservation released"; exit 5
fi
rm -rf $T; echo "submitted $ID"
