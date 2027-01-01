// SPDX-License-Identifier: MIT
//
//   node test/run.mjs                      all scenarios of all firmwares, side by side
//   node test/run.mjs zmk lights           only those of ZMK with "lights" in their name

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { existsSync } from 'node:fs';
import { firmwares } from './scenarios.mjs';

if (process.argv[2] === '--one') {
  const [, , , fw, name] = process.argv;
  try {
    const note = await firmwares[fw].scenarios[name](firmwares[fw]);
    console.log(note ?? '');
    process.exit(0);
  } catch (e) {
    console.log(e.message.split('\n').slice(0, 12).join('\n') + (process.env.TRACE ? `\n${e.stack}` : ''));
    process.exit(1);
  }
}

const [only, text] = process.argv.slice(2);
const jobs = Object.values(firmwares)
  .filter((f) => !only || f.name === only)
  .flatMap((f) => Object.keys(f.scenarios).filter((s) => !text || s.includes(text)).map((s) => ({ f, s })));
for (const f of new Set(jobs.map((j) => j.f))) if (!existsSync(f.uf2)) { console.error(`${f.uf2} is missing: run make first`); process.exit(2); }

let failed = 0, next = 0;
const began = Date.now();
const LIMIT = 120_000;
async function worker() {
  while (next < jobs.length) {
    const { f, s } = jobs[next++];
    const t = Date.now();
    await new Promise((done) => {
      let out = '';
      const p = spawn(process.execPath, [new URL(import.meta.url).pathname, '--one', f.name, s], { timeout: LIMIT });
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { out += d; });
      p.on('close', (code) => {
        if (code) failed++;
        const note = out.replace(/Write to invalid SIO address.*\n/g, '').trim() || (code === null ? 'too slow' : '');
        console.log(`${code ? 'FAIL' : 'ok  '} ${f.name.padEnd(4)} ${s}${note ? (code ? `\n       ${note.replaceAll('\n', '\n       ')}` : ` (${note})`) : ''}  ${((Date.now() - t) / 1000).toFixed(0)} s`);
        done();
      });
    });
  }
}
await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(1, Math.floor(availableParallelism() * 0.7))) }, worker));
console.log(`${jobs.length - failed} of ${jobs.length} passed in ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
