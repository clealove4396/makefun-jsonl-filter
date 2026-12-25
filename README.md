# makefun-jsonl-filter

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/clealove4396/makefun-jsonl-filter/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/leaderboard)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/clealove4396/makefun-jsonl-filter/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7/leaderboard)

Node 22 program for the make.fun bounty "First to pass: JSONL object filter in Node 22".

It keeps only the lines of a JSON Lines file that parse, per RFC 8259, as a
single JSON value whose top level is an object. Passing lines are written
byte for byte unchanged (leading/trailing spaces, tabs and a CR before the
LF included), each followed by one LF, in input order. Arrays, strings,
numbers, booleans, null, malformed JSON and blank lines are dropped.

## How it runs

- Grader mode: `node main.ts` with no argument reads the only file in
  `/input` (`<id>.in`) and writes `/output/<id>.out`. The output file is
  always written, even when it is empty.
- Brief mode: `node main.ts <path>` reads that file and writes to stdout.

A line ends only at LF. A last line without an LF still counts and gains
one if it passes.

## Design

`main.ts` is plain JavaScript (no build step, standard library only). It
reads the whole input as a `Buffer`, splits it on LF bytes, and validates
each line with a hand-written iterative scanner for the RFC 8259 grammar
working directly on bytes:

- no values are constructed, so duplicate keys, `__proto__` keys, key
  order, number forms (`1e400`, `-0`, `9007199254740993`) and string
  escapes (including lone surrogate halves like `\ud800`) pass through
  exactly as written;
- nesting depth is bounded by memory, not the call stack (1,000 open
  arrays/objects is fine);
- whitespace is only space, tab and CR; raw control characters in strings
  and escapes the RFC does not name are rejected;
- output is assembled in a single preallocated buffer.

## License

MIT. See [LICENSE](LICENSE).
