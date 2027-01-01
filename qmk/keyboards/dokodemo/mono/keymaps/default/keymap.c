// Copyright 2027 Tolki (@mrtolkien)
// SPDX-License-Identifier: GPL-2.0-or-later

#include QMK_KEYBOARD_H

/* Colemak-DH for a computer set to US QWERTY. The same layers as the ZMK
 * firmware of this keyboard, and as the split DokoDemo. */
enum layers { _BASE, _SYM, _NAV, _FN, _GAME };

/* Tap for Hyper + Space, hold for Fn. QMK cannot tap a shortcut from LT(), so
 * Vial gets a tap dance, which its app can change, and plain QMK a stand-in
 * that process_record_user() replaces. */
#ifdef VIAL_ENABLE
#    define FN_HYPR TD(0)
#else
#    define FN_HYPR LT(_FN, KC_F24)
#endif
#define FN_DEL LT(_FN, KC_DEL)
#define NAV_BSPC LT(_NAV, KC_BSPC)
#define NAV_SPC LT(_NAV, KC_SPC)
#define SYM_TAB LT(_SYM, KC_TAB)

// clang-format off
const uint16_t PROGMEM keymaps[][MATRIX_ROWS][MATRIX_COLS] = {
    [_BASE] = LAYOUT(
        KC_Q,         KC_W,         KC_F,         KC_P,         KC_B,             KC_J,         KC_L,         KC_U,         KC_Y,         KC_SCLN,
        KC_A,         LALT_T(KC_R), LCTL_T(KC_S), LGUI_T(KC_T), KC_G,             KC_M,         RGUI_T(KC_N), RCTL_T(KC_E), LALT_T(KC_I), KC_O,
        KC_Z,         KC_X,         KC_C,         KC_D,         KC_V,             KC_K,         KC_H,         KC_COMM,      KC_DOT,       KC_SLSH,
                                                  OSM(MOD_LSFT), NAV_BSPC,        NAV_SPC,      SYM_TAB,
                                    RM_TOGG,      RM_NEXT,                        KC_MPLY,      KC_MUTE
    ),
    [_SYM] = LAYOUT(
        KC_CIRC,      KC_LT,        KC_GT,        KC_DLR,       KC_PERC,          KC_AT,        KC_AMPR,      KC_ASTR,      KC_QUOT,      KC_GRV,
        KC_LCBR,      KC_LPRN,      KC_RPRN,      KC_RCBR,      KC_EQL,           KC_BSLS,      KC_PLUS,      KC_MINS,      KC_SLSH,      KC_DQUO,
        KC_TILD,      KC_LBRC,      KC_RBRC,      KC_UNDS,      KC_HASH,          KC_PIPE,      KC_EXLM,      KC_SCLN,      KC_COLN,      KC_QUES,
                                                  _______,      _______,          _______,      _______,
                                    _______,      _______,                        _______,      _______
    ),
    [_NAV] = LAYOUT(
        LCTL(KC_W),   KC_HOME,      KC_UP,        KC_END,       KC_PGUP,          TG(_NAV),     KC_7,         KC_8,         KC_9,         KC_SLSH,
        LCTL(KC_A),   KC_LEFT,      KC_DOWN,      KC_RGHT,      KC_PGDN,          KC_MINS,      KC_4,         KC_5,         KC_6,         KC_0,
        LCTL(KC_Z),   LCTL(KC_X),   LCTL(KC_C),   LCTL(KC_V),   LCTL(KC_Y),       KC_COMM,      KC_1,         KC_2,         KC_3,         KC_DOT,
                                                  _______,      FN_DEL,           FN_HYPR,      _______,
                                    _______,      _______,                        _______,      _______
    ),
    [_FN] = LAYOUT(
        KC_F1,        KC_F2,        KC_F3,        KC_F4,        KC_F13,           RM_VALU,      KC_MNXT,      KC_VOLU,      KC_BRIU,      KC_SCRL,
        KC_F5,        KC_F6,        KC_F7,        KC_F8,        KC_F14,           RM_TOGG,      LGUI_T(KC_MPLY), LCTL_T(KC_MUTE), KC_LALT, LSFT_T(KC_PSCR),
        KC_F9,        KC_F10,       KC_F11,       KC_F12,       KC_F15,           RM_VALD,      KC_MPRV,      KC_VOLD,      KC_BRID,      KC_INS,
                                                  _______,      QK_BOOT,          QK_RBT,       _______,
                                    RM_HUED,      RM_HUEU,                        RM_SPDD,      RM_SPDU
    ),
    // QWERTY for games: no double functions on the left hand.
    [_GAME] = LAYOUT(
        KC_Q,         KC_W,         KC_E,         KC_R,         KC_T,             KC_Y,         KC_U,         KC_I,         KC_O,         KC_P,
        KC_A,         KC_S,         KC_D,         KC_F,         KC_G,             KC_H,         RGUI_T(KC_J), RCTL_T(KC_K), LALT_T(KC_L), KC_SCLN,
        KC_Z,         KC_X,         KC_C,         KC_V,         KC_B,             KC_N,         KC_M,         KC_COMM,      KC_DOT,       KC_SLSH,
                                                  KC_LSFT,      KC_SPC,           NAV_BSPC,     SYM_TAB,
                                    _______,      _______,                        _______,      _______
    ),
};
// clang-format on

#ifndef VIAL_ENABLE
/* Vial keeps its combos in its own memory: see keymaps/vial/keymap.c. */
const uint16_t PROGMEM combo_caps_word[] = {KC_Z, KC_SLSH, COMBO_END};
const uint16_t PROGMEM combo_escape[]    = {KC_X, KC_C, COMBO_END};
const uint16_t PROGMEM combo_enter[]     = {KC_COMM, KC_DOT, COMBO_END};
const uint16_t PROGMEM combo_game[]      = {KC_DOT, KC_SLSH, COMBO_END};

combo_t key_combos[] = {
    COMBO(combo_caps_word, CW_TOGG),
    COMBO(combo_escape, KC_ESC),
    COMBO(combo_enter, KC_ENT),
    COMBO(combo_game, TG(_GAME)),
};

bool process_record_user(uint16_t keycode, keyrecord_t *record) {
    if (keycode == FN_HYPR && record->tap.count) {
        if (record->event.pressed) tap_code16(HYPR(KC_SPC));
        return false;
    }
    return true;
}
#endif

/* While typing fast, home-row mods are always letters. Space and Backspace are
 * not in this list, so that NavNum still works right after a word. */
bool is_flow_tap_key(uint16_t keycode) {
    if ((get_mods() & (MOD_MASK_CG | MOD_BIT_LALT)) != 0) return false;
    switch (get_tap_keycode(keycode)) {
        case KC_A ... KC_Z:
        case KC_DOT:
        case KC_COMM:
        case KC_SCLN:
        case KC_SLSH:
            return true;
    }
    return false;
}
