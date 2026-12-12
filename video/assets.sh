#!/bin/bash
set -eu
mkdir -p takes review
brand=../packages/brand/generated/ossie-pop
for pose in curious celebrate wink welcome thinking; do
  rsvg-convert -w 1500 "$brand/states/ossie-$pose.svg" -o takes/$pose.png
done
rsvg-convert -w 2100 "$brand/logos/ossie-logo-horizontal.svg" -o takes/logo.png
cp ../apps/portal/dist/assets/plus-jakarta-sans-latin-wght-normal-*.woff2 takes/font.woff2
woff2_decompress takes/font.woff2
cp ../apps/portal/dist/font-licenses/fontsource-variable-plus-jakarta-sans.txt takes/OFL.txt
