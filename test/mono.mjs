// SPDX-License-Identifier: MIT
//
// The keyboard, emulated: an RP2040 that runs the real UF2 file, the diode matrix, the 59 lights behind their
// power switch, the flash chip, and a computer on the other end of the USB cable. Time is the time of the chip.

import { readFileSync } from 'node:fs';
import { Simulator, GPIOPinState } from 'rp2040js';

const ROOT = new URL('..', import.meta.url);
export const BOARD = JSON.parse(readFileSync(new URL('board.json', ROOT)));
const MATRIX_PINS = [...BOARD.rows, ...BOARD.cols];

// A released column rises through the pull-up of the controller. 25 us is the worst case of the real board: the
// firmware has to wait longer than that before it reads the next row, or a key shows up twice.
const RISE_NS = 25_000;
const XIP = 0x10000000;

export function bootrom() {
  const words = readFileSync(new URL('.deps/bootrom.ts', ROOT), 'utf8').match(/0x[0-9a-f]{8}/g);
  return new Uint32Array(words.map(Number));
}

/** W25Q16JV, as far as the firmwares use it: the emulator itself cannot erase or write. */
class FlashChip {
  constructor(chip) {
    this.flash = chip.flash;
    this.selected = this.byHand = false;
    this.tx = [];
    this.rx = [];
    this.writable = false;
    this.reply = 0;
    this.writes = this.erases = 0;
    const ssi = chip.peripherals[0x18000];
    const read = ssi.readUint32.bind(ssi), write = ssi.writeUint32.bind(ssi);
    ssi.readUint32 = (o) => {
      if (o === 0x24) return this.byHand ? this.rx.length : 0; // RXFLR
      if (o === 0x20) return 0; // TXFLR
      if (o === 0x60) return this.byHand ? (this.rx.shift() ?? 0) : this.reply; // DR0
      return read(o);
    };
    ssi.writeUint32 = (o, v) => {
      if (o !== 0x60) return write(o, v);
      if (this.byHand) this.rx.push(this.selected ? this.byte(v & 0xff) : 0xff); // the boot ROM also sends with the chip not selected
      else this.reply = v === 0x35 ? 2 : 0; // second stage: the quad mode is on, and nothing is being written
    };
    // The firmwares select the chip by hand, with the output override of the SS pin.
    const pins = new Uint32Array(64); // the boot ROM takes other bits that are set for a debugger that wants to stop it
    const qspi = chip.peripherals[0x40018];
    qspi.readUint32 = (o) => pins[o >> 2] ?? 0;
    qspi.writeUint32 = (o, v) => {
      pins[o >> 2] = v;
      if (o !== 0x0c) return;
      const byHand = ((v >> 8) & 2) !== 0;
      if (byHand !== this.byHand) this.rx = [];
      this.byHand = byHand;
      const selected = ((v >> 8) & 3) === 2;
      if (selected && !this.selected) { this.tx = []; this.rx = []; }
      if (!selected && this.selected) this.finish();
      this.selected = selected;
    };
  }

  byte(v) {
    const n = this.tx.push(v) - 1;
    if (!n) return 0;
    const at = () => ((this.tx[1] << 16) | (this.tx[2] << 8) | this.tx[3]) & 0x1fffff;
    switch (this.tx[0]) {
      case 0x05: return this.writable ? 2 : 0;
      case 0x35: return 2;
      case 0x9f: return [0, 0xef, 0x40, 0x15][n] ?? 0;
      case 0x03: return n > 3 ? this.flash[at() + n - 4] : 0;
    }
    return 0;
  }

  finish() {
    const [cmd, a, b, c, ...data] = this.tx;
    const at = ((a << 16) | (b << 8) | c) & 0x1fffff;
    const erase = { 0x20: 0x1000, 0x52: 0x8000, 0xd8: 0x10000 }[cmd];
    if (cmd === 0x06) { this.writable = true; return; }
    if (erase) {
      if (!this.writable) throw new Error('erase without write enable');
      this.flash.fill(0xff, at & ~(erase - 1), (at & ~(erase - 1)) + erase);
      this.erases++;
    } else if (cmd === 0x02) {
      if (!this.writable) throw new Error('write without write enable');
      data.forEach((v, i) => { this.flash[(at & ~0xff) | ((at + i) & 0xff)] &= v; });
    } else return;
    this.writable = false;
    this.writes++;
  }
}

