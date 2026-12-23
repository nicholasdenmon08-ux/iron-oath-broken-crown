#!/bin/sh
# Install or remove the Merlin queue worker for this user. Touches only com.merlin.queue and its own two folders. No sudo.
#   sh install.sh             check the reviewed files, copy them and load the LaunchAgent
#   sh install.sh uninstall   unload and remove the LaunchAgent and the installed code (queue history and manifests stay)
set -eu
SRC=$(cd "$(dirname "$0")" && pwd)
LABEL=com.merlin.queue
APP="$HOME/.local/share/merlin-queue"
STATE="$HOME/.local/state/merlin-queue"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if [ "${1:-}" = uninstall ]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST" "$APP/assets.py" "$APP/jobs.py" "$APP/supervisor.py" "$APP/prepare.py" "$APP/budgets.json"
  rm -rf "$APP/__pycache__"
  rmdir "$APP" 2>/dev/null || true
  echo "removed $LABEL; history and manifests are still in $STATE"
  exit 0
fi
[ -z "${1:-}" ] || { echo "usage: sh install.sh [uninstall]" >&2; exit 2; }

(cd "$SRC" && shasum -a 256 -c reviewed.sha256)   # stops if anything differs from what was reviewed
plutil -lint "$SRC/$LABEL.plist"
# The token is read from the Keychain and never printed. It must be fine-grained, reach the mailbox and nothing else private.
TOKEN=$(security find-generic-password -a merlin -s iron-oath-merlin-mailbox -w 2>/dev/null) || { echo "no token in the Keychain (see REVIEW.md)" >&2; exit 1; }
case "$TOKEN" in github_pat_*) ;; *) echo "the stored token is not a fine-grained token" >&2; exit 1;; esac
EMPTY=$(mktemp -d)
ask() { env GH_TOKEN="$TOKEN" GH_CONFIG_DIR="$EMPTY" /opt/homebrew/bin/gh api "$1" >/dev/null 2>&1; }
ask "repos/nicholasdenmon08-ux/iron-oath-dev-mailbox/issues/14" || { echo "the token cannot read the mailbox issue" >&2; exit 1; }
# Listing collaborators needs access to the repository itself, so a public repository does not answer it for a mailbox-only token.
if ask "repos/nicholasdenmon08-ux/iron-oath-broken-crown/collaborators"; then echo "the token reaches the game repository; narrow it to the mailbox" >&2; exit 1; fi
unset TOKEN; rm -rf "$EMPTY"
mkdir -p "$APP" "$STATE"
chmod 700 "$STATE"
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
cp "$SRC/assets.py" "$SRC/jobs.py" "$SRC/supervisor.py" "$SRC/prepare.py" "$SRC/budgets.json" "$APP/"
rm -f "$STATE/STOP"
cp "$SRC/$LABEL.plist" "$PLIST"
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "loaded $LABEL"
