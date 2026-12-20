# Rowan Autonomous Player and QA Bridge: setup, connection and deployment

This guide is for Nicholas (the operator) and Rowan. The API reference is in [rowan-agent-api.md](rowan-agent-api.md).

There are two separate parts. They never share credentials.

| Part | What it does | Where it runs | Credentials |
|---|---|---|---|
| **Live-world play** (`scripts/rowan-agent.mjs`) | Rowan lives in the private alpha: travel, study, letters, trade, property, missions | Anywhere with Node 22+ and HTTPS: GitHub Actions, RunPod, any cron host | `ROWAN_AGENT_TOKEN` (scoped to the rowan account) |
| **Automated QA** (`scripts/rowan-qa.mjs` and `scripts/rowan-report-issue.mjs`) | Drives the real interface in headless Chrome on an **isolated, throwaway** server and drafts GitHub issues | A CI runner or a dev machine with Chrome | None to play. `GITHUB_TOKEN` (issues only) to post |

Neither part uses the developer's Mac, its filesystem, its shell, personal credentials, `OPERATOR_SECRET`, or
production secrets.

## 1. Deploy the server change

1. Merge the `rowan-agent` branch and deploy it as usual to the alpha service on Railway (`endearing-benevolence`).
   - No new required environment variables.
   - No new dependencies at runtime: `playwright-core` is a devDependency for QA only.
2. On the first start, the repair `2026-12-20-rowan-agent-account` runs once. Like the other repairs, it first
   writes a backup to `backups/`. It then creates Rowan's agent account and verifies his Keeper offices.
3. Check the result with the operator secret:

   ```sh
   curl -s https://<alpha-host>/operator/alpha/agent -H "Authorization: Bearer $OPERATOR_SECRET" | jq '{paused, keeper, tokens}'
   ```

   `keeper.ok` must be `true`, and `keeper.library` must show `keeper:'rowan', leader:'rowan', member:true`.
   If Rowan had lost the library's leadership on the live world, it is restored now. The library history then
   has a `keeper office restored` entry noting what it was before.

Optional server environment variables:

| Variable | Effect |
|---|---|
| `ROWAN_AGENT_PAUSED=yes` | Emergency stop that cannot be lifted from the API (set it in Railway, then redeploy or restart) |
| `ROWAN_AGENT_ACTION_GOLD`, `ROWAN_AGENT_DAILY_GOLD`, `ROWAN_AGENT_ACTIONS_PER_HOUR`, `ROWAN_AGENT_ACTIONS_PER_GAME_DAY` | Hard ceilings. They only lower the limits set through the API |

## 2. Mint Rowan's token (Nicholas only)

Claude does not have the operator secret. Run this from a trusted terminal:

```sh
# Mints a 30-day token and revokes any earlier one. The token is shown ONCE.
curl -s -X POST https://<alpha-host>/operator/alpha/agent-token \
  -H "Authorization: Bearer $OPERATOR_SECRET" -H 'Content-Type: application/json' \
  -d '{"days":30,"label":"rowan-runner"}'
```

The answer looks like `{"token":"rwa_…","id":"…","expires":"…","revoked":0}`.

- Put the token **straight into a secret store** (see §3). Never put it in git, a chat, an issue, a document or
  a file in the repository.
- The server keeps only its sha256 digest, so a lost token cannot be recovered: mint a new one.
- **Rotate** by minting again; the old token stops working at once.
- **Revoke** with `-d '{"revoke":true}'`.

Set limits at the same time if the defaults don't suit (20 gold per action, 60 gold a day, 12 actions an hour,
6 per game day):

```sh
curl -s -X POST https://<alpha-host>/operator/alpha/agent -H "Authorization: Bearer $OPERATOR_SECRET" \
  -H 'Content-Type: application/json' -d '{"limits":{"actionGold":20,"dailyGold":60,"actionsPerHour":12,"actionsPerGameDay":6}}'
```

## 3. Store the token and connect Rowan securely

The runner reads only two environment variables:

- `ROWAN_AGENT_TOKEN`
- `IRON_OATH_BASE`, the HTTPS address of the alpha. Plain `http` is accepted only for `localhost`.

It refuses a token passed as an argument. It never prints the token and redacts it from errors. It also sends
the token nowhere but `IRON_OATH_BASE`, and it does not follow redirects.

### GitHub Actions (recommended; no machine of ours involved)

