#!/usr/bin/env python3
"""Generate the whole AnatoLab icon suite — web, desktop and docs — from
the single brand mark, using cairosvg + Pillow.

Usage:
    python3 scripts/gen-favicons.py        # (python3 on macOS/Linux)
    python scripts/gen-favicons.py          # (Windows)

Resolves the project root relative to this script's location, so it runs
from any clone / checkout / sandbox. `public/assets/brand/favicon.svg` is
the ONE source mark: every icon derivative below is generated from it (the
icon chain contract — never hand-edit a generated icon). This script is the
ONLY icon generator in the repository: the web favicon suite, the desktop
ICO/ICNS containers, the Linux PNG icons, the PWA maskable icon, the
transparent desktop splash logo and the Read the Docs sidebar/tab icons
all regenerate from one command, so no two generators can ever ship
divergent tile styles again (the dark-tile Windows icon defect came from
exactly that split).

THE MARK — the "AnatoSlice A" glyph (a slice-of-anatomy A with a heart) —
is rendered in three shapes:

  1. ROUNDED TILE (the recommendation every OS icon follows): a
     scrub-green rounded square (radius = 22% of the tile, the iOS
     squircle ratio) with the cream A mark — transparent outside the
     rounded corners, the heart kept in every variant.
       -> android-chrome-192/512, apple-touch-icon, mstile-150x150,
          build/icons/* (Linux), build/icon.ico (Windows exe/installer,
          16-256 px high-DPI ladder), build/installer-icon.ico (the NSIS
          installer's own icon), build/icon.icns (macOS), docs logo.
  2. FULL-BLEED TILE (teal square, no rounding) — ONLY the Android
     MASKABLE icon (assets/brand/maskable-512.png): Android masks it into
     circles/squircles of the launcher's own choosing, so pre-rounding
     would show empty slivers behind the mask. It stays square on
     purpose — the OS supplies the rounding.
  3. FLOATING MARK (transparent background, teal A + red heart) — the
     small web favicons (16/32/96 + favicon.ico), the PWA "any" icon
     (assets/brand/icon-512.png), the transparent desktop splash logo
     (public/splash-logo.png — the glyph floats on the splash, no gray
     box, no dark letterbox gutters) and the docs tab icon.

The desktop ICOs carry 16->256 px (high-DPI Windows); the web
favicon.ico stays lightweight (16/32/48). The ICNS carries the full
modern chunk set (ic07/ic08/ic09/ic10/ic11/ic12/ic13/ic14). All renders
go through cairosvg at 4x supersampling with a Lanczos downscale, so
every size is a crisp first-class render — no blurry upscales.
"""
import io
import os
import struct

import cairosvg
from PIL import Image

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
PUBLIC = os.path.join(PROJECT_ROOT, "public")
BUILD = os.path.join(PROJECT_ROOT, "build")
DOCS = os.path.join(PROJECT_ROOT, "docs", "_static")
MARK_SVG = os.path.join(PUBLIC, "assets", "brand", "favicon.svg")

if not os.path.isfile(MARK_SVG):
    raise SystemExit(f"brand mark not found at {MARK_SVG}")

with open(MARK_SVG, encoding="utf-8") as f:
    MARK = f.read()

# The mark's own colors: teal strokes (#0e8f86) + the red heart (#e8604c).
TEAL = "#0e8f86"
CREAM = "#f8f6f1"

# The tile mark: the SAME glyph, cream on the teal tile, WITH the coral
# heart — the heart is the mark's specimen detail and stays in EVERY
# variant (the heart is what makes the mark read at a glance).
#
# INNER CONTENT ONLY: the mark's own <svg> root must NOT nest inside the
# tile's <g> — a nested <svg> with a viewBox but no width/height takes the
# OUTER viewport's size and rescales its content to it, so the glyph
# silently spilled past the tile at some raster sizes. Inlining just the
# mark's inner nodes keeps the group's translate/scale authoritative.
_TILES_MARK_INNER = MARK.split(">", 1)[1].rsplit("</svg>", 1)[0]
TILE_INNER = _TILES_MARK_INNER.replace(f'stroke="{TEAL}"', f'stroke="{CREAM}"')


