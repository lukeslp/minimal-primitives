#!/usr/bin/env python3
"""Draw every app icon from the one vector source, tools/icon/app-icon.svg.

By Luke Steuber. The icon is "four primitives": a filled dot, a line, an arc
and a square, black line work on white paper, heavy enough to read at 20 px.
Each size is rendered from the vector, never scaled from another PNG.

    python3 tools/icons.py          (or: python3 tools/android.py --icons)

Writes:
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png  ink on clear
  android/app/src/main/res/mipmap-*/ic_launcher_monochrome.png  white on clear
      (themed icons, and the splash on the library's dark ground)
  ios/MinimalPrimitives/Assets.xcassets/AppIcon.appiconset/icon-1024.png
  fastlane/metadata/android/en-US/images/icon.png              F-Droid listing
  web/favicon.svg, web/favicon-32.png, web/apple-touch-icon.png  the web build's
      tab and home-screen icons; the tab icons crop to the ink (FAVICON_VIEW) so
      the four marks stay apart at 16 px. A heavier stroke was tried at 16 px and
      left out: 8.5 barely darkens the line and 10 nearly closes the square.

The Android layers keep the full 108 dp canvas; the adaptive icon's paper is
@color/icon_paper. The source's ink fits the 66 dp safe-zone square, but
launchers guarantee only a 66 dp circle (a Pixel's mask cut the arc, line and
square ends), so the Android layers draw the ink at ANDROID_SCALE about the
center. iOS masks to a rounded square, which trims nothing, so it keeps the
source's scale. Needs resvg (`brew install resvg`) and Pillow.
"""

import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'tools' / 'icon' / 'app-icon.svg'
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
IOS_ICON = ROOT / 'ios' / 'MinimalPrimitives' / 'Assets.xcassets' / 'AppIcon.appiconset' / 'icon-1024.png'
LISTING_ICON = ROOT / 'fastlane' / 'metadata' / 'android' / 'en-US' / 'images' / 'icon.png'
INK = '#111'
WEB = ROOT / 'web'
FAVICON_VIEW = '20 20 68 68'
ANDROID_SCALE = 0.78  # farthest ink is 41.7 dp from the center; 41.7 x 0.78 = 32.5 < 33


def variants():
    """The source as drawn; the Android layer (no paper, ink scaled); that layer in white."""
    full = SOURCE.read_text()
    bare = re.sub(r'\s*<rect id="paper"[^>]*/>', '', full)
    assert bare != full, 'app-icon.svg lost its <rect id="paper">'
    bare, count = re.subn(r'(<g id="ink".*?</g>)',
                          f'<g transform="translate(54 54) scale({ANDROID_SCALE}) translate(-54 -54)">\\1</g>',
                          bare, flags=re.S)
    assert count == 1, 'app-icon.svg lost its <g id="ink">'
    white = bare.replace(f'"{INK}"', '"#fff"')
    assert white != bare, f'app-icon.svg no longer draws in {INK}'
    favicon = full.replace('viewBox="0 0 108 108"', f'viewBox="{FAVICON_VIEW}"', 1)
    favicon = re.sub(r'\s*<!--.*?-->', '', favicon, flags=re.S).replace(' width="108" height="108"', '', 1)
    assert favicon.count(FAVICON_VIEW) == 1, 'app-icon.svg lost its 108 x 108 viewBox'
    return {'full': full, 'foreground': bare, 'monochrome': white, 'favicon': favicon}


def render(svg, size, dest, opaque=False):
    from PIL import Image

    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / 'icon.svg', Path(tmp) / 'icon.png'
        src.write_text(svg)
        subprocess.run(['resvg', '--width', str(size), '--height', str(size), str(src), str(out)], check=True)
        image = Image.open(out)
        image.load()
    if opaque:  # App Store icons must have no alpha channel
        paper = Image.new('RGB', image.size, (255, 255, 255))
        paper.paste(image, mask=image.getchannel('A'))
        image = paper
    image.save(dest, optimize=True)
    print(dest.relative_to(ROOT))


def main():
    art = variants()
    for density, scale in DENSITIES.items():
        size = round(108 * scale)
        for layer in ('foreground', 'monochrome'):
            render(art[layer], size, RES / f'mipmap-{density}' / f'ic_launcher_{layer}.png')
    render(art['full'], 1024, IOS_ICON, opaque=True)
    render(art['full'], 512, LISTING_ICON, opaque=True)
    (WEB / 'favicon.svg').write_text(art['favicon'])
    print((WEB / 'favicon.svg').relative_to(ROOT))
    render(art['favicon'], 32, WEB / 'favicon-32.png', opaque=True)
    render(art['full'], 180, WEB / 'apple-touch-icon.png', opaque=True)


if __name__ == '__main__':
    main()
