// JSONL object filter: keep lines that are a single RFC 8259 JSON object,
// byte for byte, drop everything else.
//
// Grader mode (no argument): read the only file in /input (<id>.in) and
// write /output/<id>.out, always creating the output file, even if empty.
// Brief mode (one argument): read that path and write to standard output.
//
// A line ends only at LF (0x0A). A CR is a byte of its line. Passing lines
// are written unchanged followed by one LF.
//
// Validation is a hand-written iterative byte scanner for the RFC 8259
// grammar, so nesting depth is bounded by memory, not the call stack, and
// no values are ever constructed. Input is valid UTF-8; bytes >= 0x80 can
// only legally appear inside strings, where they are accepted as-is, and
// anywhere else they fail the grammar like any other unexpected byte.

const fs = require('node:fs');
const path = require('node:path');

// Scanner states.
const VALUE = 0; // expecting a value
const VALUE_OR_END = 1; // just after '[', a value or ']'
const KEY_OR_END = 2; // just after '{', a key string or '}'
const KEY = 3; // after ',' in an object, a key string
const COLON = 4; // after a key string, ':'
const AFTER_VALUE = 5; // a value just completed inside a container

// Is buf[start..end) exactly one JSON object (plus JSON whitespace)?
function isObjectLine(buf, start, end) {
  let i = start;

  // Skip JSON whitespace: space, tab, CR. (LF cannot occur inside a line.)
  while (i < end) {
    const c = buf[i];
    if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
    else break;
  }
  // Top level must be an object.
  if (i >= end || buf[i] !== 0x7b) return false; // '{'

  const stack = []; // 0x7b for '{', 0x5b for '['
  let state = VALUE;

  for (;;) {
    if (state === VALUE || state === VALUE_OR_END) {
      while (i < end) {
        const c = buf[i];
        if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
        else break;
      }
      if (i >= end) return false;
      const c = buf[i];
      if (c === 0x7b) { // '{'
        stack.push(0x7b);
        i++;
        state = KEY_OR_END;
      } else if (c === 0x5b) { // '['
        stack.push(0x5b);
        i++;
        state = VALUE_OR_END;
      } else if (c === 0x5d && state === VALUE_OR_END) { // ']'
        stack.pop();
        i++;
        state = AFTER_VALUE;
      } else if (c === 0x22) { // '"'
        i = scanString(buf, i, end);
        if (i < 0) return false;
        state = AFTER_VALUE;
      } else if (c === 0x74) { // 't'
        if (!matchLiteral(buf, i, end, 'true')) return false;
        i += 4;
        state = AFTER_VALUE;
      } else if (c === 0x66) { // 'f'
        if (!matchLiteral(buf, i, end, 'false')) return false;
        i += 5;
        state = AFTER_VALUE;
      } else if (c === 0x6e) { // 'n'
        if (!matchLiteral(buf, i, end, 'null')) return false;
        i += 4;
        state = AFTER_VALUE;
      } else if (c === 0x2d || (c >= 0x30 && c <= 0x39)) { // '-' or digit
        i = scanNumber(buf, i, end);
        if (i < 0) return false;
        state = AFTER_VALUE;
      } else {
        return false;
      }
    } else if (state === KEY_OR_END || state === KEY) {
      while (i < end) {
        const c = buf[i];
        if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
        else break;
      }
      if (i >= end) return false;
      const c = buf[i];
      if (c === 0x7d && state === KEY_OR_END) { // '}'
        stack.pop();
        i++;
        state = AFTER_VALUE;
      } else if (c === 0x22) { // '"'
        i = scanString(buf, i, end);
        if (i < 0) return false;
        state = COLON;
      } else {
        return false;
      }
    } else if (state === COLON) {
      while (i < end) {
        const c = buf[i];
        if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
        else break;
      }
      if (i >= end || buf[i] !== 0x3a) return false; // ':'
      i++;
      state = VALUE;
    } else { // AFTER_VALUE
      if (stack.length === 0) {
        // The top-level object is closed; only whitespace may follow.
        while (i < end) {
          const c = buf[i];
          if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
          else return false;
        }
        return true;
      }
      while (i < end) {
        const c = buf[i];
        if (c === 0x20 || c === 0x09 || c === 0x0d) i++;
        else break;
      }
      if (i >= end) return false;
      const c = buf[i];
      const top = stack[stack.length - 1];
      if (c === 0x2c) { // ','
        i++;
        state = top === 0x7b ? KEY : VALUE;
      } else if ((c === 0x7d && top === 0x7b) || (c === 0x5d && top === 0x5b)) {
        stack.pop();
        i++;
        // stay in AFTER_VALUE
      } else {
        return false;
      }
    }
  }
}