/** The emulator's own one starts over too early when the firmware changes its length, as Zephyr does. */
class SystemTimer {
  constructor(chip, clock) {
    Object.assign(this, { on: false, irq: false, source: 4, load: 0xffffff, from: 0, length: 0, wrapped: false });
    const { ppb } = chip;
    ppb.systickTimer.enable = false;
    ppb.systickAlarm.enable = false;
    const ticks = () => Math.floor(((clock.nanos - this.from) * chip.clkSys) / 1e9 + 1e-3);
    const arm = () => this.alarm.schedule(Math.max(1, (this.length * 1e9) / chip.clkSys - (clock.nanos - this.from)));
    this.alarm = clock.createAlarm(() => {
      if (!this.on) return;
      this.from += (this.length * 1e9) / chip.clkSys;
      if (this.length > 1) {
        this.wrapped = true;
        if (this.irq) {
          chip.core.pendingSystick = true;
          chip.core.interruptsUpdated = true;
          if (chip.core.waiting && chip.core.checkForInterrupts()) chip.core.waiting = false; // wake up
        }
      }
      this.length = this.load + 1;
      arm();
    });
    const read = ppb.readUint32.bind(ppb), write = ppb.writeUint32.bind(ppb);
    ppb.readUint32 = (o) => {
      if (o === 0x10) { const v = (this.wrapped ? 1 << 16 : 0) | this.source | (this.irq ? 2 : 0) | (this.on ? 1 : 0); this.wrapped = false; return v; }
      if (o === 0x14) return this.load;
      if (o === 0x18) return !this.on || this.length <= 1 ? 0 : Math.max(0, this.length - ticks()) % (this.load + 1);
      return read(o);
    };
    ppb.writeUint32 = (o, v) => {
      if (o === 0x10) {
        this.irq = !!(v & 2); this.source = v & 4;
        if (!!(v & 1) !== this.on) { this.on = !!(v & 1); this.from = clock.nanos; this.length = 1; if (this.on) arm(); else this.alarm.cancel(); }
      } else if (o === 0x14) this.load = v & 0xffffff;
      else if (o === 0x18) { this.wrapped = false; this.from = clock.nanos; this.length = 1; if (this.on) arm(); }
      else write(o, v);
    };
  }
}

/** Reads the data line of the lights like the lights do. */
export class Lights {
  constructor(board) {
    this.board = board;
    this.frames = [];
    this.bits = [];
    this.power = false;
    this.powerLog = []; // [ms, on]
    this.timing = { t0h: new Set(), t1h: new Set(), low: new Set() };
    this.rose = this.fell = -1;
    const { gpio } = board.chip;
    gpio[BOARD.light_data].addListener((s) => this.edge(s === GPIOPinState.High));
    gpio[BOARD.light_power].addListener((s) => {
      const on = s === GPIOPinState.High;
      if (on === this.power) return;
      if (!on) this.latch();
      this.power = on;
      this.powerLog.push([board.ms, on]);
      this.bits = [];
    });
  }

  edge(high) {
    const t = this.board.nanos;
    if (high) {
      if (this.fell >= 0) {
        const low = t - this.fell;
        if (low > 80_000) this.latch();
        else if (this.bits.length) this.timing.low.add(Math.round(low));
      }
      this.rose = t;
    } else if (this.rose >= 0) {
      const width = t - this.rose;
      const one = width > 500;
      (one ? this.timing.t1h : this.timing.t0h).add(Math.round(width));
      this.bits.push(one ? 1 : 0);
      this.fell = t;
    }
  }

  latch() {
    if (!this.bits.length) return;
    const bytes = [];
    for (let i = 0; i + 8 <= this.bits.length; i += 8) bytes.push(this.bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
    const leds = [];
    for (let i = 0; i + 3 <= bytes.length; i += 3) leds.push([bytes[i + 1], bytes[i], bytes[i + 2]]); // GRB
    this.frames.push({ ms: this.fell / 1e6, powered: this.power, bits: this.bits.length, leds, sum: bytes.reduce((a, b) => a + b, 0) });
    this.bits = [];
  }

  /** What one frame takes, by the numbers of the data sheets: 35 mA black, 2600 mA white. */
  static milliamp(f) { return 35 + ((2600 - 35) * f.sum) / (59 * 3 * 255); }
}

/** The computer. Speaks just enough USB to set the keyboard up, read its reports and talk to its channels. */
class Computer {
  constructor(board) {
    this.board = board;
    this.usb = board.chip.usbCtrl;
    this.queue = [];
    this.current = null;
    this.outbox = {};
    this.on = {};
    this.configured = false;
    const { usb } = this;
    usb.onUSBEnabled = () => usb.resetDevice();
    usb.onResetReceived = () => { if (!this.started) { this.started = true; this.setup(); } };
    this.armed = {}; // OUT endpoints that wait for data: [{ half, size }]
    usb.DPRAMUpdated = (offset, value) => this.arm(offset, value);
    // The emulator has no suspend: add its two flags, which the firmware clears by writing them.
    const write = usb.writeUint32.bind(usb);
    usb.writeUint32 = (o, v) => {
      if (o === 0x50) usb.sieStatus &= ~(usb.rawWriteValue & ((1 << 4) | (1 << 11)));
      // The interrupt for "cable plugged in" would never end, because the emulator cannot clear its cause.
      write(o, o === 0x90 ? v & ~(1 << 11) : v);
      // Neither does it tell when the firmware refuses a request.
      if (o === 0x68 && v && this.current) { const t = this.current; this.current = null; t.done(null); this.board.after(200_000, () => { if (!this.current) this.next(); }); }
      if (process.env.USB_LOG && o === 0x68) console.log('stall', v);
    };
  }

