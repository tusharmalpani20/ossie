#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p review
if [[ $# -eq 0 ]]; then set -- product-launch-audio feature-walkthrough-audio; fi
for file in "$@"; do
  ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt:format=size,duration "$file.mp4"
  ffmpeg -v error -xerror -y -i "$file.mp4" -vf "fps=1,scale=384:216,tile=4x14" -frames:v 1 "review/$file.jpg"
  ffmpeg -v error -xerror -i "$file.mp4" -f null -
done
