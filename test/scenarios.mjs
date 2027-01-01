// SPDX-License-Identifier: MIT
//
// What a person does with the keyboard, and what has to happen. Positions are those of board.json: 0 to 33 are the keys,
// row by row from the left, 34 to 37 the four buttons.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import protobuf from 'protobufjs';
import { Mono, Lights, BOARD } from './mono.mjs';

const ROOT = new URL('..', import.meta.url);
const U = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c, i) => [c, 4 + i]));
Object.assign(U, { 1: 30, 2: 31, 3: 32, 4: 33, 5: 34, 6: 35, 7: 36, 8: 37, 9: 38, 0: 39, ENTER: 40, ESC: 41, BSPC: 42, TAB: 43, SPACE: 44, MINUS: 45, ';': 51, ',': 54, '.': 55, '/': 56, F1: 58, DEL: 76, LEFT: 80 });
const [CTRL, SHIFT, ALT, GUI, RCTRL, , RALT, RGUI] = [1, 2, 4, 8, 16, 32, 64, 128];
const BASE = [...'QWFPBJLUY;ARSTGMNEIOZXCDVKH,./'];
const [L_SHIFT, L_NAV, R_NAV, R_SYM] = [30, 31, 32, 33];
const at = (c) => BASE.indexOf(c);

/** A keyboard that is plugged in and ready. */
async function ready(fw, from) {
  const m = new Mono(fw.uf2, from);
  await m.start();
  await m.go(from ? 300 : 450); // QMK writes its settings on the first start
  m.keys.length = m.consumer.length = 0;
  return m;
}
/** Everything that was typed, as [modifiers, key]. */
const typed = (m) => {
  const out = [];
  let before = [];
  for (const { mods, keys } of m.keys) { for (const k of keys) if (!before.includes(k)) out.push([mods, k]); before = keys; }
  m.keys.length = 0;
  return out;
};
const released = (m) => assert.ok(!m.keys.length || (!m.keys.at(-1).mods && !m.keys.at(-1).keys.length), `something stays held: ${JSON.stringify(m.keys.at(-1))}`);

