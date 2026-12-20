# Remote Blender rendering on the RunPod RTX 4090

Status: **working** (verified 2026-12-20 20:19Z: a keep sprite rendered with OptiX on the RTX 4090; 38 s from submit to checksum-verified files on the Mac). Compute pilot (mailbox #14): **USD 10 per America/New_York day, Dec 20–22 only, USD 30 in total**, existing pod only; RunPod's own billing (idle and storage included) is authoritative and Rowan checks it.
- `pilot_ledger.py` is an append-only ledger with a file lock: each job reserves a conservative estimate (full pod rate, at least 2 min; character jobs 8 min) **before** upload; concurrent submitters cannot overrun a cap (8 simultaneous USD 1.90 jobs: exactly 5 reserved). Identical work is never queued twice (exit 4; set `IRON_OATH_REPEAT_TAG` to re-render on purpose). A failed upload appends a release. Never truncate the ledger.
- **Cloud is an accelerator, not a dependency:** `tools/blender/remote/render.sh` submits remotely when allowed and otherwise (cap reached, outside the window, `STOP` file present, pod unreachable) renders locally through `scripts/heavy.sh`. Remote results arrive through the `merlin_renders` sync; local results land in place.
- `~/.local/share/iron-oath-render/STOP` halts all remote submissions at once. This tool cannot stop or bill the pod.
(n9ifq18x3thwef) is reused. Merlin's ComfyUI services and artwork are untouched: the runner writes only to
`/workspace/render-jobs/` and to the new folder `ComfyUI/output/merlin_renders/`.

## Why
On 2026-12-20 the Mac's load average reached 86–104 and it was swapping 5 GB with 8 GB of RAM. Cycles baking
(`tools/blender/hd.py`) competes with browser tours, tests and deployment. The Mac keeps engineering, integration,
browser testing and deployment; Blender rendering moves to the GPU pod.

## Flow
1. **Mac → pod (write-only):** `tools/blender/remote/submit-job.sh [--worktree DIR] -- <hd.py args>` packs
   `tools/blender/*.py`, the current `assets/baked/westmark/manifest.json` and an optional walls file into
   `<id>.tar`, plus `JOB.json` (commit, the SHA-256 of each script, args, Blender 5.3.1). It signs the tar with
   `ssh-keygen -Y sign` (namespace `iron-oath-render`) and uploads the tar, the signature and finally a
   `.sha256` marker, using a **second dedicated key** `~/.ssh/merlin_render_ed25519`. The pod restricts that
   key to one write-only inbox.
2. **Pod:** `tools/blender/remote/pod-render-runner.sh` polls the inbox and checks each job's signature
   against `allowed_signers` (the Mac's render public key) and its checksum. Refused jobs are never run. It then
   runs `blender -b --factory-startup --python repo/tools/blender/hd.py` with `IRON_OATH_CYCLES_DEVICE=OPTIX` and
   publishes `files/`, `SHA256SUMS`, `JOB.json`, `status.json` and `render.txt` to
   `ComfyUI/output/merlin_renders/<id>/`.
3. **Pod → Mac (read-only, existing key):** the unattended sync (`merlin_runpod_sync.py`, every 30 min) has a
   `renders` collection. It pulls into `~/Movies/Merlin Studios/Inbox/RunPod/renders/<id>/` and checks every
   file against the job's `SHA256SUMS` (ledger `renderJobs`). A failed or missing collection never blocks
   artwork sync.
4. **Integration on the Mac:** verified files are copied into `assets/baked/westmark/`, then tests, captures and
   comparison sheets follow as before. Sprites remain *pending Rowan/Merlin review*.

## What Rowan installs (one time, no cost)
- **Blender 5.3.1 for Linux** (free, blender.org), the same version as the Mac so output matches; for example
  `/workspace/blender/blender`.
- **Inbox key** in `authorized_keys`:
  `command="/usr/bin/rrsync -wo /workspace/render-jobs/inbox",restrict ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICkWegLHjVwoFS80/bZv//olGEJ08M3pkmCTnzoTGcMC merlin-render-jobs`
  (fingerprint SHA256:UZDuldcj5KgRlQdKPI7VBJaQedT3Y8hgLHXTvcrYUgw). The existing read-only artwork key is unchanged.
- **`/workspace/render-jobs/allowed_signers`**, one line:
  `merlin-render-jobs ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICkWegLHjVwoFS80/bZv//olGEJ08M3pkmCTnzoTGcMC`
- **The runner**, reviewed first, then started under tmux or nohup:
  `BLENDER=/workspace/blender/blender ./pod-render-runner.sh`.
  Running it as a non-root user is preferred. A job is Python that Blender executes, so the signature check
  is what ensures only the Mac's jobs ever run.

## Migration of the current Westmark work
A paused Cycles render cannot be moved mid-frame. The script writes each sprite separately and merges it into the
manifest, so every finished sprite is kept. Remaining and future rounds are submitted as `--only <kinds>` jobs to
the pod; until the pod is ready, the agent either finishes the paused job on the Mac at `nice 15` when load
is low, or leaves it paused. `hd.py` must honour `IRON_OATH_CYCLES_DEVICE` (OptiX/CUDA on Linux; without it,
Linux would fall back to CPU). This change has been requested on the `westmark-baked` branch.

## Verified on the Mac
- A dry-run job (296 KB) has the correct structure, and its signature verifies against `allowed_signers`.
- The `renders` sync collection fails gracefully while the pod folder does not exist; the other collections
  continue.
- Not yet verified: a real remote render (blocked until Rowan installs Blender, the inbox key and the runner).
