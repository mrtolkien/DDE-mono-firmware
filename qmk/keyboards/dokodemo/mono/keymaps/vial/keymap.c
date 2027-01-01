// Copyright 2027 Tolki (@mrtolkien)
// SPDX-License-Identifier: GPL-2.0-or-later

/* The layers are those of the default keymap. */
#include "../default/keymap.c"

#include "dynamic_keymap.h"
#include "qmk_settings.h"
#include "via.h"
#include "vial.h"

/* Vial keeps combos, tap dances and tapping settings in its memory, and starts
 * with empty ones. This fills in those of the default keymap, once: after the
 * first start, after a new firmware, and after a reset of the memory. From then
 * on they belong to the app. */
static bool memory_is_new = false;

void via_init_kb(void) {
    memory_is_new = !via_eeprom_is_valid(); // Vial writes its own defaults right after this
}

/* The numbers are those of the app's tab "QMK Settings". */
static void set_u16(uint16_t id, uint16_t value) {
    qmk_settings_set(id, &value, sizeof(value));
}

static void set_on(uint16_t id) {
    uint8_t on = 1;
    qmk_settings_set(id, &on, sizeof(on));
}

void keyboard_post_init_user(void) {
    if (!memory_is_new) return;

    static const vial_combo_entry_t combos[] = {
        {.input = {KC_Z, KC_SLSH}, .output = CW_TOGG},
        {.input = {KC_X, KC_C}, .output = KC_ESC},
        {.input = {KC_COMM, KC_DOT}, .output = KC_ENT},
        {.input = {KC_DOT, KC_SLSH}, .output = TG(_GAME)},
    };
    for (uint8_t i = 0; i < ARRAY_SIZE(combos); i++) {
        dynamic_keymap_set_combo(i, &combos[i]);
    }

    static const vial_tap_dance_entry_t fn_hyper = {.on_tap = HYPR(KC_SPC), .on_hold = MO(_FN), .custom_tapping_term = 150};
    dynamic_keymap_set_tap_dance(0, &fn_hyper);

    set_u16(2, 50);   // combo term
    set_u16(7, 200);  // tapping term
    set_u16(25, 175); // quick tap term
    set_u16(27, 125); // flow tap
    set_on(22);       // permissive hold
    set_on(26);       // chordal hold

    vial_init(); // read them back
}
