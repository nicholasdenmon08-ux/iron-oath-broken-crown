#!/bin/zsh
# Render via the pod when the compute pilot allows it, otherwise locally through the load gate.
# Cloud is an accelerator, never a dependency (mailbox #14): a refused, halted or unreachable pod falls back to the Mac.
#   tools/blender/remote/render.sh [--worktree DIR] [--script hd|ground] -- <script args>
# Exit: 0 submitted remotely (results arrive via the merlin_renders sync) or rendered locally; 4 identical job already
# queued remotely (nothing done, by design); otherwise the local render's exit code.
set -uo pipefail
HERE=${0:A:h}; WT=${HERE:h:h:h}; SCRIPT=hd; PASS=()
while (( $# )); do case $1 in --worktree) WT=$2; PASS+=($1 $2); shift 2;; --script) SCRIPT=$2; PASS+=($1 $2); shift 2;; --) shift; break;; *) break;; esac; done
zsh $HERE/submit-job.sh "${PASS[@]}" -- "$@"; rc=$?
case $rc in
  0) exit 0;;
  4) echo "render.sh: identical job already queued remotely; not resubmitting"; exit 4;;
  3|5) echo "render.sh: remote unavailable (exit $rc); rendering locally through the load gate";;
  *) echo "render.sh: submission failed (exit $rc); rendering locally through the load gate";;
esac
B=${BLENDER:-$(ls -d /Applications/Blender*.app 2>/dev/null | head -1)/Contents/MacOS/Blender}
cd $WT && HEAVY_LABEL="${HEAVY_LABEL:-local fallback: $SCRIPT.py $*}" zsh $WT/scripts/heavy.sh nice -n 10 "$B" -b --factory-startup --python tools/blender/$SCRIPT.py -- "$@"