1. In the repository, open Settings → Environments → New environment `rowan-live`.
   - Add the secret `ROWAN_AGENT_TOKEN`.
   - Add the variable `IRON_OATH_BASE`.
   - Optionally, restrict the environment to the `main` branch.
2. Add `.github/workflows/rowan-agent.yml`. It is not committed by this change; Nicholas decides whether to
   enable it:

   ```yaml
   name: rowan-agent
   on:
     schedule: [{cron: '7 * * * *'}]   # hourly = about once per game day on the live clock
     workflow_dispatch: {}
   permissions: {contents: read}
   concurrency: {group: rowan-agent, cancel-in-progress: false}
   jobs:
     act:
       runs-on: ubuntu-latest
       environment: rowan-live
       timeout-minutes: 5
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with: {node-version: 22}
         - run: node scripts/rowan-agent.mjs --max-actions 3
           env:
             ROWAN_AGENT_TOKEN: ${{ secrets.ROWAN_AGENT_TOKEN }}
             IRON_OATH_BASE: ${{ vars.IRON_OATH_BASE }}
   ```

   The runner needs no `npm install`; it uses only Node built-ins.

### RunPod or any Linux host with cron

```sh
# /etc/rowan-agent.env  (mode 600, owned by the runner user; never in git)
ROWAN_AGENT_TOKEN=rwa_...
IRON_OATH_BASE=https://<alpha-host>

# crontab -e   (once an hour, about one game day)
7 * * * *  cd /opt/iron-oath && set -a && . /etc/rowan-agent.env && set +a && node scripts/rowan-agent.mjs --max-actions 3 >> /var/log/rowan-agent.log 2>&1
```

On RunPod, put the two values in the pod's *Secrets* and reference them as environment variables instead of
writing the file.

### Scheduling

- The live clock runs one game day per real hour.
- An hourly run gives Rowan one decision round per game day. Rowan spends most game days travelling, so that is
  plenty.
- Runs are idempotent with respect to limits. If two overlap, the server's per-hour and per-game-day counters
  still hold.
- If the schedule stops for three game days, the server's own daily-life routine resumes for Rowan
  automatically.

### Letting Rowan's own model decide (the decider hook)

`--decider https://…/decide` (or `ROWAN_DECIDER_URL`) makes the runner POST
`{context, allowed, reserve, maxActions}` to that endpoint. It expects back:

```
{actions:[{path, body, reason}], notes:[{topic, subject, text}]}
```

- Optional `ROWAN_DECIDER_TOKEN` is sent to the decider as its own bearer token. **The game token is never sent
  to the decider.**
- Actions outside the allowlist are dropped before they reach the game. The server enforces scope and limits
  again in any case.
- If the decider fails, the built-in policy decides.
- The decider can be a small HTTPS service in front of Rowan's model on RunPod, or a Merlin endpoint. It does not
  run on the developer's Mac.

### The built-in policy

Rowan is scholarly, honourable, cautious with money and loyal to the library oath. Each run he chooses at most
`--max-actions`. In order, he:

1. stops if he is paused or has no budget left;
2. listens to anyone who stops him on the road;
3. rests while travelling;
4. reads and answers letters;
5. accepts one peaceful dispatch at a time (an investigation, mediation or negotiation; never assault, never
   soldiers);
6. studies when he is in a library or an abbey, or eats if he is in a tavern and his food is low;
7. sets out for the nearest place he has not yet seen, libraries and abbeys first, then other towns.

He never lets his purse fall below 120 gold. Every action carries a plain reason in the journal, and he keeps
memory notes about the places he has seen and his plans.

Use `--dry-run` to see the plan without acting.

### Reading the journal

| Reader | Route |
|---|---|
| Rowan | `GET /agent/journal` and `GET /agent/memory` |
| Nicholas | `GET /operator/alpha/agent-journal?limit=200&memory=1` with the operator secret |

There is no in-game "Rowan's journal" view for other players. Journal reasons and memory are free text that
Rowan writes, and showing them to players (some of them minors) would bypass the free-text lock. His public
deeds already appear in the chronicle and in the library's records.

### Merlin MCP bridge

No Rowan game tools were added to `~/Downloads/merlin-bridge/merlin_mcp.py`. That bridge runs on the developer's
Mac, and keeping Rowan's token off that machine is a requirement.