  // ---- the endpoints: the emulator's own handling knows no second buffer on endpoint 0 ----

  arm(offset, value) {
    if (offset < 0x80 || offset > 0xff) return;
    const { chip } = this.board, ep = (offset - 0x80) >> 3, out = !!(offset & 4), view = chip.usbDPRAMView;
    const control = ep ? view.getUint32(8 * ep + (out ? 4 : 0), true) : this.usb.sieCtrl;
    const base = ep ? control & 0xffc0 : 0x100;
    const halves = [0, 1].filter((h) => (value >>> (16 * h)) & 0x400 && (h === 0 || control & (1 << 30)));
    if (!halves.length) return;
    for (const h of halves) value &= ~(0x400 << (16 * h));
    view.setUint32(offset, value, true);
    const sizes = halves.map((h) => (value >>> (16 * h)) & 0x3ff);
    if (out) {
      (this.armed[ep] ??= []).push(...halves.map((h, i) => ({ h, at: base + 64 * h, size: sizes[i], offset })));
      return this.armedOut(ep);
    }
    const packets = halves.map((h, i) => Uint8Array.from(chip.usbDPRAM.slice(base + 64 * h, base + 64 * h + sizes[i])));
    this.board.after(50_000 * packets.length, () => {
      let now = view.getUint32(offset, true);
      for (const h of halves) now &= ~(0x8000 << (16 * h));
      view.setUint32(offset, now, true);
      this.done(ep, false);
      for (const p of packets) ep ? this.on[ep]?.(p) : this.control(p);
    });
  }

  done(ep, out) { this.usb.buffStatus |= 1 << (ep * 2 + (out ? 1 : 0)); this.usb.buffStatusUpdated(); }

  armedOut(ep) {
    if (ep) return this.flush(ep);
    const t = this.current;
    if (t?.in) this.status = true; // it waits for the end of the answer
    else if (t?.out?.length) { const n = this.armed[0][0].size; this.fill(0, t.out.slice(0, n)); t.out = t.out.slice(n); }
  }

  fill(ep, data) {
    const b = this.armed[ep].shift(), view = this.board.chip.usbDPRAMView;
    this.board.after(50_000, () => {
      this.board.chip.usbDPRAM.set(data.slice(0, b.size), b.at);
      const v = view.getUint32(b.offset, true) & ~(0x3ff << (16 * b.h));
      view.setUint32(b.offset, v | ((0x8000 | Math.min(data.length, b.size)) << (16 * b.h)), true);
      this.done(ep, true);
    });
  }

  flag(bit) { this.usb.sieStatus |= bit; this.usb.sieStatusUpdated(); }
  suspend() { this.flag(1 << 4); }
  resume() { this.flag(1 << 11); }

  request(type, req, value, index, length, out) {
    if (process.env.USB_LOG) console.log(this.board.ms.toFixed(2), 'request', type, req, value.toString(16), length);
    return new Promise((done) => {
      this.queue.push({ setup: Uint8Array.of(type, req, value & 255, value >> 8, index & 255, index >> 8, length & 255, length >> 8), length, in: type >> 7, out, got: [], done });
      if (!this.current) this.next();
    });
  }

  next() {
    this.current = this.queue.shift() ?? null;
    if (this.current) this.board.after(50_000, () => { this.armed[0] = []; this.usb.sendSetupPacket(this.current.setup); });
  }

  control(data) {
    const t = this.current;
    if (!t) return;
    if (t.in) {
      t.got.push(...data);
      if (data.length === 64 && t.got.length < t.length) return;
      if (this.armed[0]?.length) this.fill(0, new Uint8Array(0));
    } else if (data.length) return;
    this.status = false;
    this.current = null;
    t.done(Uint8Array.from(t.got));
    this.board.after(200_000, () => { if (!this.current) this.next(); });
  }

