#!/usr/bin/env python3
"""
Cuts the sanctuary's sounds out of the CC0 recordings in sound-src/ (src/content/sounds.json) into
public/sounds/. Needs ffmpeg.  Usage: python3 scripts/cut-temple.py

  temple-sea.mp3    small waves on a calm shore (Alex_hears_things), a loop of 60 s
  temple-birds.mp3  an orchard in April (MaciekKubera), a loop of 60 s
  temple-choir.mp3  a choir singing in a church in Rome (tullio), faded in and out
"""
import subprocess

FF = ['ffmpeg', '-loglevel', 'error', '-y']


def loop(src, start, length, fade, dst, tone, lufs):
    """A seamless loop: the last `fade` seconds laid over the first."""
    graph = (
        f'[0:a]aformat=channel_layouts=stereo,atrim=start={start}:duration={length + fade},asetpts=N/SR/TB,{tone},asplit=3[a][b][c];'
        f'[a]atrim=start={length}:duration={fade},asetpts=N/SR/TB,afade=t=out:curve=qsin:d={fade}[tail];'
        f'[b]atrim=start=0:duration={fade},asetpts=N/SR/TB,afade=t=in:curve=qsin:d={fade}[head];'
        f'[tail][head]amix=inputs=2:normalize=0[seam];'
        f'[c]atrim=start={fade}:duration={length - fade},asetpts=N/SR/TB[body];'
        f'[seam][body]concat=n=2:v=0:a=1,loudnorm=I={lufs}:TP=-3:LRA=14[out]'
    )
    subprocess.run([*FF, '-i', src, '-filter_complex', graph, '-map', '[out]', '-ar', '44100', '-b:a', '96k', dst], check=True)


loop('sound-src/temple-sea.mp3', 20, 60, 4, 'public/sounds/temple-sea.mp3', 'highpass=f=80', -23)
loop('sound-src/temple-birds.mp3', 14, 60, 4, 'public/sounds/temple-birds.mp3', 'highpass=f=900,highpass=f=900', -24)
af = 'highpass=f=110,afade=t=in:d=3,afade=t=out:st=57:d=7,loudnorm=I=-20:TP=-3:LRA=14,aresample=44100'
subprocess.run([*FF, '-t', '64', '-i', 'sound-src/temple-choir.mp3', '-af', af, '-b:a', '112k', 'public/sounds/temple-choir.mp3'], check=True)
print('sea, birds, choir')
