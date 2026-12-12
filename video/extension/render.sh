#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p review
if [[ ! -f takes/font.ttf || ! -f takes/logo.png ]]; then bash assets.sh; fi
g++ -O3 -fopenmp film.cpp $(pkg-config --cflags --libs cairo freetype2) -o renderer
case "$1" in
walk) file=feature-walkthrough;;
launch) file=product-launch;;
*) exit 1;;
esac
if [ $# -gt 1 ];then ./renderer "$@";exit;fi
./renderer "$1" -1
cp "review/$1--1.png" "$file.png"
./renderer "$1" | ffmpeg -loglevel error -y -f rawvideo -pixel_format bgra -video_size 1920x1080 -framerate 60 -i - -vf scale=out_color_matrix=bt709 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -pix_fmt yuv420p -threads 8 -c:v libx264 -crf 15 -preset veryfast -movflags +faststart "$file.mp4"
node soundtrack.mjs "$1"
