# iban-checksum-validator

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/fynix39/iban-checksum-validator/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/fynix39/iban-checksum-validator/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the make.fun bounty "Fastest Bulk IBAN Checksum Validator in
Node": validate roughly a hundred thousand IBAN lines per test, one
`CC VALID` / `CC INVALID` answer per line, as fast as possible.

`main.ts` (Node standard library only) reads the single `.in` file from
`MAKEFUN_INPUT_DIR` (fallback `/input`) and writes the matching `.out`
file to `MAKEFUN_OUTPUT_DIR` (fallback `/output`).

## How it works

- One pass over the input bytes — no string decoding, no regex, no
  per-line allocation. Two 256-byte tables classify each byte: `mul`
  is 10 for a digit, 100 for a letter of either case, 0 for anything
  else (punctuation, non-ASCII), and `val` is its digit value.
- The rearranged IBAN number is the BBAN followed by the first four
  characters, which always expand to six decimal digits, so the total
  is `BBAN * 10^6 + head` and `10^6 mod 97 = 27`. The head is valued
  in natural reading order while the BBAN streams behind it, and the
  line is decided by one final `(acc * 27 + head) % 97 === 1`.
- The BBAN accumulator multiplies straight from the `mul` table with
  no branch on character kind, and is reduced mod 97 only once it
  passes 2e7 — the next character still fits a 31-bit small integer,
  so the hot loop stays in fast integer arithmetic.
- Lines that are already decided (fewer than two leading letters, an
  illegal character, a letter among the check digits, a 35th
  character) jump to the next line feed with `Buffer.indexOf`.
- Answers are written as raw bytes into a preallocated buffer and
  flushed with a single write.

## Verification

Checked against the kit's public examples (brief, edges, and the
~95k-line practice test, byte-identical), fuzzed against an
independent Python reference over hundreds of thousands of generated
lines covering every hidden-test kind (empty and spaces-only lines,
lowercase and spaced layouts, non-ASCII letters, punctuation in every
position, lengths 13-70, check digits 00/01/99, valid `XX` lines),
and benchmarked against a reference-style implementation and a naive
per-character byte loop.
