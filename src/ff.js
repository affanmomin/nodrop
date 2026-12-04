import { spawnSync } from "node:child_process";
import { availableParallelism } from "node:os";

export function run(bin, args) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${bin} not found: install ffmpeg (brew install ffmpeg)`);
  return r;
}

export function ffmpeg(args) {
  const r = run("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args]);
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${lastLines(r.stderr)}`);
  return r;
}

export function probe(file) {
  const r = run("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate:format=duration,bit_rate",
    "-of", "json", file,
  ]);
  if (r.status !== 0) throw new Error(`cannot read ${file}: ${lastLines(r.stderr)}`);
  const j = JSON.parse(r.stdout);
  const s = j.streams?.[0];
  if (!s) throw new Error(`${file} has no video stream`);
  const [n, d] = s.r_frame_rate.split("/").map(Number);
  return {
    width: s.width,
    height: s.height,
    fps: d ? n / d : n,
    duration: Number(j.format.duration),
    bitrate: Number(j.format.bit_rate),
  };
}

export function hasVmaf() {
  return /\blibvmaf\b/.test(run("ffmpeg", ["-hide_banner", "-filters"]).stdout);
}

// Scores `distorted` against `reference`. Both must have the same frame count and size.
export function vmaf(distorted, reference) {
  const threads = Math.max(1, availableParallelism() - 1);
  const r = run("ffmpeg", [
    "-hide_banner", "-nostdin", "-i", distorted, "-i", reference,
    "-lavfi", `[0:v][1:v]libvmaf=n_threads=${threads}`, "-f", "null", "-",
  ]);
  const m = r.stderr.match(/VMAF score: ([\d.]+)/);
  if (r.status !== 0 || !m) throw new Error(`VMAF failed: ${lastLines(r.stderr)}`);
  return Number(m[1]);
}

// A listed encoder can still fail on this machine, so try one real frame.
export function encoderWorks(name, extraArgs = []) {
  const r = run("ffmpeg", [
    "-hide_banner", "-nostdin", "-loglevel", "error",
    "-f", "lavfi", "-i", "color=size=320x240:rate=1:duration=1",
    "-frames:v", "1", "-c:v", name, ...extraArgs, "-f", "null", "-",
  ]);
  return r.status === 0;
}

function lastLines(text = "", n = 3) {
  return text.trim().split("\n").slice(-n).join(" | ");
}
