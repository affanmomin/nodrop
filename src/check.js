import { vmaf, hasVmaf } from "./ff.js";

// Returns true when `out` is at least as good as the baseline file or the minimum score.
export function check(out, { against, baseline, min, log = console.log }) {
  if (!hasVmaf()) throw new Error("this ffmpeg has no libvmaf filter; Homebrew's ffmpeg includes it");
  if (!against) throw new Error("--against <reference video> is required");
  if (baseline === undefined && min === undefined) throw new Error("give --baseline <file> or --min <score>");

  const score = vmaf(out, against);
  log(`${out}: VMAF ${score.toFixed(2)}`);
  let ok = true;
  if (baseline !== undefined) {
    const base = vmaf(baseline, against);
    log(`${baseline}: VMAF ${base.toFixed(2)} (baseline)`);
    ok &&= score >= base;
  }
  if (min !== undefined) ok &&= score >= Number(min);
  log(ok ? "OK: no quality drop" : "FAIL: quality dropped");
  return ok;
}
