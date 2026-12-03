// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as AR from '../src/adaptres.js';

const HZ60 = 1 / 60;
// play `secs` seconds; frameAt(pr, i) gives each frame's length at the current pixel ratio. Returns the pixel ratio after, and the history.
function play(s, secs, frameAt, pr = 1.5, cap = 1.5) {
  const hist = [pr];let t = 0, i = 0;
  while (t < secs) { const dt = frameAt(pr, i++); t += dt; const np = AR.step(s, dt, pr, cap); if (np !== pr) hist.push(np); pr = np; }
  return { pr, hist };
}
// a stuttering GPU-bound game: a share of frames take two refreshes, and the share shrinks with fewer pixels
const gpuBound = (missAt15, fine) => (pr, i) => { const share = pr <= fine ? 0 : missAt15 * (pr - fine) / (1.5 - fine); return (i * 7919 % 100) / 100 < share ? 2 * HZ60 : HZ60; };

test('a smooth game keeps its resolution', () => {
  const { pr, hist } = play(AR.create(), 60, () => HZ60);
  assert.equal(pr, 1.5);assert.deepEqual(hist, [1.5]);
});

test('a fifth of frames missed (about 50 fps): it steps down until under 5% miss, and stays there', () => {
  const { pr, hist } = play(AR.create(), 90, gpuBound(0.2, 1.2)); // misses fall to 5% at 1.275, none at 1.2
  assert.ok(pr <= 1.25 && pr >= 1.05, `settled at ${pr}`);
  assert.ok(hist.length <= 4, `changed too often: ${hist}`);
});

test('the old rule would not have acted: average fps stays well above 46', () => {
  const f = gpuBound(0.2, 1.2);let n = 0, t = 0;for (let i = 0; i < 600; i++) { const dt = f(1.5, i); t += dt; n++; }
  assert.ok(n / t > 46, `${(n / t).toFixed(1)} fps`);
});

test('it never goes below the minimum, however bad it gets', () => {
  const { pr } = play(AR.create(), 120, () => 2 * HZ60);
  assert.ok(pr >= AR.MIN);
});

test('when fewer pixels do not help (the CPU is the limit), it goes back up and stops lowering', () => {
  const cpuBound = (pr, i) => (i % 4 === 0 ? 2 * HZ60 : HZ60); // a quarter of frames late whatever the resolution
  const { pr, hist } = play(AR.create(), 120, cpuBound);
  assert.equal(pr, 1.5, `history ${hist}`);
  assert.ok(hist.length <= 7, `kept trying: ${hist}`); // three tries (down and back up each) at ~2 s, ~25 s, ~65 s, then waits 80 s
});

test('after the scene gets lighter it climbs back, but not straight to the level that stuttered', () => {
  const s = AR.create();
  let { pr } = play(s, 6, gpuBound(0.3, 1.0));
  assert.ok(pr < 1.5, `dropped to ${pr}`);
  const low = pr;
  ({ pr } = play(s, 30, () => HZ60, pr));
  assert.ok(pr > low && pr <= 1.45, `30 s later: ${low} → ${pr}`);
  ({ pr } = play(s, 120, () => HZ60, pr));
  assert.equal(pr, 1.5, 'two more minutes of smooth play gets back to full');
});

test('works on a 120 Hz screen: frames at 120 Hz are not counted as misses, frames at 60 Hz are', () => {
  const { pr: smooth } = play(AR.create(), 30, () => 1 / 120);
  assert.equal(smooth, 1.5);
  const { pr } = play(AR.create(), 30, (p, i) => ((i * 7919 % 100) / 100 < 0.3 * Math.max(0, p - 1) / 0.5 ? 1 / 60 : 1 / 120));
  assert.ok(pr < 1.5);
});

test('after a stall (a teleport, loading) it waits 5 s before lowering, while the area streams in', () => {
  const s = AR.create();
  let { pr } = play(s, 3, () => HZ60);
  pr = AR.step(s, 0.6, pr, 1.5); // the teleport
  ({ pr } = play(s, 4.5, gpuBound(0.4, 1.0), pr));
  assert.equal(pr, 1.5, 'no change in the first 5 s');
  ({ pr } = play(s, 5, gpuBound(0.4, 1.0), pr));
  assert.ok(pr < 1.5, 'then it acts');
});

