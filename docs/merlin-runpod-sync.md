# Merlin artwork sync from RunPod (pod n9ifq18x3thwef)

A one-way, read-only, resumable pull of Merlin's artwork from the running RunPod pod into the local Merlin
vault. Nothing is uploaded to, deleted from or approved on the pod.

## Pieces

| Piece | Where |
|---|---|
| Sync script | `~/Downloads/merlin-bridge/merlin_runpod_sync.py` (outside the repo) |
| Dedicated key | `~/.ssh/merlin_artwork_ed25519` (private, 0600, never leaves the Mac). The `.pub` goes to the pod. Fingerprint `SHA256:+19ngl4SRuFR1P3iSqio1OwSBmsxhgwDb1LG7GkA+O0`, comment `merlin-artwork-sync`. |
| Pinned host key | `~/.ssh/known_hosts_merlin`, written only by `pin-host` after the fingerprint is confirmed |
| Config (no secrets) | `~/.config/merlin/runpod.json` (0600) |
| Destination | `~/Movies/Merlin Studios/Inbox/RunPod/{catalog,deliveries,art}` plus `ledger.json` |
| Schedule | LaunchAgent `com.merlin.runpod-sync`, every 30 minutes, low CPU and IO priority. Log: `~/Library/Logs/merlin-runpod-sync.log` |

## Pod side (Rowan)

The key should only be able to read the ComfyUI output folder. On the pod:

```sh
# 1. rrsync ships with rsync. Find it, or install the rsync package that provides it.
RRSYNC=$(command -v rrsync || ls /usr/share/doc/rsync/scripts/rrsync* /usr/bin/rrsync 2>/dev/null | head -1)
# 2. Append ONE line to /root/.ssh/authorized_keys (as root); replace <PUBLIC KEY> with the key Claude gave you.
echo "command=\"$RRSYNC -ro /workspace/runpod-slim/ComfyUI/output\",restrict <PUBLIC KEY>" >> /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
```

`restrict` disables port forwarding, agent forwarding, X11 and the interactive terminal. `rrsync -ro` refuses
writes and refuses anything outside the output folder.

Then send back the pod's **public IP** and the **external TCP port mapped to 22**. They are on the pod's Connect tab
under "SSH over exposed TCP". Do not use the `ssh.runpod.io` address: RunPod's SSH proxy does not carry rsync.

## Endpoint and host key (configured 2026-12-20)

