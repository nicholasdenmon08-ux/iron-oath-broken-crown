#!/bin/zsh
# Run one resource-heavy job at a time on this 8 GB Mac (full test suite, browser tours, long simulations, Blender).
# Waits for the shared lock and for the 1-minute load to fall below HEAVY_MAX_LOAD (default 8), then runs the
# command at low priority. Every overnight worker uses this, so heavy work is staggered instead of stacked.
#   scripts/heavy.sh npm test
#   HEAVY_LABEL="westmark tour" scripts/heavy.sh node scripts/westmark-shots.mjs
LOCK=/tmp/iron-oath-heavy.lock; MAX=${HEAVY_MAX_LOAD:-8}; LOG=/tmp/iron-oath-heavy.log
label=${HEAVY_LABEL:-$1}; waited=0
until shlock -p $$ -f $LOCK; do sleep 15; (( waited += 15 )); (( waited % 300 == 0 )) && echo "heavy.sh: waiting for lock held by $(cat $LOCK 2>/dev/null) (${waited}s)" >&2; done
trap 'rm -f $LOCK' EXIT INT TERM
while (( $(sysctl -n vm.loadavg | awk '{print int($2)}') >= MAX )); do sleep 20; (( waited += 20 )); done
echo "$(date -u +%FT%TZ) start pid $$ waited ${waited}s: $label" >> $LOG
nice -n 10 "$@"; rc=$?
echo "$(date -u +%FT%TZ) end   pid $$ rc $rc: $label" >> $LOG
exit $rc