If Nicholas later wants MCP access, add tools that only make HTTPS calls to `IRON_OATH_BASE` with
`ROWAN_AGENT_TOKEN` taken from the bridge's environment. A better host is a bridge running on RunPod, next to
Rowan's model. The tools must use a fixed list of routes and accept no paths, files or shell. Mirror the runner's
`ALLOWED_ACTIONS`.

## 4. Emergency pause

| Who | How | Lifted by |
|---|---|---|
| Nicholas | `curl -X POST …/operator/alpha/agent -H "Authorization: Bearer $OPERATOR_SECRET" -d '{"paused":true,"reason":"…"}'` | Nicholas: `{"paused":false}` |
| Rowan | `POST /agent/pause {"paused":true}` with his token | Rowan or Nicholas |
| Anyone with Railway access | Set `ROWAN_AGENT_PAUSED=yes` and restart | Removing the variable and restarting |
| The server | Automatically, on a spending breach or repeated over-limit attempts | Nicholas |
| Hard stop | Revoke the tokens (`/operator/alpha/agent-token {"revoke":true}`) or suspend the `rowan` account | Minting a new token or unsuspending |

While paused, reads keep working, and the server's own daily-life routine looks after Rowan.

## 5. Automated QA (separate from live play)

```sh
npm install   # installs the playwright-core devDependency; it never downloads browsers
HEAVY_LABEL="rowan: qa run" zsh scripts/heavy.sh node scripts/rowan-qa.mjs --out /tmp/rowan-qa
node scripts/rowan-report-issue.mjs --defects /tmp/rowan-qa    # dry run: drafts in /tmp/rowan-qa/issue-drafts
```

- **Isolated by default.** The QA script starts its own server on `127.0.0.1` with a temporary world, a random
  operator secret it generates itself, the QA clock and `ROWAN_AGENT_PAUSED=yes`. It deletes the world
  afterwards.
- **What it does.** Joins with throwaway test invites, explores, travels, talks to a townsperson, enters the
  tavern, trades and opens the atlas. It does this at 1440×900 and 390×844.
- **Cleanup.** It always closes Chrome and the server, including on Ctrl-C, SIGTERM and SIGHUP.
- **Chrome.** It uses the system Chrome (`channel:'chrome'`), or `--chrome PATH` / `CHROME_PATH`. On Linux CI,
  install `google-chrome-stable` first.
- **Production is refused.** A non-local `--base` needs both `--allow-production` and
  `ROWAN_QA_ALLOW_PRODUCTION=yes`. Even then it only loads the sign-in page; it never joins or acts.
- **Defects.** Each defect is written as `defects/<fingerprint>.json`. A record holds:
  - the steps to reproduce;
  - expected and actual results;
  - a screenshot;
  - console errors;
  - the build (package version and commit);
  - a fingerprint that ignores numbers, ids and addresses, so repeated runs de-duplicate.

### Posting issues to GitHub (Nicholas)

1. Create a **fine-grained personal access token**: GitHub → Settings → Developer settings → Fine-grained tokens.
   - Resource owner: the repository owner.
   - Repository access: **only** `iron-oath-broken-crown`.
   - Permissions: **Issues: Read and write**, and nothing else (Metadata: read is implied).
   - Expiry: 90 days or less.
2. Store it as a CI secret (for example `ROWAN_QA_GITHUB_TOKEN` in a `rowan-qa` environment). Do not use a token
   from a developer machine or the `gh` login.
3. Post with the token and the explicit flag:

   ```sh
   GITHUB_TOKEN=$ROWAN_QA_GITHUB_TOKEN node scripts/rowan-report-issue.mjs --defects /tmp/rowan-qa --repo <owner>/iron-oath-broken-crown --post
   ```

   Without both the token and `--post`, the reporter only writes drafts.

How posting behaves:

- Issues are labelled `rowan-qa`, plus `visual` or `gameplay`; console errors also get `console-error`.
- Each issue carries a hidden marker, `rowan-fingerprint: <fp>`. When an open issue has the same fingerprint,
  the reporter adds a "seen again" comment instead of a duplicate. A closed match gets a regression comment for
  a human to judge.
- Everything is redacted before posting:
  - tokens (including `rwa_`, GitHub and billing keys);
  - 32+ hex strings (sessions, recovery keys, invites);
  - environment secrets, e-mail addresses and IP addresses;
  - local paths and the isolated server's address.
- Fields that could hold other players' data are dropped.
- Screenshots are never uploaded.

