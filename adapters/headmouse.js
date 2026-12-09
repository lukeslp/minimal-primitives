/* Head mouse: the pointer follows one spot on the face. By Luke Steuber.
   A head pointer with no model and no WebAssembly, in the tradition of Camera
   Mouse (Betke, Gips and Fleming, Boston College, 2002): the player picks a
   spot on the face in the front camera's picture (the tip of the nose, or the
   point between the brows), and each new frame finds that spot again by
   normalized cross-correlation in a small window around where it was. Its
   movement from where it was picked moves the pointer, and the game's own Look
   and hold presses what the pointer rests on. Every line it runs is in this
   file.
   Frames go from the camera to a small canvas on this page, are read as grey
   levels and dropped; no frame is kept, saved or sent, and the picked spot is
   held in memory only while the page is open.
   The first part is pure (no page, camera or clock) so it can be tested on
   its own; the second puts it on a game page. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HeadMouseCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Grey levels from RGBA bytes (Rec. 601 weights, in integers).
  function gray(rgba, w, h, out) {
    const n = w * h, g = out && out.length === n ? out : new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8;
    return g;
  }

  // A template: the square patch around (cx, cy), less its mean, with its
  // energy. A flat patch (a plain cheek, a dark frame) cannot be matched and
  // gives null.
  function patch(img, w, h, cx, cy, half) {
    cx = Math.round(cx); cy = Math.round(cy);
    if (cx - half < 0 || cy - half < 0 || cx + half >= w || cy + half >= h) return null;
    const size = 2 * half + 1, data = new Float32Array(size * size);
    let k = 0, sum = 0;
    for (let y = cy - half; y <= cy + half; y++) for (let x = cx - half, r = y * w; x <= cx + half; x++) sum += data[k++] = img[r + x];
    const mean = sum / data.length;
    let energy = 0;
    for (let i = 0; i < data.length; i++) { data[i] -= mean; energy += data[i] * data[i]; }
    if (energy < data.length * 4) return null;
    return { data, half, size, energy };
  }

  // The same, sampled every `step` pixels (bilinear) instead of every pixel:
  // the spot as it would look with the face nearer (step under 1) or farther.
  function patchScaled(img, w, h, cx, cy, half, step) {
    if (step === 1) return patch(img, w, h, cx, cy, half);
    const reach = half * step + 1;
    if (cx - reach < 0 || cy - reach < 0 || cx + reach >= w - 1 || cy + reach >= h - 1) return null;
    const size = 2 * half + 1, data = new Float32Array(size * size);
    let k = 0, sum = 0;
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) {
      const x = cx + i * step, y = cy + j * step, x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, o = y0 * w + x0;
      sum += data[k++] = img[o] * (1 - u) * (1 - v) + img[o + 1] * u * (1 - v) + img[o + w] * (1 - u) * v + img[o + w + 1] * u * v;
    }
    const mean = sum / data.length;
    let energy = 0;
    for (let i = 0; i < data.length; i++) { data[i] -= mean; energy += data[i] * data[i]; }
    return energy < data.length * 4 ? null : { data, half, size, energy };
  }

  // Normalized cross-correlation of a template with the patch centred on
  // (x, y): 1 is the same picture, whatever its brightness and contrast.
  function score(img, w, h, tpl, x, y) {
    const half = tpl.half, size = tpl.size, n = size * size, T = tpl.data;
    if (x - half < 0 || y - half < 0 || x + half >= w || y + half >= h) return -1;
    let s = 0, s2 = 0, st = 0, k = 0;
    for (let yy = y - half; yy <= y + half; yy++) {
      const r = yy * w + x - half;
      for (let i = 0; i < size; i++) { const v = img[r + i]; s += v; s2 += v * v; st += v * T[k++]; }
    }
    const variance = s2 - s * s / n;
    return variance <= 1e-6 ? 0 : st / Math.sqrt(variance * tpl.energy);
  }

  // The best match within `radius` of (cx, cy): every second place first,
  // then every place around the best of those, then a parabola through its
  // neighbours for a fraction of a pixel.
  function match(img, w, h, tpl, cx, cy, radius) {
    cx = Math.round(cx); cy = Math.round(cy);
    const half = tpl.half, x0 = Math.max(half, cx - radius), x1 = Math.min(w - 1 - half, cx + radius);
    const y0 = Math.max(half, cy - radius), y1 = Math.min(h - 1 - half, cy + radius);
    let best = { x: cx, y: cy, score: -1 };
    if (x0 > x1 || y0 > y1) return best;
    const step = radius > 3 ? 2 : 1;
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      const s = score(img, w, h, tpl, x, y); if (s > best.score) best = { x, y, score: s };
    }
    // Then every place within two of the coarse best, and uphill from there
    // one place at a time: a long slanted ridge of good matches (an edge, a
    // fold) can hide its top between the coarse places.
    const at = (x, y) => score(img, w, h, tpl, x, y);
    const around = (bx, by, r) => {
      let moved = false;
      for (let y = Math.max(y0, by - r); y <= Math.min(y1, by + r); y++) for (let x = Math.max(x0, bx - r); x <= Math.min(x1, bx + r); x++) {
        if (x === bx && y === by) continue;
        const s = at(x, y); if (s > best.score) { best = { x, y, score: s }; moved = true; }
      }
      return moved;
    };
    if (step > 1) around(best.x, best.y, 2);
    for (let i = 0; i < radius && around(best.x, best.y, 1); i++);
    // A fraction of a pixel: a quadratic through the best place and its eight
    // neighbours, cross term included, or each axis on its own where that
    // surface is not a hilltop.
    const { x: bx, y: by, score: s0 } = best;
    const n = [[at(bx - 1, by - 1), at(bx, by - 1), at(bx + 1, by - 1)], [at(bx - 1, by), s0, at(bx + 1, by)], [at(bx - 1, by + 1), at(bx, by + 1), at(bx + 1, by + 1)]];
    if (n.some(r => r.some(v => v <= -1))) return best;
    const gx = (n[1][2] - n[1][0]) / 2, gy = (n[2][1] - n[0][1]) / 2;
    const xx = n[1][2] - 2 * s0 + n[1][0], yy = n[2][1] - 2 * s0 + n[0][1], xy = (n[2][2] - n[0][2] - n[2][0] + n[0][0]) / 4;
    const det = xx * yy - xy * xy;
    let ox = 0, oy = 0;
    if (xx < 0 && det > 1e-12) { ox = -(yy * gx - xy * gy) / det; oy = -(xx * gy - xy * gx) / det; }
    else { const one = (g, c) => { const o = c < 0 ? -g / c : 0; return Math.abs(o) <= .75 ? o : 0; }; ox = one(gx, xx); oy = one(gy, yy); }
    return { x: bx + clamp(ox, -.5, .5), y: by + clamp(oy, -.5, .5), score: s0 };
  }

  // How well a spot can be followed: the smaller eigenvalue of the structure
  // tensor over its patch (Shi and Tomasi, 1994). An edge scores low (it
  // slides along itself); a corner or the nose tip's shading scores high.
  function texture(img, w, h, cx, cy, half) {
    cx = Math.round(cx); cy = Math.round(cy);
    if (cx - half < 1 || cy - half < 1 || cx + half >= w - 1 || cy + half >= h - 1) return 0;
    let a = 0, b = 0, c = 0;
    for (let y = cy - half; y <= cy + half; y++) for (let x = cx - half; x <= cx + half; x++) {
      const i = y * w + x, gx = (img[i + 1] - img[i - 1]) / 2, gy = (img[i + w] - img[i - w]) / 2;
      a += gx * gx; b += gx * gy; c += gy * gy;
    }
    const n = (2 * half + 1) ** 2;
    return ((a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b)) / n;
  }

  // The best spot to follow within `radius` of (cx, cy), for the automatic
  // pick. `pull` favours the middle: the strongest corner in a face is often
  // stubble or a mouth corner at the circle's edge, which moves little when the
  // head turns, while the nose tip, a little less textured, sits where the
  // player put it. Each spot's strength is weighed by 1 - pull (d / radius)².
  function bestFeature(img, w, h, cx, cy, radius, half, pull = 0) {
    let best = { x: Math.round(cx), y: Math.round(cy), texture: -1, weight: -1 };
    for (let y = Math.round(cy - radius); y <= cy + radius; y += 2) for (let x = Math.round(cx - radius); x <= cx + radius; x += 2) {
      const d2 = ((x - cx) ** 2 + (y - cy) ** 2) / (radius * radius);
      if (d2 > 1) continue;
      const t = texture(img, w, h, x, y, half), weight = t * (1 - pull * d2);
      if (weight > best.weight) best = { x, y, texture: t, weight };
    }
    return best;
  }

  // The tracker. Following only the picture the spot had a frame ago lets
  // small errors add up until the pointer has wandered off (the template
  // update problem); following only the picture it had when it was picked
  // loses it as soon as the head turns. So each frame the spot is found with
  // its latest picture, then checked against the first one close by: while
  // that one still fits, its place wins and the latest picture is taken
  // afresh there (Matthews, Ishikawa and Baker, 2004).
  // What counts as a fit is measured, not fixed: `typical` follows the scores
  // of good frames, which run near 1 in good light and lower in a dim, grainy
  // picture. Anything in a window of a textured scene matches about .7, so a
  // frame well below typical is a miss, and enough misses in a row (the face
  // left the picture, a hand passed over it) is a lost spot.
  // Leaning in or out changes the spot's size, which correlation does not
  // forgive; the first picture is also kept as the face would look about a
  // fifth nearer and a sixth farther, and whichever fits best anchors (the
  // first size alone would still fit, but a pixel off).
  // A frame that fits nothing is unreliable: the page holds the pointer back
  // rather than leave it resting where a dwell could finish. Being lost is a
  // matter of time (`lose` milliseconds of misses), not of frames, so a slow
  // camera does not give up sooner or later than a fast one.
  const SCALES = [1, 1 / 1.2, 1 / .85];
  function tracker({ half = 8, radius = 20, lose = 500, margin = .15, floor = .5, anchor = true } = {}) {
    let firsts = null, latest = null, at = null, missSince = null, anchored = false, last = null, typical = .95, scale = 1, drifting = 0;
    const api = {
      lock(img, w, h, x, y) {
        const p = patch(img, w, h, x, y, half);
        if (!p) return false;
        firsts = SCALES.map(s => ({ s, t: s === 1 ? p : patchScaled(img, w, h, Math.round(x), Math.round(y), half, s) })).filter(a => a.t);
        latest = p; at = { x: Math.round(x), y: Math.round(y) }; missSince = null; anchored = true; typical = .95; scale = 1;
        last = { x: at.x, y: at.y, score: 1, anchored: true, reliable: true, lost: false, typical, scale };
        return true;
      },
      update(img, w, h, { wide = false, t = 0 } = {}) {
        if (!firsts) return null;
        const fit = Math.max(floor, typical - margin), need = Math.max(floor, typical - margin * .8);
        let m = match(img, w, h, latest, at.x, at.y, wide ? Math.max(w, h) : radius);
        if (m.score < fit && !wide) { const far = match(img, w, h, latest, at.x, at.y, radius * 2); if (far.score > m.score) m = far; }
        // Each size of the first picture is tried; the one that fits best anchors.
        // Away from the anchor, the latest picture can slide onto a neighbouring
        // feature (nostrils change shape as the head nods, and the picture of
        // the nose tip beside them wins), so every third frame the first picture
        // is also looked for in a wider window, and a clear fit there brings
        // the spot back.
        anchored = false;
        if (anchor) {
          const near = (r, x, y) => { let best = null; for (const f of firsts) { const a = match(img, w, h, f.t, x, y, r); if (!best || a.score > best.a.score) best = { a, s: f.s }; } return best; };
          let best = near(3, m.x, m.y);
          if (best && best.a.score < need && ++drifting % 3 === 0) {
            const wider = near(Math.round(radius * 1.5), at.x, at.y);
            if (wider && wider.a.score >= need + .02) best = wider;
          }
          if (best && best.a.score >= need) { anchored = true; drifting = 0; scale = best.s; m = { x: best.a.x, y: best.a.y, score: Math.max(best.a.score, m.score) }; }
        }
        const reliable = m.score >= fit;
        if (reliable) {
          at = { x: m.x, y: m.y }; missSince = null; typical += .05 * (Math.min(1, m.score) - typical);
          if (anchored || m.score >= typical - .03) latest = patch(img, w, h, m.x, m.y, half) || latest;
        } else if (missSince === null) missSince = t;
        last = { x: at.x, y: at.y, score: m.score, anchored, reliable, lost: missSince !== null && t - missSince >= lose, typical, scale };
        return last;
      },
      forget() { firsts = latest = at = last = null; missSince = null; typical = .95; scale = 1; },
      get locked() { return !!firsts; },
      get last() { return last; },
      half, radius
    };
    return api;
  }

  // The one-euro filter (Casiez, Roussel and Vogel, 2012): steady at rest,
  // quick when the head moves fast. Times in milliseconds.
  function oneEuro({ minCutoff = 1, beta = 0, dCutoff = 1 } = {}) {
    let x = null, dx = 0, last = null;
    const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    return {
      filter(value, t) {
        if (x === null || last === null || t <= last) { if (x === null) x = value; last = t; return x; }
        const dt = Math.min(.25, (t - last) / 1000); last = t;
        const raw = (value - x) / dt; dx += alpha(dCutoff, dt) * (raw - dx);
        x += alpha(minCutoff + beta * Math.abs(dx), dt) * (value - x);
        return x;
      },
      reset() { x = null; dx = 0; last = null; }
    };
  }

  // How far the spot moves (as a share of the picture's width) to take the
  // pointer from the middle of the page to its edge.
  const REACH = { small: .06, medium: .09, large: .13 };
  // From the spot's place to a point on the page. The camera sees the player
  // as others do, so a turn to the player's left moves the spot right in the
  // picture: across is mirrored. Heads nod less far than they turn, so up and
  // down need a little less movement. Smoothing is a one-euro filter; the dead
  // zone is a rubber band: the pointer moves only when its target is more
  // than `dead` pixels away, and then by the excess, so a still head holds a
  // still pointer while a moving one is not slowed into steps.
  function mapper({ reach = REACH.medium, vertical = .75, dead = 5, minCutoff = .8, beta = .6 } = {}) {
    let rest = null, out = null;
    const fu = oneEuro({ minCutoff, beta }), fv = oneEuro({ minCutoff, beta });
    return {
      rest(x, y) { rest = { x, y }; out = null; fu.reset(); fv.reset(); },
      get resting() { return rest; },
      set reach(r) { reach = r; },
      // `frameWidth` is the picture's width; `area` is {x0, y0, x1, y1} on the page.
      map(spot, frameWidth, area, t) {
        if (!rest) return null;
        const span = reach * frameWidth;
        const u = fu.filter(clamp(-(spot.x - rest.x) / span, -1.1, 1.1), t), v = fv.filter(clamp((spot.y - rest.y) / (span * vertical), -1.1, 1.1), t);
        const target = { x: clamp((area.x0 + area.x1) / 2 + u * (area.x1 - area.x0) / 2, area.x0, area.x1), y: clamp((area.y0 + area.y1) / 2 + v * (area.y1 - area.y0) / 2, area.y0, area.y1) };
        if (!out) out = target;
        else {
          const dx = target.x - out.x, dy = target.y - out.y, far = Math.hypot(dx, dy);
          if (far > dead) { const k = (far - dead) / far; out = { x: out.x + dx * k, y: out.y + dy * k }; }
        }
        return { x: out.x, y: out.y, u, v, tx: target.x, ty: target.y };
      }
    };
  }

  return { clamp, gray, patch, patchScaled, score, match, texture, bestFeature, tracker, oneEuro, mapper, REACH };
});

/* The head mouse on a game page. It offers itself where the page has a way to
   choose by resting a pointer: the shared control frame's Look and hold (its
   row "Look with") and the camera games' own Settings (their "Look with",
   which the F-Droid build keeps at Pointer). It adds two rows there, Head
   mouse and Head moves, and once on it moves the page's pointer by sending
   ordinary pointer movements, so Look and hold, its rings, its dead zone and
   its keys all work as they do for a mouse.
   The camera starts only after a press in the game that is open, as in every
   other build: choosing Head mouse in Settings, or pressing its camera key. */