const keys = {
  async 'every key types its letter, and nothing else'(fw) {
    const m = await ready(fw);
    for (let i = 0; i < 30; i++) {
      m.tap(i, 20, 20);
      await m.go(1);
      released(m);
      assert.deepEqual(typed(m), [[0, U[BASE[i]]]], `key ${BOARD.keys[i].name}`);
    }
  },

  async 'thumbs, buttons and their media keys'(fw) {
    const m = await ready(fw);
    for (const [i, k] of [[L_NAV, 'BSPC'], [R_NAV, 'SPACE'], [R_SYM, 'TAB']]) {
      m.tap(i, 30, 30);
      await m.go(1);
      assert.deepEqual(typed(m), [[0, U[k]]], BOARD.keys[i].name);
    }
    m.tap(L_SHIFT, 30, 30);
    m.tap(at('Q'), 30, 30);
    m.tap(at('Q'), 30, 30);
    await m.go(5);
    assert.deepEqual(typed(m), [[SHIFT, U.Q], [0, U.Q]], 'sticky Shift holds for one key');
    for (const [i, usage] of [[36, 0xcd], [37, 0xe2]]) {
      m.tap(i, 30, 30);
      await m.go(5);
      assert.deepEqual(m.consumer.splice(0), [usage, 0], BOARD.keys[i].name);
    }
  },

  async 'home-row mods: held with the other hand, letters within one hand'(fw) {
    const m = await ready(fw);
    await m.go(250);
    for (const [hold, other, mod] of [['R', 'M', ALT], ['S', 'M', CTRL], ['T', 'M', GUI], ['N', 'G', RGUI], ['E', 'G', RCTRL], ['I', 'G', fw.name === 'zmk' ? ALT : ALT]]) {
      m.down(at(hold)); m.run(60);
      m.tap(at(other), 30, 20);
      m.up(at(hold)); m.run(250);
      await m.go(5);
      assert.deepEqual(typed(m), [[mod, U[other]]], `${hold} held, ${other} tapped`);
      released(m);
    }
    m.down(at('T')); m.run(40); m.down(at('G')); m.run(40); m.up(at('T')); m.run(30); m.up(at('G')); m.run(250);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U.T], [0, U.G]], 'T and G of one hand');
    m.tap(at('Q'), 25, 20); m.down(at('T')); m.run(50); m.tap(at('M'), 25, 20); m.up(at('T')); m.run(250);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U.Q], [0, U.T], [0, U.M]], 'typing fast gives letters only');
  },

  async 'layers: NavNum, Symbols, Fn and games'(fw) {
    const m = await ready(fw);
    m.down(L_NAV); m.run(230); m.tap(6, 30, 30); m.tap(11, 30, 30); m.up(L_NAV); m.run(30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U[7]], [0, U.LEFT]], 'NavNum');
    m.down(R_SYM); m.run(230); m.tap(11, 30, 30); m.up(R_SYM); m.run(30);
    await m.go(5);
    assert.deepEqual(typed(m), [[SHIFT, U[9]]], 'Symbols: (');
    m.down(L_NAV); m.run(230); m.down(R_NAV); m.run(230); m.tap(0, 30, 30); m.up(R_NAV); m.run(30);
    m.tap(R_NAV, 30, 250); m.up(L_NAV); m.run(30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U.F1], [CTRL | SHIFT | ALT | GUI, U.SPACE]], 'Fn while held, Hyper + Space when tapped');
    await m.go(250);
    m.down(28, 29); m.run(40); m.up(28, 29); m.run(200);
    m.tap(2, 30, 30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U.E]], 'games: QWERTY');
    await m.go(250);
    m.down(28, 29); m.run(40); m.up(28, 29); m.run(200);
    m.tap(2, 30, 30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U.F]], 'and back');
    released(m);
  },

  async 'two keys at once: Escape, Enter and Caps Word'(fw) {
    const m = await ready(fw);
    for (const [a, b, k] of [['X', 'C', 'ESC'], [',', '.', 'ENTER']]) {
      await m.go(260);
      m.down(at(a)); m.run(10); m.down(at(b)); m.run(40); m.up(at(a), at(b)); m.run(60);
      await m.go(5);
      assert.deepEqual(typed(m), [[0, U[k]]], `${a} and ${b}`);
    }
    await m.go(260);
    m.down(at('Z')); m.run(10); m.down(at('/')); m.run(40); m.up(at('Z'), at('/')); m.run(260);
    m.tap(at('Q'), 30, 40);
    await m.go(5);
    assert.deepEqual(typed(m), [[SHIFT, U.Q]], 'Caps Word');
  },

  async 'the matrix: no ghosts, long enough waits, gentle pins'(fw) {
    const m = await ready(fw);
    // Three corners of a rectangle: without diodes the fourth would appear. And two keys of one column, in the rows that are read one after the other.
    m.down(0); m.run(20); m.down(4); m.run(20); m.down(10); m.run(40);
    await m.go(1);
    assert.deepEqual(m.keys.at(-1).keys.sort(), [U.Q, U.B, U.A].sort());
    const falls = [];
    const stop = BOARD.rows.map((p) => m.chip.gpio[p].addListener((s, old) => { falls.push([p, s, m.nanos]); }));
    m.run(5);
    stop.forEach((f) => f());
    let last = null, least = Infinity;
    for (const [p, s, t] of falls) {
      if (s === 0) { if (last) least = Math.min(least, t - last); } else last = t;
    }
    assert.ok(falls.length > 20, 'the rows are scanned');
    // Lines need up to 25 us to rise. A wait of 50 us can end 1 us early: the timer counts whole microseconds.
    assert.ok(least >= 49_000, `a row starts ${(least / 1000).toFixed(1)} us after the one before`);
    m.up(0, 4, 10); m.run(30);
    await m.go(1);
    released(m);
    for (const p of [...BOARD.rows, ...BOARD.cols]) {
      assert.ok(!m.chip.gpio[p].isSlewFast && m.chip.gpio[p].driveStrength <= 1, `GP${p} is not slow, or stronger than 4 mA`);
    }
    for (const p of [2, 3, 4, 5, 20, 21, 22, 23]) assert.equal(m.chip.gpio[p].functionSelect, 31, `GP${p} belongs to the trackpads, and is not connected here`);
  },
};