test('loading stalls and hidden tabs are ignored', () => {
  const { pr } = play(AR.create(), 60, (p, i) => (i % 120 === 0 ? 2 : HZ60));
  assert.equal(pr, 1.5);
});

test('lowering the quality setting caps it straight away', () => {
  const s = AR.create();
  assert.equal(AR.step(s, HZ60, 1.5, 1), 1);
});

// stuck(): the game lowers its quality preset when resolution can't fix the stutter
function until(s, secs, frameAt, pr = 1.5, cap = 1.5) {
  let t = 0, i = 0;
  while (t < secs) { const dt = frameAt(pr, i++); t += dt; pr = AR.step(s, dt, pr, cap); if (AR.stuck(s)) return { pr, t }; }
  return { pr, t: null };
}

test('a smooth game, or one that resolution fixes, is never stuck', () => {
  assert.equal(until(AR.create(), 120, () => HZ60).t, null);
  assert.equal(until(AR.create(), 120, gpuBound(0.2, 1.2)).t, null);
});

test('stuck when resolution has done what it can and frames are still missed', () => {
  // fewer pixels help a little each step (so it keeps lowering) but never enough; never severe (under half the frames late)
  const { t } = until(AR.create(), 120, (p, i) => ((i * 7919 % 100) / 100 < 0.1 + 0.25 * p ? 2 * HZ60 : HZ60));
  assert.ok(t !== null && t < 30, `stuck at ${t}`);
});

test('stuck when lowering resolution did not help (the CPU is the limit)', () => {
  const { pr, t } = until(AR.create(), 120, (p, i) => (i % 4 === 0 ? 2 * HZ60 : HZ60));
  assert.equal(pr, 1.5, 'resolution went back up');
  assert.ok(t !== null && t < 20, `stuck at ${t}`);
});

test('after relieve(), the new preset gets 10 s before it can be stuck again, and resolution climbs back', () => {
  const s = AR.create();
  let { pr } = until(s, 120, (p, i) => ((i * 7919 % 100) / 100 < 0.1 + 0.3 * p ? 2 * HZ60 : HZ60));
  AR.relieve(s);
  const r = until(s, 9, () => 2 * HZ60, pr);
  assert.equal(r.t, null, 'held for 10 s');
  ({ pr } = until(s, 0.1, () => HZ60, AR.MIN));
  const smooth = play(s, 60, () => HZ60, AR.MIN);
  assert.ok(smooth.pr > AR.MIN + 0.3, `climbed to ${smooth.pr}`);
});

test('a steady 30 fps on a 60 Hz screen counts as missed frames, not as a 30 Hz screen', () => {
  const { pr } = play(AR.create(), 30, p => (p > 1.4 ? 2 * HZ60 : HZ60)); // the GPU holds 30 fps until there are fewer pixels
  assert.ok(pr <= 1.4, `stayed at ${pr}`);
});

test('a machine at 1-3 fps is stuck within seconds, though each frame looks like a stall', () => {
  const s = AR.create();
  const { t } = until(s, 30, () => 0.5);
  assert.ok(t !== null && t <= 6, `stuck at ${t}`);
  AR.relieve(s);
  assert.equal(AR.stuck(s), false);
});

test('one long pause (a hidden tab, a teleport) is never a slow machine', () => {
  const s = AR.create();
  assert.equal(until(s, 60, (p, i) => (i % 200 === 0 ? 8 : i % 50 === 0 ? 0.6 : HZ60)).t, null);
});

test('severe stutter (most frames missed) is stuck within a few seconds, at full resolution', () => {
  const { pr, t } = until(AR.create(), 30, (p, i) => (i % 4 ? 2 * HZ60 : HZ60)); // ~3 frames in 4 late, about 34 fps
  assert.ok(t !== null && t < 4, `stuck at ${t}`);
  assert.ok(pr >= 1.35, `did not wait for resolution to walk down: ${pr}`);
});

test('moderate stutter goes through resolution first, not straight to a preset', () => {
  const s = AR.create();
  assert.equal(until(s, 10, gpuBound(0.3, 1.0)).t, null);
});

test('severe stutter right after a stall (loading, a teleport) waits out the 5 s hold', () => {
  const s = AR.create();
  AR.step(s, 0.6, 1.5, 1.5);
  const { t } = until(s, 30, (p, i) => (i % 4 ? 2 * HZ60 : HZ60));
  assert.ok(t !== null && t >= 5 && t < 9, `stuck at ${t}`);
});
