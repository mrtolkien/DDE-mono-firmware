#!/bin/sh
# Runs in the container ghcr.io/qmk/qmk_cli: /repo is this repository, /qmk_firmware the source of QMK or of Vial's QMK.
#   build-qmk.sh <keymap> <name of the result>
set -e
git config --global --add safe.directory '*'
cd /qmk_firmware
mkdir -p keyboards/dokodemo
cp -R /repo/qmk/keyboards/dokodemo/. keyboards/dokodemo/
make -j"$(nproc)" "dokodemo/mono:$1" SKIP_GIT=yes COLOR=false
mkdir -p /repo/build
cp ".build/dokodemo_mono_$1.uf2" "/repo/build/$2.uf2"
