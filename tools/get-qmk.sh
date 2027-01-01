#!/bin/sh
# Downloads one version of QMK, or of Vial's QMK, without its history:
#   get-qmk.sh <url> <commit> <folder>
set -e
[ "$(cat "$3/.git/done" 2>/dev/null)" = "$2" ] && exit
[ -d "$3/.git" ] || git init -q "$3"
cd "$3"
git fetch -q --depth=1 "$1" "$2"
git checkout -q --force --detach FETCH_HEAD # force: build-qmk.sh changes two files
git submodule --quiet update --init --depth=1 --jobs=5 lib/chibios lib/chibios-contrib lib/lufa lib/pico-sdk lib/printf
echo "$2" > .git/done
