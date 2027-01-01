/*
 * Copyright (c) 2027 Tolki (@mrtolkien)
 * SPDX-License-Identifier: MIT
 *
 * ZMK's underglow draws into this "strip". It passes the frames on to the real
 * chain, see dts/bindings/dokodemo,lights.yaml.
 */

#define DT_DRV_COMPAT dokodemo_lights

#include <zephyr/device.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/led_strip.h>
#include <zephyr/kernel.h>
#include <zephyr/logging/log.h>
#include <zephyr/usb/usb_device.h>

#include <zmk/event_manager.h>
#include <zmk/events/usb_conn_state_changed.h>
#include <zmk/usb.h>
#include <zmk/workqueue.h>

LOG_MODULE_REGISTER(dokodemo_lights, CONFIG_LED_STRIP_LOG_LEVEL);

BUILD_ASSERT(DT_NUM_INST_STATUS_OKAY(DT_DRV_COMPAT) == 1, "Only one chain of lights is supported");

#define COUNT DT_INST_PROP(0, chain_length)
#define IDLE_MA DT_INST_PROP(0, idle_milliamp)
#define FULL_MA DT_INST_PROP(0, full_milliamp)
#define MAX_MA DT_INST_PROP(0, max_milliamp)

BUILD_ASSERT(DT_INST_PROP_LEN(0, pixel_order) == COUNT, "pixel-order needs one entry for each light");
BUILD_ASSERT(DT_PROP(DT_INST_PHANDLE(0, chain), chain_length) == COUNT, "The two chain lengths differ");
BUILD_ASSERT(IDLE_MA < MAX_MA && MAX_MA <= FULL_MA, "The limit must lie between idle and full");

/* The lights need 5 ms after their power goes on. They start with random
 * colours, so the first frame is a black one. */
#define START_MS 6
#define DARK_MS 1000

/* The highest sum of all colour values in one frame. */
#define BUDGET ((uint32_t)COUNT * 3 * 255 * (MAX_MA - IDLE_MA) / (FULL_MA - IDLE_MA))

static const struct device *const chain = DEVICE_DT_GET(DT_INST_PHANDLE(0, chain));
static const struct gpio_dt_spec power = GPIO_DT_SPEC_INST_GET(0, power_gpios);
static const uint8_t order[COUNT] = DT_INST_PROP(0, pixel_order);

static struct led_rgb frame[COUNT];
static bool powered;
static atomic_t computer_awake;

/* The lights show what they have when the data stops for 80 us. The driver of
 * the chain fills a small buffer by hand, and would be too late for it when the
 * scan of the keys comes in between. So nothing else runs for these 1.8 ms. */
static int send(void) {
    k_sched_lock();
    int err = led_strip_update_rgb(chain, frame, COUNT);
    k_sched_unlock();
    return err;
}

static int send_black(void) {
    memset(frame, 0, sizeof(frame));
    int err = send();
    k_msleep(1); /* the end of the frame is still on its way */
    return err;
}

static void power_off(void) {
    if (powered) {
        send_black();
        gpio_pin_set_dt(&power, 0);
        powered = false;
    }
}

/* ZMK sends one black frame when the lights are turned off, and then no more. */
static void dark_handler(struct k_work *work) { power_off(); }
static K_WORK_DELAYABLE_DEFINE(dark_work, dark_handler);

static int power_on(void) {
    int err = gpio_pin_set_dt(&power, 1);
    if (err) {
        return err;
    }
    powered = true;
    k_msleep(START_MS);
    return send_black();
}

static int lights_update_rgb(const struct device *dev, struct led_rgb *pixels, size_t count) {
    uint32_t sum = 0;

    count = MIN(count, COUNT);
    for (size_t i = 0; i < count; i++) {
        sum += pixels[i].r + pixels[i].g + pixels[i].b;
    }

    if (!atomic_get(&computer_awake)) {
        power_off();
        return 0;
    }
    /* On the queue that also draws the frames, so the two never meet. */
    if (sum) {
        k_work_cancel_delayable(&dark_work);
    } else if (powered) {
        k_work_schedule_for_queue(zmk_workqueue_lowprio_work_q(), &dark_work, K_MSEC(DARK_MS));
    }
    if (!powered) {
        if (!sum) {
            return 0;
        }
        int err = power_on();
        if (err) {
            return err;
        }
    }

    memset(frame, 0, sizeof(frame));
    for (size_t i = 0; i < count; i++) {
        struct led_rgb p = pixels[i];
        if (sum > BUDGET) {
            p.r = p.r * BUDGET / sum;
            p.g = p.g * BUDGET / sum;
            p.b = p.b * BUDGET / sum;
        }
        frame[order[i]] = p;
    }
    return send();
}

static size_t lights_length(const struct device *dev) { return COUNT; }

static DEVICE_API(led_strip, lights_api) = {
    .update_rgb = lights_update_rgb,
    .length = lights_length,
};

/* The status decides, and not zmk_usb_get_conn_state(): that one counts a
 * sleeping computer as connected. */
static int usb_listener(const zmk_event_t *eh) {
    switch (zmk_usb_get_status()) {
    case USB_DC_CONFIGURED:
    case USB_DC_RESUME:
        atomic_set(&computer_awake, 1);
        break;
    case USB_DC_SUSPEND:
    case USB_DC_RESET:
    case USB_DC_DISCONNECTED:
    case USB_DC_ERROR:
        atomic_set(&computer_awake, 0);
        break;
    default:
        break;
    }
    return ZMK_EV_EVENT_BUBBLE;
}

ZMK_LISTENER(dokodemo_lights, usb_listener);
ZMK_SUBSCRIPTION(dokodemo_lights, zmk_usb_conn_state_changed);

static int lights_init(const struct device *dev) {
    if (!device_is_ready(chain) || !gpio_is_ready_dt(&power)) {
        LOG_ERR("The chain or its power pin is not ready");
        return -ENODEV;
    }
    return gpio_pin_configure_dt(&power, GPIO_OUTPUT_INACTIVE);
}

DEVICE_DT_INST_DEFINE(0, lights_init, NULL, NULL, NULL, POST_KERNEL, CONFIG_DOKODEMO_LIGHTS_INIT_PRIORITY, &lights_api);
