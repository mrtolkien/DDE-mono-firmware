// Copyright 2027 Tolki (@mrtolkien)
// SPDX-License-Identifier: GPL-2.0-or-later

#include "quantum.h"
#include "rgb_matrix_drivers.h"
#include "usb_device_state.h"
#include "ws2812.h"

/* The 59 lights have their own power switch, on MONO_LIGHT_POWER_PIN.
 *
 * - They get power only while the computer has configured the keyboard and is
 *   awake, and only when something shall be lit: 59 black lights take 35 mA.
 * - After the switch goes on they need 5 ms, then a black frame, because they
 *   start with random colours.
 * - At full white they would take about 2.6 A. Each frame that asks for more
 *   than MONO_LIGHT_MAX_MA is dimmed as a whole, so its colours stay right.
 */
#define LIGHT_IDLE_MA 35
#define LIGHT_FULL_MA 2600
#define LIGHT_START_MS 5
#define LIGHT_DARK_MS 1000

/* The highest sum of all colour values in one frame. */
#define LIGHT_BUDGET ((uint32_t)WS2812_LED_COUNT * 3 * 255 * (MONO_LIGHT_MAX_MA - LIGHT_IDLE_MA) / (LIGHT_FULL_MA - LIGHT_IDLE_MA))

_Static_assert(WS2812_LED_COUNT == RGB_MATRIX_LED_COUNT, "The number of lights in config.h and keyboard.json differs");

static uint8_t frame[WS2812_LED_COUNT][3];
static enum { LIGHTS_OFF, LIGHTS_STARTING, LIGHTS_ON } state = LIGHTS_OFF;
static uint32_t since;        // when the switch went on, or the last frame that was not black
static bool     dark = false; // the last frame was black

static void lights_off(void) {
    if (state == LIGHTS_OFF) return;
    if (state == LIGHTS_ON) {
        ws2812_set_color_all(0, 0, 0);
        ws2812_flush();
        wait_ms(3); // one frame takes 1.8 ms, and then the data line stays low
    }
    gpio_write_pin_low(MONO_LIGHT_POWER_PIN);
    state = LIGHTS_OFF;
}

static void lights_init(void) {
    gpio_set_pin_output(MONO_LIGHT_POWER_PIN);
    gpio_write_pin_low(MONO_LIGHT_POWER_PIN);
    ws2812_init();
}

static void lights_set(int index, uint8_t r, uint8_t g, uint8_t b) {
    if (index < 0 || index >= WS2812_LED_COUNT) return;
    frame[index][0] = r;
    frame[index][1] = g;
    frame[index][2] = b;
}

static void lights_set_all(uint8_t r, uint8_t g, uint8_t b) {
    for (int i = 0; i < WS2812_LED_COUNT; i++) {
        lights_set(i, r, g, b);
    }
}

static void lights_flush(void) {
    if (usb_device_state_get_configure_state() != USB_DEVICE_STATE_CONFIGURED) {
        lights_off();
        return;
    }

    uint32_t sum = 0;
    for (int i = 0; i < WS2812_LED_COUNT; i++) {
        sum += frame[i][0] + frame[i][1] + frame[i][2];
    }

    switch (state) {
        case LIGHTS_OFF:
            if (sum == 0) return;
            gpio_write_pin_high(MONO_LIGHT_POWER_PIN);
            since = timer_read32();
            state = LIGHTS_STARTING;
            return;
        case LIGHTS_STARTING:
            if (timer_elapsed32(since) <= LIGHT_START_MS) return;
            ws2812_set_color_all(0, 0, 0);
            since = timer_read32();
            state = LIGHTS_ON;
            break;
        case LIGHTS_ON:
            dark = sum == 0;
            if (!dark) since = timer_read32();
            uint32_t budget = sum > LIGHT_BUDGET ? LIGHT_BUDGET : sum;
            for (int i = 0; i < WS2812_LED_COUNT; i++) {
                if (sum > budget) {
                    ws2812_set_color(i, frame[i][0] * budget / sum, frame[i][1] * budget / sum, frame[i][2] * budget / sum);
                } else {
                    ws2812_set_color(i, frame[i][0], frame[i][1], frame[i][2]);
                }
            }
            break;
    }
    ws2812_flush();
}

const rgb_matrix_driver_t rgb_matrix_driver = {
    .init          = lights_init,
    .set_color     = lights_set,
    .set_color_all = lights_set_all,
    .flush         = lights_flush,
};

/* QMK sends no more frames once the lights are turned off. */
void housekeeping_task_kb(void) {
    if (state == LIGHTS_ON && dark && timer_elapsed32(since) > LIGHT_DARK_MS) lights_off();
}

void suspend_power_down_kb(void) {
    lights_off();
    suspend_power_down_user();
}

bool shutdown_kb(bool jump_to_bootloader) {
    if (!shutdown_user(jump_to_bootloader)) return false;
    lights_off();
    return true;
}
