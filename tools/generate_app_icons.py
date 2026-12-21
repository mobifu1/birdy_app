# -*- coding: utf-8 -*-
"""
Erzeugt hochauflösende PNG-App-Icons (180x180 Apple Touch Icon, 192x192, 512x512)
sowie ein SVG-Favicon für den iPhone-Homescreen ohne externe Abhängigkeiten.
"""

import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(ROOT, "assets")


def write_png(path: str, width: int, height: int, rgba_bytes: bytes):
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)  # Filter type 0 (None)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def point_in_circle(nx: float, ny: float, cx: float, cy: float, r: float) -> bool:
    dx = nx - cx
    dy = ny - cy
    return dx * dx + dy * dy <= r * r


def point_in_triangle(nx, ny, ax, ay, bx, by, cx, cy) -> bool:
    d1 = (nx - bx) * (ay - by) - (ax - bx) * (ny - by)
    d2 = (nx - cx) * (by - cy) - (bx - cx) * (ny - cy)
    d3 = (nx - ax) * (cy - ay) - (cx - ax) * (ny - ay)
    has_neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
    has_pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
    return not (has_neg and has_pos)


def sample_icon_color(nx: float, ny: float):
    """
    Zeichnet das Birdy-App-Icon im normierten Koordinatenraum [0..1] x [0..1]:
    - Sattgrüner Natur-Verlaufshintergrund (ohne Transparenz für iOS Home-Screen)
    - Heller Kreisring + stilisierter Singvogel mit orangegoldenem Schnabel & Schallwellen
    """
    # Hintergrund: tiefer Waldgrün-Verlauf
    t = 0.55 * ny + 0.45 * nx
    bg_r = int(16 + 22 * (1 - t))
    bg_g = int(78 + 52 * (1 - t))
    bg_b = int(44 + 28 * (1 - t))

    # Dezenter heller Innenkreis
    dist_center = math.hypot(nx - 0.5, ny - 0.5)
    if 0.385 <= dist_center <= 0.405:
        return (82, 168, 114, 255)
    if dist_center < 0.385:
        bg_r = min(255, bg_r + 10)
        bg_g = min(255, bg_g + 22)
        bg_b = min(255, bg_b + 12)

    # Schallwellen rechts oben (Spracheingabe-Symbolik)
    wx, wy = 0.63, 0.36
    wdist = math.hypot(nx - wx, ny - wy)
    wang = math.atan2(ny - wy, nx - wx)
    if -0.78 <= wang <= 0.55:
        if 0.115 <= wdist <= 0.142 or 0.178 <= wdist <= 0.205:
            return (251, 191, 36, 255)  # Warmes Sonnengelb/Amber

    # Schnabel ( rechts vom Kopf )
    if point_in_triangle(nx, ny, 0.58, 0.33, 0.685, 0.365, 0.58, 0.405):
        return (245, 158, 11, 255)

    # Schwanzfedern ( links unten )
    if point_in_triangle(nx, ny, 0.19, 0.66, 0.36, 0.53, 0.34, 0.63):
        return (240, 249, 244, 255)
    if point_in_triangle(nx, ny, 0.17, 0.60, 0.35, 0.50, 0.31, 0.59):
        return (218, 238, 226, 255)

    # Vogelkörper (Bauch + Brust) & Kopf
    in_body = False
    # Hauptkörper (leicht geneigte Ellipse)
    bx, by = nx - 0.44, ny - 0.54
    rot_x = bx * 0.88 - by * 0.47
    rot_y = bx * 0.47 + by * 0.88
    if (rot_x / 0.185) ** 2 + (rot_y / 0.125) ** 2 <= 1.0:
        in_body = True

    # Kopf
    if point_in_circle(nx, ny, 0.525, 0.375, 0.105):
        in_body = True

    # Hals-Übergang
    if point_in_circle(nx, ny, 0.49, 0.455, 0.11):
        in_body = True

    if in_body:
        # Dunkles Auge im Kopf
        if point_in_circle(nx, ny, 0.55, 0.358, 0.022):
            if point_in_circle(nx, ny, 0.556, 0.352, 0.007):
                return (255, 255, 255, 255)
            return (16, 36, 24, 255)

        # Sanft abgesetzter Flügel im Körper
        fx, fy = nx - 0.425, ny - 0.535
        f_rx = fx * 0.90 - fy * 0.43
        f_ry = fx * 0.43 + fy * 0.90
        if (f_rx / 0.12) ** 2 + (f_ry / 0.068) ** 2 <= 1.0:
            return (187, 227, 203, 255)

        return (250, 253, 251, 255)

    return (bg_r, bg_g, bg_b, 255)


def render_icon(size: int) -> bytes:
    """2x2 Supersampling für glatte Kanten."""
    buf = bytearray(size * size * 4)
    idx = 0
    inv = 1.0 / size
    for y in range(size):
        for x in range(size):
            r_acc = g_acc = b_acc = 0
            for sy in (0.25, 0.75):
                ny = (y + sy) * inv
                for sx in (0.25, 0.75):
                    nx = (x + sx) * inv
                    r, g, b, _ = sample_icon_color(nx, ny)
                    r_acc += r
                    g_acc += g
                    b_acc += b
            buf[idx] = r_acc >> 2
            buf[idx + 1] = g_acc >> 2
            buf[idx + 2] = b_acc >> 2
            buf[idx + 3] = 255
            idx += 4
    return bytes(buf)


def main():
    os.makedirs(ASSETS_DIR, exist_ok=True)
    for filename, sz in [
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ]:
        out_path = os.path.join(ASSETS_DIR, filename)
        write_png(out_path, sz, sz, render_icon(sz))
        print(f"Icon erzeugt: {filename} ({sz}x{sz})")

    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1E6E3E"/>
      <stop offset="100%" stop-color="#0F4626"/>
    </linearGradient>
  </defs>
  <rect width="100" height="100" rx="22" fill="url(#bg)"/>
  <circle cx="50" cy="50" r="39" fill="none" stroke="#52A872" stroke-width="2" opacity="0.65"/>
  <polygon points="58,33 69,36.5 58,40.5" fill="#F59E0B"/>
  <polygon points="18,63 35,51 33,62" fill="#E6F4EC"/>
  <ellipse cx="44" cy="54" rx="18.5" ry="12.5" transform="rotate(-26 44 54)" fill="#FAFDFB"/>
  <circle cx="52.5" cy="37.5" r="10.5" fill="#FAFDFB"/>
  <ellipse cx="42.5" cy="53.5" rx="12" ry="6.8" transform="rotate(-24 42.5 53.5)" fill="#BBE3CB"/>
  <circle cx="55" cy="35.8" r="2.3" fill="#102418"/>
  <path d="M69 27 A13 13 0 0 1 74 42" fill="none" stroke="#FBBF24" stroke-width="3" stroke-linecap="round"/>
  <path d="M74 22 A20 20 0 0 1 81 45" fill="none" stroke="#FBBF24" stroke-width="3" stroke-linecap="round"/>
</svg>
"""
    with open(os.path.join(ASSETS_DIR, "favicon.svg"), "w", encoding="utf-8") as f:
        f.write(svg)
    print("SVG-Favicon erzeugt.")


if __name__ == "__main__":
    main()
