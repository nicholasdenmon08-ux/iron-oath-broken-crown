#!/bin/zsh
# Orphan detection for development processes started by Iron Oath work on this Mac.
#
#   scripts/orphans.sh                 report candidates (default; changes nothing)
#   scripts/orphans.sh --kill          terminate every candidate (TERM, then KILL after 5 s)
#   scripts/orphans.sh --tagged-only   consider only processes tagged by a finished heavy.sh job
#
# A candidate is a node, Chrome/Chromium or Blender process that is either
#   (a) tagged IRON_OATH_HEAVY_JOB=<pid> by scripts/heavy.sh, where that heavy.sh job has exited, or
#   (b) untagged, re-parented to launchd (ppid 1), older than ORPHAN_MIN_AGE seconds (default 1800), and
#       running from an Iron Oath worktree or a Claude scratchpad.
# Never a candidate (preserved, whatever else is true):
#   - Merlin and its services (anything under ~/Downloads, merlin, media_bridge, tunnel-client), Python;
#   - Claude sessions;
#   - processes tagged IRON_OATH_KEEP=1, or whose pid is listed in ~/.local/share/iron-oath/keep-pids
#     (use these for an active development server you want left alone);
#   - an ordinary Chrome browser (no --headless, no --remote-debugging, no automation user-data-dir).
# Production runs on Railway, never on this Mac, so nothing here can touch it.
# Output never includes process environments (they may hold tokens); only pid, age, memory and a short command.
setopt NULL_GLOB
KILL=0; TAGGED_ONLY=0; MIN_AGE=${ORPHAN_MIN_AGE:-1800}; LOG=${ORPHAN_LOG:-/tmp/iron-oath-heavy.log}
for a in "$@"; do case $a in --kill) KILL=1;; --tagged-only) TAGGED_ONLY=1;; esac; done
KEEPF=$HOME/.local/share/iron-oath/keep-pids
typeset -A keep; [[ -r $KEEPF ]] && for p in $(<$KEEPF); do keep[$p]=1; done

secs() { # ps etime ([[dd-]hh:]mm:ss) -> seconds
  local t=$1 d=0 h=0 m=0 s=0
  [[ $t == *-* ]] && { d=${t%%-*}; t=${t#*-}; }
  local -a p; p=(${(s/:/)t})
  case ${#p} in 3) h=$p[1]; m=$p[2]; s=$p[3];; 2) m=$p[1]; s=$p[2];; 1) s=$p[1];; esac
  echo $(( 10#$d*86400 + 10#$h*3600 + 10#$m*60 + 10#$s ))
}
protected() { [[ $1 == *merlin* || $1 == *media_bridge* || $1 == *tunnel-client* || $1 == *Python* || $1 == *Downloads/* || $1 == claude* || $1 == */claude\ * ]]; }
interesting() { [[ $1 == *node* || $1 == *Chrome* || $1 == *Chromium* || $1 == *chrome* || $1 == *Blender* ]]; }
browser_ok() { # an ordinary, user-facing browser: never touched
  [[ $1 == *Google\ Chrome.app/Contents/MacOS/Google\ Chrome* && $1 != *--headless* && $1 != *--remote-debugging* && $1 != *puppeteer* && $1 != *user-data-dir=*/tmp* ]]
}

candidates=()
while read -r pid ppid et rss cmd; do
  interesting "$cmd" || continue
  protected "$cmd" && continue
  [[ -n ${keep[$pid]} ]] && continue
  envline=; envline=$(ps -wwE -o command= -p $pid 2>/dev/null)
  [[ $envline == *IRON_OATH_KEEP=1* ]] && continue
  tag=${${envline##*IRON_OATH_HEAVY_JOB=}%% *}
  [[ $envline == *IRON_OATH_HEAVY_JOB=* ]] || tag=
  why=
  if [[ -n $tag ]]; then
    [[ $tag == ${ORPHAN_DEAD_JOB:-x} ]] || { kill -0 $tag 2>/dev/null && continue; }   # its heavy.sh job is still running
    why="tagged by finished heavy job $tag"
  else
    (( TAGGED_ONLY )) && continue
    [[ $ppid == 1 ]] || continue
    browser_ok "$cmd" && continue
    (( $(secs $et) >= MIN_AGE )) || continue
    cwd=; cwd=$(lsof -a -p $pid -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    [[ $cwd == $HOME/Documents/GitHub/iron-oath* || $cwd == /private/tmp/claude-* || $cwd == /tmp/claude-* ]] || continue
    why="orphaned (ppid 1) for $et in ${cwd/#$HOME/~}"
  fi
  candidates+=($pid)
  printf '%-7s %-12s %6d MB  %s  [%s]\n' $pid $et $(( rss / 1024 )) "${cmd[1,90]}" "$why"
done < <(ps -axo pid=,ppid=,etime=,rss=,command=)

(( ${#candidates} )) || { echo "no orphan candidates"; exit 0; }
if (( KILL )); then
  kill -TERM $candidates 2>/dev/null; sleep 5
  for p in $candidates; do kill -0 $p 2>/dev/null && kill -KILL $p 2>/dev/null; done
  echo "$(date -u +%FT%TZ) orphans.sh terminated ${#candidates}: $candidates" >> $LOG
  echo "terminated ${#candidates}: $candidates"
else
  echo "${#candidates} candidate(s); run with --kill to terminate"
fi
