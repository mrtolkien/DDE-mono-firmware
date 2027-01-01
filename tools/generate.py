#!/usr/bin/env python3
"""Writes the files that hold pins, key places and lights, for both firmwares, from board.json.

    python3 tools/generate.py            write them
    python3 tools/generate.py --check    only say whether they are up to date
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
B = json.loads((ROOT / "board.json").read_text())
QMK = ROOT / "qmk/keyboards/dokodemo/mono"
ZMK = ROOT / "zmk/boards/dokodemo_mono"
NOTE = "Made by tools/generate.py from board.json: change those, not this file."
U = 17.0  # millimetres in one key unit. Choc keys here are 18 x 17 mm apart, so nothing overlaps.
BUTTON = 0.7  # size of the four small buttons, in key units

left = min(k["x"] for k in B["keys"]) / U - 0.8
top = max(k["y"] for k in B["keys"]) / U + 0.8
keys = []
for k in B["keys"]:
    size = 1 if "light" in k else BUTTON
    keys.append(dict(k, size=size, cx=round(k["x"] / U - left, 2), cy=round(top - k["y"] / U, 2)))
n = lambda v: int(v) if v == int(v) else round(v, 2)


def qmk_json():
    # QMK wants the unturned keys to start at 0.
    dx, dy = (min(k[c] - k["size"] / 2 for k in keys) for c in ("cx", "cy"))

    def key(k):
        d = dict(matrix=[k["row"], k["col"]], x=n(k["cx"] - k["size"] / 2 - dx), y=n(k["cy"] - k["size"] / 2 - dy))
        if k["size"] != 1:
            d.update(w=k["size"], h=k["size"])
        if k["angle"]:
            d.update(r=n(k["angle"]), rx=n(k["cx"] - dx), ry=n(k["cy"] - dy))
        # Chordal hold: thumbs and buttons go with both hands.
        return dict(d, hand="*" if k["row"] == 3 else "L" if k["col"] < 5 else "R")

    at = {k["light"]: k for k in keys if "light" in k}
    lights = []
    for i, l in enumerate(B["lights"]):
        d = dict(x=round(l["x"] + 112), y=round(51.1 - l["y"]), flags=2 if l["side"] else 4)
        lights.append(dict(matrix=[at[i]["row"], at[i]["col"]], **d) if i in at else d)
    d = json.loads((ROOT / "tools/keyboard.in.json").read_text())
    d["matrix_pins"] = dict(rows=[f"GP{p}" for p in B["rows"]], cols=[f"GP{p}" for p in B["cols"]])
    d["ws2812"] = dict(pin=f"GP{B['light_data']}", driver="vendor")
    d["rgb_matrix"]["layout"] = lights
    d["layouts"] = {"LAYOUT": {"layout": [key(k) for k in keys]}}
    return compact(d, {"layout"})


def vial_json():
    rows = []
    for k in keys:
        p = dict(r=n(k["angle"]), rx=k["cx"], ry=k["cy"], x=n(-k["size"] / 2), y=n(-k["size"] / 2))
        if k["size"] != 1:
            p.update(w=k["size"], h=k["size"])
        rows.append([p, f"{k['row']},{k['col']}"])
    rows.sort(key=lambda r: (r[0]["r"], r[0]["rx"], r[0]["ry"]))
    d = json.loads((ROOT / "tools/keyboard.in.json").read_text())
    return compact(dict(name=d["keyboard_name"], vendorId=d["usb"]["vid"], productId=d["usb"]["pid"], lighting="vialrgb",
                        matrix=dict(rows=len(B["rows"]), cols=len(B["cols"])), layouts=dict(keymap=rows)), {"keymap"})


def compact(d, lists, depth=0):
    """JSON with one line for each entry of the long lists."""
    pad = "    " * (depth + 1)
    out = []
    for k, v in d.items():
        if k in lists and isinstance(v, list):
            v = "[\n" + ",\n".join(pad + "    " + json.dumps(e) for e in v) + "\n" + pad + "]"
        elif isinstance(v, dict) and v:
            v = compact(v, lists, depth + 1)
        else:
            v = json.dumps(v)
        out.append(f"{pad}{json.dumps(k)}: {v}")
    return "{\n" + ",\n".join(out) + "\n" + "    " * depth + "}" + ("\n" if depth == 0 else "")


def zmk_dtsi():
    c = lambda v: round(v * 100)
    lay = []
    for k in keys:
        x, y, a = c(k["cx"] - k["size"] / 2), c(k["cy"] - k["size"] / 2), c(k["angle"])
        rot = f"({a})" if a < 0 else str(a)
        lay.append(f"<&key_physical_attrs {c(k['size'])} {c(k['size'])} {x:5} {y:4} {rot:>7} {c(k['cx']) if a else 0:5} {c(k['cy']) if a else 0:4}>")
    rc = [f"RC({k['row']},{k['col']})" for k in keys]
    groups = [rc[0:10], rc[10:20], rc[20:30], rc[30:34], rc[34:38]]
    order = sorted(range(len(B["lights"])), key=lambda i: (B["lights"][i]["x"], B["lights"][i]["y"]))
    gpio = lambda pins, flags: "\n            , ".join(f"<&gpio0 {p} {flags}>" for p in pins)
    return f"""/*
 * SPDX-License-Identifier: MIT
 * {NOTE}
 */

#include <physical_layouts.dtsi>
#include <dt-bindings/zmk/matrix_transform.h>

/ {{
    kscan0: kscan {{
        compatible = "zmk,kscan-gpio-matrix";
        // The diodes let current flow from column to row. ZMK names the scan by
        // its outputs: the rows are pulled low one by one, the columns are read.
        diode-direction = "row2col";
        row-gpios
            = {gpio(B["rows"], "GPIO_ACTIVE_LOW")}
            ;
        col-gpios
            = {gpio(B["cols"], "(GPIO_ACTIVE_LOW | GPIO_PULL_UP)")}
            ;
    }};

    // Positions 0 to 33 are the same as on the split DokoDemo. The four
    // buttons above the keys, from left to right, are 34 to 37.
    matrix_transform0: matrix_transform0 {{
        compatible = "zmk,matrix-transform";
        rows = <{len(B["rows"])}>;
        columns = <{len(B["cols"])}>;
        map = <
            {(chr(10) + "            ").join(" ".join(g) for g in groups)}
        >;
    }};

    physical_layout0: physical_layout0 {{
        compatible = "zmk,physical-layout";
        display-name = "DokoDemoErgo Mono";
        kscan = <&kscan0>;
        transform = <&matrix_transform0>;
        keys  //                     w   h     x    y     rot    rx   ry
            = {(chr(10) + "            , ").join(lay)}
            ;
    }};
}};

// The place in the chain of each light, sorted from left to right.
&lights {{
    chain-length = <{len(order)}>;
    pixel-order = <
        {(chr(10) + "        ").join(" ".join(f"{i:2}" for i in order[j:j + 15]) for j in range(0, len(order), 15))}
    >;
}};
"""


files = {QMK / "keyboard.json": qmk_json(), QMK / "keymaps/vial/vial.json": vial_json(), ZMK / "dokodemo_mono-layout.dtsi": zmk_dtsi()}
if __name__ == "__main__":
    if "--check" in sys.argv:
        old = [str(p.relative_to(ROOT)) for p, t in files.items() if not p.exists() or p.read_text() != t]
        sys.exit(f"not up to date, run tools/generate.py: {', '.join(old)}" if old else 0)
    for p, t in files.items():
        p.write_text(t)
        print("wrote", p.relative_to(ROOT))