const lights = {
  async 'the lights: power only after USB, a black frame first, never above 300 mA'(fw) {
    const m = new Mono(fw.uf2);
    await m.start();
    const configured = m.ms;
    await m.go(700);
    const L = m.lights;
    assert.ok(L.powerLog.length === 1 && L.powerLog[0][1], `power: ${JSON.stringify(L.powerLog)}`);
    assert.ok(L.powerLog[0][0] >= configured - 1, 'the power waits for USB');
    const [first] = L.frames;
    assert.ok(first.sum === 0 && first.powered, 'the first frame is black');
    assert.ok(first.ms - 59 * 24 * 0.00125 - L.powerLog[0][0] >= 5, 'the lights have 5 ms to start');
    assert.ok(L.frames.length > 8 && L.frames.slice(3).every((f) => f.sum > 0), 'then they are lit');
    // As bright as it goes, and in white, where that is possible.
    await fw.brightest(m);
    await m.go(400);
    const most = Math.max(...L.frames.map(Lights.milliamp));
    assert.ok(most <= 300, `one frame takes ${most.toFixed(0)} mA`);
    assert.ok(most > 280, `the limit is used: ${most.toFixed(0)} mA`);
    assert.ok(L.frames.every((f) => f.bits === 59 * 24), `each frame has 59 lights: ${[...new Set(L.frames.map((f) => f.bits))]}`);
    const within = (set, a, b) => assert.ok([...set].every((v) => v >= a && v <= b) && set.size, `pulses of ${[...set]} ns, not ${a} to ${b}`);
    within(L.timing.t0h, 200, 400);
    within(L.timing.t1h, 580, 750);
    within(L.timing.low, 450, 1050);
    return `${most.toFixed(0)} mA at most`;
  },

  async 'the lights: off while the computer sleeps, and with their button'(fw) {
    const m = await ready(fw);
    await m.go(200);
    assert.ok(m.lights.power);
    const on = (ms, want) => m.go(ms, () => m.lights.power === want);
    let t = m.ms;
    m.computer.suspend();
    assert.ok(await on(300, false), 'still on while the computer sleeps');
    const slept = m.ms - t;
    assert.equal(m.lights.frames.at(-1).sum, 0, 'the last frame is black');
    await m.go(300);
    assert.ok(!m.lights.power);
    m.computer.resume();
    assert.ok(await on(500, true), 'they stay off after the computer wakes up');
    await m.go(100);
    m.tap(34, 30, 30);
    assert.ok(await on(1600, false), 'the button turns them off');
    assert.equal(m.chip.gpio[BOARD.light_data].outputValue, false, 'the data line stays low');
    m.tap(34, 30, 30);
    assert.ok(await on(300, true), 'and on again');
    await m.go(60);
    assert.ok(m.lights.frames.at(-1).sum > 0);
    return `off ${slept.toFixed(0)} ms after the computer sleeps`;
  },

  async 'the effects run over the board from left to right'(fw) {
    const m = await ready(fw);
    await m.go(150);
    const { leds } = m.lights.frames.at(-1);
    assert.ok(leds.every((c) => Math.max(...c) > 2 * Math.min(...c)), `colours, and no white: ${leds.slice(0, 4).join(' | ')}`);
    // Lights that stand close together have nearly the same colour, although they are far apart in the chain.
    const hue = ([r, g, b]) => { const x = Math.max(r, g, b), d = x - Math.min(r, g, b) || 1; return (x === r ? (g - b) / d + 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 % 360; };
    let worst = 0;
    BOARD.lights.forEach((a, i) => BOARD.lights.forEach((b, j) => {
      if (i < j && Math.abs(a.x - b.x) < 4) { const d = Math.abs(hue(leds[i]) - hue(leds[j])); worst = Math.max(worst, Math.min(d, 360 - d)); }
    }));
    assert.ok(worst < 60, `neighbours differ by ${worst.toFixed(0)} degrees of hue`);
  },
};

const start = {
  async 'the memory: a normal start writes nothing to it'(fw) {
    let m = await ready(fw);
    const first = m.flash.writes;
    for (let i = 2; i <= 3; i++) {
      m = await ready(fw, m);
      m.tap(at('W'), 20, 20);
      await m.go(200);
      assert.deepEqual(typed(m), [[0, U.W]]);
      if (i === 3) assert.equal(m.flash.writes + m.flash.erases, 0, `start ${i}: ${m.flash.writes} writes, ${m.flash.erases} erases`);
    }
    return `first start: ${first} writes`;
  },

  async 'the bootloader: two presses of RESET'(fw) {
    const m = new Mono(fw.uf2);
    await m.go(250);
    m.keepMemory = true; // RESET does not clear the memory
    const again = new Mono(fw.uf2, m);
    await again.go(700);
    assert.ok(again.bootloader, 'the second press opens the bootloader');
    const late = new Mono(fw.uf2);
    await late.go(900);
    late.keepMemory = true;
    const normal = new Mono(fw.uf2, late);
    await normal.go(700);
    assert.ok(!normal.bootloader, 'a press after that is a normal start');
  },

  async 'the bootloader: from the Fn layer'(fw) {
    const m = await ready(fw);
    m.down(L_NAV); m.run(230); m.down(R_NAV); m.run(230); m.up(L_NAV); m.run(40); m.down(L_NAV);
    await m.go(400);
    if (m.restarted) { // ZMK restarts first
      m.keepMemory = true;
      const again = new Mono(fw.uf2, m);
      await again.go(700);
      assert.ok(again.bootloader);
    } else assert.ok(m.bootloader);
  },
};

// ---- Vial ----

class Vial {
  constructor(m) {
    this.m = m;
    const f = m.computer.interfaces.find((i) => i.usagePage === 0xff60);
    this.out = f.out;
    this.answers = [];
    m.computer.on[f.in] = (d) => this.answers.push(d);
  }
  async ask(...bytes) {
    this.m.computer.send(this.out, Uint8Array.from({ length: 32 }, (_, i) => bytes[i] ?? 0));
    assert.ok(await this.m.go(300, () => this.answers.length), `no answer to ${bytes}`);
    return this.answers.shift();
  }
  async key(layer, i) { const k = BOARD.keys[i], a = await this.ask(4, layer, k.row, k.col); return (a[4] << 8) | a[5]; }
  async setKey(layer, i, code) { const k = BOARD.keys[i]; await this.ask(5, layer, k.row, k.col, code >> 8, code & 255); }
}

const vial = {
  async 'Vial: finds the keyboard and reads its layout'(fw) {
    const m = await ready(fw);
    assert.match(m.computer.strings[2], /^vial:f64c2b3c/, 'the serial number that Vial looks for');
    const v = new Vial(m);
    const id = await v.ask(0xfe, 0);
    const uid = readFileSync(new URL('qmk/keyboards/dokodemo/mono/keymaps/vial/config.h', ROOT), 'utf8').match(/UID \{(.*)\}/)[1].split(',').map(Number);
    assert.deepEqual([...id.slice(4, 12)], uid);
    const size = new DataView((await v.ask(0xfe, 1)).buffer).getUint32(0, true);
    const packed = [];
    for (let p = 0; p * 32 < size; p++) packed.push(...(await v.ask(0xfe, 2, p & 255, p >> 8)));
    const json = execFileSync('python3', ['-c', 'import lzma,sys;sys.stdout.buffer.write(lzma.decompress(sys.stdin.buffer.read()))'], { input: Uint8Array.from(packed.slice(0, size)) });
    const want = JSON.parse(readFileSync(new URL('qmk/keyboards/dokodemo/mono/keymaps/vial/vial.json', ROOT)));
    const got = JSON.parse(json);
    assert.deepEqual(got.layouts, want.layouts);
    assert.equal(got.lighting, 'vialrgb');
    const places = got.layouts.keymap.flat().filter((k) => typeof k === 'string').sort();
    assert.deepEqual(places, BOARD.keys.map((k) => `${k.row},${k.col}`).sort(), 'all 38 keys');
    assert.equal((await v.ask(0x11))[1], 8, 'layers');
    assert.equal(await v.key(0, 0), U.Q);
    const combo = await v.ask(0xfe, 0x0d, 3, 1);
    assert.deepEqual([...combo.slice(0, 11)], [0, U.X, 0, U.C, 0, 0, 0, 0, 0, U.ESC, 0], 'the combo for Escape is in the app');
    for (const [id, value] of [[2, 50], [7, 200], [22, 1], [26, 1], [27, 125]]) assert.equal((await v.ask(0xfe, 0x0a, id, 0))[1], value, `setting ${id}`);
    return `definition of ${size} bytes`;
  },

  async 'Vial: a changed key works at once, and after a power cut'(fw) {
    const m = await ready(fw);
    const v = new Vial(m);
    await v.setKey(0, at('Q'), U[1]);
    await m.go(50);
    m.tap(at('Q'), 30, 30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U[1]]]);
    const b = await ready(fw, m);
    b.tap(at('Q'), 30, 30); b.tap(at('W'), 30, 30);
    await b.go(5);
    assert.deepEqual(typed(b), [[0, U[1]], [0, U.W]]);
    const w = new Vial(b);
    assert.equal((await w.ask(0xfe, 0x0a, 27, 0))[1], 125, 'the settings stay too');
  },

  async 'Vial: unlocks when Q and ; are held for five seconds'(fw) {
    const m = await ready(fw);
    const v = new Vial(m);
    const status = await v.ask(0xfe, 5);
    assert.deepEqual([...status.slice(0, 6)], [0, 0, 0, 0, 0, 9], 'locked, and the two keys to hold');
    await v.ask(0xfe, 6);
    m.down(at('Q'), at(';'));
    let open = 0;
    for (let i = 0; i < 60 && !open; i++) { await m.go(102); [open] = await v.ask(0xfe, 7); }
    assert.equal(open, 1, 'unlocked');
  },

  async 'Vial: sets the colour of the lights'(fw) {
    const m = await ready(fw);
    await new Vial(m).ask(7, 0x41, 2, 0, 128, 0, 255, 255); // solid red
    await m.go(200);
    const { leds } = m.lights.frames.at(-1);
    assert.ok(leds.every(([r, g, b]) => r > 20 && !g && !b), `red: ${leds[7]}`);
    return `red at ${leds[7][0]} of 255`;
  },

  async 'Vial: the two patterns that light up the key you press'(fw) {
    const m = await ready(fw);
    const v = new Vial(m);
    const [key, own] = [at('T'), BOARD.keys[at('T')].light];
    const now = () => m.lights.frames.at(-1).leds;
    for (const speed of [48, 128, 255]) {
      const faded = 65535 / speed + 150;
      await v.ask(7, 0x41, 31, 0, speed, 128, 255, 110); // solid reactive simple
      await m.go(150);
      assert.ok(now().every((c) => !Math.max(...c)), `speed ${speed}: dark until a key is pressed`);
      m.tap(key, 20, 40);
      await m.go(1);
      assert.deepEqual(now().flatMap((c, i) => (Math.max(...c) ? [i] : [])), [own], `speed ${speed}: only the light of the key`);
      await m.go(faded);
      assert.ok(now().every((c) => !Math.max(...c)), `speed ${speed}: dark again`);
      await v.ask(7, 0x41, 32, 0, speed, 128, 255, 110); // solid reactive
      await m.go(150);
      m.tap(key, 20, 40);
      await m.go(1);
      const far = (c) => now()[own].reduce((sum, n, i) => sum + Math.abs(n - c[i]), 0);
      assert.ok(now().every((c, i) => i === own || far(c) > 15), `speed ${speed}: the key has another colour than the rest: ${now()[own]}`);
      await m.go(faded);
    }
  },

  async 'the bootloader: Q held while plugging in'(fw) {
    const m = new Mono(fw.uf2);
    m.down(0);
    await m.go(2500, () => m.bootloader);
    assert.ok(m.bootloader);
  },
};

