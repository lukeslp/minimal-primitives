// The head mouse's tracker and pointer mapping (adapters/headmouse.js), on made-up pictures with known motion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../adapters/headmouse.js');

const W = 160, H = 120;
// A smooth, textured scene (sums of sines with a few blobs), sampled at a fractional offset so motion is exact.
function scene(seed = 1) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Like a face at this size: broad shading, and small round features (a nostril, a brow end) that pin a spot both ways.
  const waves = Array.from({ length: 6 }, () => ({ fx: .02 + rnd() * .08, fy: .02 + rnd() * .08, p: rnd() * 6.28, a: 6 + rnd() * 14 }));
  const blobs = Array.from({ length: 60 }, () => ({ x: rnd() * W * 1.6 - W * .3, y: rnd() * H * 1.6 - H * .3, r: 2 + rnd() * 4, a: (rnd() - .5) * 140 }));
  const exact = (x, y) => {
    let v = 128;
    for (const w of waves) v += w.a * Math.sin(w.fx * x + w.fy * y + w.p);
    for (const b of blobs) v += b.a * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.r * b.r));
    return v;
  };
  // Drawn once at a quarter pixel, then read between samples, so long runs stay quick.
  const S = 4, PAD = 40, RW = (W + 2 * PAD) * S, RH = (H + 2 * PAD) * S, raster = new Float32Array(RW * RH);
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) raster[j * RW + i] = exact(i / S - PAD, j / S - PAD);
  return (x, y) => {
    const fx = (x + PAD) * S, fy = (y + PAD) * S, i = Math.max(0, Math.min(RW - 2, Math.floor(fx))), j = Math.max(0, Math.min(RH - 2, Math.floor(fy))), u = fx - i, v = fy - j, k = j * RW + i;
    return raster[k] * (1 - u) * (1 - v) + raster[k + 1] * u * (1 - v) + raster[k + RW] * (1 - u) * v + raster[k + RW + 1] * u * v;
  };
}
function frame(f, dx, dy, { gain = 1, offset = 0, noise = 0, seed = 7 } = {}) {
  let s = seed; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img[y * W + x] = gain * f(x - dx, y - dy) + offset + (noise ? (rnd() - .5) * 2 * noise : 0);
  return img;
}

test('gray reads RGBA bytes as Rec. 601 luma', () => {
  const g = Core.gray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]), 3, 1);
  assert.deepEqual([...g], [255, 0, 76]);
});

// The spot is picked as the page picks it: the most trackable place near the middle.
const pick = img => Core.bestFeature(img, W, H, W / 2, H / 2, 20, 8);

test('a match finds a shifted spot to a fraction of a pixel', () => {
  for (const seed of [3, 5, 9, 21]) {
    const f = scene(seed), a = frame(f, 0, 0), at = pick(a), tpl = Core.patch(a, W, H, at.x, at.y, 8);
    assert.ok(tpl);
    for (const [dx, dy] of [[0, 0], [3.4, -2.25], [-7.5, 5.1], [12, 9.75], [.5, 0], [0, .25]]) {
      const m = Core.match(frame(f, dx, dy), W, H, tpl, at.x, at.y, 20);
      assert.ok(Math.hypot(m.x - (at.x + dx), m.y - (at.y + dy)) < .25, `scene ${seed}, ${dx},${dy} -> ${(m.x - at.x).toFixed(2)},${(m.y - at.y).toFixed(2)}`);
      assert.ok(m.score > .97);
    }
  }
});

test('poor light: a dim, noisy picture still matches (correlation ignores brightness and contrast)', () => {
  for (const seed of [3, 5, 9, 21]) {
    const f = scene(seed), a = frame(f, 0, 0), at = pick(a), tpl = Core.patch(a, W, H, at.x, at.y, 8);
    // A quarter of the contrast, nearly black, with noise of about four grey levels.
    const dim = frame(f, 4.3, -3.2, { gain: .25, offset: 6, noise: 7, seed: seed + 1 });
    const m = Core.match(dim, W, H, tpl, at.x, at.y, 20);
    assert.ok(Math.hypot(m.x - (at.x + 4.3), m.y - (at.y - 3.2)) < 1.5, `scene ${seed}: ${(m.x - at.x).toFixed(2)},${(m.y - at.y).toFixed(2)}`);
  }
});