  async setup() {
    const get = (kind, i, n) => this.request(0x80, 6, (kind << 8) | i, kind === 3 && i ? 0x409 : 0, n);
    await this.request(0, 5, 1, 0, 0);
    this.device = await get(1, 0, 18);
    const head = await get(2, 0, 9);
    const all = await get(2, 0, head[2] | (head[3] << 8));
    this.strings = [];
    for (const i of this.device.slice(14, 17)) {
      const s = (i && (await get(3, i, 255))) || [];
      this.strings.push(String.fromCharCode(...[...s].slice(2).filter((_, j) => j % 2 === 0)));
    }
    this.maxPower = all[8] * 2;
    this.interfaces = [];
    for (let i = 0; i < all.length; i += all[i]) {
      if (all[i + 1] === 4) this.interfaces.push({ n: all[i + 2], class: all[i + 5], sub: all[i + 6], protocol: all[i + 7] });
      if (all[i + 1] === 5) this.interfaces.at(-1)[all[i + 2] & 0x80 ? 'in' : 'out'] = all[i + 2] & 15;
      if (all[i + 1] === 0x21) this.interfaces.at(-1).reportSize = all[i + 7] | (all[i + 8] << 8);
    }
    await this.request(0, 9, 1, 0, 0);
    for (const f of this.interfaces.filter((f) => f.class === 3)) {
      await this.request(0x21, 10, 0, f.n, 0);
      f.report = await this.request(0x81, 6, 0x2200, f.n, f.reportSize);
      f.usagePage = f.report[0] === 6 ? f.report[1] | (f.report[2] << 8) : f.report[1];
      if (f.in && f.usagePage !== 0xff60) this.on[f.in] = (d) => this.board.report(f, d);
    }
    this.configured = true;
    this.configuredAt = this.board.ms;
  }

  send(ep, data) { (this.outbox[ep] ??= []).push(Uint8Array.from(data)); this.flush(ep); }

  flush(ep) {
    if (this.armed[ep]?.length && this.outbox[ep]?.length) this.fill(ep, this.outbox[ep].shift());
  }
}

export class Mono {
  /** `uf2`: path of the firmware. `from`: another Mono, whose flash and memory this one starts with. */
  constructor(uf2, from) {
    this.uf2 = uf2;
    const simulator = new Simulator(); // only its parts: run() below is our own
    this.clock = simulator.clock;
    const chip = (this.chip = simulator.rp2040);
    chip.logger = { debug() {}, info() {}, warn() {}, error() {} };
    chip.loadBootrom(bootrom());
    if (from) {
      chip.flash.set(from.chip.flash);
      if (from.keepMemory) chip.sram.set(from.chip.sram);
    }
    if (from?.uf2 !== uf2) { // a new file is copied onto the drive: that erases whole sectors, and only those of the file
      const d = readFileSync(uf2);
      for (let i = 0; i < d.length; i += 512) {
        const at = d.readUInt32LE(i + 12) - XIP, n = d.readUInt32LE(i + 16);
        if (at % 4096 === 0) chip.flash.fill(0xff, at, at + 4096);
        chip.flash.set(d.subarray(i + 32, i + 32 + n), at);
      }
    }
    for (const p of chip.pio) { p.run = () => {}; p.debt = [0, 0, 0, 0]; }
    for (const pin of chip.gpio) pin.padValue = 0x56; // as in the data sheet: 4 mA, slow, pull-down
    this.flash = new FlashChip(chip);
    this.timer = new SystemTimer(chip, this.clock);
    this.lights = new Lights(this);
    this.computer = new Computer(this);
    this.reports = [];
    this.keys = [];
    this.consumer = [];
    this.pressed = new Set();
    this.bootloader = false;
    this.restarted = false;
    this.romUsbBoot = this.romFunction('UB');
    chip.peripherals[0x40058].onWatchdogTrigger = () => { this.restarted = true; };
    const ppb = chip.ppb, write = ppb.writeUint32.bind(ppb);
    ppb.writeUint32 = (o, v) => { if (o === 0xd0c && v & 4) this.restarted = true; else write(o, v); };

    this.low = BOARD.cols.map(() => false);
    this.rises = BOARD.cols.map((_, c) => this.clock.createAlarm(() => this.setColumn(c, true)));
    for (const p of BOARD.rows) chip.gpio[p].addListener(() => this.matrix());
    for (const p of BOARD.cols) chip.gpio[p].setInputValue(true);
    chip.core.PC = XIP;
  }

  get nanos() { return this.clock.nanos + (this.within ?? 0); }
  get ms() { return this.nanos / 1e6; }