// ---- ZMK Studio ----

class Studio {
  constructor(m) {
    this.m = m;
    const root = new protobuf.Root();
    const dir = new URL('.deps/zmk-ws/modules/msgs/zmk-studio-messages/proto/zmk/', ROOT).pathname;
    root.resolvePath = (_, file) => (file.startsWith('/') ? file : dir + file);
    root.loadSync(`${dir}studio.proto`);
    [this.Request, this.Response] = ['Request', 'Response'].map((t) => root.lookupType(`zmk.studio.${t}`));
    const data = m.computer.interfaces.find((f) => f.class === 10);
    this.out = data.out;
    this.id = 0;
    this.frame = null;
    this.answers = [];
    this.notes = [];
    m.computer.on[data.in] = (d) => d.forEach((b) => this.byte(b));
  }
  async open() {
    const { computer } = this.m, n = computer.interfaces.find((f) => f.class === 2).n;
    let done = false;
    computer.request(0x21, 0x20, 0, n, 7, Uint8Array.of(0, 0xc2, 1, 0, 0, 0, 8)).then(() => computer.request(0x21, 0x22, 3, n, 0)).then(() => { done = true; });
    assert.ok(await this.m.go(200, () => done), 'the port opens');
  }
  byte(b) {
    if (this.escaped) { this.frame.push(b); this.escaped = false; }
    else if (b === 0xab) this.frame = [];
    else if (b === 0xac) this.escaped = true;
    else if (b === 0xad) {
      const r = this.Response.toObject(this.Response.decode(Uint8Array.from(this.frame)), { defaults: true, oneofs: true });
      (r.type === 'notification' ? this.notes : this.answers).push(r);
    } else this.frame?.push(b);
  }
  async ask(subsystem, body) {
    const bytes = this.Request.encode(this.Request.fromObject({ requestId: ++this.id, [subsystem]: body })).finish();
    const framed = [0xab, ...[...bytes].flatMap((b) => (b >= 0xab && b <= 0xad ? [0xac, b] : [b])), 0xad];
    for (let i = 0; i < framed.length; i += 32) this.m.computer.send(this.out, framed.slice(i, i + 32));
    assert.ok(await this.m.go(1000, () => this.answers.length), `no answer to ${JSON.stringify(body)}`);
    const r = this.answers.shift().requestResponse;
    assert.equal(r.requestId, this.id);
    return r.meta ?? r[subsystem];
  }
  /** The key for it: both thumbs give Fn, then the outer right thumb. */
  async unlock() {
    const { m } = this;
    m.down(L_NAV); m.run(230); m.down(R_NAV); m.run(230); m.tap(R_SYM, 40, 40); m.up(R_NAV, L_NAV); m.run(60);
    await m.go(5);
  }
}

