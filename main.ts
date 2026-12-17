// Fastest bulk IBAN checksum validator (plain JS in main.ts, Node 22).
//
// One pass over the raw input bytes: spaces are skipped and a-z upper-cased
// as they come, no regex, no BigInt, no per-line string allocation. Output
// bytes are written straight into a growable Buffer.
//
// Mod-97 without rearranging: the checked number is (chars 4..end) followed
// by (chars 0..3). The first four chars always expand to exactly 6 digits
// (two letters -> 2 digits each, two check digits), so if S is the suffix
// value mod 97 and P the prefix value, the whole is S * 10^6 + P, and
// 10^6 mod 97 = 27. Both parts are accumulated during the single scan and
// reduced mod 97 only when they grow past 10^7, which keeps every
// intermediate far below 2^53 (a letter step multiplies by 100).
//
// Graded runs read the only file in /input and write /output/<id>.out.
// With no /input file (the brief's local sample), stdin -> stdout is used.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

let input;
let outPath = null;
try {
  const names = readdirSync('/input');
  for (let i = 0; i < names.length; i++) {
    if (names[i].endsWith('.in')) {
      input = readFileSync('/input/' + names[i]);
      outPath = '/output/' + names[i].slice(0, -3) + '.out';
      break;
    }
  }
} catch {}
if (input === undefined) input = readFileSync(0);

// Revision after testing: byte classification via precomputed tables (the
// branch chain was the hot spot), and CC is only taken when BOTH leading
// chars are letters -- a digit first then a letter ("1A...") must answer
// XX INVALID, which the first version got wrong as "XA INVALID".
const VAL = new Int16Array(256).fill(-1);
const LETTER = new Uint8Array(256);
for (let b = 48; b <= 57; b++) VAL[b] = b - 48;
for (let b = 65; b <= 90; b++) { VAL[b] = b - 55; LETTER[b] = 1; }
for (let b = 97; b <= 122; b++) { VAL[b] = b - 87; LETTER[b] = 1; }

const n = input.length;
let cap = n * 2 + 1024;
let out = Buffer.allocUnsafe(cap);
let o = 0;

let pos = 0; // non-space chars seen on this line
let cc0 = 88; // 'X'
let cc1 = 88;
let bad = false;
let prefix = 0; // value of first 4 chars expanded (<= 6 digits)
let suffix = 0; // running mod-97 accumulator for chars from pos 4 on

for (let i = 0; i <= n; i++) {
  const b = i < n ? input[i] : 10; // sentinel LF flushes a final line
  if (b === 10) {
    if (i === n && pos === 0 && (n === 0 || input[n - 1] === 10)) break;
    // Emit one answer line: "CC VALID\n" or "CC INVALID\n".
    if (o + 11 > cap) {
      const bigger = Buffer.allocUnsafe(cap * 2);
      out.copy(bigger, 0, 0, o);
      out = bigger;
      cap *= 2;
    }
    if (pos < 2) { cc0 = 88; cc1 = 88; } // one letter alone is still XX
    const valid =
      !bad && pos >= 15 && pos <= 34 && ((suffix % 97) * 27 + prefix) % 97 === 1;
    out[o++] = cc0;
    out[o++] = cc1;
    out[o++] = 32;
    if (valid) {
      out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
    } else {
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68;
    }
    out[o++] = 10;
    pos = 0; cc0 = 88; cc1 = 88; bad = false; prefix = 0; suffix = 0;
    continue;
  }
  if (b === 32) continue; // spaces are stripped
  const v = VAL[b]; // digit value, letter value 10..35, or -1
  const isLetter = LETTER[b] === 1;

  if (pos === 0) {
    if (isLetter) cc0 = v + 55; else bad = true;
  } else if (pos === 1) {
    if (isLetter && !bad) cc1 = v + 55;
    else { bad = true; cc0 = 88; cc1 = 88; }
  }
  if (pos < 2) {
    if (!isLetter) bad = true;
    else prefix = prefix * 100 + v;
  } else if (pos < 4) {
    if (isLetter || v < 0) bad = true;
    else prefix = prefix * 10 + v;
  } else if (!bad && pos <= 34) {
    if (v < 0) bad = true;
    else {
      suffix = isLetter ? suffix * 100 + v : suffix * 10 + v;
      if (suffix >= 10000000) suffix %= 97;
    }
  }
  pos++;
}

if (outPath === null) {
  process.stdout.write(out.subarray(0, o));
} else {
  try {
    writeFileSync(outPath, out.subarray(0, o));
  } catch {
    mkdirSync('/output', { recursive: true });
    writeFileSync(outPath, out.subarray(0, o));
  }
}