def svg_bytes(svg: str, size: int) -> bytes:
    return cairosvg.svg2png(bytestring=svg.encode("utf-8"), output_width=size, output_height=size)


def render(svg: str, size: int, supersample: int = 4) -> Image.Image:
    """Crisp first-class render: rasterize at 4x and Lanczos-downscale.

    Two reasons: (1) anti-aliased edges at launcher sizes come out visibly
    smoother than the 1x raster; (2) cairosvg's rect-arc rasterizer misses
    the bottom-right corner arc at unlucky sizes (a real, reproduced case:
    the 150px tile rendered with a solid square patch in that corner) — the
    supersampled pass sidesteps the quirk at EVERY size.
    """
    hi = Image.open(io.BytesIO(svg_bytes(svg, size * supersample))).convert("RGBA")
    if supersample <= 1:
        return hi
    return hi.resize((size, size), Image.LANCZOS)


def rounded_tile(size: int) -> Image.Image:
    """The rounded tile: teal squircle-ish square (radius 22%) + cream A.

    The 64-unit mark box is centered at 66.5% of the tile — the glyph then
    fills the tile with breathing room exactly like the published icon.
    The tile itself is drawn as an explicit PATH, not <rect rx=…>:
    cairosvg's rect-arc rasterizer drops the bottom-right corner arc at
    unlucky user-space radii, and an authored path renders the four arcs
    cleanly at every size.
    """
    scale = size * 0.665 / 64
    tx = (size - 64 * scale) / 2
    ty = tx
    r = int(size * 0.22)
    tile_path = (
        f"M {r} 0 L {size - r} 0 A {r} {r} 0 0 1 {size} {r} L {size} {size - r} "
        f"A {r} {r} 0 0 1 {size - r} {size} L {r} {size} A {r} {r} 0 0 1 0 {size - r} "
        f"L 0 {r} A {r} {r} 0 0 1 {r} 0 Z"
    )
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'width="{size}" height="{size}">'
        f'<path d="{tile_path}" fill="{TEAL}"/>'
        f'<g transform="translate({tx:.2f},{ty:.2f}) scale({scale:.4f})">{TILE_INNER}</g>'
        "</svg>"
    )
    return render(svg, size)


def square_tile(size: int) -> Image.Image:
    """The full-bleed tile — for platforms that mask the corners themselves."""
    scale = size * 0.665 / 64
    tx = (size - 64 * scale) / 2
    ty = tx
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
        f'width="{size}" height="{size}">'
        f'<rect x="0" y="0" width="{size}" height="{size}" fill="{TEAL}"/>'
        f'<g transform="translate({tx:.2f},{ty:.2f}) scale({scale:.4f})">{TILE_INNER}</g>'
        "</svg>"
    )
    return render(svg, size)


def floating_mark(size: int) -> Image.Image:
    """The mark alone on transparency — the glyph floats, no tile at all.

    This is also the desktop splash logo: rendering the mark directly with
    NO background element (instead of alpha-stripping a tile render, which
    a rounded-tile corner check silently skips) guarantees the splash
    glyph floats on true transparency — the previous corner-sample strip
    never fired because the rounded tile's corners are already alpha.
    """
    svg = MARK.replace('width="64" height="64" ', f'width="{size}" height="{size}" ')
    return render(svg, size)


