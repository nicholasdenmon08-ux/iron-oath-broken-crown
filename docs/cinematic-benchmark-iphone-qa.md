# Cinematic benchmark: iPhone QA checklist and URL plan (lane #26, PROVISIONAL)

This document explains how to test the benchmark scene on Nicholas's iPhone.

**Owner decision, 2026-12-21:** the benchmark's real-device QA runs on Nicholas's iPhone, when it is available.

**Ground rules:**
- **This is not a deployment.** The benchmark runs on the development Mac and is reached over the same private Wi-Fi network, only while a script runs.
- It uses a temporary world with one disposable fixture character.
- When you stop the script, it deletes that world.
- Nothing is published, and nothing touches the live alpha.

## 1. Start the benchmark (on the Mac, one person)

1. Connect the Mac and the iPhone to the **same private Wi-Fi network**. Don't use a public or guest network.
2. Run the start command in the benchmark worktree (`iron-oath-wt-benchmark`):
   - **Golden-hour light:** `node scripts/benchmark-serve.mjs --light golden`
   - **Overcast light:** use `--light overcast` instead.

   The script prints four links.
3. Run it outside the heavy-job gate. It is a single light server; the iPhone does the rendering.

## 2. The URL plan

The first link signs the iPhone in to the fixture world. The sign-in token travels after a `#` in the link. That part of a link never reaches the server or its logs, and the page removes it as soon as it has stored it.

Every page shows a red-edged stamp: **"PROVISIONAL — not accepted"**. The stamp also shows the tier, station, server hour, weather and progress.

| # | Link (path and query) | What it is for |
|---|---|---|
| 1 | `/dev/benchmark/?tier=standard&station=S3&measure=1#t=…` | Sign in, then a 10-second fixed fly-through. The result stays on screen. |
| 2 | `/dev/benchmark/?tier=standard&station=S6&freeze=1` | Close-up view of a figure (character): materials and face lighting. |
| 3 | `/dev/benchmark/?tier=high&station=S3&measure=1` | Stress test: the desktop "High" tier, run on the phone. |
| 4 | `/dev/benchmark/?tier=standard&station=S2&freeze=1` | Establishing view from the castle wall: distance haze and skyline. |

**The Mobile and Performance tiers aren't built yet.** They come next, and they will appear as `tier=mobile` and `tier=performance` in the same links. Until then, links 1 and 3 give the **first real-phone numbers** for the Standard and High tiers.

**WebGPU isn't tested on the phone.** WebGPU (the newer browser graphics system) only works on secure (HTTPS) pages, and these local links are plain HTTP. The Cinematic tier is desktop-only by owner decision anyway.

## 3. Checklist for each test session

Fill in one copy of this list each time you test.

### 3.1 Device and conditions
- [ ] iPhone model and iOS version (Settings → General → About)
- [ ] Battery level (%) and whether Low Power Mode is off
- [ ] Phone at room temperature, not charging
- [ ] Safari, with no other tabs playing video

### 3.2 Engineering readings (from link 1 and link 3)

Write down the on-screen **MEASURED** line exactly as shown:
- [ ] Median frame time and p95 frame time (the slowest 5 % of frames), in milliseconds
- [ ] Mean frames per second (fps)
- [ ] Percentage of frames over budget
- [ ] Draw calls and triangles (the amount the phone has to draw each frame)
- [ ] Estimated texture memory (MB)
- [ ] PASS or FAIL. This judges **engineering only**; it is never an artistic verdict.

Then:
- [ ] Repeat link 1 after **5 minutes** of keeping the page open, to see whether the phone slows down as it heats up. Also note whether the phone feels warm.
- [ ] Any crash or reload. If the page reloads by itself, the phone ran out of memory.

### 3.3 Stability
- [ ] Switching to another app and back pauses and then resumes the view, with no error.
- [ ] Rotating the phone resizes the view correctly.
- [ ] The stamp stays readable and doesn't cover the middle of the picture.

### 3.4 What it looks like (notes only; this is not acceptance)
- [ ] The light matches the time of day in the stamp: warm and low in the evening, flat when overcast.
- [ ] The far town and the castle are readable as shapes.
- [ ] Any visible shimmering, flicker or blocky shadows.
- [ ] Anything that looks invented: people or carts that the server didn't place. Nothing like this should appear.

### 3.5 Safety
- [ ] No names, faces or figures of children anywhere.
- [ ] No text entry, voice or chat is offered.

## 4. Afterwards
- Stop the script with **Ctrl-C** on the Mac. That deletes the temporary world.
- Send the readings and notes back through the private mailbox. Screenshots also go there, never into the public game repository.
- Artistic acceptance stays Nicholas's alone, on the full capture set. Merlin and Rowan advise. A phone session only feeds the engineering gate and the notes.
