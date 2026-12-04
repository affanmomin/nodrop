# nodrop

Faster video encodes that never look worse.

Apple Silicon Macs have a hardware video encoder, VideoToolbox, and switching ffmpeg from `libx264` to it is a
popular speed tip. Done the usual way, by swapping the codec and keeping the bitrate, it also lowers quality.
VideoToolbox needs more bits than libx264 for the same picture, and how many more depends on your machine and your
footage. nodrop measures that on your own videos and only switches when the result scores at least as high.

Measured on an Apple Silicon Mac, with VMAF (0–100, how close a video looks to the original) against a near-lossless reference:

| 60s motion-graphics render, 1080p30 | VMAF |
|---|---|
| libx264, CRF 18 | 97.20 |
| VideoToolbox, 10 Mbps | 96.63 |
| VideoToolbox, 30 Mbps | 97.32 |

## Results

Calibrated on two near-lossless 1080p masters against `-c:v libx264 -preset slow -crf 18 -profile:v high`, then each
master encoded in full, once with that setting and once through `nodrop ffmpeg` on an Apple Silicon Mac:

| Video | libx264 | nodrop (VideoToolbox `-q:v 80`) | VMAF libx264 → nodrop |
|---|---|---|---|
| 60s motion graphics | 27.8s, 44 MB | 5.8s, 50 MB | 96.95 → 97.24 |
| 15s talking head | 4.2s, 5.4 MB | 1.5s, 13 MB | 95.97 → 96.19 |

4.8x and 2.8x faster, with quality up on both. Files get bigger, slightly for graphics and 2.4x for camera footage.
That's what it costs to keep quality from dropping.

## What's in it

- `nodrop calibrate`: takes a few short samples of a video, encodes them with your current settings and a range of
  VideoToolbox settings, and keeps the fastest one that scores at least as high on every sample.
- `nodrop check`: a quality gate for a finished render. Exits 1 if quality dropped.
- `nodrop ffmpeg`: runs ffmpeg with the calibrated setting swapped in. Commands whose settings you haven't
  calibrated run unchanged.
- `nodrop guard`: a hook for coding agents. It stops ffmpeg commands that have a calibrated faster setting and tells
  the agent what to use instead. A skill in `skills/nodrop` explains when to calibrate and check.

## Requirements

macOS with Apple Silicon, Node 18.3+, and ffmpeg built with libvmaf (`brew install ffmpeg` includes it).

## Install

```sh
git clone https://github.com/affanmomin/nodrop && cd nodrop && npm link
```

Agent hook: for agents with command hooks that take a pre-tool-use event as JSON on stdin, register `nodrop guard`
on the shell tool. With the common settings format:

```json
{ "hooks": { "PreToolUse": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "nodrop guard" }] }] } }
```

It only blocks a command when its exact video settings have a calibration, and lets everything through on any error.

## Use

Calibrate once per kind of video you make. Use a high-quality source, such as a near-lossless render. An
already-compressed upload has lost the detail that makes the encoders differ, so the result will undershoot.

```sh
nodrop calibrate master.mov --current "-c:v libx264 -crf 18 -preset medium"
```

```
pass  -q:v 80 -profile:v high      VMAF 92.24/89.41/90.21  1.9x faster  1.5x size
FAIL  -b:v 10M -allow_sw 1 ...     VMAF 91.53/88.94/89.80  1.8x faster  1.7x size

-c:v libx264 -crf 18 -preset medium  (1 video(s): master.mov)
  use:           -c:v h264_videotoolbox -q:v 80 -profile:v high  (1.9x faster, 1.5x size)
  bitrate-only:  -c:v h264_videotoolbox -b:v 16M ...  (HyperFrames: --gpu --video-bitrate 16M; ...)
```

Run it again on a different kind of video (talking head, screen recording) and the pick has to pass on all of them.
Results are stored in `~/.nodrop/profiles.json`.

Then encode as usual through the wrapper:

```sh
nodrop ffmpeg -i in.mov -c:v libx264 -crf 18 -preset medium out.mp4
```

Check a final render against a reference and the old output:

```sh
nodrop check new.mp4 --against reference.mov --baseline old.mp4
```

HyperFrames and Remotion can't pass `-q:v` to VideoToolbox, so `nodrop profiles` also lists the best bitrate-only
setting with the flags for each.

## Agents without hooks

Add this to AGENTS.md or the equivalent:

> Before encoding video locally, run `nodrop profiles`. If the command's video settings are listed, use the `use:`
> setting or run the command through `nodrop ffmpeg`. Don't swap encoders without a calibration behind it.

## Limits

- Mac only for now. Other hardware encoders (NVENC, QuickSync, VAAPI) aren't supported yet.
- VMAF is one metric. It tracks what people see well, but it isn't a human review.
- Speed is measured on short samples, so long renders can come out faster or slower than the estimate.

## License

MIT
