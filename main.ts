// Fastest Top-10 Most Frequent Lines — Node 22 program.
// Reads /input/<id>.in, writes /output/<id>.out: up to 10 lines
// "count line" (count first, one space, line verbatim), count highest
// first, ties by the line in UTF-8 byte order (shorter prefix first).
// Lines are raw byte slices of one Buffer: no string is ever allocated
// per line, so counting costs one hash + one table probe per line.
// Empty lines (zero bytes) are ignored; a CR byte is part of its line.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The grader mounts exactly one <id>.in in /input.
let inName = '';
for (const f of readdirSync(inputDir)) {
  if (f.endsWith('.in')) { inName = f; break; }
}
const id = inName.slice(0, -3);
const buf = inName ? readFileSync(join(inputDir, inName)) : readFileSync(0);

// Open-addressing hash table, packed: 4 x Int32 per slot = hash, offset,
// len, count. count 0 marks an empty slot. Starts small (16K slots) and
// grows x4, so the ~98K-distinct case rehashes only three times.
let cap = 1 << 14;
let mask = cap - 1;
let tab = new Int32Array(cap * 4);
let distinct = 0;

function hashLine(start, end) {
  const len = end - start;
  let h = 0x811c9dc5;
  h ^= len;
  h = Math.imul(h, 0x01000193);
  for (let i = start; i < end; i++) {
    h ^= buf[i];
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
}

// Byte-order compare of two lines: negative when the first line is
// smaller. buf.compare(target, tStart, tEnd, sStart, sEnd) compares the
// source slice (sStart..sEnd) against the target slice, so the first
// line goes in the source position.
function cmpLine(aOff, aLen, bOff, bLen) {
  return buf.compare(buf, bOff, bOff + bLen, aOff, aOff + aLen);
}

function grow() {
  const old = tab;
  const oldCap = cap;
  cap *= 4;
  mask = cap - 1;
  tab = new Int32Array(cap * 4);
  for (let s = 0; s < oldCap; s++) {
    const c = old[s * 4 + 3];
    if (c === 0) continue;
    let i = (old[s * 4] & mask) >>> 0;
    while (tab[i * 4 + 3] !== 0) i = (i + 1) & mask;
    tab[i * 4] = old[s * 4];
    tab[i * 4 + 1] = old[s * 4 + 1];
    tab[i * 4 + 2] = old[s * 4 + 2];
    tab[i * 4 + 3] = c;
  }
}

function countLine(start, end) {
  const len = end - start;
  const h = hashLine(start, end);
  let i = (h & mask) >>> 0;
  while (true) {
    const b = i * 4;
    const c = tab[b + 3];
    if (c === 0) {
      tab[b] = h;
      tab[b + 1] = start;
      tab[b + 2] = len;
      tab[b + 3] = 1;
      distinct++;
      if (distinct * 10 > cap * 7) grow();
      return;
    }
    if (tab[b] === h && tab[b + 2] === len &&
        buf.compare(buf, tab[b + 1], tab[b + 1] + len, start, end) === 0) {
      tab[b + 3] = c + 1;
      return;
    }
    i = (i + 1) & mask;
  }
}

// Scan lines: LF ends a line; a CR is part of the line, never stripped.
// No line follows a final LF; a tail without one is one more line.
// Empty lines (zero bytes) are ignored. buf.indexOf is native memchr,
// so the scan itself costs almost nothing.
let pos = 0;
const n = buf.length;
while (pos < n) {
  const start = pos;
  const nl = buf.indexOf(10, pos);
  let end;
  if (nl === -1) {
    end = n;
    pos = n;
  } else {
    end = nl;
    pos = nl + 1;
  }
  if (end > start) countLine(start, end);
}

// Top 10 without a full sort: one post-pass over the distinct entries.
// `top` holds [offset, len, count] triples. A candidate replaces the
// current worst entry when it has a higher count, or the same count and
// a smaller line in byte order. The worst entry is the one with the
// smallest count, and among equal counts the largest line.
const top = [];
function worse(a, b) {
  if (a[2] !== b[2]) return a[2] < b[2];
  return cmpLine(a[0], a[1], b[0], b[1]) > 0;
}
for (let s = 0; s < cap; s++) {
  const c = tab[s * 4 + 3];
  if (c === 0) continue;
  const e = [tab[s * 4 + 1], tab[s * 4 + 2], c];
  if (top.length < 10) {
    top.push(e);
  } else {
    let w = 0;
    for (let i = 1; i < 10; i++) if (worse(top[i], top[w])) w = i;
    if (worse(top[w], e)) top[w] = e;
  }
}

// Final order: count highest first, ties by line in byte order.
top.sort((a, b) => b[2] - a[2] || cmpLine(a[0], a[1], b[0], b[1]));

const parts = [];
for (const [off, len, c] of top) {
  parts.push(Buffer.from(c + ' ', 'utf8'));
  parts.push(buf.subarray(off, off + len));
  parts.push(Buffer.from('\n', 'utf8'));
}
writeFileSync(join(outputDir, id + '.out'), Buffer.concat(parts));
