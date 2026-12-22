#!/usr/bin/env python3
"""
Cuts the floating world's sounds out of the CC0 recordings in sound-src/ (src/content/sounds.json)
into public/sounds/. Needs ffmpeg.  Usage: python3 scripts/cut-ukiyo.py

  ukiyo-sea.mp3            waves breaking on an open beach, one every ten seconds or so (rucisko), a loop of 70 s
  ukiyo-rain.mp3           rain on water, at its heaviest (TRP), a loop of 40 s
  ukiyo-shakuhachi-<n>.mp3 single low phrases, each breath whole (Todd Barton)
"""
import json
import subprocess

FF = ['ffmpeg', '-loglevel', 'error', '-y']


def loop(src, start, length, fade, dst, tone, lufs):
    """A seamless loop: the last `fade` seconds laid over the first. Levelled gently, for beds with their own swell."""
    graph = (
        f'[0:a]aformat=channel_layouts=stereo,atrim=start={start}:duration={length + fade},asetpts=N/SR/TB,{tone},asplit=3[a][b][c];'
        f'[a]atrim=start={length}:duration={fade},asetpts=N/SR/TB,afade=t=out:curve=qsin:d={fade}[tail];'
        f'[b]atrim=start=0:duration={fade},asetpts=N/SR/TB,afade=t=in:curve=qsin:d={fade}[head];'
        f'[tail][head]amix=inputs=2:normalize=0[seam];'
        f'[c]atrim=start={fade}:duration={length - fade},asetpts=N/SR/TB[body];'
        f'[seam][body]concat=n=2:v=0:a=1,loudnorm=I={lufs}:TP=-3:LRA=14[out]'
    )
    subprocess.run([*FF, '-i', src, '-filter_complex', graph, '-map', '[out]', '-ar', '44100', '-b:a', '96k', dst], check=True)


# The wind's rumble is held down, the wash of each breaker brought up a little. (There is a dropout at 101 s.)
loop('sound-src/ukiyo-sea.mp3', 14, 70, 5, 'public/sounds/ukiyo-sea.mp3', 'highpass=f=45,bass=g=-8:f=110,treble=g=4:f=2200', -22)
loop('sound-src/ukiyo-rain.mp3', 184, 40, 3, 'public/sounds/ukiyo-rain.mp3', 'highpass=f=90', -22)

# Phrases that stay low and clear; the reel's high cries are left out.
PHRASES = [(0.1, 8.95), (10.35, 8.1), (47.6, 7.05), (75.45, 8.7), (92.25, 8.95), (106.55, 11.4)]
for k, (t, d) in enumerate(PHRASES, 1):
    af = f'afade=t=in:d=0.06,afade=t=out:st={d - 0.7:.2f}:d=0.7,highpass=f=110,loudnorm=I=-20:TP=-3,aresample=44100'
    subprocess.run([*FF, '-ss', str(t), '-t', str(d), '-i', 'sound-src/ukiyo-shakuhachi.mp3', '-af', af, '-ac', '1', '-b:a', '96k', f'public/sounds/ukiyo-shakuhachi-{k}.mp3'], check=True)

path = 'src/content/generated/sound-sprites.json'
counts = json.load(open(path))
counts['ukiyoShakuhachi'] = len(PHRASES)
json.dump(counts, open(path, 'w'))
print('sea, rain,', len(PHRASES), 'phrases')
