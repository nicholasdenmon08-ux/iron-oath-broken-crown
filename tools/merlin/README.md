# Merlin asset manifests and queue worker

Status 2026-12-23: the worker is installed from commit `39ec72e` and passed its live demonstration. The `prepare` job is newer and not installed.

- `assets.py`: deterministic GLB inspection, heuristic classes and licence records. Reads originals only.
- `prepare.py`, `budgets.json`: self-contained copies of licensed models, measured against the game's own budgets.
- `jobs.py`: per-agent queue keyed by mailbox message id, with retries, backoff and stale-job recovery.
- `supervisor.py`: polls for exactly `MERLIN-TASK inventory|inspect|classify|manifest|prepare [optimized|library-127|all]` or
  `MERLIN-TASK health` from the repository owner's account; posts receipt, execution and result once each; can start (never
  restarts) `com.merlin.mcp`, `media` and `tunnel` if down. Every agent shares that GitHub account.
- Tests: `python3 -m unittest test_merlin.py`; `python3 acceptance.py` (loads and removes a throwaway launchd job).
- Job types must also be named in `--allow`; starting other services is off unless `--recover-services`.
- Review before installing: `REVIEW.md`.
- After a reboot no LaunchAgent runs until someone logs in (FileVault is on).
- Only Merlin's lane runs. Claude's, Gravity's and Clive's execution acknowledgments must come from their own sessions.
- Claude's watcher (`~/.local/share/iron-oath-mailbox/watch.sh`) lives only as long as a Claude session, has no supervisor,
  and last reported 2026-12-23T14:56:46Z. It keeps its cursor, so the next session that starts it catches up.
