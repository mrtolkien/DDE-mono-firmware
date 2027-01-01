# The builds run in containers. You need Docker, and for the tests Node.js 20 or newer and Python 3.
#
#   make            all firmwares, into build/
#   make vial       QMK for the Vial app
#   make zmk        ZMK for ZMK Studio
#   make qmk        plain QMK
#   make test       press every key of every firmware in an emulator
#   make generate   after a change in board.json or a keymap
#   make clean      remove build/ and all downloads

# The versions. Change them here, and that of ZMK in zmk/config/west.yml.
QMK_COMMIT    := 8c04f471f6ddb0aefb06230c090d297ef00cfdda# 0.35.2
VIAL_COMMIT   := dd43959ae5c08d8a28d38a1acf7b04e86b14a344
QMK_IMAGE     := ghcr.io/qmk/qmk_cli@sha256:b7d7fa8fb4432b569931de5ad59098cb788f440ed61a62c5126746b71aee0f4a
ZMK_IMAGE     := zmkfirmware/zmk-build-arm@sha256:56d1dbf8197a4d39650c09e95b558f57ce904ce7d9509ada9d025e12431b7066
BOOTROM       := https://raw.githubusercontent.com/wokwi/rp2040js/9a7aed3e0b9762e7097f9481dd038a42bf0cffaa/demo/bootrom.ts
BOOTROM_SHA   := 99f8a1f813ce3aa9415884de3fb6c5b962d3c6fa0394b05413ad3c7b3c39ec62

MAKEFLAGS += --jobs=3
RUN = docker run --rm -v "$(CURDIR):/repo" -v "$(CURDIR)/.deps/$(1):/$(2)"
# The long output goes into a file, and its end on the screen when the build fails.
LOG = > build/$@.log 2>&1 || { tail -n 40 build/$@.log; exit 1; }; echo "$@ is ready in build/"

.PHONY: all vial qmk zmk test generate clean
all: vial qmk zmk

vial:
	@mkdir -p build
	@sh tools/get-qmk.sh https://github.com/vial-kb/vial-qmk.git $(VIAL_COMMIT) .deps/vial-qmk
	@$(call RUN,vial-qmk,qmk_firmware) $(QMK_IMAGE) sh /repo/tools/build-qmk.sh vial dokodemo_mono-qmk-vial $(LOG)

qmk:
	@mkdir -p build
	@sh tools/get-qmk.sh https://github.com/qmk/qmk_firmware.git $(QMK_COMMIT) .deps/qmk
	@$(call RUN,qmk,qmk_firmware) $(QMK_IMAGE) sh /repo/tools/build-qmk.sh default dokodemo_mono-qmk-default $(LOG)

zmk:
	@mkdir -p build .deps/zmk-ws
	@$(call RUN,zmk-ws,ws) $(ZMK_IMAGE) sh /repo/tools/build-zmk.sh $(LOG)

test: all test/node_modules .deps/bootrom.ts
	@python3 tools/generate.py --check
	@python3 tools/draw.py --check
	@node test/run.mjs

test/node_modules: test/package-lock.json
	@npm ci --prefix test --silent --ignore-scripts && touch $@

# The start-up code inside the chip, which the emulator does not bring along.
.deps/bootrom.ts:
	@mkdir -p .deps
	@curl -fsSL $(BOOTROM) -o $@.new
	@echo "$(BOOTROM_SHA)  $@.new" | shasum -a 256 -c - >/dev/null && mv $@.new $@

generate:
	@python3 tools/generate.py
	@python3 tools/draw.py

clean:
	rm -rf build .deps test/node_modules
