#!/usr/bin/env python3
"""
Cuts single steps out of the CC0 wading recording (sound-src/wading.mp3, see
src/content/sounds.json) into public/sounds/wading-<n>.mp3, for the night
hall's footsteps. Needs ffmpeg.  Usage: python3 scripts/cut-wading.py
"""
import math, struct, subprocess, json

SRC = 'sound-src/wading.mp3'
RATE = 8000
WIN = 400  # 50 ms
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', SRC, '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, check=True).stdout
n = len(raw) // 2
a = struct.unpack('<%dh' % n, raw)
env = [math.sqrt(sum(x * x for x in a[i:i + WIN]) / WIN) for i in range(0, n - WIN, WIN)]
peak = max(env)

# An onset: energy rises above 20% of peak after at least 0.3 s below 8%.
onsets, quiet = [], 6
for i, e in enumerate(env):
    if e > 0.2 * peak and quiet >= 6:
        onsets.append(i)
    quiet = quiet + 1 if e < 0.08 * peak else 0

steps = []
for i in onsets:
    seg = env[i:i + 18]
    if max(seg) > 0.85 * peak:  # skip the one loud splash
        continue
    steps.append(max(0.0, i * WIN / RATE - 0.06))
steps = steps[:10]
for k, t in enumerate(steps, 1):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', f'{t:.3f}', '-t', '1.1', '-i', SRC,
                    '-af', 'afade=t=in:d=0.02,afade=t=out:st=0.75:d=0.35,loudnorm=I=-20:TP=-3,aresample=44100',
                    '-ac', '1', '-b:a', '96k', f'public/sounds/wading-{k}.mp3'], check=True)
path = 'src/content/generated/sound-sprites.json'
sprites = json.load(open(path))
sprites['wading'] = len(steps)
json.dump(sprites, open(path, 'w'))
print(len(steps), 'steps at', [round(t, 2) for t in steps])