(function () {
  'use strict';
  if (typeof window !== 'object' || typeof document !== 'object' || window.HeadMouse) return;
  const Core = window.HeadMouseCore;
  // The camera-free pages hide the camera from the games; the page keeps one
  // way to it for the head mouse alone (tools/headmouse_recipe.py).
  const media = () => (typeof window.MINIMAL_HEADMOUSE_MEDIA === 'function' ? window.MINIMAL_HEADMOUSE_MEDIA() : navigator.mediaDevices) || null;
  const KEY = 'minimal-headmouse.v1';
  // The picture is read about 320 pixels wide (the camera's own width over a whole number); its height follows.
  let W = 320;
  let settings = { on: false, moves: 'medium' };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') settings = { on: s.on === true, moves: Core.REACH[s.moves] ? s.moves : 'medium' }; } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) {} };

  const STYLE = `.hm-key{position:fixed;left:var(--hm-left,max(14px,calc(env(safe-area-inset-left) + 14px)));top:var(--hm-top,auto);bottom:var(--hm-bottom,max(14px,calc(env(safe-area-inset-bottom) + 14px)));width:56px;height:56px;box-sizing:border-box;border-radius:50%;
border:1px solid var(--ink,CanvasText);background:var(--bg,var(--paper,Canvas));color:var(--ink,CanvasText);display:grid;place-items:center;z-index:62;padding:0;cursor:pointer;touch-action:manipulation;}
.hm-key[hidden],.hm-panel[hidden],.hm-cursor[hidden]{display:none!important;}
.hm-key svg{width:46%;height:46%;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;overflow:visible;}
.hm-key .hm-fill{position:absolute;inset:-6px;width:calc(100% + 12px);height:calc(100% + 12px);}
.hm-key .hm-fill circle{fill:none;stroke:var(--ink,CanvasText);stroke-width:3;}
.hm-cursor{position:fixed;left:0;top:0;width:0;height:0;z-index:63;pointer-events:none;}
.hm-cursor::before{content:"";position:absolute;left:-9px;top:-9px;width:18px;height:18px;box-sizing:border-box;border-radius:50%;border:2px solid var(--ink,CanvasText);box-shadow:0 0 0 3px var(--bg,var(--paper,Canvas));}
.hm-cursor::after{content:"";position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;background:var(--ink,CanvasText);}
.hm-panel{position:fixed;inset:0;z-index:64;display:grid;place-items:center;background:color-mix(in srgb,var(--bg,var(--paper,Canvas)) 86%,transparent);}
.hm-card{display:grid;gap:12px;justify-items:center;max-width:min(92vw,520px);padding:16px;color:var(--ink,CanvasText);font:inherit;text-align:center;}
.hm-card canvas{width:min(86vw,440px,calc(60dvh * 4 / 3));height:auto;border:1px solid var(--ink,CanvasText);border-radius:8px;touch-action:none;cursor:crosshair;background:#000;}
.hm-card p{margin:0;line-height:1.4;}
.hm-card .hm-buttons{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;}
.hm-card button{font:inherit;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid var(--ink,CanvasText);background:var(--bg,var(--paper,Canvas));color:var(--ink,CanvasText);}
.hm-video{position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1;}`;
  const ICON = {
    camera: '<path d="M3 8h4l2-3h6l2 3h4v11H3ZM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/>',
    pick: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>'
  };

  let host = null, rows = null, ui = null, phase = 'off'; // off, ready (key shown), starting, picking, running
  let stream = null, video = null, canvas = null, ctx = null, img = null, frameH = 240, handle = 0, seenTime = -1, lastFrame = 0;
  let resume = false, pickHold = null, keyDwell = 0, lastPoint = null, pickReason = '';
  const track = Core.tracker(), map = Core.mapper({ reach: Core.REACH[settings.moves] });
  const stats = { path: null, unreliable: 0, frames: 0, ms: 0, grabMs: 0, moveMs: 0, msMax: 0, lost: 0, picks: 0, started: 0, log: null };

  // ---- Where it lives: beside the page's own Look with.
  function findHost() {
    const frameLook = document.querySelector('[data-access="look"]');
    if (frameLook) {
      const model = document.querySelector('[data-access="hold"]') || frameLook;
      let after = frameLook; if (after.nextElementSibling && after.nextElementSibling.dataset.access === 'look-note') after = after.nextElementSibling;
      return { kind: 'frame', look: frameLook, model, after, active: () => !frameLook.hidden };
    }
    const input = document.getElementById('input'), row = input && input.closest('label,.row');
    if (row) return { kind: 'game', look: row, model: row, after: row, active: () => true };
    return null;
  }
  // A row made like the sheet's own: a labelled select, or a text button that
  // steps through its choices where the sheet uses those.
  function makeRow(model, id, label, options, get, set) {
    const select = model.querySelector('select'), button = !select && model.querySelector('button');
    let node, paint;
    if (select) {
      const c = document.createElement('select'); c.id = 'head-mouse-' + id; if (select.className) c.className = select.className;
      for (const [v, t] of options) { const o = document.createElement('option'); o.value = v; o.textContent = t; c.append(o); }
      if (model.tagName === 'LABEL') { node = document.createElement('label'); node.append(label + ' ', c); }
      else { node = document.createElement('div'); const s = document.createElement('span'); s.id = c.id + '-label'; s.textContent = label; c.setAttribute('aria-labelledby', s.id); node.append(s, c); }
      c.addEventListener('change', () => set(c.value));
      paint = () => { c.value = get(); };
    } else {
      node = document.createElement('div'); const s = document.createElement('span'), c = document.createElement('button'), st = document.createElement('span');
      s.id = 'head-mouse-' + id + '-label'; s.textContent = label; c.type = 'button'; c.id = 'head-mouse-' + id; if (button && button.className) c.className = button.className;
      st.id = c.id + '-state'; c.append(st); c.setAttribute('aria-labelledby', s.id + ' ' + st.id); node.append(s, c);
      c.addEventListener('click', () => { const i = options.findIndex(o => o[0] === get()); set(options[(i + 1) % options.length][0]); });
      paint = () => { st.textContent = (options.find(o => o[0] === get()) || options[0])[1]; };
    }
    node.className = (model.className || '').replace(/\baccess-row\b/, '').trim() + ' head-mouse-row';
    node.dataset.headMouse = id;
    return { node, paint };
  }
  function mount() {
    host = findHost(); if (!host) return false;
    const on = makeRow(host.model, 'on', 'Head mouse', [['off', 'Off'], ['on', 'On']], () => settings.on ? 'on' : 'off', v => choose(v === 'on'));
    const moves = makeRow(host.model, 'moves', 'Head moves', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], () => settings.moves, v => { settings.moves = Core.REACH[v] ? v : 'medium'; map.reach = Core.REACH[settings.moves]; save(); paintRows(); });
    rows = { on, moves };
    host.after.after(on.node, moves.node);
    // Shown with the frame's own Look with, which shows only while Access is Look and hold.
    new MutationObserver(() => { paintRows(); sync(false); }).observe(host.look, { attributes: true, attributeFilter: ['hidden'] });
    paintRows(); sync(false);
    return true;
  }
  function paintRows() {
    if (!rows) return;
    const shown = host.active();
    rows.on.node.hidden = !shown; rows.moves.node.hidden = !shown || !settings.on;
    rows.on.paint(); rows.moves.paint();
  }
  // Choosing On in Settings is a press in this game: Settings closes, as it
  // does for Calibrate, and the camera starts.
  function choose(on) {
    settings.on = on; save(); paintRows();
    if (!on) { stop(); setPhase('off'); return; }
    if (!host.active()) return;
    const sheet = rows.on.node.closest('dialog');
    if (sheet && sheet.open && sheet.close) sheet.close();
    start();
  }
  // Whether the head mouse belongs on this page right now.
  function sync() {
    const want = settings.on && host && host.active();
    if (!want) { if (phase !== 'off') { stop(); setPhase('off'); } return; }
    if (phase === 'off') setPhase('ready');
  }

  // ---- What it shows: the camera key, the picking panel and the pointer.
  function build() {
    if (ui) return ui;
    const st = document.createElement('style'); st.id = 'head-mouse-style'; st.textContent = STYLE; document.head.append(st);
    const key = document.createElement('button'); key.type = 'button'; key.className = 'hm-key'; key.hidden = true;
    key.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"></svg><svg class="hm-fill" viewBox="0 0 68 68" aria-hidden="true"><circle cx="34" cy="34" r="32" transform="rotate(-90 34 34)"/></svg>';
    key.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); pressKey(); });
    const cursor = document.createElement('div'); cursor.className = 'hm-cursor'; cursor.hidden = true; cursor.setAttribute('aria-hidden', 'true');
    const panel = document.createElement('div'); panel.className = 'hm-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'hm-title');
    panel.innerHTML = '<div class="hm-card"><p id="hm-title"></p><canvas width="320" height="240" aria-hidden="true"></canvas><p class="hm-how" role="status"></p>'
      + '<div class="hm-buttons"><button type="button" data-hm="lock">Use the circle</button><button type="button" data-hm="stop">Turn off</button></div></div>';
    const preview = panel.querySelector('canvas'), title = panel.querySelector('#hm-title'), how = panel.querySelector('.hm-how');
    preview.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const r = preview.getBoundingClientRect(), x = (1 - (e.clientX - r.left) / r.width) * W, y = (e.clientY - r.top) / r.height * frameH;
      lockAt(x, y);
    });
    panel.addEventListener('click', e => {
      const b = e.target.closest('[data-hm]'); if (!b) return; e.stopPropagation();
      if (b.dataset.hm === 'lock') { const c = autoSpot(); if (c) lockAt(c.x, c.y); }
      else { choose(false); }
    });
    // While picking, the panel keeps the keys to itself: Enter takes the spot in the circle, Escape turns the head mouse off.
    addEventListener('keydown', e => {
      if (phase !== 'picking') return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); const c = autoSpot(); if (c) lockAt(c.x, c.y); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); choose(false); }
    }, true);
    document.body.append(key, cursor, panel);
    ui = { key, cursor, panel, preview, pctx: preview.getContext('2d'), title, how, fill: key.querySelector('.hm-fill circle') };
    return ui;
  }
  function setPhase(next) {
    phase = next; build();
    const { key, cursor, panel } = ui;
    key.hidden = !(next === 'ready' || next === 'running');
    key.querySelector('svg').innerHTML = next === 'running' ? ICON.pick : ICON.camera;
    key.setAttribute('aria-label', next === 'running' ? 'Pick the spot again' : 'Start the head mouse');
    cursor.hidden = next !== 'running';
    panel.hidden = next !== 'picking';
    if (next === 'picking') {
      leave();
      ui.title.textContent = pickReason || 'Pick a spot on your face for the pointer to follow.';
      ui.how.textContent = 'Tap the tip of your nose or the point between your brows, or put it in the circle and hold still.';
      pickHold = null; setTimeout(() => panel.querySelector('[data-hm="lock"]').focus({ preventScroll: true }), 0);
    }
    paintKey(0); document.body.dataset.headMouse = next;
    if (!key.hidden) requestAnimationFrame(placeKey);
  }
  // The key stands in the first corner with nothing to press under it, so it
  // never covers the game's own keys (the frame's pad and toolbar move with
  // the page's shape).
  const BUSY = 'button,a,input,select,textarea,label,summary,canvas,[role],[tabindex],.access-key,.access-tool';
  function placeKey() {
    if (!ui || ui.key.hidden) return;
    const s = 56, m = 14;
    const corners = [['left', 'bottom'], ['right', 'bottom'], ['left', 'top'], ['right', 'top']];
    ui.key.style.visibility = 'hidden';
    let pick = corners[0];
    for (const c of corners) {
      const x0 = c[0] === 'left' ? m : innerWidth - m - s, y0 = c[1] === 'top' ? m : innerHeight - m - s;
      const busy = [[.5, .5], [.1, .1], [.9, .1], [.1, .9], [.9, .9]].some(([fx, fy]) => { const n = document.elementFromPoint(x0 + fx * s, y0 + fy * s); return n && n !== ui.cursor && n.closest(BUSY); });
      if (!busy) { pick = c; break; }
    }
    ui.key.style.visibility = '';
    const st = ui.key.style, edge = side => `max(${m}px,calc(env(safe-area-inset-${side}) + ${m}px))`;
    st.setProperty('--hm-left', pick[0] === 'left' ? edge('left') : 'auto'); st.right = pick[0] === 'right' ? edge('right') : 'auto';
    st.setProperty('--hm-top', pick[1] === 'top' ? edge('top') : 'auto'); st.setProperty('--hm-bottom', pick[1] === 'bottom' ? edge('bottom') : 'auto');
  }
  addEventListener('resize', () => setTimeout(placeKey, 300));
  function pressKey() { if (phase === 'ready') start(); else if (phase === 'running') { pickReason = ''; setPhase('picking'); } }
  function paintKey(p) { if (!ui) return; const C = 2 * Math.PI * 32; ui.fill.setAttribute('stroke-dasharray', (p * C).toFixed(1) + ' ' + C.toFixed(1)); ui.fill.style.display = p > 0 ? '' : 'none'; }

  // ---- The camera.
  async function start() {
    if (phase === 'starting' || phase === 'picking' || phase === 'running') return;
    const md = media();
    setPhase('starting');
    try {
      if (!md || !md.getUserMedia) throw Error('No camera');
      const s = await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
      if (phase !== 'starting' || document.hidden) { for (const t of s.getTracks()) t.stop(); if (phase === 'starting') setPhase('ready'); return; }
      stream = s;
      if (!video) { video = document.createElement('video'); video.className = 'hm-video'; video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true'); document.body.append(video); }
      video.srcObject = s;
      for (const t of s.getVideoTracks()) t.addEventListener('ended', () => { if (stream === s) { stop(); setPhase('ready'); } });
      await video.play();
      stats.started++;
      if (track.locked) { busy = true; try { await resumeTracking(); } finally { busy = false; } } else { pickReason = ''; setPhase('picking'); }
      schedule();
    } catch (_) {
      stop(); setPhase('ready');
      if (ui) ui.key.setAttribute('aria-label', 'Camera unavailable. Press to try again');
    }
  }
  function stop() {
    if (phase === 'running') leave();
    if (handle) { cancelAnimationFrame(handle); handle = 0; }
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null; if (video) video.srcObject = null; seenTime = -1; lastPoint = null; keyDwell = 0;
  }
  function schedule() { if (stream && !handle) handle = requestAnimationFrame(tick); }
  // The picture, at most thirty times a second, each a new camera frame.
  // A phone camera's frames are usually planar YUV in ordinary memory, whose
  // first plane is the grey picture itself: copying just that plane, and while
  // following just the square the next search can reach, costs a Pixel 9a
  // under half a millisecond. Drawing the frame on a canvas and reading it
  // back cost it 12 ms a frame, so that is only the fallback (frames held as
  // pictures on the graphics side, as a desktop browser gives them).
  const PLANAR = new Set(['I420', 'I420A', 'I422', 'I444', 'NV12', 'NV12A']);
  let planar = typeof VideoFrame === 'function', buf = null;
  function size(w, h) {
    if (w !== W || h !== frameH || !img) { W = w; frameH = h; img = new Float32Array(w * h); if (ui) { ui.preview.width = w; ui.preview.height = h; } return true; }
    return false;
  }
  function region(around, h) {
    if (!around) return { x0: 0, y0: 0, x1: W, y1: h };
    const reach = 2 * track.radius + track.half + 4;
    return { x0: Math.max(0, Math.floor(around.x - reach)), y0: Math.max(0, Math.floor(around.y - reach)), x1: Math.min(W, Math.ceil(around.x + reach + 1)), y1: Math.min(h, Math.ceil(around.y + reach + 1)) };
  }
  async function grabPlanar(around) {
    let f = null;
    try { f = new VideoFrame(video); } catch (_) { planar = false; return false; }
    try {
      if (!PLANAR.has(f.format)) { planar = false; return false; }
      const v = f.visibleRect, k = Math.max(1, Math.round(v.width / 320)), w = Math.floor(v.width / k), h = Math.floor(v.height / k);
      if (size(w, h)) around = null;
      // Whole pixels of the picture, on even camera pixels so the colour planes line up.
      const r = region(around, h), even = n => n - (n & 1);
      const sx = even(v.x + r.x0 * k), sy = even(v.y + r.y0 * k);
      const rect = { x: sx, y: sy, width: Math.min(v.x + v.width - sx, even((r.x1 - r.x0) * k + 1)), height: Math.min(v.y + v.height - sy, even((r.y1 - r.y0) * k + 1)) };
      const n = f.allocationSize({ rect });
      if (!buf || buf.length < n) buf = new Uint8Array(n);
      await f.copyTo(buf, { rect });
      // The luma plane comes first, rect.width to a row; k by k camera pixels make one picture pixel.
      const ox = (sx - v.x) / k, oy = (sy - v.y) / k, cols = Math.floor(rect.width / k), rows = Math.floor(rect.height / k), kk = k * k;
      for (let j = 0; j < rows; j++) {
        const py = oy + j; if (py < 0 || py >= h) continue;
        for (let i = 0; i < cols; i++) {
          const px = ox + i; if (px < 0 || px >= w) continue;
          let s = 0; for (let b = 0; b < k; b++) for (let a = 0, q = (j * k + b) * rect.width + i * k; a < k; a++) s += buf[q + a];
          img[py * w + px] = s / kk;
        }
      }
      return true;
    } finally { f.close(); }
  }
  function grabCanvas(around) {
    const h = Math.round(320 * video.videoHeight / video.videoWidth);
    if (size(320, h)) around = null;
    if (!canvas || canvas.height !== h) { canvas = document.createElement('canvas'); canvas.width = W; canvas.height = h; ctx = canvas.getContext('2d', { willReadFrequently: true }); }
    const r = region(around, h), kx = video.videoWidth / W, ky = video.videoHeight / h, cw = r.x1 - r.x0, ch = r.y1 - r.y0;
    ctx.drawImage(video, r.x0 * kx, r.y0 * ky, cw * kx, ch * ky, r.x0, r.y0, cw, ch);
    const d = ctx.getImageData(r.x0, r.y0, cw, ch).data;
    for (let j = 0, q = 0; j < ch; j++) for (let i = 0, o = (r.y0 + j) * W + r.x0; i < cw; i++, q += 4) img[o + i] = (77 * d[q] + 150 * d[q + 1] + 29 * d[q + 2]) >> 8;
    return true;
  }
  async function grab(around) {
    if (!video || video.readyState < 2 || !video.videoWidth) return false;
    if (video.currentTime === seenTime) return false;
    seenTime = video.currentTime;
    if (planar && await grabPlanar(around)) { stats.path = 'planar'; return true; }
    stats.path = 'canvas';
    return grabCanvas(around);
  }
  let busy = false;
  async function tick(now) {
    handle = 0;
    if (!stream) return;
    if (!busy && now - lastFrame >= 30) {
      busy = true;
      const t0 = performance.now();
      try {
        if (await grab(phase === 'running' && track.locked ? track.last : null)) {
          lastFrame = now;
          const t1 = performance.now();
          if (stream && phase === 'picking') picking(now);
          else if (stream && phase === 'running') running(now);
          const ms = performance.now() - t0; stats.frames++; stats.ms += ms; stats.grabMs += t1 - t0; if (ms > stats.msMax) stats.msMax = ms;
        }
      } finally { busy = false; }
    }
    schedule();
  }

  // ---- Picking the spot: a tap on the picture, or the most trackable spot
  // in the circle once the head holds still there for a second and a half.
  // A front camera held for play puts the face a little above the middle; the circle sits where the nose usually is.
  const circle = () => ({ x: W / 2, y: Math.round(frameH * .42), r: Math.round(frameH * .16) });
  function autoSpot() { if (!img) return null; const c = circle(); const b = Core.bestFeature(img, W, frameH, c.x, c.y, c.r, track.half, .75); return b.texture > 2 ? b : null; }
  function picking(now) {
    const c = circle(), p = ui.pctx, spot = autoSpot();
    p.save(); p.setTransform(-1, 0, 0, 1, W, 0); p.drawImage(video, 0, 0, W, frameH); p.restore();
    p.lineWidth = 2; p.strokeStyle = '#fff'; p.beginPath(); p.arc(W - c.x, c.y, c.r, 0, 2 * Math.PI); p.stroke();
    if (spot) {
      if (pickHold && Math.hypot(spot.x - pickHold.x, spot.y - pickHold.y) <= 3) {} else pickHold = { x: spot.x, y: spot.y, since: now };
      const held = Math.min(1, (now - pickHold.since) / 1500);
      p.strokeStyle = '#fff'; p.lineWidth = 4; p.beginPath(); p.arc(W - c.x, c.y, c.r + 5, -Math.PI / 2, -Math.PI / 2 + held * 2 * Math.PI); p.stroke();
      p.fillStyle = '#fff'; p.beginPath(); p.arc(W - spot.x, spot.y, 3, 0, 2 * Math.PI); p.fill();
      if (held >= 1) lockAt(spot.x, spot.y);
    } else pickHold = null;
  }
  function lockAt(x, y) {
    away = false;
    if (!img || !track.lock(img, W, frameH, x, y)) { ui.how.textContent = 'That spot is too plain to follow. Try the tip of your nose, or the point between your brows.'; pickHold = null; return; }
    stats.picks++; map.rest(x, y); pickReason = ''; setPhase('running');
  }
  // Back from the background: the spot is looked for over the whole picture.
  async function resumeTracking() {
    let ok = false;
    for (let i = 0; i < 20 && !(ok = await grab(null)); i++) await new Promise(r => setTimeout(r, 50));
    if (!ok) { setPhase('running'); return; }
    const r = track.update(img, W, frameH, { wide: true, t: performance.now() });
    if (r && r.score >= .7) setPhase('running');
    else { pickReason = 'The spot was lost. Pick it again.'; setPhase('picking'); }
  }

  // ---- Following it, and moving the page's pointer.
  function area() { const b = Math.max(14, Math.round(Math.min(innerWidth, innerHeight) * .04)); return { x0: b, y0: b, x1: innerWidth - b, y1: innerHeight - b }; }
  // The page's pointer leaves (as a mouse leaving the window does), so no
  // ring keeps filling under a pointer that is no longer following the head.
  let away = false;
  function leave() {
    if (away) return;
    away = true; keyDwell = 0; paintKey(0);
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', pointerId: 1, isPrimary: true, bubbles: false, view: window }));
  }
  function running(now) {
    const r = track.update(img, W, frameH, { t: now });
    if (!r) return;
    if (r.lost) { stats.lost++; track.forget(); leave(); pickReason = 'The spot was lost. Pick it again.'; setPhase('picking'); return; }
    if (!r.reliable) { stats.unreliable++; leave(); return; }
    away = false;
    const p = map.map(r, W, area(), now);
    if (stats.log) stats.log.push({ t: Math.round(now), fx: +r.x.toFixed(2), fy: +r.y.toFixed(2), s: +r.score.toFixed(3), a: r.anchored ? 1 : 0, x: +p.x.toFixed(1), y: +p.y.toFixed(1), tx: +p.tx.toFixed(1), ty: +p.ty.toFixed(1) });
    const t2 = performance.now(); move(p.x, p.y, now); stats.moveMs += performance.now() - t2;
  }
  function move(x, y, now) {
    ui.cursor.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    lastPoint = { x, y };
    if (document.querySelector('dialog[open]')) return; // a sheet is open: the pointer waits
    const target = document.elementFromPoint(x, y) || document.documentElement;
    const init = { clientX: x, clientY: y, screenX: x, screenY: y, pointerType: 'mouse', pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, composed: true, view: window };
    target.dispatchEvent(new PointerEvent('pointermove', init));
    // The head mouse's own key fills like any Look and hold key: resting on it picks the spot again.
    const k = ui.key.getBoundingClientRect(), on = Math.hypot(x - (k.left + k.width / 2), y - (k.top + k.height / 2)) <= k.width / 2 + 6;
    keyDwell = on ? keyDwell + 1 : 0;
    const p = Math.min(1, keyDwell / 45); paintKey(p);
    if (p >= 1) { keyDwell = 0; pickReason = ''; setPhase('picking'); }
  }

  document.addEventListener('visibilitychange', () => {
    // A camera the player started comes back on after the app was in the background.
    if (document.hidden) { if (stream || phase === 'starting') { resume = true; stop(); setPhase('ready'); } }
    else if (resume) { resume = false; if (settings.on && host && host.active()) start(); }
  });
  addEventListener('pagehide', () => stop());

  // For tests and measurement: the state, the timings and an optional log of every frame.
  window.HeadMouse = {
    get state() { return { phase, on: settings.on, moves: settings.moves, host: host && host.kind, point: lastPoint, last: track.last, rest: map.resting, frameHeight: frameH, stats: { ...stats, log: undefined, avgMs: stats.frames ? stats.ms / stats.frames : 0 } }; },
    record(on = true) { stats.log = on ? [] : null; },
    takeLog() { const l = stats.log || []; if (stats.log) stats.log = []; return l; },
    lockAt: (x, y) => lockAt(x, y), autoSpot: () => autoSpot(), press: () => pressKey()
  };

  // The frame adds its rows a moment after the page loads; wait for them.
  function boot() {
    if (mount()) return;
    const o = new MutationObserver(() => { if (mount()) o.disconnect(); });
    o.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => o.disconnect(), 30000);
  }
  if (document.body) boot(); else addEventListener('DOMContentLoaded', boot, { once: true });
})();
