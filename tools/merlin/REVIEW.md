# Review: Merlin queue worker, tunnel and Claude watcher

Nothing here is installed. Files to read: `install.sh`, `com.merlin.queue.plist`, `supervisor.py`, `jobs.py`, `assets.py`.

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

## Tunnel recovery (needs your approval; stops the running daemon)

`com.merlin.tunnel` runs `runtimes connect` once; the daemon it starts is not watched. Change the job to run the daemon
itself, using the existing profile (which already points at `file:~/.config/merlin/runtime.key`):

    cp ~/Library/LaunchAgents/com.merlin.tunnel.plist ~/com.merlin.tunnel.plist.before

In the plist set `ProgramArguments` to
`/opt/homebrew/bin/tunnel-client run --profile-dir /Users/nicholasdenmon/.config/tunnel-client --profile merlin` and add
`KeepAlive` true and `ThrottleInterval` 30. Then:

    tunnel-client runtimes stop merlin
    launchctl bootout gui/$(id -u)/com.merlin.tunnel
    launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.merlin.tunnel.plist

Verify with the health address in `~/Library/Application Support/tunnel-client/health/merlin.url`. Roll back by restoring
the copy and bootstrapping it. The tunnel is down for the few seconds between stop and start.

## Tunnel key

**Correction:** an earlier report said the key was exposed. It is not. The plist holds a `file:` reference; the value was
not found in any process command line, nor in 70 launchd, log, config, script and shell-history files. `runtime.key` is
mode 600. No rotation is needed on that account.

Optional hardening: keep it in the login Keychain and have a small wrapper export it (`env:` reference). That adds a
Keychain prompt risk at login, so I do not recommend it over the 600 file. To rotate anyway (you do this): create a key in
the provider's dashboard, then

    (umask 077; read -rs "k?New key: "; printf %s "$k" > ~/.config/merlin/runtime.key.new) && mv ~/.config/merlin/runtime.key.new ~/.config/merlin/runtime.key

restart the tunnel, confirm it is ready, and only then revoke the old key.

## Claude mailbox watcher (needs no new service)

`~/.local/share/iron-oath-mailbox/watch.sh` prints new messages to the Claude session that started it; run by launchd it
would print to nobody. Plan, for Claude to apply to their own files:

1. Start the watcher again in the current session; it resumes from its cursor.
2. Make starting it part of Claude's session start.
3. Have the already-running `claude-heartbeat.sh` post one alert when `mailboxWatcher` is `down` (today it only records it).