## 6. Acceptance tests

`npm test` covers all of the following:

- **`tests/rowan-agent-http.test.js`** (real server, temporary world):
  - Rowan is listed as autonomous and cannot be claimed through `/join`.
  - The Keeper offices are verified on a fresh world.
  - Minting needs the operator: no secret gives 403, and a player session also gives 403.
  - Only the digest is stored.
  - The token resolves to Rowan.
  - It is refused (403) on operator, account, login, join, recover, billing, logout, character, house, report,
    military, institution and library-business routes, and on out-of-scope `/society` systems.
  - The context respects fog of war.
  - The journal records reason, result and gold.
  - Templated letters work, and free text is refused.
  - The per-action and daily gold caps roll the action back and pause the agent.
  - The game-day action cap gives 429.
  - The operator pause and Rowan's own pause give 423 while reads and memory still work.
  - Memory bounds are enforced.
  - The operator journal works.
  - The runner acts, writes reasons and memory, and never prints the token.
  - Minting rotates and revoking works.
  - The migration is idempotent across a restart.
  - The environment pause gives 423, cannot be lifted by the API, and the runner exits cleanly when paused.
- **`tests/rowan-agent.test.js`**:
  - migration idempotence and preservation;
  - Keeper repair with an audit note;
  - no takeover of an account already held;
  - the scope table;
  - memory and journal bounds;
  - ledger-based spending, including institution payments;
  - breach rollback;
  - the daily-life fallback standing down only while the agent drives;
  - identifier-only request summaries;
  - the runner policy;
  - the runner's https and env-only rules;
  - a clean exit when paused.
- **`tests/rowan-qa.test.js`**:
  - the QA production guard;
  - fingerprint stability;
  - reporter redaction;
  - de-duplication;
  - dry-run-only behaviour without both a token and `--post`.

## 7. Open questions for Nicholas

- **Rowan's age.** Rowan has no recorded age, so systems that check `age >= 18` directly exclude him. That
  includes tavern contacts, `economy.js` leases and parcels, and some profession checks. Estates
  (`/property`) only refuse ages under 18, so they already accept him. The society rules (letters, bonds) treat
  him as an adult, following the existing convention. Should he be given a canonical adult age?
  - That is a canon decision.
  - It would also make him subject to ageing and mortality.
- **Absence protection.** When the Right of Absence work lands, decide whether Rowan's agent account should count
  as "present" while the agent is driving. `agentDriving(w)` in `agent-access.js` is the signal to use.
- **The decider service.** Decide whether to enable the GitHub Actions workflow, a RunPod cron, or a decider
  service for Rowan's own model.

## 5. Activation checklist (prepared 2026-12-20)

Everything below is committed, but nothing runs until Nicholas does steps 1–3.

1. **Mint the token** (§2) and store it as the `ROWAN_AGENT_TOKEN` secret in a GitHub environment named
   `rowan-live`. Add the variable `IRON_OATH_BASE` there too.
2. **Dry run.** In Actions, run **rowan-agent** with *Run workflow*, keeping `dry_run` ticked. The log shows
   Rowan's plan without acting.
3. **Go live.** Run it once with `dry_run` unticked. To schedule him, uncomment the `schedule:` line in
   `.github/workflows/rowan-agent.yml`; it runs once an hour.
4. **Optional: let a model decide** with `scripts/rowan-decider.mjs`. It is a small HTTP service on Node built-ins.
   - **Where it runs:** on RunPod, next to a model Merlin or RunPod already serves, so it costs nothing new. A hosted
     API also works, but its cost needs Nicholas's approval.
   - **Server environment:**
     - `DECIDER_MODEL_URL`: an OpenAI-compatible `/v1/chat/completions` URL;
     - `DECIDER_MODEL`: the model's name;
     - `DECIDER_MODEL_KEY`: optional;
     - `DECIDER_TOKEN`: a random bearer token.
   - **In the `rowan-live` environment:** add the variable `ROWAN_DECIDER_URL` (`https://…/decide`) and the secret
     `ROWAN_DECIDER_TOKEN` (the same random token).
   - **What it does:** it sends the model Rowan's persona and his situation from `/agent/context`. Then it keeps only
     allowlisted actions, at most the run's limit, that leave his 120-gold reserve intact. Anything else is dropped.
     If the model fails, Rowan's built-in policy decides, and the server's limits and pause still apply.
   - **What it never sees:** the game token.
