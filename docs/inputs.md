# How each game is played

Every game takes touch, a mouse and a keyboard. Most also take One switch and
Look and hold through Access, the shared control frame's setting. The
Minimal Accessible games are each built for one input. This is the state of
the games pinned in `sources.json` (game-riffs `4cc2dad9`, Hexsweeper
`435c8557`), checked against a live scan of every game's One switch keys on
2026-12-08. The full build adds camera input; the F-Droid build has none
(see `docs/FDROID.md`).

## Main games

Built for touch, mouse and keyboard. One switch and Look and hold are access
added by the frame.

| Game | Touch and mouse | Keyboard | One switch keys | Look and hold |
| --- | --- | --- | --- | --- |
| Slant | tap to cycle, drag to paint, hold or right-click to lock | arrows, `/` `\`, Enter or Space, L, Z | arrows, select, Mark, Free | yes |
| Notan | tap or drag to paint, hold to mark | arrows, Home, End, Enter or Space, X, Z | arrows, select, Mode | yes |
| Akari | tap to cycle, drag to paint, hold to mark | arrows, Enter or Space, X, Z | arrows, select, Mark | yes |
| Balance | tap to cycle | arrows, Enter or Space, Z, H | arrows, select | yes |
| Towers | tap, hold for heights, drag to turn | arrows, digits, `[` `]`, Z, H | arrows, select, Turn | yes |
| Hexsweeper Classic | tap to reveal, hold to flag, drag to pan, pinch to zoom | F, R, Space, `+` `-` | Point (cross-hair scan) | yes |
| Hexsweeper Infinite | as Classic | as Classic, plus `?` and T | Point, Flag | yes |
| Hexsweeper Sphere | tap to reveal, hold to flag, drag to spin | F, R, N, T, S, M, L | none | none |
| Weaves | tap to flip, right-click to mark | arrows, Enter or Space, L, H, Z | arrows, select, Keep | yes |
| Bridges | tap or drag between islands, hold to lock | arrows, Shift+arrows, Enter or Space, L, Z | arrows, select | yes |
| Folding | drag across a crease, or tap a square, then a crease | arrows, Enter or Space, Tab, Z | arrows, select, Tab | yes |
| Cast | tap to add, drag to place, drag the floor to turn | arrows, Enter, Delete, Space, `[` `]` | arrows, select, Back, Lift, View | yes |
| Spiral Galaxies | tap or drag to fill | arrows, C, Enter or Space, Z | arrows, select, Cycle, Select | yes |
| Tangles | tap or drag to turn tiles | arrows, Enter or Space, R, L, H, Z | arrows, select, Back, Ring, Ring back | yes |
| Bending | tap a planet, then a dot, or drag | Tab, digits, Enter or Space, arrows, Z | arrows, select, Tab, Undo | yes |
| Horologist | tap or drag wheels | arrows, Enter or Space, 1 to 3, Z | arrows, select, sizes 1 to 3 | yes |
| Tents | tap to cycle, drag | arrows, Enter or Space, Z, H | arrows, select | yes |
| Shoo · Minimal | tap a cell | arrows, Enter or Space, Z, H | arrows, select | yes |
| Constellations | tap or drag between stars | arrows, Enter or Space, L, Z | arrows, select | yes |
| Tilt | swipe, drag or tap beside the marble | arrows or WASD, Z | arrows | yes |
| Tilt · 3D | swipe or tap to tip, two fingers to turn | arrows or WASD, Q, E, Z, H | arrows | yes; also phone tilt |
| Cube Maze | drag a layer, swipe to roll | arrows, face letters, Q, E, Z | arrows, Drag | yes |

## Minimal Accessible games

Each is built for one input and also plays by the others.

| Game | Built for | Also plays by | One switch | Camera in the full build |
| --- | --- | --- | --- | --- |
| Glance | look and hold (eyes or head) | tap, a resting pointer, keys | arrows, select | head, eyes |
| Glyph | looking from point to point | tap, drag, a resting pointer, keys | arrows, select, Lift | head, eyes |
| Shoo | look and hold | tap, a resting pointer, keys | arrows, select | head, eyes |
| Pursuit | following a moving ring | a pointer or finger that follows | arrows, select | head, eyes |
| Nod | tilting the head | drag, swipe, tap, arrows | arrows | head |
| Noon | one switch, a timed press | a tap anywhere, most keys | built in | none |
| Sweep | one switch, row and column scanning | a tap anywhere, most keys | built in (auto, step, hold) | none |
| Ticker | one switch, timed by sound | a tap anywhere, most keys | built in | none |

## What One switch reaches

In these pinned games, inside the library, the pad's Collection group has
Home and Scores. Restart, Settings and Help are touch controls, and an open
sheet stops the scan.

game-riffs PR 322 (merged 2026-12-08) adds a last scan group with Restart,
Home, Settings and Help, and scans an open sheet: Close first, a press works
a button or steps a choice, and the Access row and links to other sites stay
touch controls. The games here get it with the next re-pin of game-riffs.
Notan and Constellations keep an older frame in game-riffs and do not get it
yet; Hexsweeper is a separate repository and is unchanged.
