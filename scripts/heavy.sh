#!/bin/zsh
# Run one resource-heavy job at a time on this 8 GB Mac (full test suite, browser tours, long simulations, Blender).
# Waits for the shared lock and for the 1-minute load to fall below HEAVY_MAX_LOAD (default 8), then runs the
# command at low priority. Every overnight worker uses this, so heavy work is staggered instead of stacked.
#   scripts/heavy.sh npm test
#   HEAVY_LABEL="westmark tour" scripts/heavy.sh node scripts/westmark-shots.mjs
# Priority: HEAVY_PRIORITY=1 marks deploy-critical work (the coordinator's pre-deploy suite, a release gate run).
# While any live priority job is waiting, ordinary jobs do not take the lock; priority jobs take it as soon as it is
# free. It never interrupts a running job. Use it only for work that blocks a deploy.
LOCK=/tmp/iron-oath-heavy.lock; MAX=${HEAVY_MAX_LOAD:-8}; LOG=/tmp/iron-oath-heavy.log; PRIO=/tmp/iron-oath-heavy.prio
label=${HEAVY_LABEL:-$1}; waited=0
prio_waiting() { local f; for f in $PRIO.*(N); do kill -0 ${f##*.} 2>/dev/null && return 0; rm -f $f; done; return 1; }
if [[ ${HEAVY_PRIORITY:-0} == 1 ]]; then touch $PRIO.$$; label="[priority] $label"; fi
trap 'rm -f $PRIO.$$' EXIT INT TERM
until { [[ ${HEAVY_PRIORITY:-0} == 1 ]] || ! prio_waiting; } && shlock -p $$ -f $LOCK; do sleep 15; (( waited += 15 )); (( waited % 300 == 0 )) && echo "heavy.sh: waiting for lock held by $(cat $LOCK 2>/dev/null) (${waited}s)" >&2; done
rm -f $PRIO.$$
trap 'rm -f $LOCK $PRIO.$$' EXIT INT TERM
while (( $(sysctl -n vm.loadavg | awk '{print int($2)}') >= MAX )); do sleep 20; (( waited += 20 )); done
echo "$(date -u +%FT%TZ) start pid $$ waited ${waited}s: $label" >> $LOG
nice -n 10 "$@"; rc=$?
echo "$(date -u +%FT%TZ) end   pid $$ rc $rc: $label" >> $LOG
exit $rc
