# Head mouse: head pointing F-Droid can build from source

The head mouse is the only camera input in the F-Droid build of Minimal Primitives. It moves
the pointer by following a spot the player picks on their face, in the tradition of Boston
College's Camera Mouse (Betke, Gips and Fleming, 2002). The full build uses Google's MediaPipe Face
Landmarker for head and eye pointing. Its prebuilt WebAssembly engine and binary model are excluded
from the F-Droid build.

## How it works

- The player picks a spot on their face in the front camera's picture: they tap the tip of the nose
  or the point between the brows, or hold still with it inside a circle for 1.5 seconds (the page
  then takes the most trackable spot in the circle by the Shi and Tomasi corner measure, weighted
  toward the middle so it lands on the nose rather than stubble at the circle's edge).
- Each camera frame is read about 320 pixels wide as gray levels. The spot (a 17 by 17 pixel patch) is
  found again by normalized cross-correlation within 20 pixels of where it was (every second place,
  then every place near the best), with a quadratic fit through the best place and its neighbors for
  a fraction of a pixel. Correlation ignores brightness and contrast, which helps in poor light.
- Drift: following only the latest picture of the spot lets small errors add up. Each frame the spot
  is also checked against the picture taken when it was picked; while that still fits, its place
  wins and the latest picture is refreshed there (Matthews, Ishikawa and Baker, 2004).
- Leaning in and out: the first picture is also kept as the face would look a fifth nearer and a
  sixth farther, and the best-fitting size anchors. While no size fits, the first picture is looked
  for in a wider window every third frame, so the latest picture cannot slide onto a neighboring
  feature for good.
- A frame that fits nothing holds the pointer back at once: the page gets a pointer leave, as when a
  mouse leaves the window, so no Look and hold ring keeps filling under a pointer that stopped
  following the head. Half a second of such frames (the face left the picture, a hand passed over
  it) and the spot is lost; the picking panel comes back. What counts as a fit follows the scores of
  recent good frames, so a grainy, dim picture is not mistaken for a lost spot.
- Frames: a phone camera's planar frames are read straight from their gray plane with WebCodecs'
  `VideoFrame.copyTo`, only the square the next search can reach; a canvas is the fallback.
- The spot's movement from where it was picked moves the pointer (mirrored across, a one-euro filter
  for smoothing, and a rubber-band dead zone of 5 pixels so a still head holds a still pointer). Head
  moves (Small, Medium, Large) sets how far the spot travels to reach the edge of the page.
- It moves the page's pointer with ordinary pointer events. Look and hold by Pointer in the shared
  control frame, and the camera games' own pointer play, then press what it rests on, with their own
  rings, dead zones and keys. No new input system: the head mouse changes none of the frame's code.
- Its own key (a camera, then a target) stands in a free corner. Pressing it, or resting the pointer
  on it until its ring fills, picks the spot again.

Nothing in it is a model, WebAssembly or a third-party file: `adapters/headmouse.js` is about 670
lines of plain JavaScript under the collection's MIT license. Frames are never kept, saved or sent;
the picked spot lives in memory only while the game is open. The camera starts only after a press in
the open game, as in the full build.

## Where it is

- `adapters/headmouse.js`: the tracker (pure, tested on its own) and the page layer.
- `tools/headmouse_recipe.py`: build-only page changes, with anchors that must match once.
- `variants.json`: `fdroid` enables `"headMouse": true` and keeps MediaPipe and the original head
  and eye input disabled.
- Settings: two rows, Head mouse (Off, On) and Head moves, beside Look with. In the framed games they
  show while Access is Look and hold; in Glance, Glyph, Shoo, Nod and Pursuit they are always there.
  The choice is the player's, shared by every game.

Build it with `python3 tools/build.py --variant fdroid`. The Android `fdroid` flavor declares
CAMERA (camera hardware not required) and passes a bundled page's request for the camera to
Android's own prompt when the player turns the head mouse on.

Still to do before it reaches F-Droid users, all mine: a new version through the usual
signed-release route, new store screenshots if wanted, and then an update to the F-Droid recipe.
The request filed as fdroiddata !61268 (0.5.22) is unchanged and still describes the build without
a camera.

## Measured against MediaPipe head mode

How it was measured, so the two inputs saw the same frames:

- A test person and their head movements were made on io with local models (Z-Image Turbo for the
  portrait, Wan 2.2 for a head turn of about 30 degrees and a nod, each played forward and back so
  the head returns to exactly its first frame). No real person is in the test material.
- `session.webm` (150 s at 30 frames a second, 640 by 480): 30 s holding still, then two minutes of
  turn, rest 1.5 s, nod, rest 1.5 s, twelve times. Every frame has fresh sensor noise.
  `session-dim.webm` is the same timeline at a third of the light with three and a half times the
  noise, as a dim room looks after a phone camera's gain.
- A stand-in for `getUserMedia` handed that video to each page; nothing else was changed. MediaPipe
  head mode ran in the full build's Akari through Look and hold (Head), with a typical calibration
  re-centered on its one-dot start; the head mouse ran in the `fdroid` build's Akari (then a variant
  of its own) through Look and hold (Pointer). The pointer's place was logged every frame against video time.
