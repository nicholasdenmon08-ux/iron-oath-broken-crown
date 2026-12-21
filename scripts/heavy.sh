#!/bin/zsh
# Run one resource-heavy job at a time on this 8 GB Mac (full test suite, browser tours and captures, long
# simulations, Blender). Lightweight work (editing, targeted tests) does not need this and is never blocked by it.
#   scripts/heavy.sh npm test
#   HEAVY_LABEL="westmark tour" scripts/heavy.sh node scripts/westmark-shots.mjs
#
# Adaptive resource management:
# - A job starts only when memory is healthy: system-wide free memory >= HEAVY_MIN_FREE % (default 25) and the
#   1-minute load < HEAVY_MAX_LOAD (default 12: 8 cores; memory is the binding constraint). It waits for that WITHOUT holding the lock, and if conditions
#   worsen between taking the lock and starting, it gives the lock back and waits again. So a waiting job never
#   blocks the queue, and a spike from outside (a browser, the OS) defers heavy work instead of stacking on it.
# - One heavy job at a time (shared lock). It never interrupts a running job.
# Priority: HEAVY_PRIORITY=1 marks deploy-critical work (a pre-deploy suite, a release gate run). While a live
# priority job waits, ordinary jobs do not take the lock. Use it only for work that blocks a deploy.
# Cleanup: the job runs in its own process group and every process it starts inherits IRON_OATH_HEAVY_JOB=<pid>.
# When the job ends, fails or is interrupted, its whole group is terminated and any tagged process that escaped
# the group (e.g. a browser launched detached) is swept by scripts/orphans.sh --tagged-only. Mark a server you
# deliberately start for later use with IRON_OATH_KEEP=1.
# Fairness: a job waiting longer than HEAVY_AGE_PROMOTE seconds (default 2700) is promoted to priority, so the
# non-FIFO lock cannot starve it; after HEAVY_RELAX_AFTER seconds of unhealthy conditions (default 1800) the
# memory floor relaxes to HEAVY_MIN_FREE_FLOOR % (default 15), logged, so outside memory use cannot freeze the queue.
# Stale locks: shlock reclaims a lock whose pid is dead; a live pid that is not a heavy.sh process (pid reuse) is
# also treated as stale, logged, and reclaimed. A live heavy.sh holder is never displaced.
LOCK=${HEAVY_LOCK:-/tmp/iron-oath-heavy.lock}; LOG=${HEAVY_LOG:-/tmp/iron-oath-heavy.log}; PRIO=${HEAVY_PRIO:-/tmp/iron-oath-heavy.prio}
MAX=${HEAVY_MAX_LOAD:-12}; MINFREE=${HEAVY_MIN_FREE:-25}; FLOOR=${HEAVY_MIN_FREE_FLOOR:-15}
AGE=${HEAVY_AGE_PROMOTE:-2700}; RELAX=${HEAVY_RELAX_AFTER:-1800}; promoted=0; relaxed=0
HERE=${0:A:h}; label=${HEAVY_LABEL:-$1}; waited=0; job=0; holding=0
prio_waiting() { local f; for f in $PRIO.*(N); do kill -0 ${f##*.} 2>/dev/null && return 0; rm -f $f; done; return 1; }
free_pct() { memory_pressure 2>/dev/null | awk -F': ' '/free percentage/{gsub("%","",$2); print int($2)}'; }
load1() { sysctl -n vm.loadavg | awk '{print int($2)}'; }
healthy() { local f=$(free_pct) l=$(load1); [[ -z $f ]] && f=100; (( f >= MINFREE && l < MAX )); }
cleanup() {
  if (( job > 0 )); then
    kill -TERM -- -$job 2>/dev/null; sleep 2; kill -KILL -- -$job 2>/dev/null
    [[ -x $HERE/orphans.sh ]] && ORPHAN_DEAD_JOB=$$ ORPHAN_LOG=$LOG $HERE/orphans.sh --tagged-only --kill >/dev/null 2>&1
  fi
  rm -f $PRIO.$$
  (( holding )) && rm -f $LOCK
}
trap cleanup EXIT; trap 'exit 130' INT; trap 'exit 143' TERM HUP
if [[ ${HEAVY_PRIORITY:-0} == 1 ]]; then touch $PRIO.$$; label="[priority] $label"; fi
stale_lock() { # the recorded holder is alive but is not a heavy.sh process: a reused pid
  local h; h=$(cat $LOCK 2>/dev/null) || return 1; [[ -n $h ]] || return 1
  kill -0 $h 2>/dev/null || return 1                    # dead holders are reclaimed by shlock itself
  [[ $(ps -o command= -p $h 2>/dev/null) == *heavy.sh* ]] && return 1
  echo "$(date -u +%FT%TZ) reclaimed stale lock: pid $h is not a heavy.sh job" >> $LOG; rm -f $LOCK; return 0
}
deferred=0
while true; do
  stale_lock
  if (( !promoted && waited >= AGE )) && [[ ${HEAVY_PRIORITY:-0} != 1 ]]; then
    promoted=1; HEAVY_PRIORITY=1; touch $PRIO.$$; label="[aged] $label"
    echo "$(date -u +%FT%TZ) promoted pid $$ to priority after ${waited}s: $label" >> $LOG
  fi
  if (( !relaxed && waited >= RELAX && MINFREE > FLOOR )); then
    relaxed=1; echo "$(date -u +%FT%TZ) relaxed memory floor ${MINFREE}%->${FLOOR}% and load ${MAX}->$(( MAX * 3 / 2 )) for pid $$ after ${waited}s: $label" >> $LOG; MINFREE=$FLOOR; MAX=$(( MAX * 3 / 2 ))
  fi
  if { [[ ${HEAVY_PRIORITY:-0} == 1 ]] || ! prio_waiting; } && healthy && shlock -p $$ -f $LOCK; then
    holding=1
    healthy && break                                    # still healthy: start
    rm -f $LOCK; holding=0                              # worsened: give the lock back, keep waiting
  fi
  sleep 15 & wait $! 2>/dev/null; (( waited += 15 ))   # interruptible: TERM takes effect at once
  if (( waited % 300 == 0 )); then
    healthy || { (( deferred++ )); echo "heavy.sh: deferring '$label': free $(free_pct)% load $(load1) (${waited}s)" >&2; }
    [[ -s $LOCK ]] && echo "heavy.sh: waiting for lock held by $(cat $LOCK 2>/dev/null) (${waited}s)" >&2
  fi
done
rm -f $PRIO.$$
[[ -x $HERE/orphans.sh ]] && ORPHAN_LOG=$LOG $HERE/orphans.sh --tagged-only --kill >/dev/null 2>&1   # leftovers of earlier jobs
echo "$(date -u +%FT%TZ) start pid $$ waited ${waited}s free $(free_pct)% load $(load1): $label" >> $LOG
setopt NO_BG_NICE                                       # we set the priority ourselves
# setpgrp: the job leads its own process group (pgid == its pid), so the whole group can be terminated at the end
IRON_OATH_HEAVY_JOB=$$ perl -e 'setpgrp(0,0); exec @ARGV or die "exec: $!"' nice -n 10 "$@" &
job=$!
wait $job; rc=$?
echo "$(date -u +%FT%TZ) end   pid $$ rc $rc free $(free_pct)%: $label" >> $LOG
exit $rc
