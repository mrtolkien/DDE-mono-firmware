#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Draws docs/keymap.svg from the keymap of QMK. `--check` only says whether it is up to date."""
import re
import sys
from html import escape

import generate as g

CHARS = dict(SCLN=";", COMM=",", DOT=".", SLSH="/", CIRC="^", LT="<", GT=">", DLR="$", PERC="%", AT="@", AMPR="&", ASTR="*", QUOT="'",
             GRV="`", LCBR="{", LPRN="(", RPRN=")", RCBR="}", EQL="=", BSLS="\\", PLUS="+", MINS="-", DQUO='"', TILD="~", LBRC="[", RBRC="]",
             UNDS="_", HASH="#", PIPE="|", EXLM="!", COLN=":", QUES="?", LEFT="←", RGHT="→", UP="↑", DOWN="↓", PGUP="PgUp", PGDN="PgDn",
             HOME="Home", END="End", BSPC="Bksp", SPC="Space", TAB="Tab", DEL="Del", INS="Ins", SCRL="ScrLk", PSCR="PrtSc", LSFT="Shift", LALT="Alt",
             MPLY="Play", MUTE="Mute", MNXT="Next", MPRV="Prev", VOLU="Vol +", VOLD="Vol −", BRIU="Scr +", BRID="Scr −")
WORDS = dict(RM_TOGG="Lights", RM_NEXT="Effect", RM_VALU="Light +", RM_VALD="Light −", RM_HUED="Hue −", RM_HUEU="Hue +", RM_SPDD="Slower",
             RM_SPDU="Faster", QK_BOOT="Boot", QK_RBT="Restart", _______="")
NAMES = dict(_BASE="Base: Colemak-DH", _SYM="Symbols: hold right Tab", _NAV="NavNum: hold Backspace or Space",
             _FN="Fn: in NavNum, hold the other reachy thumb too", _GAME="Gaming: . and / together")
SHORT = dict(_SYM="Symbols", _NAV="NavNum", _FN="Fn")
MODS = dict(LALT="Alt", LCTL="Ctrl", RCTL="Ctrl", LGUI="Gui", RGUI="Gui", LSFT="Shift")


def label(code, defines):
    """What the key types, and what it does when it is held."""
    code = defines.get(code, code)
    if code in WORDS:
        return WORDS[code], ""
    if code.startswith("KC_"):
        return CHARS.get(code[3:], code[3:]), ""
    name, args = re.fullmatch(r"(\w+)\((.*)\)", code).groups()
    if name.endswith("_T"):
        return label(args, defines)[0], MODS[name[:-2]]
    if name == "LT":
        layer, key = args.split(", ")
        return ("Hyper ␣" if key == "KC_F24" else label(key, defines)[0]), SHORT[layer]
    if name == "LCTL":
        return "Ctrl " + label(args, defines)[0], ""
    return {"OSM": ("Shift", "next key"), "TG": ("Lock", "this layer")}[name]


def draw():
    text = (g.QMK / "keymaps/default/keymap.c").read_text()
    defines = dict(re.findall(r"^#\s*define (\w+) (L?T\(.*\))$", text, re.M))
    defines = {k: v for k, v in defines.items() if v.startswith("LT")}
    layers = re.findall(r"\[(_\w+)\] = LAYOUT\((.*?)\n    \)", text, re.S)
    unit, width = 62, 900
    left = (width - unit * (min(k["cx"] for k in g.keys) + max(k["cx"] for k in g.keys))) / 2
    height = unit * (max(k["cy"] for k in g.keys) + 0.9) + 20
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height * len(layers):.0f}" font-family="Helvetica, Arial, sans-serif" text-anchor="middle">',
           f"<!-- {g.NOTE.replace('board.json', 'the keymap of QMK').replace('generate', 'draw')} -->", '<rect width="100%" height="100%" fill="#fff"/>']
    for i, (layer, body) in enumerate(layers):
        codes = [c.strip() for c in re.split(r",(?![^()]*\))", body)]
        assert len(codes) == len(g.keys), (layer, len(codes))
        out.append(f'<g transform="translate(0 {i * height:.0f})"><text x="{width / 2}" y="34" font-size="19" font-weight="bold" fill="#222">{escape(NAMES[layer])}</text>')
        for k, code in zip(g.keys, codes):
            tap, hold = label(code, defines)
            s, button = k["size"] * unit - 5, k["size"] != 1
            fill = "#f6f6f6" if not tap else "#e8eefc" if hold or button else "#fff"
            size = (11 if len(tap) > 5 else 13) if button else 21 if len(tap) == 1 else 15 if len(tap) < 6 else 12
            out.append(f'<g transform="translate({left + k["cx"] * unit:.1f} {k["cy"] * unit + 14:.1f}) rotate({k["angle"]:g})">'
                       f'<rect x="{-s / 2:.1f}" y="{-s / 2:.1f}" width="{s:.1f}" height="{s:.1f}" rx="{s / 2 if button else 7:.1f}" fill="{fill}" stroke="#889"/>'
                       + (f'<text y="{size * 0.35 - (7 if hold else 0):.1f}" font-size="{size}" fill="#111">{escape(tap)}</text>' if tap else "")
                       + (f'<text y="20" font-size="11" fill="#3353b5">{escape(hold)}</text>' if hold else "") + "</g>")
        out.append("</g>")
    return "\n".join(out + ["</svg>", ""])


if __name__ == "__main__":
    path = g.ROOT / "docs/keymap.svg"
    new = draw()
    if "--check" in sys.argv:
        sys.exit(0 if path.exists() and path.read_text() == new else f"{path} is old: run make generate")
    path.write_text(new)
