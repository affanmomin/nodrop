---
name: nodrop
description: Use before rendering or encoding video locally (ffmpeg, HyperFrames, Remotion), when a render is slow, or when choosing encoder settings. Picks the fastest encoder setting that measured no worse than the current one on this machine, and checks final renders for quality drops.
---

# nodrop

Hardware encoders (Apple VideoToolbox) are fast but look worse than libx264 at the same bitrate. How much more they need
depends on the machine and the content, so nodrop measures it instead of guessing. Never swap an encoder without a
measurement behind it.

## Before encoding

1. Run `nodrop profiles` to see calibrated settings for this machine.
2. If the command's video settings (`-c:v libx264 -crf 18 -preset medium`, etc.) are listed, use the `use:` setting.
   - ffmpeg: replace the video settings, or prefix the command: `nodrop ffmpeg ...`.
   - HyperFrames and Remotion can't take `-q:v`; use the `bitrate-only:` line, which prints their flags.
3. If nothing is listed, keep the current settings. To calibrate, ask the user first (it takes a minute or two):
   `nodrop calibrate <a representative high-quality source> --current "<the current video settings>"`.
   Calibrate on a near-lossless source, not an already-compressed upload, or the result will undershoot.
   Each new kind of content (motion graphics, talking head, screen recording) is its own run; the pick must pass all.

## After a final render

`nodrop check out.mp4 --against <reference> --baseline <the same render with the old settings>` exits 1 if quality
dropped. Report the scores to the user.

## When not to use it

Code that runs on Linux servers, CI or Docker images: VideoToolbox exists only on Macs. Keep libx264 there, and put
`NODROP_SKIP=1` before a local command that must stay on libx264.
