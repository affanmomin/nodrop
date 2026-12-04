// Reads and replaces the video-encoder settings in an ffmpeg argument list.

const CODEC_FLAGS = new Set(["-c:v", "-vcodec", "-codec:v"]);
// Settings that decide quality and speed for the software encoders we replace.
const RATE_FLAGS = new Set([
  "-crf", "-qp", "-preset", "-tune", "-b:v", "-maxrate", "-bufsize",
  "-x264-params", "-x264opts", "-x265-params", "-profile:v", "-level", "-level:v",
]);
export const SOFTWARE_TO_HARDWARE = { libx264: "h264_videotoolbox", libx265: "hevc_videotoolbox" };

// Returns { codec, settings, positions } or null when the command isn't one we can safely touch:
// no software video encoder, or more than one video encoder (several outputs or streams).
export function readVideoSettings(args) {
  const codecAt = args.flatMap((a, i) => (CODEC_FLAGS.has(a) ? [i] : []));
  if (codecAt.length !== 1) return null;
  const codec = args[codecAt[0] + 1];
  if (!(codec in SOFTWARE_TO_HARDWARE)) return null;

  const settings = { codec };
  const positions = [codecAt[0], codecAt[0] + 1];
  args.forEach((a, i) => {
    if (RATE_FLAGS.has(a) && i + 1 < args.length) {
      settings[a] = args[i + 1];
      positions.push(i, i + 1);
    }
  });
  return { codec, settings, positions };
}

// Stable key for a set of settings, so the same baseline written in a different order matches.
export function settingsKey(settings) {
  return JSON.stringify(Object.keys(settings).sort().map((k) => [k, settings[k]]));
}

export function settingsFromString(str) {
  const parsed = readVideoSettings(splitArgs(str));
  if (!parsed) throw new Error(`"${str}" needs exactly one -c:v libx264 or -c:v libx265`);
  return parsed.settings;
}

export function settingsToArgs(settings) {
  const { codec, ...rest } = settings;
  return ["-c:v", codec, ...Object.entries(rest).flat()];
}

// Swaps the video settings for `replacement` at the position of the original codec flag.
export function replaceVideoSettings(args, positions, replacement) {
  const drop = new Set(positions);
  const at = Math.min(...positions);
  const out = [];
  args.forEach((a, i) => {
    if (i === at) out.push(...replacement);
    if (!drop.has(i)) out.push(a);
  });
  return out;
}

// Minimal shell-word splitter for single-line commands: handles quotes and backslash escapes.
// shortcut: no globbing, variables or subshells; the hook skips commands that contain them.
export function splitArgs(str) {
  const out = [];
  let cur = "";
  let quote = null;
  let inWord = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < str.length) cur += str[++i];
      else cur += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      inWord = true;
    } else if (ch === "\\" && i + 1 < str.length) {
      cur += str[++i];
      inWord = true;
    } else if (/\s/.test(ch)) {
      if (inWord) out.push(cur);
      cur = "";
      inWord = false;
    } else {
      cur += ch;
      inWord = true;
    }
  }
  if (quote) throw new Error("unclosed quote");
  if (inWord) out.push(cur);
  return out;
}

export function quoteArg(a) {
  return /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`;
}
