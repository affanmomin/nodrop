#!/usr/bin/env node
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { check } from "../src/check.js";
import { calibrate } from "../src/calibrate.js";
import { rewrite } from "../src/rewrite.js";
import { guard } from "../src/guard.js";
import { loadProfiles, PROFILE_FILE } from "../src/profiles.js";
import { settingsToArgs } from "../src/args.js";

const HELP = `nodrop: faster video encodes that never look worse

  nodrop calibrate <video> --current "<ffmpeg video args>" [--samples 3] [--seconds 4]
      Finds the fastest hardware setting that scores at least as high as yours on this video.
      Run it on each kind of video you make; the pick has to pass on all of them.
  nodrop check <out> --against <reference> [--baseline <file>] [--min <score>]
      VMAF quality gate. Exits 1 if quality dropped.
  nodrop ffmpeg <ffmpeg args...>
      Runs ffmpeg, swapping in the calibrated setting when the video settings match one you calibrated.
  nodrop profiles
      Shows calibrated settings.
  nodrop guard
      Agent hook: reads a pre-tool-use event on stdin and blocks ffmpeg commands that have a
      calibrated faster setting, saying what to use instead.`;

const [cmd, ...rest] = process.argv.slice(2);

try {
  switch (cmd) {
    case "calibrate": {
      const { values, positionals } = parseArgs({
        args: glueValue(rest, "--current"),
        allowPositionals: true,
        options: { current: { type: "string" }, samples: { type: "string" }, seconds: { type: "string" } },
      });
      if (positionals.length !== 1 || !values.current) usage();
      const entry = calibrate(positionals[0], {
        current: values.current,
        samples: Number(values.samples ?? 3),
        seconds: Number(values.seconds ?? 4),
      });
      printEntry(entry);
      break;
    }
    case "check": {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: { against: { type: "string" }, baseline: { type: "string" }, min: { type: "string" } },
      });
      if (positionals.length !== 1) usage();
      process.exitCode = check(positionals[0], values) ? 0 : 1;
      break;
    }
    case "ffmpeg": {
      const swapped = rewrite(rest);
      if (swapped) {
        console.error(`nodrop: ${swapped.chosen.args.join(" ")} (calibrated on ${swapped.runs} video(s), at least ${swapped.chosen.minSpeedup.toFixed(1)}x faster, no quality drop)`);
      }
      const r = spawnSync("ffmpeg", swapped ? swapped.args : rest, { stdio: "inherit" });
      if (r.error) throw new Error("ffmpeg not found: install ffmpeg (brew install ffmpeg)");
      process.exitCode = r.status ?? 1;
      break;
    }
    case "guard":
      guard();
      break;
    case "profiles": {
      const all = Object.values(loadProfiles());
      if (!all.length) console.log(`No calibrations yet (${PROFILE_FILE}).`);
      all.forEach(printEntry);
      break;
    }
    default:
      usage(cmd === undefined || cmd === "help" || cmd === "--help" || cmd === "-h" ? 0 : 2);
  }
} catch (e) {
  console.error(`nodrop: ${e.message}`);
  process.exitCode = 1;
}

function printEntry(e) {
  const base = settingsToArgs(e.baseline).join(" ");
  console.log(`\n${base}  (${e.runs.length} video(s): ${e.runs.map((r) => r.source).join(", ")})`);
  console.log(e.chosen
    ? `  use:           ${e.chosen.args.join(" ")}  (${e.chosen.minSpeedup.toFixed(1)}x faster, ${e.chosen.maxSize.toFixed(1)}x size)`
    : "  use:           keep your setting (nothing faster matched its quality)");
  if (e.chosenBitrate && JSON.stringify(e.chosenBitrate.args) !== JSON.stringify(e.chosen?.args)) {
    const rate = e.chosenBitrate.args[e.chosenBitrate.args.indexOf("-b:v") + 1];
    console.log(`  bitrate-only:  ${e.chosenBitrate.args.join(" ")}  (HyperFrames: --gpu --video-bitrate ${rate}; Remotion: --hardware-acceleration if-possible --video-bitrate ${rate})`);
  }
}

// parseArgs refuses option values that start with "-", and ffmpeg settings always do.
function glueValue(args, flag) {
  const i = args.indexOf(flag);
  return i === -1 || i + 1 >= args.length
    ? args
    : [...args.slice(0, i), `${flag}=${args[i + 1]}`, ...args.slice(i + 2)];
}

function usage(code = 2) {
  (code ? console.error : console.log)(HELP);
  process.exit(code);
}