- Endpoint: `root@103.196.86.92 -p 34196` (direct TCP, as confirmed by Rowan).
- Pod host key as seen from the Mac: ed25519 `SHA256:HrmfCE6fB4wqAykJ8zytSzx0jLPAZDxKDkVwHzXCb2M`.
- Host-key checking is strict. Sync refuses to run until the key is pinned.
- To pin it:
  1. Rowan runs `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the pod.
  2. If the result matches, run
     `python3 merlin_runpod_sync.py pin-host --fingerprint SHA256:HrmfCE6fB4wqAykJ8zytSzx0jLPAZDxKDkVwHzXCb2M`.
- If the delivery folder is the only path the key can reach, missing collections are reported and skipped. They
  never block the deliveries.

## Mac side (one edit)

Set `"ssh": "root@<IP> -p <PORT>"` in `~/.config/merlin/runpod.json`, then:

```sh
cd ~/Downloads/merlin-bridge
python3 merlin_runpod_sync.py check     # lists merlin/ through the restricted key
python3 merlin_runpod_sync.py sync      # first full pull. Later runs are automatic and incremental.
python3 merlin_runpod_sync.py status
```

## Guarantees

- **Order.** The catalogue is pulled first, so Merlin's published SHA-256 values can verify each artwork file.
- **Ledger.** Every file gets a SHA-256 in `ledger.json`, with `catalogueChecksum` set to true, false or null
  (null means Merlin published no checksum for that file).
- **Quarantine.** Files whose checksum disagrees with the catalogue, and files that are not art or catalogue
  records, are listed as quarantined. They are never deleted and never block the rest of the collection.
- **Changed files.** If a file changes on the pod, the old local copy moves to `.superseded/<time>/`. Its
  checksum is added to `history`, which revokes any earlier approval of those bytes.
- **Resuming.** Interrupted transfers resume from `.rsync-partial`. A lock prevents overlapping runs. The sync
  stops if less than 4 GiB of disk would remain free.
- **No deletions.** Files deleted on the pod remain on the Mac.
- **Approval.** Downloading is not approval. Rowan or Merlin approve, individually or in batches, through
  `merlin_cinematic.py` / `merlin_game.py`. Commercial-use rights come from Merlin's records, never from appearance.

## Revoking access

Delete the `merlin-artwork-sync` line from `/root/.ssh/authorized_keys` on the pod. To stop the schedule on the
Mac, run `launchctl bootout gui/$(id -u)/com.merlin.runpod-sync`.

## First transfer (2026-12-20)

- **Totals.** All 2,083 images are on the Mac and every one matches the SHA-256 in Merlin's `inventory.json`:
  2,082 PNGs in `art/` (2.9 GiB) plus `pilot_castle_00001_.png`, which sits in the pod's capitalised
  `Merlin/` folder and arrived only inside its delivery zip. Catalogue records take 33 MiB.
- **Zips.** All 23 delivery zips were verified member by member and then removed. The pod keeps the originals,
  and verified zips are excluded from later pulls.
- **Disk.** The vault folder `Inbox/RunPod` now takes 2.9 GiB, and 28 GiB of the disk remains free.
- **Quarantine.** Only four non-art files are quarantined (two `.py`, two `.log`).
- **Two fixes during the first run.**
  - The pod's `rrsync` refuses `--backup`, so the sync now pulls into staging with `--compare-dest` and moves
    any replaced copy to `.superseded/` itself.
  - Checksums are now matched by the path under `merlin/`, not by bare file name, because names repeat across
    folders. `python3 merlin_runpod_sync.py reverify` rechecks the ledger without downloading anything.

## Delegated review (Rowan or Merlin)

`merlin_runpod_review.py import` does checks only and approves nothing. It records:

- every file's checksum against Merlin's inventory;
- the generator, prompt and seed embedded in each PNG. All 2,082 were made with `flux1-schnell-fp8.safetensors`,
  which is under Apache-2.0 per its model card, and no LoRAs were used;
- a decode and size check;
- a perceptual hash. Near-duplicates are flagged only when the prompts are identical;
- burned-in lettering, found by macOS Vision on the device (`tools/textscan`);
- a proposed category and tags in the game's tag schema. A kingdom is tagged only where `regional-styles.js` is
  unambiguous: arid Arabian plateau → Yamamah, western Atlantic coast → Westmark, alpine highlands → Northreach.
  Northern pine coast, temperate river valley and fertile eastern plains are left for the reviewer.

**Result.** 1,933 images are clean, in 42 batches of up to 48: portraits 1,028, landscapes 375, settlements 293,
dialogue backgrounds 237. Another 155 are flagged for individual review:
- 98 have generated lettering;
- 48 dialogue scenes have no readable venue;
- 9 historical scenes have no readable event type.

**Sheets.** `~/Downloads/Merlin_Studios/iron-oath/cinematic/review/index.html` (local file).

**Accepting a batch.** Each acceptance records curation, provenance with the Apache-2.0 rights record, and one
delegated approval:

- Rowan, in a terminal:
  `python3 merlin_runpod_review.py accept-batch rp-portrait-001 --by Rowan [--reject SHA:reason] --confirm`.
- Merlin, through its MCP tools: `merlin_runpod_batches`, `merlin_runpod_batch_sheet(batch_id, page)` (24 images
  per page, positions p*24 + row*6 + col), then `merlin_runpod_accept_batch(batch_id, "Merlin", reject_numbers,
  confirm=True)`.
- Any other reviewer name is refused, and flagged items are never accepted by a batch.

**Deployment after acceptance.** `python3 merlin_cinematic.py deliver`, then in the game repository
`node scripts/merlin-cinematic-sync.mjs pull`. The game re-verifies everything, writes JPEG derivatives
(320/768 px) to `assets/cinematic`, and the result is committed and deployed. A rehearsal on a throwaway copy
accepted four test batches (192 images): all 192 delivered and all 192 imported, producing 28 MB of derivatives.
At that rate the whole clean set would be about 280 MB.