test('a flat patch cannot be picked; a textured spot beats a plain one', () => {
  const flat = new Float32Array(W * H).fill(90);
  assert.equal(Core.patch(flat, W, H, 80, 60, 8), null);
  const t = Core.tracker();
  assert.equal(t.lock(flat, W, H, 80, 60), false);
  // A plain field with one cross: the automatic pick lands on the cross.
  const img = new Float32Array(W * H).fill(100);
  for (let i = -6; i <= 6; i++) { img[(40 + i) * W + 110] = 200; img[40 * W + 110 + i] = 200; }
  const b = Core.bestFeature(img, W, H, 100, 50, 30, 6);
  assert.ok(Math.hypot(b.x - 110, b.y - 40) <= 3, `${b.x},${b.y}`);
});

test('two minutes of moving away and back: the anchor keeps the spot from drifting', () => {
  const f = scene(9), t = Core.tracker({ half: 8, radius: 20 }), at = pick(frame(f, 0, 0));
  assert.ok(t.lock(frame(f, 0, 0), W, H, at.x, at.y));
  let worst = 0, last;
  // 3600 frames (two minutes at 30 a second): a slow circle out to 14 px and back to rest every 4 s, with noise.
  for (let i = 1; i <= 3600; i++) {
    const phase = (i % 120) / 120, r = 14 * Math.sin(Math.PI * phase), a = i / 300;
    const dx = r * Math.cos(a), dy = r * Math.sin(a) * .7;
    last = t.update(frame(f, dx, dy, { noise: 4, seed: i + 11 }), W, H);
    assert.ok(!last.lost, `lost at frame ${i}`);
    if (i % 120 === 0) worst = Math.max(worst, Math.hypot(last.x - at.x, last.y - at.y));
  }
  assert.ok(worst < .35, `rest error after returns ${worst.toFixed(3)} px`);
});

test('leaning in and out: the spot is kept, and the anchor holds at the nearer or farther size', () => {
  const f = scene(9), base = frame(f, 0, 0), at = pick(base), t = Core.tracker({ half: 8, radius: 20 });
  assert.ok(t.lock(base, W, H, at.x, at.y));
  // The face grows by up to 18 percent about the spot over 40 frames, holds, and comes back.
  const zoom = k => frame((x, y) => f(at.x + (x - at.x) / k, at.y + (y - at.y) / k), 0, 0, { noise: 3, seed: Math.round(k * 1000) });
  let r, anchoredNear = 0;
  for (let i = 0; i <= 40; i++) r = t.update(zoom(1 + .18 * i / 40), W, H, { t: i * 33 });
  for (let i = 0; i < 20; i++) { r = t.update(zoom(1.18), W, H, { t: 1400 + i * 33 }); anchoredNear += r.anchored; }
  assert.ok(Math.hypot(r.x - at.x, r.y - at.y) < .35, `near: ${(r.x - at.x).toFixed(2)},${(r.y - at.y).toFixed(2)}`);
  assert.ok(anchoredNear >= 15, `anchored ${anchoredNear} of 20 frames while near`);
  assert.ok(r.scale < 1, 'the nearer size anchors');
  for (let i = 40; i >= 0; i--) r = t.update(zoom(1 + .18 * i / 40), W, H, { t: 3000 + (40 - i) * 33 });
  assert.ok(Math.hypot(r.x - at.x, r.y - at.y) < .35 && r.anchored && !r.lost);
});

test('without the anchor the same run drifts: following only the latest picture adds up its errors', () => {
  const f = scene(9), t = Core.tracker({ half: 8, radius: 20, anchor: false }), at = pick(frame(f, 0, 0));
  t.lock(frame(f, 0, 0), W, H, at.x, at.y);
  let worst = 0;
  for (let i = 1; i <= 1800; i++) {
    const phase = (i % 120) / 120, r = 14 * Math.sin(Math.PI * phase), a = i / 300;
    const u = t.update(frame(f, r * Math.cos(a), r * Math.sin(a) * .7, { noise: 4, seed: i + 11 }), W, H);
    if (i % 120 === 0) worst = Math.max(worst, Math.hypot(u.x - at.x, u.y - at.y));
  }
  assert.ok(worst > 1, `unanchored rest error ${worst.toFixed(3)} px`);
});

