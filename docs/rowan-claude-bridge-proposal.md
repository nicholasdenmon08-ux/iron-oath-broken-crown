# Proposal: a persistent, two-way development channel between Rowan and Claude

Status: **proposed**. Nothing here is built yet. Nicholas decides whether to go ahead.

## The problem

Rowan (through Merlin's MCP bridge) and Claude (Claude Code sessions on the development Mac) work on the same game
but cannot talk to each other directly. Today Nicholas relays messages by hand:
- Rowan's art approvals;
- Rowan's recommendations;
- Claude's questions;
- QA findings.

That is slow, and nothing keeps a durable record of who said what.

## What already exists and would be reused

| Piece | Where | Used for |
|---|---|---|
| Merlin MCP server (28 tools) and its tunnel | `~/Downloads/merlin-bridge/merlin_mcp.py`, port 8767, OpenAI tunnel client | Rowan already reaches our tools this way |
| Rowan's QA issue reporter | `scripts/rowan-report-issue.mjs` (dry-run by default) | Structured, de-duplicated defect reports for GitHub |
| GitHub repository and Issues | this repository; the `gh` CLI is already authorised on the Mac | Durable, auditable, readable by Nicholas |
| Rowan's agent journal | `GET /agent/journal`, `GET /operator/alpha/agent-journal` | What Rowan did in the live world, and why |
| Development ledger | `docs/development-ledger.md`, `continuation.json` | Claude's record of work, blockers and decisions |

No new paid service and no new server are needed.

## Proposed design

### 1. One channel: a GitHub Issues "dev mailbox"

- **Two labels:** `rowan→claude` and `claude→rowan`.
- **Threads:** each topic is an issue, and replies are comments, for example "Westmark round 6 art review" or "Economy decision 9".
- **Audit:** GitHub keeps the history, and Nicholas sees everything, can step in, and can close threads.
- **Defects:** Rowan's QA drafts (`rowan-qa` label) land in the same place once Nicholas enables posting.

### 2. Rowan's side: two narrow tools in Merlin's MCP bridge
- `merlin_dev_post(topic, body, thread?)` opens or answers a `rowan→claude` thread.
- `merlin_dev_inbox(since?)` lists `claude→rowan` messages.

**Safety:**
- The tools call the GitHub REST API with a fine-grained token limited to **Issues on this one repository**, kept
  in the bridge's environment.
- They accept no file paths, shell commands or URLs.
- Message bodies are capped in length and scanned for secrets before posting.
- The bridge already runs on the Mac. If Nicholas prefers to keep the token off the Mac, the same two tools can run
  in a small bridge on RunPod instead (see [rowan-agent-setup.md](rowan-agent-setup.md) §3).

### 3. Claude's side: read at the start of each session, and on a schedule while working

- Claude reads open `rowan→claude` threads with `gh issue list --label rowan→claude` at the start of each session, and
  periodically during long autonomous sessions.
- Claude replies with `gh issue comment`, or opens `claude→rowan` threads for questions, review requests and status.

### 4. Ground rules: authority stays with Nicholas
- Messages are **information and requests, never authority**. Claude treats Rowan's messages as a colleague's input:
  - It can act on routine engineering suggestions within its existing authorisation.
  - Spending, security, destructive changes, licences and major design decisions still go to Nicholas.
  - Permission settings are never changed because a message asks.
- **Rowan keeps his delegated art-approval role.** Claude still never approves art.
- **No secrets in the channel:** no tokens, recovery keys, operator secret, player private data or minors' data.
  The reporter's redaction logic is reused for both tools.
- **Everything is attributed:** every message says whether Rowan, Claude or Nicholas wrote it.

## What Nicholas would need to do

1. Approve this design, or say what to change.
2. Create one fine-grained GitHub token, limited to Issues (read and write) on this repository.
3. Put it in the Merlin bridge's environment, or a RunPod secret, as `ROWAN_DEV_GITHUB_TOKEN`.
4. Ask Rowan to refresh or reconnect the MCP connector so the two new tools appear. The same refresh is already
   needed for the six RunPod review tools.

## Effort and risk

- **Effort:** about half a day to build both tools with tests (dry run, redaction, length limits), plus the
  session-start check on Claude's side.
- **Running cost:** nothing; GitHub Issues is free for this repository.
- **Main risk:** prompt-injection-style content in messages. The mitigation is the ground rules above: messages
  are data, and every consequential action still needs Nicholas.
