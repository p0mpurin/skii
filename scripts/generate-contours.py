"""Generate public/pilot-contours.svg, the Ski Pilot trail-map texture.

Run: python scripts/generate-contours.py public/pilot-contours.svg (needs numpy).
"""
import gzip
import sys
from collections import defaultdict

import numpy as np

sys.setrecursionlimit(20000)

out = sys.argv[1]
rng = np.random.default_rng(1907)
N = 220  # grid resolution
W = H = 1600


def value_noise(size, cells):
    grid = rng.random((cells + 1, cells + 1))
    xs = np.linspace(0, cells, size, endpoint=False)
    i = xs.astype(int)
    f = xs - i
    f = f * f * (3 - 2 * f)
    a = grid[np.ix_(i, i)]
    b = grid[np.ix_(i, i + 1)]
    c = grid[np.ix_(i + 1, i)]
    d = grid[np.ix_(i + 1, i + 1)]
    fx = f[None, :]
    fy = f[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


h = sum(value_noise(N, c) / (k + 1) ** 1.15 for k, c in enumerate([3, 5, 9, 15]))
yy, xx = np.mgrid[0:N, 0:N] / N
# A couple of massifs so the map reads as mountains, not random blobs.
for cx, cy, s, a in [(0.25, 0.22, 0.16, 1.1), (0.78, 0.35, 0.2, 0.9), (0.55, 0.85, 0.18, 0.8)]:
    h += a * np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * s * s)))
h = (h - h.min()) / (h.max() - h.min())

levels = np.linspace(0.04, 0.98, 30)


def march(level):
    segs = []
    v = h - level
    for y in range(N - 1):
        for x in range(N - 1):
            tl, tr, br, bl = v[y, x], v[y, x + 1], v[y + 1, x + 1], v[y + 1, x]
            idx = (tl > 0) * 8 + (tr > 0) * 4 + (br > 0) * 2 + (bl > 0) * 1
            if idx in (0, 15):
                continue
            def lerp(p, q, vp, vq):
                t = vp / (vp - vq)
                return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
            top = lerp((x, y), (x + 1, y), tl, tr)
            right = lerp((x + 1, y), (x + 1, y + 1), tr, br)
            bottom = lerp((x, y + 1), (x + 1, y + 1), bl, br)
            left = lerp((x, y), (x, y + 1), tl, bl)
            table = {
                1: [(left, bottom)], 2: [(bottom, right)], 3: [(left, right)],
                4: [(top, right)], 5: [(left, top), (bottom, right)], 6: [(top, bottom)],
                7: [(left, top)], 8: [(left, top)], 9: [(top, bottom)],
                10: [(left, bottom), (top, right)], 11: [(top, right)], 12: [(left, right)],
                13: [(bottom, right)], 14: [(left, bottom)],
            }
            segs.extend(table[idx])
    return segs


def chain(segs):
    key = lambda p: (round(p[0], 4), round(p[1], 4))
    ends = defaultdict(list)
    for i, (a, b) in enumerate(segs):
        ends[key(a)].append(i)
        ends[key(b)].append(i)
    used = [False] * len(segs)
    lines = []
    for i in range(len(segs)):
        if used[i]:
            continue
        used[i] = True
        line = [segs[i][0], segs[i][1]]
        for direction in (1, 0):
            while True:
                tip = line[-1] if direction else line[0]
                nxt = None
                for j in ends[key(tip)]:
                    if not used[j]:
                        nxt = j
                        break
                if nxt is None:
                    break
                used[nxt] = True
                a, b = segs[nxt]
                p = b if key(a) == key(tip) else a
                if direction:
                    line.append(p)
                else:
                    line.insert(0, p)
        lines.append(line)
    return lines


def simplify(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0]), np.array(pts[-1])
    ab = b - a
    norm = float(np.hypot(*ab))
    def dist(p):
        q = np.array(p) - a
        if norm < 1e-6:
            return float(np.hypot(*q))
        return abs(ab[0] * q[1] - ab[1] * q[0]) / norm
    d = [dist(p) for p in pts[1:-1]]
    i = int(np.argmax(d))
    if d[i] > eps:
        return simplify(pts[: i + 2], eps)[:-1] + simplify(pts[i + 1 :], eps)
    return [pts[0], pts[-1]]


def chaikin(pts, rounds=2):
    for _ in range(rounds):
        new = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            new.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
            new.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
        new.append(pts[-1])
        pts = new
    return pts


scale = W / (N - 1)
minor, major = [], []
for n, level in enumerate(levels):
    for line in chain(march(level)):
        if len(line) < 16:
            continue
        pts = simplify(line, 0.45)
        if len(pts) < 3:
            continue
        pts = chaikin(pts, 2)
        d = "M" + "L".join(f"{p[0] * scale:.0f} {p[1] * scale:.0f}" for p in pts)
        (major if n % 5 == 0 else minor).append(d)

svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">'
    '<g fill="none" stroke="#1b4a72" stroke-linecap="round" stroke-linejoin="round">'
    f'<path stroke-opacity=".11" stroke-width="1" d="{"".join(minor)}"/>'
    f'<path stroke-opacity=".2" stroke-width="1.6" d="{"".join(major)}"/>'
    "</g></svg>"
)
open(out, "w").write(svg)
print(len(minor), len(major), len(svg), len(gzip.compress(svg.encode())))
