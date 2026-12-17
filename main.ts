// Bulk IBAN checksum validator: one pass over the input bytes.
//
// For each input line: spaces (U+0020) are skipped and a-z is upper-cased
// inline as bytes stream past. The first two non-space bytes decide the
// country code (both must be A-Z, else the answer is "XX INVALID").
// Positions 2 and 3 must be digits and every later position must be
// A-Z or 0-9, otherwise the line cannot match the IBAN pattern; any
// other byte (punctuation, or a byte >= 128 from a non-ASCII letter)
// marks the line bad. The mod-97 checksum is accumulated over the body
// (positions 4 onward) while the first four characters are kept as a
// small head value, so the rearranged number's remainder is
// (body * 10^6 + head) mod 97 at end of line: the head LLDD always
// expands to exactly six digits when the pattern holds, and 10^6 mod 97
// is 27, so the final step is (body * 27 + head) mod 97. The running
// remainder is reduced whenever it grows past 10^7, so it always stays
// a small integer (one more letter step is below 2^31) and the % stays
// on the fast path; no BigInt anywhere. Once a line is already known
// invalid (pattern broken, or a 35th character) the checksum work for
// its remaining characters is skipped, which pays off on the long-line
// and odd-character mixes. Answers are written into one preallocated
// output buffer (grown only if empty lines make answers outgrow the
// input), so there are no per-line string allocations and no regular
// expressions.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let inputName = '';
try {
  for (const name of readdirSync(inputDir)) {
    if (name.endsWith('.in')) {
      inputName = name;
      break;
    }
  }
} catch {
  inputName = '';
}

const buf = inputName
  ? readFileSync(inputDir + '/' + inputName)
  : readFileSync(0);
const len = buf.length;

// Answers are at most 11 bytes and typical input lines are longer, so
// the input size is a good first capacity; emit() grows it if a run of
// empty or spaces-only lines ever needs more.
let out = Buffer.allocUnsafe(len + 1024);
let o = 0;

let pos = 0; // non-space characters seen on this line
let c0 = 0; // first character if it is A-Z, else 0
let c1 = 0; // second character if it is A-Z, else 0
let head = 0; // first four characters expanded to digits
let mod = 0; // running remainder over the body characters
let bad = 0; // pattern already broken on this line

function emit() {
  if (o + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2 + 1024);
    out.copy(bigger, 0, 0, o);
    out = bigger;
  }
  if (c0 === 0 || c1 === 0) {
    out[o++] = 88; // X
    out[o++] = 88; // X
    out[o++] = 32; // space
    out[o++] = 73; // I
    out[o++] = 78; // N
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10; // LF
    return;
  }
  out[o++] = c0;
  out[o++] = c1;
  out[o++] = 32; // space
  const valid =
    bad === 0 &&
    pos >= 15 &&
    pos <= 34 &&
    ((mod % 97) * 27 + head) % 97 === 1;
  if (valid) {
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10; // LF
  } else {
    out[o++] = 73; // I
    out[o++] = 78; // N
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10; // LF
  }
}

for (let i = 0; i < len; i++) {
  let b = buf[i];
  if (b === 10) {
    emit();
    pos = 0;
    c0 = 0;
    c1 = 0;
    head = 0;
    mod = 0;
    bad = 0;
    continue;
  }
  if (b === 32) continue;
  if (b >= 97 && b <= 122) b -= 32;

  if (pos < 4) {
    if (pos < 2) {
      if (b >= 65 && b <= 90) {
        if (pos === 0) c0 = b;
        else c1 = b;
        head = head * 100 + (b - 55);
      } else {
        bad = 1;
        head = head * 100;
      }
    } else if (b >= 48 && b <= 57) {
      head = head * 10 + (b - 48);
    } else {
      bad = 1;
      head = head * 10;
    }
  } else if (bad === 0 && pos < 34 && b >= 48 && b <= 57) {
    mod = mod * 10 + (b - 48);
    if (mod > 10000000) mod %= 97;
  } else if (bad === 0 && pos < 34 && b >= 65 && b <= 90) {
    mod = mod * 100 + (b - 55);
    if (mod > 10000000) mod %= 97;
  } else {
    bad = 1;
  }
  pos++;
}

// A final line with no LF still gets its answer; a trailing LF does not
// start an extra line, and an empty file has no lines at all.
if (len > 0 && buf[len - 1] !== 10) emit();

if (inputName) {
  const outPath = outputDir + '/' + inputName.slice(0, -3) + '.out';
  try {
    writeFileSync(outPath, out.subarray(0, o));
  } catch {
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(outPath, out.subarray(0, o));
  }
} else {
  writeFileSync(1, out.subarray(0, o));
}
