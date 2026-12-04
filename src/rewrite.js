import { readVideoSettings, replaceVideoSettings } from "./args.js";
import { lookup } from "./profiles.js";

// Returns the faster, no-worse argument list for an ffmpeg command, or null to leave it alone.
export function rewrite(ffmpegArgs) {
  const found = readVideoSettings(ffmpegArgs);
  if (!found) return null;
  const entry = lookup(found.settings);
  if (!entry?.chosen) return null;
  return {
    args: replaceVideoSettings(ffmpegArgs, found.positions, entry.chosen.args),
    chosen: entry.chosen,
    runs: entry.runs.length,
  };
}