def save(img: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print(f"  {os.path.relpath(path, PROJECT_ROOT)} ({img.size[0]}x{img.size[1]})")


def save_ico(base: Image.Image, sizes: tuple, path: str) -> None:
    """A multi-size ICO from ONE large base render.

    Pillow skips every requested size larger than the base frame, so the
    base must be the LARGEST size; Pillow then Lanczos-downscales it into
    each requested frame (the canonical Pillow ICO pattern — the base
    image must lead, or the file silently ships a single small frame).
    """
    os.makedirs(os.path.dirname(path), exist_ok=True)
    base.save(path, format="ICO", sizes=[(s, s) for s in sizes])
    print(f"  {os.path.relpath(path, PROJECT_ROOT)} (multi-size: {'/'.join(str(s) for s in sizes)})")


def save_icns(renders: dict, path: str) -> None:
    """A minimal valid ICNS: one PNG chunk per declared size, no TOC needed.

    Chunk ids (modern set): ic11=32(16@2x), ic12=64(32@2x), ic07=128,
    ic08=256, ic13=256(128@2x), ic09=512, ic14=512(256@2x), ic10=1024.
    """
    os.makedirs(os.path.dirname(path), exist_ok=True)
    chunks = b""
    for cid, img in renders.items():
        png = io.BytesIO()
        img.save(png, format="PNG")
        data = png.getvalue()
        chunks += cid.encode("ascii") + struct.pack(">I", len(data) + 8) + data
    with open(path, "wb") as f:
        f.write(b"icns" + struct.pack(">I", len(chunks) + 8) + chunks)
    print(f"  {os.path.relpath(path, PROJECT_ROOT)} ({', '.join(renders)} px)")


print("Rounded tile icons (transparent outside the rounded corners):")
for name, size in [
    ("android-chrome-192x192.png", 192),
    ("android-chrome-512x512.png", 512),
    ("apple-touch-icon.png", 180),
    ("mstile-150x150.png", 150),
]:
    save(rounded_tile(size), os.path.join(PUBLIC, name))
save(rounded_tile(256), os.path.join(BUILD, "icons", "256x256.png"))
save(rounded_tile(512), os.path.join(BUILD, "icons", "512x512.png"))

print("Full-bleed tiles (the OS rounds these itself — kept square on purpose):")
save(square_tile(512), os.path.join(PUBLIC, "assets", "brand", "maskable-512.png"))

print("Desktop icon containers (the rounded tile at every internal size):")
# The Windows ladder: the exe icon AND the NSIS installer's own icon both
# carry 16->256 px so every Explorer/taskbar/installer surface is the teal
# tile (the dark-tile defect shipped because the previous generator rendered
# these two files from the dark logo tile instead of the brand mark).
save_ico(rounded_tile(256), (16, 32, 48, 64, 128, 256), os.path.join(BUILD, "icon.ico"))
save_ico(rounded_tile(256), (16, 32, 48, 64, 128, 256), os.path.join(BUILD, "installer-icon.ico"))
save_icns(
    {
        "ic11": rounded_tile(32),
        "ic12": rounded_tile(64),
        "ic07": rounded_tile(128),
        "ic08": rounded_tile(256),
        "ic13": rounded_tile(256),
        "ic09": rounded_tile(512),
        "ic14": rounded_tile(512),
        "ic10": rounded_tile(1024),
    },
    os.path.join(BUILD, "icon.icns"),
)

print("Floating-mark favicons (the glyph floats on transparency):")
for name, size in [
    ("favicon-16x16.png", 16),
    ("favicon-32x32.png", 32),
    ("favicon-96x96.png", 96),
]:
    save(floating_mark(size), os.path.join(PUBLIC, name))
save(floating_mark(512), os.path.join(PUBLIC, "assets", "brand", "icon-512.png"))
save_ico(floating_mark(48), (16, 32, 48), os.path.join(PUBLIC, "favicon.ico"))

print("Desktop splash (transparent — the glyph floats over the splash paper):")
save(floating_mark(512), os.path.join(PUBLIC, "splash-logo.png"))

print("Docs assets (Read the Docs sidebar + tab icon):")
save(rounded_tile(192), os.path.join(DOCS, "logo.png"))
save(floating_mark(96), os.path.join(DOCS, "favicon.png"))

print("Done.")