test('the automatic pick favours the middle of the circle over a stronger corner at its edge', () => {
  const img = new Float32Array(W * H).fill(100);
  const cross = (cx, cy, a) => { for (let i = -6; i <= 6; i++) { img[(cy + i) * W + cx] = a; img[cy * W + cx + i] = a; } };
  cross(80, 60, 150); cross(104, 60, 165);
  assert.equal(Core.bestFeature(img, W, H, 80, 60, 28, 6, 0).x, 104);
  assert.equal(Core.bestFeature(img, W, H, 80, 60, 28, 6, .75).x, 80);
});

test('a spot that leaves the picture is reported lost, not followed into noise', () => {
  const f = scene(4), t = Core.tracker({ lose: 300 }), other = scene(99), at = pick(frame(f, 0, 0));
  assert.ok(t.lock(frame(f, 0, 0), W, H, at.x, at.y));
  let r = t.update(frame(other, 0, 0, { noise: 20, seed: 3 }), W, H, { t: 1000 });
  // The first bad frame is unreliable at once (the page holds the pointer back), lost only after 300 ms of them.
  assert.equal(r.reliable, false);
  assert.equal(r.lost, false);
  for (let i = 1; i <= 12; i++) r = t.update(frame(other, i, 0, { noise: 20, seed: i + 3 }), W, H, { t: 1000 + i * 33 });
  assert.equal(r.lost, true);
});

test('the pointer: mirrored across, centred at rest, still under jitter, moving past the dead zone', () => {
  const m = Core.mapper({ reach: .1, dead: 5 }), area = { x0: 0, y0: 0, x1: 1000, y1: 600 };
  m.rest(160, 120);
  let p = m.map({ x: 160, y: 120 }, 320, area, 0);
  assert.deepEqual([Math.round(p.x), Math.round(p.y)], [500, 300]);
  // Jitter of a third of a pixel in the picture (about 5 px on the page) leaves the pointer where it is.
  let moved = 0;
  for (let i = 1; i <= 90; i++) { const q = m.map({ x: 160 + (i % 2 ? .33 : -.33), y: 120 + (i % 3 ? .2 : -.2) }, 320, area, i * 33); moved = Math.max(moved, Math.hypot(q.x - p.x, q.y - p.y)); }
  assert.ok(moved < 1, `moved ${moved}`);
  // The spot moving right in the picture (the head turning to the player's left) takes the pointer left.
  for (let i = 1; i <= 60; i++) p = m.map({ x: 160 + 30, y: 120 }, 320, area, 3000 + i * 33);
  assert.ok(p.x < 60, `x ${p.x}`);
  // Down in the picture is down on the page, with a shorter reach up and down.
  const n = Core.mapper({ reach: .1, dead: 0 }); n.rest(160, 120);
  for (let i = 0; i <= 60; i++) p = n.map({ x: 160, y: 120 + 24 }, 320, area, i * 33);
  assert.ok(p.y > 550, `y ${p.y}`);
});

test('nothing in the head mouse reaches the network, compiles code or loads a model', () => {
  // The code, without its comments (which name what it does not use).
  const src = fs.readFileSync(path.join(__dirname, '../adapters/headmouse.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const word of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'import(', 'WebAssembly', 'eval(', 'new Function', 'sendBeacon', 'localStorage.setItem(KEY']) {
    if (word === 'localStorage.setItem(KEY') { assert.ok(src.includes(word)); continue; }
    assert.ok(!src.includes(word), word);
  }
  assert.ok(!/https?:\/\//.test(src), 'no address in the code');
  // Only the two settings are kept; no picture is.
  assert.match(src, /JSON\.stringify\(settings\)/);
  assert.ok(!/toDataURL|toBlob|indexedDB/.test(src));
});
