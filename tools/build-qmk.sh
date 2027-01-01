#!/bin/sh
# Runs in the container ghcr.io/qmk/qmk_cli: /repo is this repository, /qmk_firmware the source of QMK or of Vial's QMK.
#   build-qmk.sh <keymap> <name of the result>
set -e
git config --global --add safe.directory '*'
cd /qmk_firmware
mkdir -p keyboards/dokodemo
cp -R /repo/qmk/keyboards/dokodemo/. keyboards/dokodemo/
# Vial's older QMK lacks a line that QMK has. Without it, the two patterns that light up the key you press light up all others.
for effect in solid_reactive solid_reactive_simple; do
  file="quantum/rgb_matrix/animations/${effect}_anim.h"
  grep -q 'if (offset > 255) offset = 255;' "$file" || sed -i '/_math(hsv_t hsv, uint16_t offset) {$/a\    if (offset > 255) offset = 255;' "$file"
  grep -q 'if (offset > 255) offset = 255;' "$file"
done
make -j"$(nproc)" "dokodemo/mono:$1" SKIP_GIT=yes COLOR=false
mkdir -p /repo/build
cp ".build/dokodemo_mono_$1.uf2" "/repo/build/$2.uf2"