const studio = {
  async 'ZMK Studio: finds the keyboard, unlocks, and reads everything'(fw) {
    const m = await ready(fw);
    const s = new Studio(m);
    await s.open();
    assert.equal((await s.ask('core', { getDeviceInfo: true })).getDeviceInfo.name, 'DokoDemoErgoMono');
    assert.equal((await s.ask('core', { getLockState: true })).getLockState, 0, 'locked');
    assert.equal((await s.ask('keymap', { getKeymap: true })).simpleError, 1, 'nothing can be read while it is locked');
    await s.unlock();
    assert.equal((await s.ask('core', { getLockState: true })).getLockState, 1, 'unlocked');
    const [layout] = (await s.ask('keymap', { getPhysicalLayouts: true })).getPhysicalLayouts.layouts;
    assert.equal(layout.keys.length, 38);
    assert.deepEqual(layout.keys.map((k) => k.r), BOARD.keys.map((k) => k.angle * 100));
    const map = (await s.ask('keymap', { getKeymap: true })).getKeymap;
    assert.deepEqual(map.layers.map((l) => l.name), ['Base', 'Symbols', 'NavNum', 'Fn', 'Gaming']);
    assert.ok(map.layers.every((l) => l.bindings.length === 38));
    assert.equal(map.availableLayers, 3, 'free layers');
    const names = [];
    for (const id of (await s.ask('behaviors', { listAllBehaviors: true })).listAllBehaviors.behaviors) {
      names.push((await s.ask('behaviors', { getBehaviorDetails: { behaviorId: id } })).getBehaviorDetails.displayName);
    }
    for (const n of ['Key Press', 'Home-row mod left', 'Home-row mod right', 'Fn or tap', 'Underglow', 'Layer-Tap']) assert.ok(names.includes(n), `${n} is not in ${names}`);
    return `${names.length} behaviors`;
  },

  async 'ZMK Studio: a changed key works at once, and after a power cut'(fw) {
    const m = await ready(fw);
    const s = new Studio(m);
    await s.open();
    await s.unlock();
    const map = (await s.ask('keymap', { getKeymap: true })).getKeymap;
    const binding = { ...map.layers[0].bindings[at('Q')], param1: 0x70000 | U[1] };
    assert.equal((await s.ask('keymap', { setLayerBinding: { layerId: map.layers[0].id, keyPosition: at('Q'), binding } })).setLayerBinding, 0);
    typed(m);
    m.tap(at('Q'), 30, 30);
    await m.go(5);
    assert.deepEqual(typed(m), [[0, U[1]]]);
    assert.equal((await s.ask('keymap', { saveChanges: true })).saveChanges.ok, true);
    await m.go(100);
    const b = await ready(fw, m);
    b.tap(at('Q'), 30, 30); b.tap(at('W'), 30, 30);
    await b.go(5);
    assert.deepEqual(typed(b), [[0, U[1]], [0, U.W]]);
  },
};

