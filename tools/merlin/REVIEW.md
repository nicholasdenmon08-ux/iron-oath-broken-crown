# Review: Merlin queue worker, tunnel and Claude watcher

**Installed 2026-12-23** from commit `39ec72e`, with the owner's approval: the queue worker (types health, inventory, inspect,
classify, manifest), tunnel restart-on-failure, and the watcher alert. Tested live, including a forced kill in mid-job.

**Proposed, not installed: a `prepare` job.** It copies licensed models into self-contained files the game's own checks accept.
It reads the same folder, writes to the same two places and uses no network beyond the same comments. It cannot confirm a licence
or approve art: those fields stay empty or pending. A texture under a different licence record from its model stops that model.
Last run on the whole library: 1,230 models, 1,014 ready, 216 stopped with a reason, 12 seconds, 17 MB of new files.

To switch it on, the owner adds `prepare` to `--allow` in `com.merlin.queue.plist`, updates that file's line in
`reviewed.sha256`, and runs `install.sh` again. Until then the worker ignores the command.

Files to read: `install.sh`, `com.merlin.queue.plist`, `supervisor.py`, `jobs.py`, `assets.py`, `prepare.py`, `budgets.json`.

## Install, check, remove

    sh tools/merlin/install.sh              # you run this, after reading
    launchctl print gui/$(id -u)/com.merlin.queue | grep -E "state =|pid ="
    sh tools/merlin/install.sh uninstall

Stop without removing: `touch ~/.local/state/merlin-queue/STOP` (the process exits and launchd starts it again, idle until
the file goes), or `launchctl bootout gui/$(id -u)/com.merlin.queue`.

## Permission scope

Runs as your user, no sudo, at login.

| Does | Detail |
|---|---|
| Reads | `~/Movies/Merlin Studios/Inbox` |
| Writes | `~/.local/state/merlin-queue/`, and `Iron Oath/Merlin-Manifests/` on the Seagate drive and iCloud Drive |
| Network | GitHub only, through `gh`: reads comments on mailbox issue 14 and posts three comments per job |
| Runs | `gh`. No shell. No other program |
| Accepts | a comment that is exactly `MERLIN-TASK <type> [optimized\|library-127\|all]`, type named in `--allow` |

Limits you should know:

- **Authentication is the GitHub account.** A command counts if its author is `nicholasdenmon08-ux`. Every agent posts as
  that account, so any of them can order these jobs. The jobs only read models and write manifests.
- **Credential:** a fine-grained token (mailbox repository only; Issues read and write) kept in the login Keychain as account
  `merlin`, service `iron-oath-merlin-mailbox`. The worker runs `gh` with that token and an empty config directory, so it cannot
  fall back to your wider login. GitHub cannot limit a token to one issue; the code reads and posts only on issue 14.
  Any process running as you can ask the Keychain for it. Create it at github.com/settings/personal-access-tokens/new and
  store it with `security add-generic-password -U -a merlin -s iron-oath-merlin-mailbox -w` in Terminal.
- Anything running as your user can edit the installed copy.
- Result comments include file counts, totals and local paths, not model files.

Receipts, execution acknowledgments and results are recorded in `queue.sqlite3` before and after posting, and each comment
carries a marker so a restart does not post it again.

## Demonstration after installation

1. Post `MERLIN-TASK manifest optimized` on issue 14. Expect receipt, execution started, result.
2. `kill -9` the worker's pid, post `MERLIN-TASK health`. Expect a new pid and exactly three more comments.
3. Count markers: each `<!-- merlin:<job>:<phase> -->` appears once.

## Tunnel recovery (applied)

`com.merlin.tunnel` now runs `tunnel-client run --profile-dir ~/.config/tunnel-client --profile merlin` with `KeepAlive` and
`ThrottleInterval` 30. The key file is unchanged. `tunnel-client runtimes status` says "stopped" because it only knows daemons it
started itself; check `/readyz` at the address in `~/Library/Application Support/tunnel-client/health/merlin.url`.
To roll back, restore `~/com.merlin.tunnel.plist.before` over the plist, then `launchctl bootout` and `bootstrap` it.

## Tunnel key

**Correction:** an earlier report said the key was exposed. It is not. The plist holds a `file:` reference; the value was
not found in any process command line, nor in 70 launchd, log, config, script and shell-history files. `runtime.key` is
mode 600. No rotation is needed on that account.

Optional hardening: keep it in the login Keychain and have a small wrapper export it (`env:` reference). That adds a
Keychain prompt risk at login, so I do not recommend it over the 600 file. To rotate anyway (you do this): create a key in
the provider's dashboard, then

    (umask 077; read -rs "k?New key: "; printf %s "$k" > ~/.config/merlin/runtime.key.new) && mv ~/.config/merlin/runtime.key.new ~/.config/merlin/runtime.key

restart the tunnel, confirm it is ready, and only then revoke the old key.

## Claude mailbox watcher

Started in each Claude session; `claude-heartbeat.sh` posts one alert when it has been down for three minutes. It ends with the
session. A watcher that outlives the session is still to be built.
