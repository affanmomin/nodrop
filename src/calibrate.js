import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir, cpus } from "node:os";
import { join, basename } from "node:path";
import { performance } from "node:perf_hooks";
import { ffmpeg, probe, vmaf, hasVmaf, encoderWorks } from "./ff.js";
import { SOFTWARE_TO_HARDWARE, settingsFromString, settingsToArgs } from "./args.js";
import { addRun } from "./profiles.js";

const QUALITY_LADDER = [55, 65, 75, 80, 85, 90, 95];
const BITRATE_LADDER_MBPS = [6, 10, 16, 24, 32, 40, 50, 64, 80];

export function calibrate(video, { current, samples = 3, seconds = 4, log = console.log }) {
  if (!hasVmaf()) throw new Error("this ffmpeg has no libvmaf filter; Homebrew's ffmpeg includes it");
  const baseline = settingsFromString(current);
  const hw = SOFTWARE_TO_HARDWARE[baseline.codec];
  if (!encoderWorks(hw)) throw new Error(`${hw} isn't available on this machine`);

  const candidates = [];
  const extra = baseline.codec === "libx264" ? ["-profile:v", "high"] : [];
  // Constant-quality mode isn't supported everywhere (e.g. Intel Macs), so probe it before offering it.
  if (encoderWorks(hw, ["-q:v", "75"])) {
    for (const q of QUALITY_LADDER) candidates.push(["-c:v", hw, "-q:v", String(q), ...extra]);
  }
  for (const m of BITRATE_LADDER_MBPS) candidates.push(["-c:v", hw, "-b:v", `${m}M`, "-allow_sw", "1", ...extra]);

  const info = probe(video);
  const len = Math.min(seconds, info.duration / samples);
  const dir = mkdtempSync(join(tmpdir(), "nodrop-"));
  try {
    log(`Sampling ${samples} × ${len.toFixed(1)}s of ${basename(video)} (${info.width}x${info.height} @ ${info.fps.toFixed(2)} fps)`);
    const refs = [];
    for (let i = 0; i < samples; i++) {
      const start = Math.max(0, (info.duration * (i + 0.5)) / samples - len / 2);
      const ref = join(dir, `ref${i}.mkv`);
      // Lossless reference, so every encode is scored against the same pixels.
      ffmpeg(["-ss", start.toFixed(3), "-t", len.toFixed(3), "-i", video, "-an", "-c:v", "ffv1", "-pix_fmt", "yuv420p", ref]);
      refs.push(ref);
    }

    const measure = (args, tag) => {
      let secondsTotal = 0;
      let bytes = 0;
      const scores = [];
      refs.forEach((ref, i) => {
        const out = join(dir, `${tag}-${i}.mp4`);
        const t0 = performance.now();
        ffmpeg(["-loglevel", "error", "-i", ref, "-an", ...args, "-pix_fmt", "yuv420p", out]);
        secondsTotal += (performance.now() - t0) / 1000;
        bytes += statSync(out).size;
        scores.push(vmaf(out, ref));
      });
      return { args, seconds: secondsTotal, bytes, vmaf: scores };
    };

    const base = measure(settingsToArgs(baseline), "base");
    log(`Baseline ${settingsToArgs(baseline).join(" ")}: VMAF ${fmt(base.vmaf)}, ${base.seconds.toFixed(1)}s`);

    const results = candidates.map((args, n) => {
      try {
        const r = measure(args, `c${n}`);
        r.passed = r.vmaf.every((v, i) => v >= base.vmaf[i]);
        log(`${r.passed ? "pass" : "FAIL"}  ${args.slice(2).join(" ").padEnd(28)} VMAF ${fmt(r.vmaf)}  ${(base.seconds / r.seconds).toFixed(1)}x faster  ${(r.bytes / base.bytes).toFixed(1)}x size`);
        return r;
      } catch (e) {
        log(`skip  ${args.slice(2).join(" ")}: ${e.message}`);
        return null;
      }
    }).filter(Boolean);

    return addRun(baseline, {
      source: basename(video),
      createdAt: new Date().toISOString(),
      machine: cpus()[0]?.model ?? "unknown",
      samples,
      sampleSeconds: len,
      baseline: base,
      candidates: results,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const fmt = (scores) => scores.map((s) => s.toFixed(2)).join("/");