// buf[i] is the opening quote. Returns index just past the closing quote,
// or -1 if the string is malformed.
function scanString(buf, i, end) {
  i++; // opening quote
  while (i < end) {
    const c = buf[i];
    if (c === 0x22) return i + 1; // closing quote
    if (c === 0x5c) { // backslash escape
      i++;
      if (i >= end) return -1;
      const e = buf[i];
      if (
        e === 0x22 || e === 0x5c || e === 0x2f || // " \ /
        e === 0x62 || e === 0x66 || e === 0x6e || // b f n
        e === 0x72 || e === 0x74 // r t
      ) {
        i++;
      } else if (e === 0x75) { // uXXXX
        if (i + 4 >= end) return -1;
        for (let k = 1; k <= 4; k++) {
          const h = buf[i + k];
          const hex =
            (h >= 0x30 && h <= 0x39) ||
            (h >= 0x41 && h <= 0x46) ||
            (h >= 0x61 && h <= 0x66);
          if (!hex) return -1;
        }
        i += 5;
      } else {
        return -1;
      }
    } else if (c < 0x20) {
      return -1; // raw control character, tab and CR included
    } else {
      i++; // any other byte, including UTF-8 continuation bytes and 0x7f
    }
  }
  return -1; // unterminated
}

function matchLiteral(buf, i, end, word) {
  if (i + word.length > end) return false;
  for (let k = 0; k < word.length; k++) {
    if (buf[i + k] !== word.charCodeAt(k)) return false;
  }
  return true;
}

// RFC 8259 number: -?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?
// Judged by form only, never by size. Returns index past the number or -1.
function scanNumber(buf, i, end) {
  if (buf[i] === 0x2d) { // '-'
    i++;
    if (i >= end) return -1;
  }
  const c = buf[i];
  if (c === 0x30) { // '0'
    i++;
  } else if (c >= 0x31 && c <= 0x39) { // [1-9][0-9]*
    i++;
    while (i < end && buf[i] >= 0x30 && buf[i] <= 0x39) i++;
  } else {
    return -1;
  }
  if (i < end && buf[i] === 0x2e) { // '.' fraction, needs at least one digit
    i++;
    if (i >= end || buf[i] < 0x30 || buf[i] > 0x39) return -1;
    while (i < end && buf[i] >= 0x30 && buf[i] <= 0x39) i++;
  }
  if (i < end && (buf[i] === 0x65 || buf[i] === 0x45)) { // 'e' / 'E'
    i++;
    if (i < end && (buf[i] === 0x2b || buf[i] === 0x2d)) i++; // '+' / '-'
    if (i >= end || buf[i] < 0x30 || buf[i] > 0x39) return -1;
    while (i < end && buf[i] >= 0x30 && buf[i] <= 0x39) i++;
  }
  return i;
}

function filterBuffer(buf) {
  // Worst case every byte passes and the last line gains an LF, so one
  // buffer of buf.length + 1 always holds the answer.
  const out = Buffer.allocUnsafe(buf.length + 1);
  let written = 0;
  let start = 0;
  for (;;) {
    const nl = buf.indexOf(0x0a, start);
    if (nl === -1) break;
    if (isObjectLine(buf, start, nl)) {
      written += buf.copy(out, written, start, nl);
      out[written++] = 0x0a;
    }
    start = nl + 1;
  }
  // A last line with no LF is a line like any other. If the file ends with
  // LF (or is empty), start === buf.length and there is no further line.
  if (start < buf.length && isObjectLine(buf, start, buf.length)) {
    written += buf.copy(out, written, start, buf.length);
    out[written++] = 0x0a;
  }
  return out.subarray(0, written);
}

function main() {
  const arg = process.argv[2];
  if (arg !== undefined) {
    // Brief mode: path argument in, standard output out.
    const buf = fs.readFileSync(arg);
    process.stdout.write(filterBuffer(buf));
    return;
  }
  // Grader mode: the only file in /input is <id>.in; write /output/<id>.out.
  const entries = fs.readdirSync('/input').sort();
  const names = entries.filter((n) => n.endsWith('.in'));
  const name = names.length > 0 ? names[0] : entries[0];
  const buf = fs.readFileSync(path.join('/input', name));
  const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
  fs.mkdirSync('/output', { recursive: true });
  fs.writeFileSync(path.join('/output', outName), filterBuffer(buf));
}

main();
