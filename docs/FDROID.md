# Minimal Primitives on F-Droid

F-Droid gets the `fdroid` Android flavor, made from
`python3 tools/build.py --variant fdroid`. The full build, with head and eye
pointing through MediaPipe, stays the browser, desktop and direct-download
version.

## What the F-Droid build changes

- No MediaPipe. The variant leaves out the shared MediaPipe set and Glance's
  copy of it, and the F-Droid recipe deletes `imports/glance/vendor/` before
  building (`scandelete`), so no WebAssembly file or model is in the build tree.
- The optional [head mouse](HEADMOUSE.md) is the only camera input. It follows
  a spot the player picks on their face using template matching, with all
  source in this repository.
- Look and hold works by pointer only in the shared control frame. A finger,
  mouse or head mouse can move the pointer. The frame offers no Head, Eyes or
  Eye tracker choices, and any saved head or eye choice falls back to pointer.
  Glance, Glyph, Shoo, Nod and Pursuit also use pointer play and hide their
  original camera controls and help. Game code can access the camera only
  through the head mouse, and page policies exclude the gaze bridge and
  WebAssembly.
- Open-license assets only. Hexsweeper Sphere has four themes and no history
  picture (see Licenses).
- Every game stays. All 28 are included, with the motor-accessible set in its
  own grid and every switch, touch, keyboard and pointer mode unchanged.
- Android declares CAMERA and VIBRATE. The app asks for camera permission only
  when the player turns the head mouse on. Camera hardware is optional.

`tools/camera_recipe.py` and `tools/headmouse_recipe.py` make the page changes
with anchored build transforms. The game snapshots in `imports/` are not
edited. An upstream change that moves an anchor fails the build.
`tests/test_build.py` checks the full game list, the head mouse, the absence of
MediaPipe and native head and eye look choices, and reproducible output.

## Licenses

The games and collection are MIT (`LICENSE`). Bundled third-party parts, also
listed in each build's `NOTICES.txt`: Earth and Moon textures by Solar System
Scope (CC BY 4.0), IBM Plex fonts (SIL Open Font License 1.1, beside each font
set), and Hexsweeper Sphere geometry inspired by Rob Scanlon's hexasphere.js
(MIT). MediaPipe (Apache License 2.0) is in the full build only.

No build carries the screenshot of Microsoft Minesweeper that Hexsweeper
Sphere's Help showed, or the Stratosphere photograph, whose source is not
confirmed (`tools/assets_recipe.py`, since 0.5.9). The full build keeps six
photographs under the Unsplash License, which is not an open license: three
reflected by the Ion Storm, Galaxy and Heat Lightning themes, credited under
Sphere's theme buttons, and three packaged but not offered. Its `NOTICES.txt`
credits all six. The F-Droid build leaves them out too (`"freeAssets"` in
`variants.json`): Sphere offers Light, Dark, Mercury and Aurora.

## Build and signing

JDK 21, Android SDK platform 36, AGP 8.13.0, Kotlin 2.3.21, Gradle 8.14.5, and
Python 3 for the collection build (no network, inputs pinned in `sources.json`).

```sh
python3 tools/build.py --variant fdroid --no-zip
./android/gradlew -p android :app:testFdroidReleaseUnitTest :app:assembleFdroidRelease
python3 fdroid/verify-apk.py android/app/build/outputs/apk/fdroid/release/app-fdroid-release-unsigned.apk \
  --build-tools "$ANDROID_HOME/build-tools/36.0.0"
```

The release build leaves out the version-control file and the dependency
metadata block, so its bytes do not depend on how the source was checked out.
The fdroid release APK is unsigned; each GitHub release carries it signed with
the established Minimal Primitives key (certificate SHA-256
`e240104547e5c771f6b1c80ebc63cc1e472da24093407a1d449b4074d4d3e5f3`) using
`fdroid/sign-upstream.sh`, so F-Droid can confirm the rebuilt APK matches and
ship that signed file. Releases are tagged `v<version>`; the version comes from
`FDROID_VERSION_NAME` and `FDROID_VERSION_CODE` in `android/app.properties`.
