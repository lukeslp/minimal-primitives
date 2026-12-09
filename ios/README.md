# Minimal Primitives for iOS

A small native shell that plays the Minimal Primitives collection exactly as the
browser build makes it, like the Android app. Builds go out through TestFlight and App Store Connect.

- `CollectionSchemeHandler` serves the app's bundled `www` folder (a copy of
  `build/html`) on its own origin, `minimal://collection/`. WebKit treats it as a
  secure context, so the library's catalog fetch, ES modules, localStorage and
  the camera work as they do on the web (checked in the iOS 26.5 simulator:
  `isSecureContext` true, `navigator.mediaDevices.getUserMedia` present).
- Nothing loads from the network. Web links open in Safari; anything else is
  refused.
- The camera, for Look and hold by head or eyes, is offered only to the bundled
  collection, and iOS asks the player first (`NSCameraUsageDescription`, which says
  what the camera is for and that images stay on the device). The collection starts
  the camera only after a press in the game that is open (`tools/camera_recipe.py`).
- `PrivacyInfo.xcprivacy` declares no tracking, no collected data and no
  required-reason API: the release code uses none (`UserDefaults` appears only in
  DEBUG checks), and `tests/test_build.py` fails if one comes in. The policy itself
  is in the app: Settings, Privacy policy (`web/privacy.html`).
- If the collection cannot be loaded (a failed navigation, or a missing page), the
  shell shows "The games could not load." with Retry instead of a blank screen. The
  library does the same when its own data cannot be read.
- Identity: `com.oneimpossiblethingatatime.minimalprimitives`, version 0.5.23 (build 43), matching Android,
  team 596T7J7FB6, iPhone and iPad.

## Build

```sh
python3 tools/build.py
rm -rf ios/www && cp -R build/html ios/www
cd ios && xcodegen generate
xcodebuild -project MinimalPrimitives.xcodeproj -scheme MinimalPrimitives \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' build
```

For the TestFlight upload script, set `MINIMAL_ASC_CONFIG` to a JSON file with
`key_id`, `issuer_id` and `key_filepath` for an App Store Connect API key. Run
`ios/scripts/testflight.sh BUILD_NUMBER` from a logged-in macOS session with the
signing keychain unlocked. The build number must exceed the previous upload.

The app icon is "four primitives", as on Android: `python3 tools/icons.py`
from the repository root renders it from `tools/icon/app-icon.svg` into
`Assets.xcassets` (it needs resvg and Pillow).

The loader is the Minimal index's opening. The launch screen is its first frame,
the ground alone: `LaunchBackground`, white in light appearance and black in
dark, which is also the web view's color before the first paint. The web layer
plays the rest: `web/library-theme.js` follows the phone's appearance and
decides before the first paint whether the opening plays, so its ground is
drawn at once, and `web/collection.js` brings in the name, the eight
primitives, then moves the name up to become the title. A tap or key skips to
the title; reduced motion (the system's or the library's Motion setting), the
Checkerboard theme and a return to a game go straight to the library. A theme
picked in the library's settings that differs from the phone's appearance
shows the launch color for a moment first: the launch screen can only follow
the phone.

iPhone Duo: `DuoBridge.swift` and `duo-fold.js` tell the collection where the
fold is; the layouts and checks are in `docs/iphone-duo.md`.

Still to check on a real phone: the camera, VoiceOver and a hardware keyboard.
