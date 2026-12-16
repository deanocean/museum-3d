#!/usr/bin/env python3
"""
Cuts the theatre's sounds out of the CC0 recordings in sound-src/ (src/content/sounds.json) into
public/sounds/, and records how many of each there are in src/content/generated/sound-sprites.json.
Needs ffmpeg and numpy.  Usage: python3 scripts/cut-theater.py

  theater-step-<n>.mp3   single steps of a slow walk in boots on a wooden floor (IENBA)
  theater-creak-<n>.mp3  single floorboard creaks (Nox_Sound)
  theater-hinge.mp3      one long creak, for the door at the top of the corridor (Talitha5)
  harpsichord-k87.mp3, harpsichord-aria.mp3   the far harpsichord (Membeth, Wikimedia Commons)
"""
import json
import subprocess

import numpy as np

RATE = 16000
HOP = 160  # 10 ms


def load(path):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def events(path, rel_db, gap=0.15):
    """Onsets and lengths (s) of the sounds rising rel_db below the loudest, with their peaks (dB)."""
    a = load(path)
    env = np.sqrt(np.convolve(a * a, np.ones(2 * HOP) / (2 * HOP), 'same'))[::HOP]
    db = 20 * np.log10(env + 1e-6)
    on = db > db.max() - rel_db
    out, i, g = [], 0, int(gap * 100)
    while i < len(on):
        if not on[i]:
            i += 1
            continue
        j = i
        while j < len(on) and on[j:j + g].any():
            j += 1
        out.append((i / 100, (j - i) / 100, float(db[i:j].max())))
        i = j
    return out


def cut(src, start, length, dst, fade_out, extra=''):
    af = f'afade=t=in:d=0.015,afade=t=out:st={max(0.0, length - fade_out):.3f}:d={fade_out:.3f},{extra}loudnorm=I=-20:TP=-3,aresample=44100'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', f'{start:.3f}', '-t', f'{length:.3f}', '-i', src, '-af', af, '-ac', '1', '-b:a', '96k', dst], check=True)


# Steps: the even ones of a steady walk, the quiet scuffs left out.
steps = [e for e in events('sound-src/theater-steps.mp3', 30) if e[2] > -27 and e[1] > 0.12][:10]
for k, (t, d, _) in enumerate(steps, 1):
    cut('sound-src/theater-steps.mp3', max(0.0, t - 0.03), 0.55, f'public/sounds/theater-step-{k}.mp3', 0.25)

# Creaks: whole, with a little room after each.
creaks = [e for e in events('sound-src/theater-creaks.mp3', 25) if 0.3 < e[1] < 1.2][:12]
for k, (t, d, _) in enumerate(creaks, 1):
    cut('sound-src/theater-creaks.mp3', max(0.0, t - 0.03), d + 0.25, f'public/sounds/theater-creak-{k}.mp3', 0.2)

# The door's hinge: the longest creak of the second recording, low and slow.
hinge = max((e for e in events('sound-src/theater-creaks-b.mp3', 25) if e[1] > 1.0), key=lambda e: e[1])
cut('sound-src/theater-creaks-b.mp3', max(0.0, hinge[0] - 0.05), hinge[1] + 0.3, 'public/sounds/theater-hinge.mp3', 0.3, 'highpass=f=120,')

# The harpsichord, mono and light: it is only ever heard far off.
for name in ('harpsichord-k87', 'harpsichord-aria'):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'sound-src/{name}.ogg', '-af', 'loudnorm=I=-20:TP=-2,aresample=44100',
                    '-ac', '1', '-b:a', '56k', f'public/sounds/{name}.mp3'], check=True)

path = 'src/content/generated/sound-sprites.json'
sprites = json.load(open(path))
sprites.update({'theaterSteps': len(steps), 'theaterCreaks': len(creaks)})
json.dump(sprites, open(path, 'w'))
print(len(steps), 'steps', [round(s[0], 2) for s in steps])
print(len(creaks), 'creaks', [(round(c[0], 2), c[1]) for c in creaks])
print('hinge', hinge)
