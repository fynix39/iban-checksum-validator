// Bulk IBAN checksum validator.
//
// Reads the single .in file from the input directory and writes one
// "CC VALID" / "CC INVALID" line per input line to the matching .out
// file. One pass over the input bytes: no string decoding, no regex,
// no per-line allocation. Spaces are skipped as they come and a-z is
// folded through the byte tables, so punctuation and non-ASCII bytes
// (>= 0x80) classify as illegal on their own.
//
// The rearranged IBAN number is the BBAN followed by the first four
// characters. Those four always expand to exactly six decimal digits
// (two letters worth two digits each, then the two check digits), so
//   total = BBAN * 10^6 + head,   and 10^6 mod 97 = 27,
// which lets the head be valued while reading in natural order while
// the BBAN streams behind it, and the two combine in a single mod at
// the end of the line: (acc * 27 + head) % 97 === 1.
//
// The BBAN accumulator multiplies by 10 per digit and 100 per letter,
// straight from the mul table, with no branch on the character kind.
// It is reduced mod 97 only once it passes 2e7: the next character
// takes it to at most 2,000,000,035, still a 31-bit small integer, so
// the hot loop stays in fast integer arithmetic and the (relatively
// expensive) mod runs a few times per line instead of per character.
// Deferring the reduction much further was measured slower: past the
// small-integer range every multiply becomes a double operation.
//
// A line that is already decided -- fewer than two leading letters, an
// illegal character, a letter among the check digits, or a 35th
// character -- stops accumulating and jumps to the next line feed
// with Buffer.indexOf instead of scanning the rest byte by byte.
// Answers are written as raw bytes into a preallocated buffer (11
// bytes per line is the worst case, an empty line answering
// "XX INVALID\n") and flushed with one write.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let name = '';
for (const entry of readdirSync(inDir)) {
  if (entry.endsWith('.in')) { name = entry; break; }
  if (!name) name = entry;
}
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Per byte: mul is 10 for a digit, 100 for a letter of either case,
// 0 for anything else; val is the digit value, 0-9 or 10-35.
const mul = new Uint8Array(256);
const val = new Uint8Array(256);
for (let c = 48; c <= 57; c++) { mul[c] = 10; val[c] = c - 48; }
for (let c = 65; c <= 90; c++) { mul[c] = 100; val[c] = c - 55; }
for (let c = 97; c <= 122; c++) { mul[c] = 100; val[c] = c - 87; }

const out = Buffer.allocUnsafe(n * 11 + 11);
let o = 0;
let i = 0;

while (i < n) {
  // First non-space character of the line.
  let c = buf[i];
  while (c === 32) {
    i++;
    if (i >= n) break;
    c = buf[i];
  }
  if (i >= n) break; // spaces after the final LF start no new line
  if (c === 10) { // empty line
    i++;
    out[o++] = 88; out[o++] = 88; // XX
    out[o++] = 32; out[o++] = 73; out[o++] = 78; out[o++] = 86;
    out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
    out[o++] = 10;
    continue;
  }

  const v1 = mul[c] === 100 ? val[c] : -1;
  const cc1 = c & 223; // uppercase, meaningful only for a letter
  i++;

  // Second non-space character.
  let c2 = -1;
  while (i < n) {
    c2 = buf[i];
    if (c2 !== 32) break;
    i++;
  }
  const v2 = c2 < 0 || mul[c2] !== 100 ? -1 : val[c2];
  const cc2 = c2 & 223;

  if (v1 < 0 || v2 < 0) {
    // Fewer than two leading letters: XX INVALID, skip the line.
    out[o++] = 88; out[o++] = 88;
    out[o++] = 32; out[o++] = 73; out[o++] = 78; out[o++] = 86;
    out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
    out[o++] = 10;
    const nl = buf.indexOf(10, i);
    i = nl < 0 ? n : nl + 1;
    continue;
  }
  i++; // consume the second letter

  let head = v1 * 100 + v2; // the two letters, four digits so far
  let acc = 0;              // BBAN value, reduced lazily
  let count = 2;            // non-space characters seen
  let ok = true;

  while (i < n) {
    c = buf[i++];
    if (c === 10) break;
    if (c === 32) continue;
    count++;
    if (count <= 4) {
      // Check digits must be digits.
      if (mul[c] !== 10) { ok = false; break; }
      head = head * 10 + val[c];
    } else if (count > 34) {
      ok = false; break;
    } else {
      const m = mul[c];
      if (m === 0) { ok = false; break; }
      acc = acc * m + val[c];
      if (acc > 2e7) acc %= 97;
    }
  }
  if (!ok && buf[i - 1] !== 10) {
    // i sits just past the offending character; skip the rest.
    const nl = buf.indexOf(10, i);
    i = nl < 0 ? n : nl + 1;
  }

  const valid = ok && count >= 15 && (acc * 27 + head) % 97 === 1;

  out[o++] = cc1;
  out[o++] = cc2;
  if (valid) {
    out[o++] = 32; out[o++] = 86; out[o++] = 65; out[o++] = 76;
    out[o++] = 73; out[o++] = 68; out[o++] = 10;
  } else {
    out[o++] = 32; out[o++] = 73; out[o++] = 78; out[o++] = 86;
    out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
    out[o++] = 10;
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));
