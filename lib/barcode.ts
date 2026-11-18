/**
 * Minimal Code 128 encoder (subsets B and C, auto-switching) → module string of 1s and 0s.
 * Scannable: the label's barcode reads back as the tracking number.
 */

// Standard Code 128 symbol patterns, values 0–106 (106 = stop, incl. final bar).
const PATTERNS = (
  "11011001100 11001101100 11001100110 10010011000 10010001100 10001001100 10011001000 10011000100 " +
  "10001100100 11001001000 11001000100 11000100100 10110011100 10011011100 10011001110 10111001100 " +
  "10011101100 10011100110 11001110010 11001011100 11001001110 11011100100 11001110100 11101101110 " +
  "11101001100 11100101100 11100100110 11101100100 11100110100 11100110010 11011011000 11011000110 " +
  "11000110110 10100011000 10001011000 10001000110 10110001000 10001101000 10001100010 11010001000 " +
  "11000101000 11000100010 10110111000 10110001110 10001101110 10111011000 10111000110 10001110110 " +
  "11101110110 11010001110 11000101110 11011101000 11011100010 11011101110 11101011000 11101000110 " +
  "11100010110 11101101000 11101100010 11100011010 11101111010 11001000010 11110001010 10100110000 " +
  "10100001100 10010110000 10010000110 10000101100 10000100110 10110010000 10110000100 10011010000 " +
  "10011000010 10000110100 10000110010 11000010010 11001010000 11110111010 11000010100 10001111010 " +
  "10100111100 10010111100 10010011110 10111100100 10011110100 10011110010 11110100100 11110010100 " +
  "11110010010 11011011110 11011110110 11110110110 10101111000 10100011110 10001011110 10111101000 " +
  "10111100010 11110101000 11110100010 10111011110 10111101110 11101011110 11110101110 11010000100 " +
  "11010010000 11010011100 1100011101011"
).split(" ");

const START_B = 104;
const START_C = 105;
const CODE_B = 100;
const CODE_C = 99;
const STOP = 106;

const digitRun = (s: string, i: number) => {
  let j = i;
  while (j < s.length && s.charCodeAt(j) >= 48 && s.charCodeAt(j) <= 57) j++;
  return j - i;
};

/** Returns symbol values (start … checksum, stop) for printable ASCII input. */
export function code128Values(text: string): number[] {
  if (!/^[\x20-\x7E]*$/.test(text)) throw new Error("Code 128 B/C supports printable ASCII only");
  const values: number[] = [];
  let i = 0;
  // Start in C only when it actually saves space.
  let mode: "B" | "C" = digitRun(text, 0) >= 4 && digitRun(text, 0) % 2 === 0 ? "C" : "B";
  if (mode === "C" && digitRun(text, 0) < 4) mode = "B";
  values.push(mode === "C" ? START_C : START_B);

  while (i < text.length) {
    const run = digitRun(text, i);
    if (mode === "B" && run >= 6) {
      // Encode an odd leading digit in B, then switch so the rest pairs up.
      if (run % 2 === 1) {
        values.push(text.charCodeAt(i) - 32);
        i++;
      }
      values.push(CODE_C);
      mode = "C";
      continue;
    }
    if (mode === "C") {
      if (digitRun(text, i) >= 2) {
        values.push(Number(text.slice(i, i + 2)));
        i += 2;
        continue;
      }
      values.push(CODE_B);
      mode = "B";
      continue;
    }
    values.push(text.charCodeAt(i) - 32);
    i++;
  }

  const checksum = values.reduce((sum, v, idx) => sum + v * (idx === 0 ? 1 : idx), 0) % 103;
  values.push(checksum, STOP);
  return values;
}

/** Bars as a "1101…" module string (1 = black). */
export function code128Modules(text: string): string {
  return code128Values(text)
    .map((v) => PATTERNS[v])
    .join("");
}
