# Trying the test suite on Colab

Purpose: find out whether the full test suite runs correctly on Google's machine, so it can stop using the Mac. Not yet proven.

- Uses only the public repository at one exact commit. No secrets, no world data, no private art.
- Needs no GPU. A plain CPU runtime is enough and uses fewer compute units.
- Drive must be connected in the notebook. The cell writes only to `MyDrive/Iron Oath/Merlin Cloud/Regression/`.

Paste this into one cell and run it:

```bash
%%bash
SHA=cc8320daca1dad941f5d937e4bacb2c3bb9d9c16
NODE=v22.12.0
OUT="/content/drive/MyDrive/Iron Oath/Merlin Cloud/Regression/$SHA"
[ -d /content/drive/MyDrive ] || { echo "Connect Drive first"; exit 1; }
set -e
mkdir -p "$OUT" /content/io && cd /content/io
curl -fsSLO https://nodejs.org/dist/$NODE/node-$NODE-linux-x64.tar.xz
curl -fsSL https://nodejs.org/dist/$NODE/SHASUMS256.txt | grep " node-$NODE-linux-x64.tar.xz$" | sha256sum -c -
tar xf node-$NODE-linux-x64.tar.xz; export PATH="$PWD/node-$NODE-linux-x64/bin:$PATH"
rm -rf repo && git init -q repo && cd repo
git fetch -q --depth 1 https://github.com/nicholasdenmon08-ux/iron-oath-broken-crown.git $SHA && git checkout -q FETCH_HEAD
[ "$(git rev-parse HEAD)" = "$SHA" ] || { echo "Wrong commit"; exit 1; }
if [ -f package-lock.json ]; then npm ci --ignore-scripts --no-audit --no-fund; else npm install --ignore-scripts --no-audit --no-fund; fi
set +e; START=$(date +%s); npm test > "$OUT/suite.txt" 2>&1; RC=$?
echo "commit $SHA exit $RC seconds $(( $(date +%s) - START )) node $(node -v) cpus $(nproc)" | tee "$OUT/result.txt"
grep -E "^(ℹ|#) (tests|pass|fail|skipped)" "$OUT/suite.txt" | tee -a "$OUT/result.txt"
sha256sum "$OUT/suite.txt" | tee -a "$OUT/result.txt"
```

It counts as proven only if the totals match the Mac's run of the same commit.