const usb = {
  async 'the other firmware, and back'(fw) {
    const other = fw.name === 'zmk' ? firmwares.vial : firmwares.zmk;
    let m = await ready(fw);
    for (const f of [other, fw, other]) {
      m = await ready(f, m);
      await m.go(600); // its first start writes settings
      m.tap(at('W'), 20, 20);
      await m.go(5);
      assert.deepEqual(typed(m), [[0, U.W]], `${f.name} does not type`);
      assert.ok(m.lights.power, `${f.name}: no lights`);
    }
    // The last start of the other one found what its first start had left.
    assert.equal(m.flash.erases, 0, 'the settings of the other firmware were lost');
  },

  async 'USB: the name, and the power that it asks for'(fw) {
    const m = await ready(fw);
    assert.equal(m.computer.strings[0], 'DokoDemo');
    assert.match(m.computer.strings[1], /DokoDemoErgo ?Mono/);
    assert.equal(m.computer.maxPower, 500);
  },
};

const file = (n) => new URL(`build/${n}`, ROOT).pathname;
const wake = (m) => m.go(10);
export const firmwares = {
  vial: {
    name: 'vial', uf2: file('dokodemo_mono-qmk-vial.uf2'), scenarios: { ...keys, ...lights, ...start, ...vial, ...usb },
    async brightest(m) { await new Vial(m).ask(7, 0x41, 2, 0, 128, 0, 0, 255); }, // solid white
  },
  qmk: {
    name: 'qmk', uf2: file('dokodemo_mono-qmk-default.uf2'), scenarios: { ...keys, ...lights, ...start, ...usb },
    async brightest(m) { // Fn, and the key for more light
      m.down(L_NAV); m.run(230); m.down(R_NAV); m.run(230);
      for (let i = 0; i < 12; i++) m.tap(5, 20, 20);
      m.up(L_NAV, R_NAV); await wake(m);
    },
  },
  zmk: {
    name: 'zmk', uf2: file('dokodemo_mono-zmk-studio.uf2'), scenarios: { ...keys, ...lights, ...start, ...studio, ...usb },
    async brightest(m) {
      m.down(L_NAV); m.run(230); m.down(R_NAV); m.run(230);
      for (let i = 0; i < 8; i++) m.tap(5, 20, 20);
      m.up(L_NAV, R_NAV); await wake(m);
    },
  },
};
