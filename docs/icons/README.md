# App icon

The Minimal Primitives icon is "four primitives": a filled dot, a line, an arc
and a square, black line work on white. It replaced the line-drawn hex sphere
on December 8, 2026 (PR 131). The sphere now belongs to Hexsweeper.

## Source and regeneration

`tools/icon/app-icon.svg` is the only source. Every size is rendered from it,
never scaled from another PNG:

```sh
python3 tools/icons.py        # or: python3 tools/android.py --icons
```

It needs resvg (`brew install resvg`) and Pillow. The script's docstring lists
every file it writes: the Android foreground and monochrome layers, the iOS
1024 icon, the F-Droid listing icon, and the web build's `favicon.svg`,
`favicon-32.png` and `apple-touch-icon.png`.

Two choices in it are deliberate:

- The Android layers draw the ink at 0.78 scale. Launchers promise only a
  66 dp circle, and at full size a Pixel's mask cut the ends of the arc, the
  line and the square. iOS keeps the full drawing.
- The tab icons crop to the ink so the four marks stay apart at 16 px. A
  heavier stroke did not help at that size, so they keep the source's stroke.

## Copies outside this repository

The download page keeps its own copies in `lukeslp/downloads-site`, under
`apps/minimal-primitives/`: `icon.png` (512), `icon-32.png`, `favicon.svg` and
`apple-touch-icon.png`. They are byte copies of the F-Droid listing icon and
the three `web/` files. Copy them over again when the icon changes.

## Contact sheets

- `contact-sheet-20261208.png`: old and new icons at 180, 60, 48, 29 and 20 px,
  under the iOS mask, a Pixel's circle mask and the themed (monochrome) icon.
- `favicons-20261208.png`: the tab icons at 32 and 16 px, the two heavier
  stroke trials, and Hexsweeper's old and new tab icons.
- `downloads-pages-20261208.png`: the download pages before and after.

## Release status

The new icon is in the source but in no release yet. F-Droid merge request
!61268 is at 0.5.22 with the old icon. If it merges as filed, the new icon
first ships in 0.5.23.