- Jitter: spread of the pointer around its mean during the still part (5 to 30 s). Travel: how far
  the pointer goes at the far end of the turn. Rest error: where the pointer settles in each rest
  compared with the still part, 24 rests over the two minutes. Desktop runs in headless Chromium on
  io (900 by 700 page). CPU on the Pixel 9a in Chrome 158 over adb, from `/proc` for every Chrome
  process, against a baseline with the same video playing and no tracker.
- Scripts and raw logs: `measure/` and `runs/` in the work folder (not in the repository).

### Results

Pointer on a 900 by 700 page (desktop Chromium on io), the same 150 s video for each run:

| Input | Light | Jitter at rest, RMS px (p95) | Head mouse before its dead zone | Head turn travel, px | Rest error over 2 min, median / max px | Spot drift, camera px | Dropouts |
|---|---|---|---|---|---|---|---|
| MediaPipe head | good | 1.17 (2.13) | | 347 | 1.1 / 2.5 | | 0 |
| MediaPipe head | dim | 4.13 (7.62) | | 363 | 2.2 / 5.4 | | 0 |
| Head mouse, nose tip | good | 0 | 0.04 (0.08) | 275 | 5.1 / 5.1 | 0.01 | 0 |
| Head mouse, nose tip | dim | 0 | 0.18 (0.31) | 274 | 4.9 / 5.4 | 0.02 | 0 |
| Head mouse, automatic pick | good | 0 | 0.01 | 263 | 5.1 / 5.2 | 0.01 | 0 |
| Head mouse, automatic pick | dim | 0 | 0.15 (0.26) | 262 | 5.0 / 5.5 | 0.02 | 0 |

- Jitter: the head mouse's 5 pixel dead zone holds the pointer still; even before it, the pointer
  moves a twentieth of a pixel in good light and a fifth in dim light, against MediaPipe's 1.2 and
  4.1 pixels. Correlation ignores the dim picture's lost contrast; the landmark model does not.
- Drift over two minutes of turns and nods: the spot comes back to within 0.02 camera pixels of
  where it was picked. The head mouse's rest error of about 5 pixels is its dead zone (the pointer
  stops at the edge of it), the same at the first rest and the last. MediaPipe has no template, so
  no drift either; its rest error is its jitter.
- Travel: at Head moves Medium the head mouse covers about 80 percent of MediaPipe's travel for the
  same head turn with a typical calibration, so the two are comparably sensitive.
- The automatic pick's first version took the nostrils, whose look changes as the head nods; the
  latest picture slid onto the nose beside them and stayed there (28 camera pixels off). The pick
  now favors the middle of a raised circle, and the tracker looks for the first picture in a wider
  window while unanchored, which is what the rows above measure.

CPU on the Pixel 9a, share of one core for every Chrome process, 60 s each:

| Run | Camera | CPU | Above the baseline |
|---|---|---|---|
| Video only (baseline) | stand-in video | 0.20 | |
| MediaPipe head | stand-in video | 1.17 | +0.97 |
| Head mouse | stand-in video | 0.75 | +0.55 |
| Camera only (baseline) | front camera | 0.23 | |
| Head mouse | front camera | 0.44 | +0.22 |

- The stand-in video's frames are pictures on the graphics side, so the head mouse reads them back
  through a canvas (12 ms a frame). The real front camera gives planar frames in memory, whose gray
  plane it copies in about a millisecond; tracking itself is about a millisecond. MediaPipe could
  not be measured on the real camera: no face was in view, so its calibration never finished.
- Inside the app (the `fdroid` flavor, a debug build under its own id on the same phone): the camera
  request went through the WebView's permission handler, frames came on the planar path (a 240 by
  320 portrait picture), and the app used 0.64 of a core with the head mouse running against 0.18
  with it off, over more than two minutes with no loss. Sent to the background and back, it started
  the camera again by itself and found its spot.

### Verdict

Good enough to ship in the F-Droid build as an opt-in input, after one live session with a real
person. On the same frames it is steadier than MediaPipe head mode, much steadier in dim light, does
not drift, adds a little over half of MediaPipe's phone CPU on the same video (and less on a real
camera), and every line of it is source F-Droid builds. What it
does not do: eye gaze (it is a head pointer only), keep the picked spot between games (privacy:
nothing of the camera picture is saved, so each game asks for a pick, or a 1.5 second hold in the
circle), or know where the face is without a pick.

### Not measured yet

The test person is generated, so these real-world cases are still open and need a live session (me,
or a client with a clinician) before a release with the head mouse:

- Leaning in and out on a real face. The unit tests grow a synthetic face 18 percent and back (the
  spot holds to a quarter of a pixel), but a real lean also turns the head a little.
- Glasses glare, hair or a hand across the spot, a beard on the chin (a poor spot to pick).
- Light that changes mid-session (a lamp turned on, a cloud) and the camera's own exposure steps.
- Involuntary movement and tremor, where the dead zone and smoothing need tuning with the player.
- Real phone cameras' compression and rolling shutter, and older, slower phones than the 9a.
