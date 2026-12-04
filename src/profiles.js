import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { settingsKey } from "./args.js";

export const PROFILE_FILE = process.env.NODROP_PROFILES || join(homedir(), ".nodrop", "profiles.json");

export function loadProfiles() {
  try {
    return JSON.parse(readFileSync(PROFILE_FILE, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw new Error(`cannot read ${PROFILE_FILE}: ${e.message}`);
  }
}

function saveProfiles(all) {
  mkdirSync(dirname(PROFILE_FILE), { recursive: true });
  const tmp = `${PROFILE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(all, null, 2) + "\n");
  renameSync(tmp, PROFILE_FILE);
}

// Each baseline keeps every calibration run. The chosen setting must have passed in all of them,
// so calibrating on a second kind of content can only make the choice safer.
export function addRun(baseline, run) {
  const all = loadProfiles();
  const key = settingsKey(baseline);
  const entry = all[key] ?? { baseline, runs: [] };
  entry.runs.push(run);
  entry.chosen = choose(entry.runs);
  entry.chosenBitrate = choose(entry.runs, (args) => args.includes("-b:v"));
  all[key] = entry;
  saveProfiles(all);
  return entry;
}

// `only` narrows the pick, e.g. to bitrate-based settings for tools that can't take -q:v.
export function choose(runs, only = () => true) {
  const byArgs = new Map();
  for (const run of runs) {
    for (const c of run.candidates.filter((c) => only(c.args))) {
      const k = JSON.stringify(c.args);
      const agg = byArgs.get(k) ?? { args: c.args, passedAll: true, seen: 0, speedups: [], sizes: [] };
      agg.seen++;
      agg.passedAll &&= c.passed;
      agg.speedups.push(run.baseline.seconds / c.seconds);
      agg.sizes.push(c.bytes / run.baseline.bytes);
      byArgs.set(k, agg);
    }
  }
  const eligible = [...byArgs.values()].filter((a) => a.passedAll && a.seen === runs.length);
  for (const a of eligible) {
    // Worst case across runs, so one lucky run can't win.
    a.minSpeedup = Math.min(...a.speedups);
    a.maxSize = Math.max(...a.sizes);
  }
  const fastest = Math.max(0, ...eligible.map((a) => a.minSpeedup));
  if (fastest <= 1) return null;
  // Hardware candidates run at nearly the same speed, so among the near-fastest take the smallest file.
  const best = eligible
    .filter((a) => a.minSpeedup > 1 && a.minSpeedup >= fastest * 0.9)
    .sort((a, b) => a.maxSize - b.maxSize)[0];
  return { args: best.args, minSpeedup: best.minSpeedup, maxSize: best.maxSize };
}

export function lookup(settings) {
  return loadProfiles()[settingsKey(settings)] ?? null;
}
