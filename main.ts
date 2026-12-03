// main.ts — Fastest Top-10 Most Frequent Lines (make.fun, node22).
// Reads the only /input/<id>.in, writes /output/<id>.out.
// Lines split on LF only; empty lines are ignored; a CR is part of a line.
// Output: up to 10 lines "count line", count desc, ties by byte order.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const names = readdirSync(inputDir);
let inName = '';
for (const f of names) if (f.endsWith('.in')) { inName = f; break; }
const id = inName.slice(0, -3);
const buf = readFileSync(join(inputDir, inName));

// Open-addressing hash table over raw byte slices of buf.
// Each slot holds [hash, offset, length, count]; count 0 marks an empty slot.
let cap = 1 << 14;
let mask = cap - 1;
let limit = Math.floor(cap * 0.7);
let tab = new Int32Array(cap * 4);
let used = 0;

function grow(): void {
  const ncap = cap * 4;
  const ntab = new Int32Array(ncap * 4);
  const nmask = ncap - 1;
  for (let i = 0; i < cap; i++) {
    const b = i * 4;
    if (tab[b + 3] === 0) continue;
    let idx = tab[b] & nmask;
    for (;;) {
      const nb = idx * 4;
      if (ntab[nb + 3] === 0) {
        ntab[nb] = tab[b];
        ntab[nb + 1] = tab[b + 1];
        ntab[nb + 2] = tab[b + 2];
        ntab[nb + 3] = tab[b + 3];
        break;
      }
      idx = (idx + 1) & nmask;
    }
  }
  cap = ncap;
  mask = nmask;
  limit = Math.floor(cap * 0.7);
  tab = ntab;
}

// Count one line (offset/length into buf). FNV-1a 32-bit hash; on a hash
// collision the bytes are compared in full, so the hash only needs spread.
function add(off: number, len: number): void {
  let h = 0x811c9dc5;
  for (let i = off; i < off + len; i++) {
    h ^= buf[i];
    h = Math.imul(h, 0x01000193);
  }
  if (used >= limit) grow();
  let idx = h & mask;
  for (;;) {
    const b = idx * 4;
    const c = tab[b + 3];
    if (c === 0) {
      tab[b] = h;
      tab[b + 1] = off;
      tab[b + 2] = len;
      tab[b + 3] = 1;
      used++;
      return;
    }
    if (tab[b] === h && tab[b + 2] === len && buf.subarray(tab[b + 1], tab[b + 1] + len).equals(buf.subarray(off, off + len))) {
      tab[b + 3] = c + 1;
      return;
    }
    idx = (idx + 1) & mask;
  }
}

// Scan lines: LF only, skip empty lines, a last line without LF still counts.
let pos = 0;
const n = buf.length;
for (;;) {
  const nl = buf.indexOf(0x0a, pos);
  if (nl === -1) break;
  const len = nl - pos;
  if (len > 0) add(pos, len);
  pos = nl + 1;
}
if (pos < n) add(pos, n - pos);

// Top 10, kept sorted: count desc, then line bytes asc (Buffer.compare).
// An entry is [count, offset, length]. Lines below the current worst count
// are skipped in O(1); byte comparison only runs near the top-10 boundary.
type Entry = [number, number, number];
const top: Entry[] = [];
function before(a: Entry, b: Entry): boolean {
  if (a[0] !== b[0]) return a[0] > b[0];
  return Buffer.compare(buf.subarray(a[1], a[1] + a[2]), buf.subarray(b[1], b[1] + b[2])) < 0;
}
for (let i = 0; i < cap; i++) {
  const b = i * 4;
  const c = tab[b + 3];
  if (c === 0) continue;
  const e: Entry = [c, tab[b + 1], tab[b + 2]];
  if (top.length === 10) {
    if (!before(e, top[9])) continue;
    top.pop();
  }
  let j = top.length;
  while (j > 0 && before(e, top[j - 1])) j--;
  top.splice(j, 0, e);
}

// Output: "count line" per line, LF after each. The line bytes are copied
// verbatim from the input buffer (a CR stays part of its line).
const LF = Buffer.from('\n');
const parts: Buffer[] = [];
for (const [c, o, l] of top) {
  parts.push(Buffer.from(String(c) + ' '));
  parts.push(buf.subarray(o, o + l));
  parts.push(LF);
}
writeFileSync(join(outputDir, id + '.out'), Buffer.concat(parts));
