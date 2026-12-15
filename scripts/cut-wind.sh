#!/bin/sh
# Cuts a seamless loop of summit wind out of the CC0 recording sound-src/wind.mp3
# (felix.blume, Freesound 146914; see src/content/sounds.json) into public/sounds/wind.mp3:
# 66 s, mono, the last 4 s crossfaded over the first so it loops without a seam. Needs ffmpeg.
set -e
SRC=sound-src/wind.mp3
OUT=public/sounds/wind.mp3
START=30
LEN=66
FADE=4
ffmpeg -loglevel error -y -i "$SRC" -filter_complex "
[0:a]aformat=channel_layouts=mono,atrim=start=$START:duration=$((LEN + FADE)),asetpts=N/SR/TB,asplit=3[a][b][c];
[a]atrim=start=$LEN:duration=$FADE,asetpts=N/SR/TB,afade=t=out:d=$FADE[tail];
[b]atrim=start=0:duration=$FADE,asetpts=N/SR/TB,afade=t=in:d=$FADE[head];
[tail][head]amix=inputs=2:normalize=0[seam];
[c]atrim=start=$FADE:duration=$((LEN - FADE)),asetpts=N/SR/TB[body];
[seam][body]concat=n=2:v=0:a=1,loudnorm=I=-20:TP=-2[out]" -map "[out]" -ar 44100 -b:a 96k "$OUT"
echo "wrote $OUT"
