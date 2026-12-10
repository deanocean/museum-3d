#!/usr/bin/env python3
"""
Paints each tagged wall of the Delft street and courtyard a texture of its own
(see src/scene/themes/delft/facade.tsx): brick by brick, no tile repeating,
with the wall's story laid over it where the building puts it: flat arches of
upright bricks over the openings, a limewashed foot with a ragged top,
rain-streaks under sills and copings, repairs in newer brick, old limewash
ghosts, grime rising from the street. Then a pass of short brush strokes along
the courses, so the paint is in the wall and not in a screen filter.

Usage: python3 scripts/facade_paint.py bake/input/street-kit.json [more.json] [--only id,id]
Writes public/models/facades/<id>.jpg (sRGB albedo) and <id>.n.jpg (normal map).
Plain numpy + Pillow; no Blender.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = 'public/models/facades'
PPM = 170          # pixels per metre
MAX_DIM = 2048

# Palettes, sRGB 0..255: brick body, its spread, mortar.
PAL = {
    # Vermeer's street: greyed brown-red, not orange.
    'red': dict(brick=(142, 80, 62), mortar=(168, 158, 142)),
    'warm': dict(brick=(156, 88, 60), mortar=(176, 162, 140)),
    'cool': dict(brick=(124, 82, 72), mortar=(160, 154, 144)),
    'dark': dict(brick=(114, 70, 56), mortar=(150, 142, 130)),
    # De Hooch's courtyard house: a buff, yellowish brick.
    'yellow': dict(brick=(178, 146, 100), mortar=(196, 184, 160)),
    'plaster': dict(brick=(196, 170, 118), mortar=(196, 170, 118)),
    # Limewash over brick: the white of the gang and yard walls in Vermeer's street.
    'lime': dict(brick=(226, 220, 204), mortar=(226, 220, 204)),
}
LIME = np.array((226, 220, 204), np.float32)


def rng_for(seed):
    return np.random.default_rng(seed & 0xffffffff)


def noise(h, w, cell_px, rng, octaves=1):
    """Smooth value noise in -1..1, features about cell_px across."""
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = max(1.0, cell_px / (2 ** o))
        gh, gw = max(2, int(h / c) + 2), max(2, int(w / c) + 2)
        g = rng.random((gh, gw)).astype(np.float32)
        img = Image.fromarray((g * 255).astype(np.uint8)).resize((int(gw * c), int(gh * c)), Image.BICUBIC)
        a = np.asarray(img, np.float32)[:h, :w] / 127.5 - 1
        if a.shape != (h, w):
            a = np.pad(a, ((0, h - a.shape[0]), (0, w - a.shape[1])), mode='edge')
        out += a * amp
        tot += amp
        amp *= 0.5
    return out / tot


def hash2(a, b, s):
    """Per-brick random 0..1 from integer brick coordinates."""
    x = (a.astype(np.int64) * 73856093) ^ (b.astype(np.int64) * 19349663) ^ (s * 83492791)
    x = (x ^ (x >> 13)) * 1274126177
    x = x ^ (x >> 16)
    return ((x & 0xffffff).astype(np.float32)) / 0xffffff


def blur(a, r):
    """Gaussian-ish blur (three box passes each way), radius r pixels."""
    k = max(1, int(round(r)))
    if r <= 0:
        return a
    out = a.astype(np.float32)
    for axis in (0, 1):
        for _ in range(3):
            c = np.cumsum(np.pad(out, [(k + 1, k) if ax == axis else (0, 0) for ax in range(2)], mode='edge'), axis=axis)
            if axis == 0:
                out = (c[2 * k + 1:] - c[:-2 * k - 1]) / (2 * k + 1)
            else:
                out = (c[:, 2 * k + 1:] - c[:, :-2 * k - 1]) / (2 * k + 1)
    return out


def components(mask):
    """Connected regions of a boolean mask: list of (bbox, region mask) via flood fill."""
    m = Image.fromarray(mask.astype(np.uint8) * 255)
    a = np.asarray(m).copy()
    out = []
    label = 1
    ys, xs = np.nonzero(a == 255)
    work = Image.fromarray(a).copy()
    arr = a
    while True:
        ys, xs = np.nonzero(arr == 255)
        if len(ys) == 0 or label > 250:
            break
        ImageDraw.floodfill(work, (int(xs[0]), int(ys[0])), label)
        arr = np.asarray(work)
        reg = arr == label
        yy, xx = np.nonzero(reg)
        out.append(((xx.min(), yy.min(), xx.max(), yy.max()), reg))
        label += 1
    return out


def paint(tag, tris):
    fid = tag['id']
    tone = tag.get('tone', 'red')
    pal = PAL[tone]
    seed = int(tag.get('seed', 1)) * 7919 + sum(map(ord, fid))
    rng = rng_for(seed)
    base = float(tag.get('base', 0.0))
    socle = float(tag.get('socle', 0.0))
    uv = np.array(tris, np.float64).reshape(-1, 3, 2)
    u0, v0 = uv[..., 0].min(), uv[..., 1].min()
    u1, v1 = uv[..., 0].max(), uv[..., 1].max()
    ppm = min(PPM, MAX_DIM / max(u1 - u0, v1 - v0))
    W, H = int(math.ceil((u1 - u0) * ppm)), int(math.ceil((v1 - v0) * ppm))

    # Coverage: where the wall is; holes are uncovered regions not touching the border.
    cov = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(cov)
    for t in uv:
        d.polygon([((p[0] - u0) * ppm, (v1 - p[1]) * ppm) for p in t], fill=255)
    cov = np.asarray(cov) > 0
    ext = Image.fromarray((~cov).astype(np.uint8) * 255)
    pad = Image.new('L', (W + 2, H + 2), 255)
    pad.paste(ext, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    pa = np.asarray(pad)[1:-1, 1:-1]
    holes = pa == 255
    exterior = pa == 128
    hole_list = [(bb, reg) for bb, reg in components(holes) if (bb[2] - bb[0]) > 0.25 * ppm and (bb[3] - bb[1]) > 0.25 * ppm]

    # Wall coordinates of every pixel (metres).
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    U = u0 + (xs + 0.5) / ppm
    V = v1 - (ys + 0.5) / ppm
    h = V - base  # height above the street

    out = np.zeros((H, W, 3), np.float32)
    height = np.ones((H, W), np.float32)
    bcol = np.array(pal['brick'], np.float32)
    mcol = np.array(pal['mortar'], np.float32)

    plaster_col = np.array(pal['brick'], np.float32)
    if tone in ('plaster', 'lime'):
        bcol = np.array(PAL['warm']['brick'], np.float32)
        mcol = np.array(PAL['warm']['mortar'], np.float32)
    if True:
        CH = 0.062 if tone != 'yellow' else 0.068   # course
        BL = 0.21                                   # stretcher length
        MJ = 0.010                                  # joint
        course = np.floor(h / CH).astype(np.int64)
        fv = h / CH - course
        # Dutch cross bond: stretcher courses with headers between, each stretcher course shifted half a brick from the last.
        header = course % 2 == 1
        length = np.where(header, BL / 2, BL)
        shift = np.where(header, BL / 4, np.where((course // 2) % 2 == 0, 0.0, BL / 2))
        s = (U - u0) + shift
        idx = np.floor(s / length).astype(np.int64)
        fu = s / length - idx
        joint_u = np.minimum(fu, 1 - fu) * length
        joint_v = np.minimum(fv, 1 - fv) * CH
        # Flat arches over the openings: a band of upright bricks the opening's width plus a little.
        arch = np.zeros((H, W), bool)
        for (x0, y0, x1, y1), reg in hole_list:
            top_v = v1 - y0 / ppm
            if top_v - base < 0.5:
                continue
            a0, a1 = u0 + x0 / ppm - 0.06, u0 + (x1 + 1) / ppm + 0.06
            band = (U >= a0) & (U <= a1) & (V >= top_v) & (V <= top_v + 0.2)
            arch |= band
        su = (U - u0) / 0.07
        aidx = np.floor(su).astype(np.int64)
        afu = su - aidx
        ajoint = np.minimum(afu, 1 - afu) * 0.07
        course = np.where(arch, 10_000 + 0 * course, course)
        idx = np.where(arch, aidx, idx)
        joint_u = np.where(arch, ajoint, joint_u)
        joint_v = np.where(arch, 1.0, joint_v)
        mortar = np.minimum(joint_u, joint_v) < MJ / 2

        r1 = hash2(idx, course, seed)
        r2 = hash2(idx + 17, course * 3 + 1, seed)
        r3 = hash2(idx * 5 + 3, course + 7, seed)
        # Per brick: brightness, a shift toward purple-brown or toward orange, a few dark burnt ones and pale ones.
        lum = 1 + (r1 - 0.5) * 0.17
        burnt = r2 < 0.06
        pale = r2 > 0.97
        col = bcol[None, None, :] * lum[..., None]
        warm = (r3 - 0.5)[..., None] * np.array([0.10, 0.02, -0.08], np.float32)[None, None, :] * bcol
        col = col + warm
        col = np.where(burnt[..., None], col * np.array([0.8, 0.77, 0.82], np.float32), col)
        col = np.where(pale[..., None], col * 0.6 + mcol * 0.45, col)
        if tone != 'yellow':
            col = np.where(arch[..., None], col * np.array([1.05, 0.95, 0.9], np.float32), col)
        # Within a brick: a faint fire-gradient and grit.
        grit = noise(H, W, 3, rng)
        col = col * (1 + 0.05 * (fu[..., None] - 0.5) * (r1[..., None] - 0.5) * 4 + 0.05 * grit[..., None])
        mcol = mcol * 0.55 + bcol * 0.55
        mortar_col = mcol * (1 + 0.06 * noise(H, W, 0.4 * ppm, rng)[..., None])
        out = np.where(mortar[..., None], mortar_col, col)
        # Height: brick faces 1, joints recessed, edges worn round.
        edge = np.clip(np.minimum(joint_u, joint_v) / (MJ * 0.9), 0, 1)
        height = np.where(mortar, 0.0, 0.35 + 0.65 * np.sqrt(edge)) + 0.06 * grit

        # Repairs: patches of newer, cleaner brick, ending on brick joints.
        for _ in range(int(rng.integers(1, 4))):
            cu = rng.uniform(u0, u1)
            cv = rng.uniform(base + 0.5, v1 - 0.5)
            ru, rv = rng.uniform(0.3, 0.9), rng.uniform(0.25, 0.7)
            bu = (idx * length - shift + length / 2)
            bv = base + (course + 0.5) * CH
            inside = (((bu + u0 - cu) / ru) ** 2 + ((bv - cv) / rv) ** 2 + 0.3 * hash2(idx, course, seed + 9)) < 1
            inside &= ~arch
            newer = np.array([1.07, 1.0, 0.95], np.float32)
            out = np.where(inside[..., None] & ~mortar[..., None], out * newer, out)
            out = np.where(inside[..., None] & mortar[..., None], out * 1.08, out)

    if tone in ('plaster', 'lime'):
        # Ochre plaster (or limewash) over the brick: broad uneven washes, trowel marks, a few places fallen away showing the brick.
        n1 = noise(H, W, 1.0 * ppm, rng, 3)
        n2 = noise(H, W, 0.2 * ppm, rng, 2)
        trowel = noise(H, max(2, W // 6), 0.08 * ppm, rng)
        trowel = np.asarray(Image.fromarray(((trowel + 1) * 127).astype(np.uint8)).resize((W, H), Image.BILINEAR), np.float32) / 127 - 1
        grain = noise(H, W, 2.5, rng)
        pc = plaster_col * (1 + 0.12 * n1[..., None] + 0.05 * n2[..., None] + 0.035 * trowel[..., None] + 0.03 * grain[..., None])
        pc[..., 2] *= 1 - 0.06 * n1
        fallen = np.zeros((H, W), bool)
        for _ in range(int(rng.integers(0, 3) if tone == 'plaster' else rng.integers(2, 5))):
            cu, cv = rng.uniform(u0 + 0.3, u1 - 0.3), rng.uniform(base + 0.2, base + (1.2 if tone == 'plaster' else 2.2))
            ru, rv = rng.uniform(0.08, 0.22), rng.uniform(0.05, 0.14)
            fallen |= (((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2 + 0.9 * noise(H, W, 0.04 * ppm, rng, 2)) < 0.8
        rim = (blur(fallen.astype(np.float32), 3) > 0.02) & ~fallen
        pc = np.where(rim[..., None], pc * 0.93, pc)
        # Limewash flakes to a grey-ochre undercoat, not to red brick (red patches on white read as wounds).
        under = pc * np.array([0.84, 0.81, 0.74], np.float32) if tone == 'lime' else out * 0.92
        out = np.where(fallen[..., None], under, pc)
        height = np.where(fallen, height * 0.6, 0.75 + 0.1 * n2)
        # Rising damp at the foot (a ragged greyed band) and rain run down from the top, so the wall is never one flat wash.
        edge = 0.45 + 0.25 * noise(H, W, 0.5 * ppm, rng, 2) + 0.06 * noise(H, W, 0.06 * ppm, rng)
        damp = np.clip(1 - h / np.maximum(edge, 0.05), 0, 1) ** 1.5
        out *= (1 - 0.2 * damp)[..., None]
        out[..., 2] *= 1 - 0.05 * damp
        cols = np.clip(noise(4, W, 0.06 * ppm, rng)[0], 0, 1)
        run = np.clip(1 - (v1 - V) / 1.4, 0, 1) * cols[None, :]
        out *= (1 - 0.1 * run)[..., None]

    # Large slow variation in tone across the wall.
    big = noise(H, W, 2.5 * ppm, rng, 2)
    out *= (1 + 0.12 * big)[..., None]
    out[..., 2] *= 1 - 0.05 * noise(H, W, 1.8 * ppm, rng)

    # Old limewash ghosts higher up: thin, flaking, mostly in joints.
    if tone in ('red', 'dark', 'cool', 'warm') and v1 - base > 2.5:
        for _ in range(int(rng.integers(0, 3))):
            cu = rng.uniform(u0, u1)
            cv = rng.uniform(base + 1.5, v1 - 0.8)
            ru, rv = rng.uniform(0.5, 1.6), rng.uniform(0.4, 1.2)
            g = np.clip(1 - np.sqrt(((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2) + 0.35 * noise(H, W, 0.15 * ppm, rng, 2), 0, 1)
            g = np.clip(g * 2.2, 0, 0.55) * (0.6 + 0.4 * (height < 0.3))
            out = out * (1 - g[..., None]) + LIME * g[..., None] * 0.92

    # Grime: darker and a little green-grey rising from the street, ragged.
    gr = np.clip(1 - (h - 0.05) / (0.55 + 0.25 * noise(H, W, 0.4 * ppm, rng, 2)), 0, 1) ** 1.5
    grime_col = np.array([0.80, 0.80, 0.74], np.float32)
    out = out * (1 - gr[..., None] * (1 - grime_col)[None, None, :])

    # Round every opening, a dark ring of dirt and old paint where the frame meets the wall, so frames sit in it.
    if hole_list:
        hm = np.zeros((H, W), np.float32)
        for _, reg in hole_list:
            hm[reg] = 1
        ring = np.clip(blur(hm, 0.05 * ppm) * 2.2, 0, 1) * (1 - hm)
        out *= (1 - 0.3 * ring)[..., None]

    # Rain-streaks: under each opening's sill, and down from the wall's top edge.
    streak = np.zeros((H, W), np.float32)
    cols_n = noise(1, W, 0.03 * ppm, rng)[0] * 0.5 + 0.5
    for (x0, y0, x1, y1), reg in hole_list:
        bot_v = v1 - (y1 + 1) / ppm
        if bot_v - base < 0.3:
            continue
        a0, a1 = u0 + x0 / ppm - 0.04, u0 + (x1 + 1) / ppm + 0.04
        fall = rng.uniform(0.8, 1.8)
        under = (U >= a0) & (U <= a1) & (V < bot_v) & (V > bot_v - fall)
        t = np.clip((bot_v - V) / fall, 0, 1)
        streak = np.maximum(streak, under * (1 - t) ** 1.3 * (0.35 + 0.65 * cols_n[None, :]))
    # Top edge: from the exterior above (coping, gable edge) downwards.
    top = np.zeros(W, np.int64)
    filled = cov | holes
    anyrow = filled.any(axis=0)
    top[anyrow] = np.argmax(filled[:, anyrow], axis=0)
    fall_px = (0.5 + 0.6 * cols_n) * ppm
    dy = ys - top[None, :]
    st = np.clip(1 - dy / fall_px[None, :], 0, 1) ** 1.6 * (dy >= 0) * (0.3 + 0.7 * cols_n[None, :])
    streak = np.maximum(streak, st * 0.8)
    streak = blur(streak, 1.2)
    out *= (1 - 0.28 * streak)[..., None]
    out[..., 0] *= 1 - 0.04 * streak  # a little cooler

    # Limewashed foot: ragged top, flaking, brick ghosting through, dirtier at the bottom.
    if socle > 0:
        top_s = socle + 0.035 * noise(1, W, 0.5 * ppm, rng, 3)[0][None, :] + 0.012 * noise(H, W, 0.05 * ppm, rng)
        lw = h < top_s
        flake = (noise(H, W, 0.18 * ppm, rng, 3) + 0.5 * np.clip(1 - (top_s - h) / 0.25, 0, 1)) > 0.78
        lcol = LIME * (1 + 0.04 * noise(H, W, 0.3 * ppm, rng, 2))[..., None]
        lcol = lcol * (1 - 0.06 * (height < 0.3))[..., None]  # joints read faintly through
        dirt = np.clip(1 - h / 0.35, 0, 1) ** 1.2
        lcol = lcol * (1 - dirt[..., None] * np.array([0.28, 0.27, 0.30], np.float32))
        lcol = lcol * (1 - 0.18 * streak)[..., None]
        sel = (lw & ~flake)[..., None]
        out = np.where(sel, lcol, out)
        height = np.where(lw & ~flake, 0.55 + 0.15 * height, height)

    # Openings' reveals are their own geometry; keep the brick running through holes so mips don't bleed.
    out = np.clip(out, 0, 255)

    # Brush: short strokes along the courses, each in the colour beneath it, half transparent.
    img = Image.fromarray(out.astype(np.uint8))
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    n = int(W * H / 55)
    px = rng.integers(0, W, n)
    py = rng.integers(0, H, n)
    ln = rng.uniform(0.05, 0.16, n) * ppm
    ang = rng.normal(0, 0.12, n)
    wid = rng.integers(2, 5, n)
    src = np.asarray(img)
    for i in range(n):
        c = src[py[i], px[i]]
        dx, dyy = math.cos(ang[i]) * ln[i] / 2, math.sin(ang[i]) * ln[i] / 2
        ld.line([(px[i] - dx, py[i] - dyy), (px[i] + dx, py[i] + dyy)], fill=(int(c[0]), int(c[1]), int(c[2]), 70), width=int(wid[i]))
    img = Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB')

    os.makedirs(OUT, exist_ok=True)
    img.save(f'{OUT}/{fid}.jpg', quality=84, optimize=True)

    # Normal map from height, half size.
    hh = blur(height, 0.8)
    gx = np.zeros_like(hh)
    gy = np.zeros_like(hh)
    gx[:, 1:-1] = (hh[:, 2:] - hh[:, :-2]) / 2
    gy[1:-1, :] = (hh[2:, :] - hh[:-2, :]) / 2
    k = 2.2
    nx, ny, nz = -gx * k, gy * k, np.ones_like(hh)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    nm = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    Image.fromarray((nm * 255).astype(np.uint8)).resize((max(1, W // 2), max(1, H // 2)), Image.BILINEAR).save(f'{OUT}/{fid}.n.jpg', quality=88)
    print(f'{fid}: {W}x{H} px, {ppm:.0f} px/m, {len(hole_list)} openings, tone {tone}')


def main():
    args = sys.argv[1:]
    only = None
    if '--only' in args:
        i = args.index('--only')
        only = set(args[i + 1].split(','))
        args = args[:i] + args[i + 2:]
    seen = set()
    for path in args:
        data = json.load(open(path))
        for f in data.get('facades', []):
            fid = f['tag']['id']
            if fid in seen or (only and fid not in only):
                continue
            seen.add(fid)
            paint(f['tag'], f['uvTris'])


if __name__ == '__main__':
    main()
