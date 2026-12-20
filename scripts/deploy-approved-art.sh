#!/bin/zsh
# Incremental deployment of cinematic artwork that Rowan or Merlin have approved (no owner gate).
# Runs unattended (LaunchAgent com.merlin.art-deploy). Works only in its own worktree, so it never touches a
# developer's working tree. Each step re-verifies: merlin_cinematic.py deliver (approval + rights + checksum),
# merlin-cinematic-sync.mjs pull (the game's independent checks, derivatives) and verify, then npm test.
# Only assets/cinematic is committed. Nothing is deployed if any step fails; the next run tries again.
set -euo pipefail
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
BRIDGE=$HOME/Downloads/merlin-bridge
WT=$HOME/Documents/GitHub/iron-oath-wt-artdeploy
REPO=$HOME/Documents/GitHub/iron-oath-atlas-worktree
LIVE=https://iron-oath-broken-crown-production-3ae5b9d1.up.railway.app
LOCK=/tmp/iron-oath-art-deploy.lock
log() { print -r -- "$(date -u +%FT%TZ) $*"; }
/usr/bin/shlock -f $LOCK -p $$ || { log "another deploy is running"; exit 0; }
trap 'rm -f $LOCK' EXIT

cd $BRIDGE
OUT=$($BRIDGE/.venv/bin/python merlin_cinematic.py deliver)
DELIVERED=$(print -r -- "$OUT" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin)["delivered"])')
[[ $DELIVERED -gt 0 ]] || { log "no approved artwork yet"; exit 0; }

if [[ ! -d $WT ]]; then git -C $REPO worktree add -q --detach $WT origin/rowan-chat-development; ln -s $REPO/node_modules $WT/node_modules; fi
cd $WT
git fetch -q origin
git reset -q --hard            # this worktree belongs to the deploy script alone: discard any leftover state
git clean -qfd -- assets/cinematic tests
git checkout -q --detach origin/rowan-chat-development
git reset -q --hard origin/rowan-chat-development
HAVE=$(/usr/bin/python3 -c 'import json; print(len(json.load(open("assets/cinematic/manifest.json")).get("entries", [])))' 2>/dev/null || echo 0)
nice -n 10 node scripts/merlin-cinematic-sync.mjs pull --dest assets/cinematic > /tmp/iron-oath-art-pull.json
ADDED=$(/usr/bin/python3 -c 'import json; d=json.load(open("/tmp/iron-oath-art-pull.json")); a=d["added"]; print(len(a) if isinstance(a, list) else a)')
REFUSED=$(/usr/bin/python3 -c 'import json; d=json.load(open("/tmp/iron-oath-art-pull.json")); print(len(d["refused"]) if isinstance(d["refused"], list) else d["refused"])')
[[ $ADDED -gt 0 ]] || { log "approved $DELIVERED, nothing new for the game (have $HAVE, refused $REFUSED)"; exit 0; }
nice -n 10 node scripts/merlin-cinematic-sync.mjs verify --dest assets/cinematic > /dev/null
nice -n 10 npm test > /tmp/iron-oath-art-test.log 2>&1 || { log "tests failed; not deploying (see /tmp/iron-oath-art-test.log)"; exit 1; }
NOW=$(/usr/bin/python3 -c 'import json; print(len(json.load(open("assets/cinematic/manifest.json"))["entries"]))')
git add assets/cinematic
git commit -qm "Deploy approved cinematic artwork: +$ADDED (now $NOW) approved by delegated reviewers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
if [[ -n ${DRY_PUSH:-} ]]; then log "DRY_PUSH: would deploy +$ADDED (now $NOW); commit $(git rev-parse --short HEAD) left unpushed in $WT"; exit 0; fi
count_live() { curl -s $LIVE/cinematic/manifest.json | /usr/bin/python3 -c 'import json,sys; print(len(json.load(sys.stdin).get("entries", [])))' 2>/dev/null || echo 0; }
BEFORE=$(count_live)
git push -q origin HEAD:rowan-chat-development && git push -q origin HEAD:atlas-interactive-v0.40 || { log "push rejected (branch moved); will retry"; exit 1; }
log "deployed +$ADDED approved images (now $NOW, refused $REFUSED); waiting for the live site"
for i in {1..30}; do
  sleep 30
  LIVEN=$(count_live)
  [[ $LIVEN -gt $BEFORE ]] && { log "live-verified: public entries $BEFORE -> $LIVEN at $LIVE/cinematic/manifest.json"; exit 0; }
done
log "deployed but the live manifest has not caught up yet (last seen $LIVEN)"
