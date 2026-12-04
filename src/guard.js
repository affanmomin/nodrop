// Agent pre-tool-use hook (JSON on stdin, decision on stdout). When a shell command runs ffmpeg
// with video settings that have a calibrated faster equivalent, it blocks the command and says what
// to use instead. It blocks instead of rewriting so the command that finally runs is the one the
// agent and user see.
import { readFileSync } from "node:fs";
import { readVideoSettings, settingsToArgs, splitArgs } from "./args.js";
import { lookup } from "./profiles.js";

const OPERATORS = new Set(["&&", "||", ";", "|", "&"]);

export function guard() {
  try {
    const input = JSON.parse(readFileSync(0, "utf8"));
    const command = input.tool_input?.command ?? "";
    if (/libx26[45]/.test(command) && !/\bNODROP_SKIP=1\b/.test(command)) {
      const advice = ffmpegCalls(splitArgs(command)).flatMap(advise);
      if (advice.length) {
        process.stdout.write(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "deny",
              permissionDecisionReason:
                `${advice.join("\n")}\nThe output is at least as good, so use it even when the command was written with libx264. ` +
                "Put NODROP_SKIP=1 before the command only if the user explicitly said the output must come from libx264/libx265, or the command is meant for a Linux machine.",
            },
          }),
        );
      }
    }
  } catch {
    // Unparseable command or profile: let it run untouched.
  }
}

function ffmpegCalls(words) {
  const calls = [];
  let cur = null;
  for (const w of words) {
    if (OPERATORS.has(w)) cur = null;
    else if (cur) cur.push(w);
    else if (w === "ffmpeg" || w.endsWith("/ffmpeg")) calls.push((cur = []));
  }
  return calls;
}

function advise(args) {
  const found = readVideoSettings(args);
  const entry = found && lookup(found.settings);
  if (!entry?.chosen) return [];
  const from = settingsToArgs(found.settings).join(" ");
  return [
    `nodrop: \`${from}\` has a faster setting calibrated on this machine that scored at least as high on VMAF ` +
      `(checked on ${entry.runs.map((r) => r.source).join(", ")}; at least ${entry.chosen.minSpeedup.toFixed(1)}x faster). ` +
      `Rerun with \`${entry.chosen.args.join(" ")}\` in place of those video settings.`,
  ];
}
