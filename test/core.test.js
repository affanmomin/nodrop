import { test } from "node:test";
import assert from "node:assert/strict";
import { readVideoSettings, replaceVideoSettings, settingsKey, splitArgs } from "../src/args.js";
import { choose } from "../src/profiles.js";

test("reads x264 settings wherever they sit in the command", () => {
  const args = ["-i", "in.mov", "-preset", "slow", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "out.mp4"];
  const found = readVideoSettings(args);
  assert.deepEqual(found.settings, { codec: "libx264", "-preset": "slow", "-crf": "18" });
  assert.equal(settingsKey(found.settings), settingsKey({ "-crf": "18", codec: "libx264", "-preset": "slow" }));
});

test("leaves commands it can't safely touch alone", () => {
  assert.equal(readVideoSettings(["-i", "a.mp4", "-c", "copy", "b.mp4"]), null);
  assert.equal(readVideoSettings(["-i", "a.mp4", "-c:v", "prores_ks", "b.mov"]), null);
  // Two outputs, two encoders: which one to swap is ambiguous.
  assert.equal(readVideoSettings(["-i", "a", "-c:v", "libx264", "b.mp4", "-c:v", "libx264", "c.mp4"]), null);
});

test("swaps only the video settings and keeps everything else in order", () => {
  const args = ["-i", "in.mov", "-preset", "slow", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "out.mp4"];
  const { positions } = readVideoSettings(args);
  const out = replaceVideoSettings(args, positions, ["-c:v", "h264_videotoolbox", "-q:v", "80"]);
  assert.deepEqual(out, ["-i", "in.mov", "-c:v", "h264_videotoolbox", "-q:v", "80", "-c:a", "aac", "out.mp4"]);
});

test("splits shell words with quotes and escapes", () => {
  assert.deepEqual(splitArgs(`ffmpeg -i "my clip.mov" -vf 'scale=1280:-2' out\\ 1.mp4`), [
    "ffmpeg", "-i", "my clip.mov", "-vf", "scale=1280:-2", "out 1.mp4",
  ]);
  assert.deepEqual(splitArgs(`-metadata title=""`), ["-metadata", "title="]);
  assert.throws(() => splitArgs(`-i "open`));
});

const run = (base, cands) => ({ baseline: { seconds: base, bytes: 100 }, candidates: cands });
const cand = (args, seconds, bytes, passed) => ({ args, seconds, bytes, passed });

test("picks the smallest file among near-fastest settings that passed", () => {
  const pick = choose([run(10, [
    cand(["q", "60"], 4, 50, false),
    cand(["q", "80"], 4, 150, true),
    cand(["q", "90"], 4.2, 400, true),
  ])]);
  assert.deepEqual(pick.args, ["q", "80"]);
});

test("a setting must pass on every calibrated video", () => {
  const pick = choose([
    run(10, [cand(["q", "80"], 4, 150, true), cand(["q", "90"], 4, 400, true)]),
    run(10, [cand(["q", "80"], 4, 150, false), cand(["q", "90"], 4, 400, true)]),
  ]);
  assert.deepEqual(pick.args, ["q", "90"]);
});

test("keeps the original when nothing passing is faster", () => {
  assert.equal(choose([run(10, [cand(["q", "90"], 12, 100, true)])]), null);
  assert.equal(choose([run(10, [cand(["q", "60"], 2, 50, false)])]), null);
});
