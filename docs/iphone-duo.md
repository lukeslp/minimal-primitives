# iPhone Duo

How the iOS app lays out the collection on iPhone Duo (iOS 27.1+), and how it was
checked. Started 2026-11-13.

## Pieces

| File | What it does |
|---|---|
| `ios/MinimalPrimitives/DuoBridge.swift` | `UIHingeInteraction` on the web view plus `reservedRegions(kind: .division)`; sends `{hinge, status, angle, fold, reserved}` to the page on every change. Installs the shim in every frame. |
| `ios/MinimalPrimitives/duo-fold.js` | The page side: sets `data-duo-pose` (book, laptop, flat), `data-duo-status`, `data-duo-axis` and `--duo-fold-*` on `<html>`, fires `duo:fold`. Game frames take the collection's state with the fold in their own coordinates. Prefers the web's Viewport Segments and Device Posture APIs if a browser has them. |
| `web/duo-layout.css` | The library's layout on the inner display. Inert everywhere else: nothing sets the attributes without the app's bridge. |

The bridge and shim are copies of the shared pair in the snippets library,
`mobile-capacitor/duo-bridge/` (with a README for Capacitor and SwiftUI hosts).
Change them there first, then copy them here, so Naqbu, Notan, Hexsweeper, CUUUUBE
and What Color pick up the same fix.

## Layouts

- **Home.** The open inner display in landscape gets four columns, folded or flat,
  so the first fold doesn't reflow the grid (the bridge reports the fold before it
  is active). Folded like a book, the middle two columns part at the fold, the
  Accessibility band takes the leading half, and the footer link and Scores
  button sit on either side. Elsewhere (phones, iPad, the outer display, Android,
  the web) the grid is unchanged: 2 columns, 3 from 720 px.
- **A game.** Full screen in every pose (flat, book, laptop, closed), with the
  board laid out by the game itself across the whole display and running over the
  hinge. This matches the standalone Notan, Hexsweeper and Slant apps: Notan and
  Hexsweeper have no fold code, and Slant's `duo-layout.css` has been empty on
  purpose since 2026-11-14.
- **Outer display (folded).** iOS puts a full-height column for the corner camera
  and status bar on the right (about 84 pt). Since 2026-12-08 the app uses it, as
  the Notan, Slant and Hexsweeper apps do (Luke, 2026-11-30: use the full screen,
  including that column): `CollectionViewController.fillScreen()` cancels the side
  and bottom insets in portrait (side insets in landscape too on a hinged device),
  so the library and every game center on the whole screen and their bars run to
  both edges. Only the camera dot itself (about 11 pt into the column, at the top)
  is kept clear: every frame gets the column width as `--front-column`, sheet
  headers pad by it, and the library's gear stops at the dot. From PR 112 to
  0.5.23 the library and games padded by the inset instead, which left an empty
  strip and put content off center.
- **Orientation.** Phones play in portrait; the open inner display (669×951 pt)
  is not phone-sized, so it turns freely (PR 105).

History: from 2026-11-13 (PR 27) to 2026-11-29 a folded phone shaped the game
frame from outside. In book pose the game played on the trailing page at phone
size with its name on the leading page; in laptop pose it played above the fold
with a copy of its toolbar below. Both were dropped on 2026-11-29 (the name on
the leading page didn't work): they halved the board to give a title or a few
buttons a page of their own, the same reason Slant's split was dropped on 11-14.
`web/duo-layout.js`, the `#duo-pane` element and the `#player[data-duo]` rules
went with them; revert this change in git to see them.

## Checks

- `npm test` (repository acceptance).
- `tests/test_build.py` (`test_games_play_full_screen_on_the_duo`): the package
  has no game-frame Duo script, element or rule.
- Browser check (2026-11-29) with the real fold fed to `duo-fold.js` at the inner
  display's sizes (951×669 book, fold at x 455.5, 40 pt; 669×951 laptop, fold at
  y 455.5): the game frame fills the screen in both poses and when flat, and the
  library grid still parts at the fold. The script is not in the repository (it
  needs the Playwright runtime from the score checks); see the PR.
- Duo simulator (Xcode 27.2, runtime iOS 27.2 iPhone19,4): folded, the page gets
  `status: closed`, angle 0, pose flat, and the game frame inside the iframe has
  its own shim (`-MPDuoProbe tents`).
- Device Hub, Partially Open: the inner display is portrait with a horizontal fold
  at y 455.5–495.5 pt (40 pt) and the hinge at 128.6°, so the simulator shows
  laptop pose. Closed: status closed, angle 0.
  `ios/scripts/duo-screens.sh <udid> <label> [game]` photographs the active
  display and saves the fold state the page saw. `simctl` cannot fold the
  simulator, and `devicectl device orientation set` doesn't turn the inner
  display, so book pose needs a phone.

## Debug-only launch arguments

- `-MPDuoProbe <game id>` opens the game and writes the fold state the collection
  and the game frame see, and the frame's size, to `Documents/duo-probe.json`.
- `-MPDuoSimulate book|laptop` reports a made-up 24 pt fold across the middle, for
  screenshots of the library on a simulator that can't fold. Never in a release
  build.
- `-MPCheck <folder>` runs `Documents/<folder>/1.js`, `2.js`, … in the library
  page, each as its file appears, and writes what each returns to `<n>.json`
  beside it. A script on the Mac writes the steps into the simulator's app
  container, reads the answers and takes `simctl io screenshot` between them:
  it is how the app is played in a simulator that cannot be tapped (the 0.5.8
  check, `docs/implementation.md`). Never in a release build.

## Not done

- The optional hinge moment in Tilt · 3D (a lean driven by the hinge angle, with
  the existing tilt and keys as the alternative). It needs a transform of the
  pinned Tilt · 3D source and an angle-drag check in Device Hub.
- A real phone: the real fold width, and book pose (the simulator's inner display
  doesn't rotate). A game's own buttons can sit on the hinge in book pose, as in
  the standalone apps.
- The web build and Android leave the shim out, so Chrome's segments API on
  Android foldables changes nothing yet. Adding `duo-fold.js` to `web/index.html`
  would turn the library layout on there; check on a foldable first.

## Rollback

Revert the merge commit. The library layout sits behind attributes only the
bridge sets, so removing `duo.attach(to:)` from `CollectionViewController.swift`
alone also turns it off.
