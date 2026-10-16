#!/usr/bin/env python3
"""Reproduce Lumora's procedural application icons using only Python's stdlib.

Original project artwork, authored for Lumora in 2026. All rights reserved.
No external images, fonts, logos, templates or image-generation service inputs.
The two offset light arcs and background are defined entirely below.
Run from any directory: python tools/generate_lumora_icons.py
"""
from pathlib import Path
import math
import struct
import zlib

ICON_DIR = Path(__file__).resolve().parents[1] / 'src-tauri' / 'icons'
PNG_SIZES = {
    '32x32.png': 32, '128x128.png': 128, '128x128@2x.png': 256,
    'icon.png': 512, 'StoreLogo.png': 50,
    **{f'Square{n}x{n}Logo.png': n for n in [30, 44, 71, 89, 107, 142, 150, 284, 310]},
}


def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)


def arc_distance(x, y, radius, start, end):
    angle = math.atan2(y, x)
    # All supplied angles are within [-pi, pi]; the inner arc crosses that seam.
    if angle < start:
        angle += math.tau
    if start <= angle <= end:
        return abs(math.hypot(x, y) - radius)
    return min(math.hypot(x - radius * math.cos(a), y - radius * math.sin(a)) for a in (start, end))


def png(size):
    pixels = bytearray()
    aa = 1.0 / size
    outer = (math.radians(-125), math.radians(100))
    inner = (math.radians(55), math.radians(255))
    for row in range(size):
        pixels.append(0)  # PNG scanline filter: none
        y = (row + .5) / size - .5
        for col in range(size):
            x = (col + .5) / size - .5
            # Rounded square: side .94, corner radius .19, no imported mask.
            qx, qy = abs(x) - .28, abs(y) - .28
            sdf = math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - .19
            alpha = min(1, max(0, .5 - sdf / aa))
            if alpha == 0:
                pixels.extend((0, 0, 0, 0))
                continue
            light = math.exp(-((x - .14) ** 2 + (y + .16) ** 2) / .13)
            color = [7 + 9 * light, 12 + 15 * light, 26 + 24 * light]
            for radius, angles, width, ink in [
                (.245, outer, .022, (136, 213, 214)),
                (.137, inner, .018, (109, 137, 196)),
            ]:
                distance = arc_distance(x, y, radius, *angles)
                glow = .11 * math.exp(-(distance / .035) ** 2)
                stroke = min(1, max(0, (width + aa / 2 - distance) / aa))
                blend = stroke + (1 - stroke) * glow
                color = [c * (1 - blend) + target * blend for c, target in zip(color, ink)]
            pixels.extend((*[round(c) for c in color], round(alpha * 255)))
    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(pixels, 9)) + chunk(b'IEND', b'')


def main():
    sizes = set(PNG_SIZES.values()) | {16, 24, 32, 48, 64, 128, 256, 512, 1024}
    images = {size: png(size) for size in sorted(sizes)}
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    for name, size in PNG_SIZES.items():
        (ICON_DIR / name).write_bytes(images[size])
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    offset = 6 + 16 * len(ico_sizes)
    entries = []
    for size in ico_sizes:
        data = images[size]
        entries.append(struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(data), offset))
        offset += len(data)
    (ICON_DIR / 'icon.ico').write_bytes(struct.pack('<HHH', 0, 1, len(ico_sizes)) + b''.join(entries) + b''.join(images[s] for s in ico_sizes))
    # PNG-backed ICNS representations, including a 1024px representation.
    icns = b''
    for kind, size in [(b'icp4', 16), (b'icp5', 32), (b'icp6', 64), (b'ic07', 128), (b'ic08', 256), (b'ic09', 512), (b'ic10', 1024)]:
        data = images[size]
        icns += kind + struct.pack('>I', len(data) + 8) + data
    (ICON_DIR / 'icon.icns').write_bytes(b'icns' + struct.pack('>I', len(icns) + 8) + icns)
    print(f'Generated {len(PNG_SIZES) + 2} Lumora icons; no external inputs.')


if __name__ == '__main__':
    main()
