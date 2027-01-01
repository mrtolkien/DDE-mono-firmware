#!/bin/sh
# Runs in the container zmkfirmware/zmk-build-arm: /repo is this repository, /ws the folder with ZMK and Zephyr.
set -e
git config --global --add safe.directory '*'
mkdir -p /ws/config && cp /repo/zmk/config/west.yml /ws/config/west.yml
cd /ws
[ -d .west ] || west init -l config
if ! cmp -s config/west.yml .west/done; then
    west update --narrow -o=--depth=1
    cp config/west.yml .west/done
fi
west zephyr-export >/dev/null
west build -p auto -s zmk/app -d build/mono -b dokodemo_mono//zmk -S studio-rpc-usb-uart -- \
    -DZMK_EXTRA_MODULES=/repo -DCONFIG_ZMK_STUDIO=y "$@"
mkdir -p /repo/build
cp build/mono/zephyr/zmk.uf2 /repo/build/dokodemo_mono-zmk-studio.uf2