  after(ns, f) { this.clock.createAlarm(f).schedule(ns); }

  romFunction(name) {
    const b = new DataView(this.chip.bootrom.buffer);
    for (let p = b.getUint16(0x14, true); b.getUint16(p, true); p += 4) {
      if (b.getUint8(p) === name.charCodeAt(0) && b.getUint8(p + 1) === name.charCodeAt(1)) return b.getUint16(p + 2, true) & ~1;
    }
    throw new Error(`no function ${name} in the boot ROM`);
  }

  setColumn(c, high) { this.low[c] = !high; this.chip.gpio[BOARD.cols[c]].setInputValue(high); }

  /** Current flows from a column through a pressed key and its diode into a row that is driven low. */
  matrix() {
    const { gpio } = this.chip;
    BOARD.cols.forEach((_, c) => {
      const pulled = BOARD.rows.some((p, r) => this.pressed.has(r * 10 + c) && gpio[p].value === GPIOPinState.Low);
      if (pulled) { this.rises[c].cancel(); if (!this.low[c]) this.setColumn(c, false); this.pulledNow ??= []; this.pulledNow[c] = true; }
      else if (this.pulledNow?.[c]) { this.pulledNow[c] = false; this.rises[c].schedule(RISE_NS); }
    });
  }

  report(f, d) {
    const r = { ms: this.ms, d: [...d] };
    this.reports.push(r);
    // Boot keyboard of QMK: no report number. All others have one.
    const zmk = this.computer.interfaces.filter((i) => i.class === 3).length === 1;
    if (!zmk && f.protocol === 1) this.keys.push({ ms: r.ms, mods: d[0], keys: [...d.slice(2)].filter(Boolean) });
    else if (zmk && d[0] === 1) this.keys.push({ ms: r.ms, mods: d[1], keys: [...d.slice(3)].filter(Boolean) });
    else if (d[0] === (zmk ? 2 : 4)) this.consumer.push(d[1] | (d[2] << 8));
  }

  /** Lets the chip run for some milliseconds, or until a condition holds. */
  run(ms, until) {
    const { chip, clock } = this;
    const end = clock.nanos + ms * 1e6;
    while (clock.nanos < end) {
      if (until?.()) return true;
      const slice = Math.min(end, clock.nanos + 50_000);
      while (clock.nanos < slice) {
        const ns = 1e9 / chip.clkSys;
        let cycles;
        if (chip.core.waiting) cycles = Math.max(1, Math.min(125, Math.ceil(Math.min(clock.nanosToNextAlarm || 1e6, slice - clock.nanos) / ns)));
        else {
          cycles = chip.core.executeInstruction();
          if (chip.core.PC === this.romUsbBoot) { this.bootloader = true; return true; }
          if (this.restarted) return true;
        }
        this.pio(cycles, ns);
        clock.tick(cycles * ns);
      }
    }
    return until ? !!until() : true;
  }

  pio(cycles, ns) {
    for (const p of this.chip.pio) {
      if (p.stopped) continue;
      for (let i = 0; i < 4; i++) {
        const m = p.machines[i];
        if (!m.enabled) continue;
        const div = (m.clockDivInt || 65536) + m.clockDivFrac / 256;
        // An instruction takes one tick, and the delay in its upper bits.
        let t = p.debt[i];
        while (t < cycles) {
          this.within = t * ns;
          const before = m.cycles;
          m.step();
          p.checkChangedPins();
          t += div * Math.max(1, m.cycles - before);
        }
        p.debt[i] = t - cycles;
        this.within = 0;
      }
    }
  }

  // ---- a person at the keyboard ----

  place(i) { const k = BOARD.keys[i]; return k.row * 10 + k.col; }
  down(...positions) { for (const i of positions) this.pressed.add(this.place(i)); this.matrix(); }
  up(...positions) { for (const i of positions) this.pressed.delete(this.place(i)); this.matrix(); }
  tap(i, ms = 15, rest = 15) { this.down(i); this.run(ms); this.up(i); this.run(rest); }

  async settle(n = 20) { for (let i = 0; i < n; i++) await null; }

  /** Runs in small steps, so that the computer's answers can go out in between. */
  async go(ms, until) {
    const end = this.ms + ms;
    while (this.ms < end) {
      await this.settle();
      if (until?.() || this.bootloader || this.restarted) return true;
      this.run(Math.min(0.25, end - this.ms));
    }
    await this.settle();
    return until ? !!until() : true;
  }

  async start(ms = 3000) {
    if (!(await this.go(ms, () => this.computer.configured))) throw new Error(`USB was not set up after ${ms} ms`);
  }
}
