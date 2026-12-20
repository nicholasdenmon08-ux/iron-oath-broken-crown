#!/usr/bin/env python3
"""Compute-pilot ledger for remote render jobs (append-only; every change is one locked append).

Authorisation (mailbox #14, 2026-12-20): at most USD 10 per America/New_York day, Dec 20-22 only, USD 30 in total,
existing RTX 4090 pod only. This ledger is a conservative ESTIMATE; RunPod's own wall-clock billing (idle and storage
included) is authoritative and is checked by Rowan, who has account access.

  pilot_ledger.py reserve <ledger> <job-id> <dedupe-key> <usd>   exit 0 reserved, 3 refused (fall back locally), 4 duplicate
  pilot_ledger.py release <ledger> <job-id> <reason>             the job never reached the pod: frees its reservation
  pilot_ledger.py status  <ledger>
Never edit or truncate the ledger by hand; append a release instead.
"""
import fcntl, json, os, sys, time
from datetime import datetime, date
from zoneinfo import ZoneInfo

TZ = ZoneInfo('America/New_York')
DAILY = float(os.environ.get('IRON_OATH_PILOT_DAILY_USD', 10))
TOTAL = float(os.environ.get('IRON_OATH_PILOT_TOTAL_USD', 30))
FIRST, LAST = date(2026, 12, 20), date(2026, 12, 22)


def read(f):
    f.seek(0)
    return [json.loads(l) for l in f.read().splitlines() if l.strip()]


def totals(rows, today):
    released = {r['id'] for r in rows if r.get('type') == 'release'}
    live = [r for r in rows if r.get('type', 'reserve') == 'reserve' and r['id'] not in released]
    def local_date(r):  # rows written before this helper existed carry only a UTC 'submitted' stamp
        if r.get('localDate'):
            return r['localDate']
        return datetime.strptime(r['submitted'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=ZoneInfo('UTC')).astimezone(TZ).date().isoformat()
    day = sum(r['chargedUsd'] for r in live if local_date(r) == today.isoformat())
    return live, round(day, 4), round(sum(r['chargedUsd'] for r in live), 4)


def main():
    cmd, path = sys.argv[1], sys.argv[2]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'a+') as f:
        fcntl.flock(f, fcntl.LOCK_EX)  # atomic across concurrent submitters
        rows = read(f)
        now = datetime.now(TZ)
        today = now.date()
        live, day, total = totals(rows, today)
        stamp = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        if cmd == 'status':
            print(json.dumps({'localDate': today.isoformat(), 'dayUsd': day, 'dailyCap': DAILY, 'totalUsd': total,
                              'totalCap': TOTAL, 'window': f'{FIRST}..{LAST}', 'liveJobs': len(live)}))
            return 0
        if cmd == 'release':
            f.write(json.dumps({'type': 'release', 'id': sys.argv[3], 'reason': sys.argv[4], 'at': stamp}) + '\n')
            return 0
        job, key, usd = sys.argv[3], sys.argv[4], float(sys.argv[5])
        if any(r.get('dedupeKey') == key for r in live):
            print(f'duplicate: an identical job is already reserved ({key[:12]})')
            return 4
        why = None
        if not (FIRST <= today <= LAST):
            why = f'outside the authorised window {FIRST}..{LAST} (America/New_York)'
        elif day + usd > DAILY:
            why = f'daily cap USD {DAILY} would be exceeded (today USD {day})'
        elif total + usd > TOTAL:
            why = f'total cap USD {TOTAL} would be exceeded (so far USD {total})'
        if why:
            print(f'refused: {why}')
            return 3
        f.write(json.dumps({'type': 'reserve', 'id': job, 'dedupeKey': key, 'chargedUsd': usd, 'localDate': today.isoformat(),
                            'at': stamp, 'basis': 'conservative estimate at full pod rate'}) + '\n')
        print(f'reserved USD {usd} (today USD {round(day + usd, 4)} of {DAILY}; total USD {round(total + usd, 4)} of {TOTAL})')
        return 0


if __name__ == '__main__':
    sys.exit(main())
